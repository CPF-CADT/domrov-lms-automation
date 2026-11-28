#!/usr/bin/env bash
set -euo pipefail

restore=false
if [[ ${1:-} == --restore ]]; then
  restore=true
  shift
fi
if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo 'Usage: bash publish-frontends.sh API_BASE_URL [FRONTEND_ROOT]' >&2
  echo '       bash publish-frontends.sh --restore RELEASE_TARGET [FRONTEND_ROOT]' >&2
  exit 2
fi

value=$1
root=${2:-/srv/domrov/frontend}
if [[ $root != /* || $root == / ]]; then
  echo 'Provide a dedicated absolute frontend root.' >&2
  exit 2
fi
if ! "$restore" && [[ ! $value =~ ^https://([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$ ]]; then
  echo 'Provide the public HTTPS API origin without a path.' >&2
  exit 2
fi
repo=$(cd "$(dirname "$0")/.." && pwd)
umask 022
if [[ -L $root || -L $root/.releases || -L $root/.publish.lock ]]; then
  echo "Existing frontend storage needs review at $root." >&2
  exit 1
fi
mkdir -p -- "$root" "$root/.releases"
exec 9>"$root/.publish.lock"
flock 9

for frontend in client admin; do
  alias_path="$root/$frontend"
  if [[ -e $alias_path || -L $alias_path ]]; then
    if [[ ! -L $alias_path || $(readlink "$alias_path") != ".current/$frontend" ]]; then
      echo "Existing frontend path needs review at $alias_path." >&2
      exit 1
    fi
  fi
done

valid_release() {
  local target=$1
  [[ $target =~ ^\.releases/release-[[:alnum:]-]+$ ]] &&
    [[ ! -L $root/$target && -s $root/$target/client/index.html &&
      -s $root/$target/client/runtime-config.js && -s $root/$target/admin/index.html ]]
}

switch_release() {
  local target=$1
  if [[ $target != none ]]; then
    local frontend
    for frontend in client admin; do
      if [[ ! -L $root/$frontend ]]; then
        ln -s ".current/$frontend" "$root/$frontend"
      fi
    done
  fi
  python3 - "$root" "$target" <<'PY'
from pathlib import Path
import os
import sys
import tempfile

root = Path(sys.argv[1])
target = sys.argv[2]
current = root / ".current"
if target == "none":
    current.unlink(missing_ok=True)
else:
    with tempfile.TemporaryDirectory(dir=root, prefix=".switch.") as staging:
        pending = Path(staging) / "current"
        pending.symlink_to(target)
        os.replace(pending, current)
PY
}

current=none
if [[ -e $root/.current || -L $root/.current ]]; then
  if [[ ! -L $root/.current ]] || ! valid_release "$(readlink "$root/.current")"; then
    echo "Existing frontend release pointer needs review at $root/.current." >&2
    exit 1
  fi
  current=$(readlink "$root/.current")
fi
if "$restore"; then
  if [[ $value != none ]] && ! valid_release "$value"; then
    echo 'Frontend rollback target is not a complete published release.' >&2
    exit 1
  fi
  switch_release "$value"
  echo "Restored frontend release: $value"
  exit 0
fi

staging=$(mktemp -d "$root/.releases/.stage.XXXXXX")
container=
cleanup() {
  if [[ -n $container ]]; then
    docker rm "$container" >/dev/null 2>&1 || true
  fi
  if [[ -n $staging ]]; then
    rm -rf -- "$staging"
  fi
}
trap cleanup EXIT

export_frontend() {
  local frontend=$1 context=$2 image
  shift 2
  mkdir -- "$staging/$frontend"
  docker build --iidfile "$staging/$frontend.iid" "$@" "$context"
  image=$(cat "$staging/$frontend.iid")
  container=$(docker create "$image")
  docker cp "$container:/usr/share/nginx/html/." "$staging/$frontend/"
  docker rm "$container" >/dev/null
  container=
  rm -- "$staging/$frontend.iid"
  test -s "$staging/$frontend/index.html"
}

export_frontend client "$repo/apps/react-client"
export_frontend admin "$repo/apps/admin" --build-arg "VITE_API_URL=$value"
template=$(< "$repo/apps/react-client/docker/runtime-config.js.template")
placeholder='${API_BASE_URL}'
if [[ $template != *"$placeholder"* ]]; then
  echo 'The React client runtime settings template is missing its API origin.' >&2
  exit 1
fi
printf '%s\n' "${template//"$placeholder"/$value}" > "$staging/client/runtime-config.js"

if [[ -n $(find "$staging" ! -type f ! -type d -print -quit) ]]; then
  echo 'Static builds must contain only regular files and directories.' >&2
  exit 1
fi
find "$staging" -type d -exec chmod 0755 {} +
find "$staging" -type f -exec chmod 0644 {} +
if [[ $current != none ]] &&
  diff -qr -- "$staging/client" "$root/$current/client" >/dev/null &&
  diff -qr -- "$staging/admin" "$root/$current/admin" >/dev/null; then
  switch_release "$current"
  echo "Reusing unchanged frontend release: $current"
  exit 0
fi
release=".releases/release-$(date -u +%Y%m%dT%H%M%SZ)-${staging##*.}"
mv -- "$staging" "$root/$release"
staging=
switch_release "$release"
echo "Published frontend release: $release"
