#!/usr/bin/env bash
set -euo pipefail

if [[ "$EUID" != 0 ]]; then
  exit 1
fi
if ! read -r revision || [[ ! "$revision" =~ ^[a-f0-9]{40}$ ]]; then
  echo 'Expected a full Git commit SHA.' >&2
  exit 2
fi

exec 9>/run/lock/domrov-github-release.lock
flock 9
umask 077
target=/opt/domrov
source_dir=$(mktemp -d)
trap 'rm -rf -- "$source_dir"' EXIT
git clone --quiet --depth 1 --no-tags --branch main --single-branch \
  https://github.com/CPF-CADT/domrov-lms-automation.git "$source_dir"
if [[ "$(git -C "$source_dir" rev-parse HEAD)" != "$revision" ]]; then
  echo 'The requested revision must match the current GitHub main branch.' >&2
  exit 1
fi

test -s "$target/deployment/app.env"
test -s "$target/deployment/database-ca.crt"
test -s "$source_dir/deployment/start-app.sh"
test -s "$source_dir/docker-compose.production.yml"

(
  cd "$source_dir"
  unset COMPOSE_PROFILES
  if [[ -f "$target/deployment/user.env" ]]; then
    ln -s "$target/deployment/user.env" deployment/user.env
  fi
  compose=(docker compose --env-file "$target/deployment/app.env" -f docker-compose.yml -f docker-compose.production.yml)
  "${compose[@]}" config --quiet
  "${compose[@]}" build
)

rsync_options=(-a --chown=ubuntu:ubuntu --exclude=.git --exclude='.env*'
  --exclude='*.env' --exclude='database-ca.crt' --exclude=node_modules --exclude=dist)
for dir in apps infra observability; do
  rsync "${rsync_options[@]}" --delete "$source_dir/$dir/" "$target/$dir/"
done
rsync "${rsync_options[@]}" "$source_dir/deployment/" "$target/deployment/"
rsync "${rsync_options[@]}" "$source_dir/docker-compose.yml" "$source_dir/docker-compose.production.yml" "$target/"
bash "$target/deployment/start-app.sh"
