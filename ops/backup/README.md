# Backup image

A `mongo:8.0` based Railway cron service: dumps the database, encrypts it, test-restores it into a temporary mongod,
compares counts, uploads to Cloudflare R2 and pings Healthchecks.io. `MODE=restore` restores a backup.
Setup, variables and the restore procedure: see [docs/operations.md](../../docs/operations.md).
