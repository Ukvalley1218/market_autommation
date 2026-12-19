#!/usr/bin/env bash
# Saves the database and uploaded files: bash deploy/backup.sh production|staging
# Keeps 14 days (KEEP_DAYS). Copy the folder to another place too: a backup on the same server does not survive losing the server.
source "$(dirname "$0")/common.sh"
export IMAGE_TAG="$(current)"
NAME="$(date -u +%Y%m%dT%H%M%SZ)"
PART="$BACKUPS/.$NAME.part"
trap 'rm -rf "$PART"' EXIT
mkdir -p "$PART"
dc exec -T mongo bash -c 'mongodump --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db growth_valley --archive --gzip' > "$PART/database.archive.gz"
dc exec -T api tar -C /data/files -cf - . | gzip > "$PART/files.tar.gz"
[ -s "$PART/database.archive.gz" ] || { echo "The database backup is empty." >&2; exit 1; }
gzip -t "$PART/files.tar.gz"
echo "$IMAGE_TAG" > "$PART/version"
(cd "$PART" && sha256sum database.archive.gz files.tar.gz version > SHA256SUMS)
mv "$PART" "$BACKUPS/$NAME"
find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime "+${KEEP_DAYS:-14}" -exec rm -rf {} +
echo "Saved $BACKUPS/$NAME"
