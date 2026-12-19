#!/usr/bin/env bash
# Runs one command in a fresh API container, for example the first set-up:
# bash deploy/run.sh production node src/seed/index.js
source "$(dirname "$0")/common.sh"
export IMAGE_TAG="$(current)"
[ -n "$IMAGE_TAG" ] || { echo "Deploy first." >&2; exit 1; }
shift
dc run --rm -T api "$@"
