# Shared by the other scripts. Usage in each: source common.sh "$1"
set -euo pipefail
ENVIRONMENT="${1:-}"
case "$ENVIRONMENT" in production|staging) ;; *) echo "Usage: $0 production|staging ..." >&2; exit 2 ;; esac
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ENV_FILE="${ENV_FILE:-/etc/growth-valley/$ENVIRONMENT.env}"
STATE="${STATE_DIR:-/var/lib/growth-valley}/$ENVIRONMENT"
BACKUPS="${BACKUP_DIR:-/var/backups/growth-valley}/$ENVIRONMENT"
[ -r "$ENV_FILE" ] || { echo "Cannot read $ENV_FILE. Copy deploy/env.example there first." >&2; exit 1; }
if grep -qE '^[A-Z_]+=replace-me' "$ENV_FILE"; then echo "$ENV_FILE still has placeholder values." >&2; exit 1; fi
mkdir -p "$STATE" "$BACKUPS"
umask 077
current() { cat "$STATE/current" 2>/dev/null || true; }
dc() { docker compose -p "growth-valley-$ENVIRONMENT" --env-file "$ENV_FILE" -f "$ROOT/deploy/docker-compose.yml" "$@"; }
# Starts one version and waits until every part reports healthy.
start() { IMAGE_TAG="$1" dc up -d --no-build --remove-orphans --wait --wait-timeout 240; }
