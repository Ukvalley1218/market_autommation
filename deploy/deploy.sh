#!/usr/bin/env bash
# Deploys the commit that is checked out: bash deploy/deploy.sh production|staging
# Builds, backs up, starts, checks health, and goes back to the earlier version if the new one is not healthy.
source "$(dirname "$0")/common.sh"
NEW="$(git -C "$ROOT" rev-parse --short=12 HEAD)"
OLD="$(current)"
echo "Building $NEW"
IMAGE_TAG="$NEW" dc build
if [ -n "$OLD" ]; then bash "$ROOT/deploy/backup.sh" "$ENVIRONMENT"; fi
echo "Starting $NEW"
if start "$NEW"; then
  if [ -n "$OLD" ] && [ "$OLD" != "$NEW" ]; then echo "$OLD" > "$STATE/previous"; fi
  echo "$NEW" > "$STATE/current"
  echo "$ENVIRONMENT now runs $NEW"
else
  IMAGE_TAG="$NEW" dc logs --tail 60 api || true
  if [ -n "$OLD" ]; then echo "Not healthy. Going back to $OLD" >&2; start "$OLD"; fi
  exit 1
fi
