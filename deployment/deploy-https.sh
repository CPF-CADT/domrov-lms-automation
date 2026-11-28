#!/usr/bin/env bash
set -euo pipefail

options=(--verify-app)
grafana_disabled=false
cloudflare_proxied=false
origin_ca=false
dry_run_renewal=false
while [[ "${1:-}" == --* ]]; do
  case "$1" in
    --grafana-disabled) grafana_disabled=true; options+=("$1") ;;
    --dry-run-renewal) dry_run_renewal=true; options+=("$1") ;;
    --cloudflare-proxied) cloudflare_proxied=true ;;
    --cloudflare-origin-ca) origin_ca=true; cloudflare_proxied=true; options+=("$1") ;;
    *) echo "Unknown HTTPS option: $1" >&2; exit 2 ;;
  esac
  shift
done
if [[ $# -lt 5 || $# -gt 6 || "$EUID" != 0 ]]; then
  echo 'Usage: sudo bash deploy-https.sh [--grafana-disabled] [--dry-run-renewal] [--cloudflare-proxied|--cloudflare-origin-ca] APP_PUBLIC_IP APP_HOST ADMIN_HOST API_HOST GRAFANA_HOST [CERTBOT_EMAIL]' >&2
  exit 2
fi
if "$origin_ca" && "$dry_run_renewal"; then
  echo 'Certbot renewal does not apply to Cloudflare Origin CA.' >&2
  exit 2
fi

public_ip=$1
app=$2
admin=$3
api=$4
grafana=$5
frontend_root=${DOMROV_FRONTEND_DIR:-/srv/domrov/frontend}
export DOMROV_FRONTEND_DIR="$frontend_root"
cd "$(dirname "$0")/.."

python3 - "$public_ip" "$cloudflare_proxied" "$origin_ca" "$app" "$admin" "$api" "$grafana" <<'PY'
import ipaddress
import re
import socket
import sys

value, proxied, origin_ca, *hosts = sys.argv[1:]
try:
    address = ipaddress.IPv4Address(value)
except ValueError:
    sys.exit("Provide the app server's public IPv4 address.")
if not address.is_global or address.is_multicast:
    sys.exit("Provide the app server's public IPv4 address.")
hostname_pattern = r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]"
if len(set(hosts)) != 4 or any(len(host) > 253 or not re.fullmatch(hostname_pattern, host) for host in hosts):
    sys.exit("Provide four distinct lowercase fully qualified hostnames.")
for host in hosts:
    try:
        records = {record[4][0] for record in socket.getaddrinfo(host, 80, type=socket.SOCK_STREAM)}
    except socket.gaierror:
        sys.exit(f"DNS lookup failed for {host}.")
    if origin_ca == "true" and str(address) in records:
        sys.exit(f"DNS for {host} still exposes the origin IP. Keep the current certificate until Cloudflare proxying is active.")
    if proxied == "true" and all(ipaddress.ip_address(record).is_global for record in records):
        continue
    if records != {str(address)}:
        sys.exit(f"DNS for {host} returned {', '.join(sorted(records))}; expected only {address}.")
print("Validated public DNS for all four hostnames.")
PY
if "$cloudflare_proxied" && ! "$origin_ca" && ! openssl x509 -checkend 0 -noout -in "/etc/letsencrypt/live/$app/fullchain.pem"; then
  echo 'Obtain the origin certificate in DNS-only mode before using --cloudflare-proxied.' >&2
  exit 1
fi
if ! "$grafana_disabled" && [[ ! -s /etc/nginx/.htpasswd || ! -s deployment/grafana.env ]]; then
  echo 'Grafana credentials are missing. Prepare them interactively or pass --grafana-disabled.' >&2
  exit 1
fi

unset COMPOSE_PROFILES AUTH_CORS_ORIGIN ADMIN_CORS_ORIGIN API_BASE_URL GRAFANA_ROOT_URL
exec 8>/run/lock/domrov-github-release.lock
flock 8
umask 077
env_file=deployment/app.env
compose=(docker compose --env-file "$env_file" -f docker-compose.yml -f docker-compose.production.yml)
"${compose[@]}" config --quiet

staging=$(mktemp -d deployment/.https.XXXXXX)
replaced=false
published=false
previous_frontend=$(readlink "$frontend_root/.current" || printf none)
monitoring=(grafana loki tempo prometheus)
stop_monitoring=()
activate_services() {
  "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 120 user &&
    "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 120 gateway react-client
}
cleanup() {
  local status=$?
  local rollback_failed=false
  if (( status != 0 )); then
    if "$published" && ! bash deployment/publish-frontends.sh --restore "$previous_frontend" "$frontend_root"; then
      rollback_failed=true
    fi
    if "$replaced"; then
      if cp -p -- "$staging/previous" "$staging/restore" &&
        mv -f -- "$staging/restore" "$env_file" && activate_services; then
        echo 'Restored the previous application configuration.' >&2
      else
        rollback_failed=true
      fi
    fi
    if (( ${#stop_monitoring[@]} )) && ! "${compose[@]}" --profile production-monitoring stop "${stop_monitoring[@]}"; then
      rollback_failed=true
    fi
  fi
  if "$rollback_failed"; then
    echo "Application rollback could not be verified. Rollback files kept in $staging." >&2
    return
  fi
  rm -rf -- "$staging"
}
trap cleanup EXIT

cp -p -- "$env_file" "$staging/previous"
cp -p -- "$env_file" "$staging/app.env"
chmod 0600 "$staging/app.env"
python3 - "$staging/app.env" "$app" "$admin" "$api" "$grafana" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
origins = dict(zip(("AUTH_CORS_ORIGIN", "ADMIN_CORS_ORIGIN", "API_BASE_URL", "GRAFANA_ROOT_URL"), sys.argv[2:]))
with path.open(newline="") as source:
    lines = source.readlines()
index = {}
for number, line in enumerate(lines):
    key, _, _ = line.partition("=")
    if key in origins:
        if key in index:
            sys.exit(f"Duplicate {key} in app.env.")
        index[key] = number
if not (origins.keys() - {"GRAFANA_ROOT_URL"}) <= index.keys():
    sys.exit("Missing one or more application origin settings in app.env.")
for key, host in origins.items():
    value = f"https://{host}" + ("/" if key == "GRAFANA_ROOT_URL" else "")
    if key not in index:
        if lines and not lines[-1].endswith(("\r", "\n")):
            lines[-1] += "\n"
        lines.append(f"{key}={value}\n")
        continue
    number = index[key]
    line = lines[number]
    ending = line[len(line.rstrip("\r\n")):]
    lines[number] = f"{key}={value}{ending}"
with path.open("w", newline="") as target:
    target.writelines(lines)
PY

staged_compose=(docker compose --env-file "$staging/app.env" -f docker-compose.yml -f docker-compose.production.yml)
"${staged_compose[@]}" config --quiet

published=true
bash deployment/publish-frontends.sh "https://$api" "$frontend_root"

if ! cmp -s "$staging/app.env" "$env_file"; then
  replaced=true
  mv -f -- "$staging/app.env" "$env_file"
fi
activate_services
if ! "$grafana_disabled"; then
  for service in "${monitoring[@]}"; do
    if [[ -z "$("${compose[@]}" --profile production-monitoring ps -q "$service")" ]]; then
      stop_monitoring+=("$service")
    fi
  done
  "${compose[@]}" --profile production-monitoring up -d --wait --wait-timeout 120 grafana
  curl --noproxy '*' -fsS --retry 10 --retry-connrefused --max-time 5 \
    http://127.0.0.1:8005/api/health -o /dev/null
fi
bash deployment/configure-https.sh "${options[@]}" "${@:2}"
