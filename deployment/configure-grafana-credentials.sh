#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 0 || "$EUID" != 0 || ! -t 0 ]]; then
  echo 'Run sudo bash deployment/configure-grafana-credentials.sh in an interactive terminal.' >&2
  exit 2
fi
cd "$(dirname "$0")"
umask 077
exec 9>/run/lock/domrov-grafana-credentials.lock
flock 9
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT

if [[ ! -e /etc/nginx/.htpasswd && ! -L /etc/nginx/.htpasswd ]]; then
  command -v htpasswd >/dev/null || apt-get install -y apache2-utils
  read -rp 'Nginx Grafana username: ' edge_user
  if [[ ! "$edge_user" =~ ^[A-Za-z0-9_.@-]+$ || "$edge_user" == -* ]]; then
    echo 'Invalid Nginx username.' >&2
    exit 2
  fi
  htpasswd -B -c "$stage/htpasswd" "$edge_user"
fi
if [[ ! -e grafana.env && ! -L grafana.env ]]; then
  read -rsp 'Separate Grafana initial admin password (at least 16 characters): ' password
  printf '\n'
  read -rsp 'Repeat Grafana initial admin password: ' confirmation
  printf '\n'
  if [[ ${#password} -lt 16 || "$password" != "$confirmation" ]]; then
    echo 'Grafana passwords must match and have at least 16 characters.' >&2
    exit 2
  fi
  printf 'GF_SECURITY_ADMIN_PASSWORD=%s\n' "$password" > "$stage/grafana.env"
  unset password confirmation
fi
if [[ -f "$stage/htpasswd" ]]; then
  install -m 0640 -o root -g www-data "$stage/htpasswd" /etc/nginx/.htpasswd
fi
if [[ -f "$stage/grafana.env" ]]; then
  install -m 0600 -o root -g root "$stage/grafana.env" grafana.env
fi
echo 'Grafana credential files are ready. Existing files and Grafana accounts were preserved.'
