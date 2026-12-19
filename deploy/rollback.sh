#!/usr/bin/env bash
# Goes back to the version before the last deployment: bash deploy/rollback.sh production|staging [commit]
# The database is left as it is. To go back to older data as well, use restore.sh.
source "$(dirname "$0")/common.sh"
TO="${2:-$(cat "$STATE/previous" 2>/dev/null || true)}"
[ -n "$TO" ] || { echo "There is no earlier version to go back to." >&2; exit 1; }
for part in api web; do docker image inspect "growth-valley-$part:$TO" > /dev/null 2>&1 || { echo "The $part image for $TO is no longer on this server." >&2; exit 1; }; done
FROM="$(current)"
start "$TO"
echo "$TO" > "$STATE/current"; echo "$FROM" > "$STATE/previous"
echo "$ENVIRONMENT now runs $TO"
