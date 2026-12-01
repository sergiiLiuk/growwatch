# GrowWatch backup/restore job. mongo:8 ships mongod, mongodump, mongorestore and mongosh.
FROM mongo:8.0
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backup.sh verify.js ./
RUN chmod +x backup.sh
ENTRYPOINT ["/app/backup.sh"]
