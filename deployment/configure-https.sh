#!/usr/bin/env bash
set -euo pipefail

verify_app=false
grafana_disabled=false
dry_run_renewal=false
origin_ca=false
while [[ "${1:-}" == --* ]]; do
  case "$1" in
    --verify-app) verify_app=true ;;
    --grafana-disabled) grafana_disabled=true ;;
    --dry-run-renewal) dry_run_renewal=true ;;
    --cloudflare-origin-ca) origin_ca=true ;;
    *) break ;;
  esac
  shift
done
if [[ $# -lt 4 || $# -gt 5 || "$EUID" != 0 || "$1" == --* ]]; then
  echo 'Usage: sudo bash configure-https.sh [--verify-app] [--grafana-disabled] [--dry-run-renewal|--cloudflare-origin-ca] APP_HOST ADMIN_HOST API_HOST GRAFANA_HOST [CERTBOT_EMAIL]' >&2
  exit 2
fi

app=$1
admin=$2
api=$3
grafana=$4
email=${5:-}
hosts=("$app" "$admin" "$api" "$grafana")
for host in "${hosts[@]}"; do
  if [[ ! "$host" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$ || ${#host} -gt 253 ]]; then
    echo 'Use lowercase fully qualified domain names.' >&2
    exit 2
  fi
done
if [[ "$(printf '%s\n' "${hosts[@]}" | sort -u | wc -l | tr -d ' ')" != 4 || ( -n "$email" && "$email" != *@* ) ]]; then
  echo 'Use four distinct hostnames and an optional Certbot contact email.' >&2
  exit 2
fi

template="$(dirname "$0")/../infra/nginx/domrov-https.conf.template"
frontend=${DOMROV_FRONTEND_DIR:-/srv/domrov/frontend}
site=/etc/nginx/sites-available/domrov
enabled=/etc/nginx/sites-enabled/domrov
legacy_site=/etc/nginx/sites-available/domrov-https
legacy_enabled=/etc/nginx/sites-enabled/domrov-https
webroot=/var/www/domrov-acme
cert_file=/etc/letsencrypt/live/$app/fullchain.pem
key_file=/etc/letsencrypt/live/$app/privkey.pem
origin_trust=()
if "$origin_ca"; then
  if "$dry_run_renewal"; then
    echo 'Certbot renewal does not apply to Cloudflare Origin CA.' >&2
    exit 2
  fi
  cert_file=/etc/nginx/ssl/domrov.pem
  key_file=/etc/nginx/ssl/domrov.key
  ca_file=/etc/nginx/ssl/cloudflare-origin-ca.pem
  origin_trust=(--cacert "$ca_file")
fi
hook=/etc/letsencrypt/renewal-hooks/deploy/reload-domrov-nginx
marker="# Managed by Domrov configure-https.sh for ${hosts[*]}"
legacy_marker="# Managed by Domrov configure-https.sh for $app $admin $api"
backup_root=/var/backups/domrov-nginx

if [[ ! "$frontend" =~ ^/[a-zA-Z0-9._/-]+$ ]]; then
  echo 'DOMROV_FRONTEND_DIR must be an absolute Nginx path without spaces.' >&2
  exit 2
fi
test -r "$template"
for frontend_name in client admin; do
  if ! runuser -u www-data -- test -s "$frontend/$frontend_name/index.html"; then
    echo "Missing or inaccessible frontend build at $frontend/$frontend_name/index.html." >&2
    exit 1
  fi
done
if ! "$grafana_disabled"; then
  if [[ ! -f /etc/nginx/.htpasswd || -L /etc/nginx/.htpasswd ]] ||
    [[ "$(stat -c '%U:%G %a' /etc/nginx/.htpasswd)" != 'root:www-data 640' ]] ||
    ! runuser -u www-data -- test -s /etc/nginx/.htpasswd; then
    echo 'Create Grafana Basic Authentication credentials in /etc/nginx/.htpasswd with owner root:www-data and mode 0640, or use --grafana-disabled.' >&2
    exit 1
  fi
  curl --noproxy '*' --max-time 10 -fsS http://127.0.0.1:8005/api/health >/dev/null
fi

exec 9>/run/lock/domrov-https.lock
flock 9
staging=$(mktemp -d /etc/nginx/sites-available/.domrov-https.XXXXXX)
backup=
activated=false
hook_changed=false
legacy_removed=false
restore_configuration() {
  if "$hook_changed"; then
    if [[ -e "$staging/previous-hook" ]]; then
      cp -p -- "$staging/previous-hook" "$hook" || return 1
    else
      rm -f -- "$hook" || return 1
    fi
  fi
  if "$activated"; then
    if [[ -e "$staging/previous-site" ]]; then
      cp -p -- "$staging/previous-site" "$staging/restore" && mv -f -- "$staging/restore" "$site" || return 1
    else
      rm -f -- "$site" || return 1
    fi
    if [[ ! -L "$staging/previous-link" ]]; then
      rm -f -- "$enabled" || return 1
    fi
    if "$legacy_removed"; then
      cp -P -- "$staging/previous-legacy-link" "$legacy_enabled" || return 1
    fi
    nginx -t && systemctl reload nginx || return 1
  fi
}
cleanup() {
  local status=$?
  if (( status != 0 )) && ! restore_configuration; then
    echo "Could not verify Nginx rollback. Prior configuration files are in $staging." >&2
    return
  fi
  rm -rf -- "$staging"
}
trap cleanup EXIT

if [[ -e "$site" || -L "$site" ]]; then
  if [[ -L "$site" || ! -f "$site" ]] || ! grep -Fxq "$marker" "$site"; then
    echo "Existing Nginx configuration needs review at $site." >&2
    exit 1
  fi
  cp -p -- "$site" "$staging/previous-site"
fi
if [[ -e "$enabled" || -L "$enabled" ]]; then
  if [[ ! -L "$enabled" || "$(readlink -f "$enabled")" != "$site" ]]; then
    echo "Existing Nginx configuration needs review at $enabled." >&2
    exit 1
  fi
  cp -P -- "$enabled" "$staging/previous-link"
fi
if [[ -e "$legacy_enabled" || -L "$legacy_enabled" ]]; then
  if [[ ! -L "$legacy_enabled" || "$(readlink -f "$legacy_enabled")" != "$legacy_site" ]] ||
    ! grep -Fxq "$legacy_marker" "$legacy_site"; then
    echo "Existing Nginx configuration needs review at $legacy_enabled." >&2
    exit 1
  fi
  cp -P -- "$legacy_enabled" "$staging/previous-legacy-link"
  cp -p -- "$legacy_site" "$staging/previous-legacy-site"
fi
if [[ -e "$hook" || -L "$hook" ]]; then
  if [[ -L "$hook" || ! -f "$hook" ]]; then
    echo "Existing Certbot renewal hook needs review at $hook." >&2
    exit 1
  fi
  cp -p -- "$hook" "$staging/previous-hook"
fi

save_backup() {
  if [[ -n "$backup" ]]; then
    return
  fi
  local previous
  install -d -m 0700 "$backup_root"
  backup=$(mktemp -d "$backup_root/configuration.XXXXXX")
  for previous in "$staging"/previous-*; do
    if [[ -e "$previous" || -L "$previous" ]]; then
      cp -pP -- "$previous" "$backup/"
    fi
  done
  echo "Previous Nginx configuration backed up to $backup."
}

render_site() {
  local tls=$1
  cat <<NGINX
$marker
server {
    listen 80;
    server_name ${hosts[*]};

    location ^~ /.well-known/acme-challenge/ {
        root $webroot;
        try_files \$uri =404;
    }

NGINX
  if ! "$tls"; then
    printf '%s\n' '    location / { return 404; }' '}'
    return
  fi
  printf '%s\n' '    location / { return 301 https://$host$request_uri; }' '}'
  sed -e "s|@APP_HOST@|$app|g" -e "s|@ADMIN_HOST@|$admin|g" -e "s|@API_HOST@|$api|g" \
    -e "s|@GRAFANA_HOST@|$grafana|g" -e "s|@FRONTEND_DIR@|${frontend%/}|g" \
    -e "s|@CERT_FILE@|$cert_file|g" -e "s|@KEY_FILE@|$key_file|g" -e "s|@WEBROOT@|$webroot|g" \
    -e "/^@GRAFANA_CONFIG@$/r $staging/grafana" \
    -e '/^@GRAFANA_CONFIG@$/d' "$template"
}

if "$grafana_disabled"; then
  printf '%s\n' '    location / { return 503; }' > "$staging/grafana"
else
  cat > "$staging/grafana" <<'NGINX'
    auth_basic "Restricted Access";
    auth_basic_user_file /etc/nginx/.htpasswd;

    location / {
        proxy_pass http://127.0.0.1:8005;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        # Nginx consumes Basic Authentication. Grafana retains its own cookie login.
        proxy_set_header Authorization "";
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        proxy_buffering off;
    }
NGINX
fi

activate_site() {
  local tls=$1 host
  render_site "$tls" > "$staging/site"
  if cmp -s "$staging/site" "$site" && [[ -L "$enabled" && ! -L "$legacy_enabled" ]]; then
    return
  fi
  save_backup
  chmod 0644 "$staging/site"
  mv -f -- "$staging/site" "$site"
  activated=true
  if [[ ! -L "$enabled" ]]; then
    ln -s "$site" "$enabled"
  fi
  if [[ -L "$legacy_enabled" ]]; then
    rm -- "$legacy_enabled"
    legacy_removed=true
  fi
  if ! nginx -t > "$staging/nginx-test" 2>&1; then
    cat "$staging/nginx-test" >&2
    return 1
  fi
  for host in "${hosts[@]}"; do
    if grep -F "conflicting server name \"$host\"" "$staging/nginx-test" >&2; then
      return 1
    fi
  done
  if "$tls"; then
    nginx -T > "$staging/nginx-active" 2>/dev/null
    if [[ "$(grep -Ec '^[[:space:]]*map[[:space:]]+\$http_upgrade[[:space:]]+\$connection_upgrade([[:space:]]|$)' "$staging/nginx-active" || true)" != 1 ]]; then
      echo 'Expected exactly one active Nginx WebSocket upgrade map.' >&2
      return 1
    fi
  fi
  systemctl reload nginx
}

verify_certificate() {
  local minimum_remaining_seconds=$1 host names
  [[ -s "$cert_file" && -s "$key_file" ]] || return 1
  openssl x509 -in "$cert_file" -checkend "$minimum_remaining_seconds" -noout >/dev/null || return 1
  names=$(openssl x509 -in "$cert_file" -noout -ext subjectAltName) || return 1
  for host in "${hosts[@]}"; do
    if ! printf '%s\n' "$names" | tr ',' '\n' | awk '{$1=$1; print}' | grep -Fx "DNS:$host" >/dev/null; then
      return 1
    fi
  done
}

install -d -m 0755 "$webroot"
check_cloudflare_edge() {
  local phase=$1 host path status expected
  for host in "${hosts[@]}"; do
    path=/
    expected=200
    if [[ "$host" == "$api" ]]; then
      path=/health
    elif [[ "$host" == "$grafana" ]]; then
      expected=401
      if "$grafana_disabled"; then expected=503; fi
    fi
    status=$(curl --noproxy '*' --max-time 10 -sS -D "$staging/cloudflare-headers" \
      -o /dev/null -w '%{http_code}' "https://$host$path") || return 1
    if ! grep -qi '^cf-ray:' "$staging/cloudflare-headers"; then
      echo "$host is not verified as proxied by Cloudflare. Keeping the current Nginx certificate." >&2
      return 1
    fi
    if [[ "$phase" == after && "$status" != "$expected" ]]; then
      echo "$host returned HTTP $status through Cloudflare. Expected $expected." >&2
      return 1
    fi
  done
}
if "$origin_ca"; then
  bash "$(dirname "$0")/install-origin-certificate.sh" --check "$cert_file" "$key_file" "$ca_file" "${hosts[@]}"
  check_cloudflare_edge before
  activate_site true
else
  renewed_active_certificate=false
  if ! verify_certificate 604800; then
    if verify_certificate 0; then
      activate_site true
      renewed_active_certificate=true
    else
      activate_site false
    fi
    contact=(--register-unsafely-without-email)
    if [[ -n "$email" ]]; then
      contact=(--email "$email")
    fi
    certbot certonly --webroot --webroot-path "$webroot" --non-interactive --agree-tos \
      --expand --keep-until-expiring "${contact[@]}" --cert-name "$app" \
      -d "$app" -d "$admin" -d "$api" -d "$grafana"
  fi
  if ! verify_certificate 86400; then
    echo "Expected a certificate valid for at least one day for all four hosts at $cert_file." >&2
    exit 1
  fi
  openssl x509 -in "$cert_file" -noout -enddate -ext subjectAltName
  activate_site true
  if "$renewed_active_certificate"; then
    nginx -t
    systemctl reload nginx
  fi
fi

if "$verify_app"; then
  https() {
    local host=$1 path=$2
    shift 2
    curl --noproxy '*' --resolve "$host:443:127.0.0.1" --max-time 10 -sS "${origin_trust[@]}" "$@" "https://$host$path"
  }
  https "$api" /health -f --retry 5 --retry-connrefused --retry-all-errors --retry-max-time 15 -o /dev/null
  for host in "${hosts[@]}"; do
    redirect=$(curl --noproxy '*' --resolve "$host:80:127.0.0.1" --max-time 10 -fsS \
      -o /dev/null -w '%{http_code} %{redirect_url}' "http://$host/__domrov_verify?redirect=1")
    test "$redirect" = "301 https://$host/__domrov_verify?redirect=1"
  done
  for host in "$app" "$admin"; do
    https "$host" / -f -o "$staging/frontend-root"
    https "$host" /__domrov_verify/nested -f -o "$staging/frontend-nested"
    cmp -s "$staging/frontend-root" "$staging/frontend-nested"
  done
  https "$app" /runtime-config.js -f | grep -F "https://$api" >/dev/null
  https "$api" /api/academic/health/ready -f | python3 -c 'import json,sys; sys.exit(json.load(sys.stdin).get("database") != "connected")'
  for host in "$app" "$admin"; do
    header=$(https "$api" /auth/login -f -X OPTIONS -H "Origin: https://$host" -H 'Access-Control-Request-Method: POST' -D - -o /dev/null)
    tr -d '\r' <<< "$header" | grep -Fix "Access-Control-Allow-Origin: https://$host" >/dev/null
  done
  if "$grafana_disabled"; then
    test "$(https "$grafana" / -o /dev/null -w '%{http_code}')" = 503
  else
    header=$(https "$grafana" / -D - -o /dev/null)
    tr -d '\r' <<< "$header" | grep -Ei '^HTTP/[[:digit:].]+ 401([[:space:]]|$)' >/dev/null
    tr -d '\r' <<< "$header" | grep -Fix 'WWW-Authenticate: Basic realm="Restricted Access"' >/dev/null
  fi
  echo 'Verified TLS, HTTP redirects, frontend SPA routes, API readiness, CORS and the Grafana access gate.'
fi

if "$origin_ca"; then
  check_cloudflare_edge after
  echo 'Verified public HTTPS through Cloudflare after the origin certificate switch.'
  exit 0
fi

cat > "$staging/hook" <<'HOOK'
#!/bin/sh
set -e
nginx -t
systemctl reload nginx
HOOK
if ! cmp -s "$staging/hook" "$hook" || [[ ! -x "$hook" ]]; then
  save_backup
  install -d -m 0755 "$(dirname "$hook")"
  hook_changed=true
  install -m 0755 "$staging/hook" "$hook"
fi
systemctl enable --now certbot.timer
if "$dry_run_renewal"; then
  certbot renew --cert-name "$app" --dry-run
fi
