#!/usr/bin/env bash
# Replaces the database and files with a backup: bash deploy/restore.sh production|staging <backup name>
# Everything entered after that backup is lost, so the current state is backed up first.
source "$(dirname "$0")/common.sh"
FROM="$BACKUPS/${2:?Name the backup, for example 20270105T020000Z}"
[ -d "$FROM" ] || { echo "There is no backup $FROM" >&2; exit 1; }
(cd "$FROM" && sha256sum -c --quiet SHA256SUMS)
echo "This replaces all $ENVIRONMENT data with the backup $2. Type $ENVIRONMENT to continue:"
read -r ANSWER
[ "$ANSWER" = "$ENVIRONMENT" ] || { echo "Nothing was changed."; exit 1; }
bash "$ROOT/deploy/backup.sh" "$ENVIRONMENT"
export IMAGE_TAG="$(current)"
dc stop web worker api
dc exec -T mongo bash -c 'mongorestore --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --drop --nsInclude "growth_valley.*" --archive --gzip' < "$FROM/database.archive.gz"
dc run --rm -T --no-deps --entrypoint sh api -c 'find /data/files -mindepth 1 -delete; tar -C /data/files -xzf -' < "$FROM/files.tar.gz"
start "$IMAGE_TAG"
echo "Restored $2"
