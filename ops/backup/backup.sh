#!/usr/bin/env bash
# GrowWatch database backup / restore. Runs as a Railway cron service (see docs/operations.md).
# MODE=backup (default): dump, count, encrypt, test-restore, compare, upload to R2, ping healthcheck.
# MODE=restore: download RESTORE_KEY (or "latest") from R2, decrypt, mongorestore --drop into TARGET_URI.
set -euo pipefail

WORK="$(mktemp -d)"
RESTORE_PID=""
cleanup() {
  if [ -n "$RESTORE_PID" ]; then mongod --dbpath "$WORK/restore" --shutdown >/dev/null 2>&1 || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

require() { for v in "$@"; do if [ -z "${!v:-}" ]; then echo "ERROR: $v is not set" >&2; exit 1; fi; done; }
require BACKUP_PASSPHRASE R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_ENDPOINT R2_BUCKET
R2_ENDPOINT="${R2_ENDPOINT%/}"

s3() { # s3 <curl args...>  — signed request to R2
  curl --fail --silent --show-error --aws-sigv4 "aws:amz:auto:s3" --user "$R2_ACCESS_KEY_ID:$R2_SECRET_ACCESS_KEY" "$@"
}
ENC=(-aes-256-cbc -pbkdf2 -iter 200000)
MODE="${MODE:-backup}"

if [ "$MODE" = "backup" ]; then
  require MONGODB_URI
  [[ "$MONGODB_URI" =~ ^mongodb(\+srv)?://[^/]+/[^/?]+ ]] || { echo "ERROR: MONGODB_URI must include the database name (e.g. .../test)" >&2; exit 1; }
  KEY="$(date -u +%Y-%m-%dT%H%MZ).archive.gz.enc"

  echo "1/6 dump"
  mongodump --uri "$MONGODB_URI" --archive="$WORK/b.archive.gz" --gzip --quiet
  VERIFY_MODE=save-live LIVE_FILE="$WORK/live.json" mongosh "$MONGODB_URI" --quiet --file /app/verify.js

  echo "2/6 encrypt"
  openssl enc "${ENC[@]}" -salt -pass env:BACKUP_PASSPHRASE -in "$WORK/b.archive.gz" -out "$WORK/b.archive.gz.enc"
  rm -f "$WORK/b.archive.gz"

  echo "3/6 restore test"
  openssl enc -d "${ENC[@]}" -pass env:BACKUP_PASSPHRASE -in "$WORK/b.archive.gz.enc" -out "$WORK/r.archive.gz"
  mkdir -p "$WORK/restore"
  mongod --dbpath "$WORK/restore" --port 27018 --bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 --fork --logpath "$WORK/mongod.log" --quiet >/dev/null
  RESTORE_PID=1
  mongorestore --uri "mongodb://127.0.0.1:27018" --archive="$WORK/r.archive.gz" --gzip --stopOnError --quiet
  rm -f "$WORK/r.archive.gz"

  echo "4/6 compare counts"
  VERIFY_MODE=compare LIVE_FILE="$WORK/live.json" mongosh "mongodb://127.0.0.1:27018" --quiet --file /app/verify.js
  mongod --dbpath "$WORK/restore" --shutdown >/dev/null; RESTORE_PID=""

  echo "5/6 upload $KEY ($(du -h "$WORK/b.archive.gz.enc" | cut -f1))"
  s3 -T "$WORK/b.archive.gz.enc" "$R2_ENDPOINT/$R2_BUCKET/$KEY" >/dev/null

  echo "6/6 healthcheck"
  if [ -n "${HEALTHCHECK_URL:-}" ]; then curl -fsS -m 10 --retry 3 "$HEALTHCHECK_URL" >/dev/null; fi
  echo "Backup OK: $KEY"

elif [ "$MODE" = "restore" ]; then
  require TARGET_URI RESTORE_KEY
  if [ "${RAILWAY_ENVIRONMENT_NAME:-}" = "production" ] && [ "${CONFIRM_PRODUCTION_RESTORE:-}" != "yes" ]; then
    echo "ERROR: this is the production environment. Set CONFIRM_PRODUCTION_RESTORE=yes to overwrite its database." >&2; exit 1
  fi
  TARGET_DB="$(printf '%s' "$TARGET_URI" | sed -E 's#^mongodb(\+srv)?://[^/]*/?##; s#\?.*$##')"
  if [ "$TARGET_DB" != "test" ]; then
    echo "ERROR: TARGET_URI must name the database 'test' (got '${TARGET_DB:-none}'), e.g. .../test?authSource=admin" >&2; exit 1
  fi
  KEY="$RESTORE_KEY"
  if [ "$KEY" = "latest" ]; then
    LIST="$(s3 "$R2_ENDPOINT/$R2_BUCKET?list-type=2")"
    KEY="$(printf '%s' "$LIST" | grep -o '<Key>[^<]*.archive.gz.enc</Key>' | sed 's/<[^>]*>//g' | sort | tail -n 1 || true)"
    [ -n "$KEY" ] || { echo "ERROR: no backups found in the bucket" >&2; exit 1; }
  fi
  echo "Restoring $KEY"
  s3 -o "$WORK/b.archive.gz.enc" "$R2_ENDPOINT/$R2_BUCKET/$KEY"
  openssl enc -d "${ENC[@]}" -pass env:BACKUP_PASSPHRASE -in "$WORK/b.archive.gz.enc" -out "$WORK/b.archive.gz"
  mongorestore --uri "$TARGET_URI" --archive="$WORK/b.archive.gz" --gzip --drop --stopOnError --quiet
  echo "Restore OK: $KEY"
else
  echo "ERROR: MODE must be backup or restore" >&2; exit 1
fi
