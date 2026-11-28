#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || "$EUID" != 0 || ! "$1" =~ ^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$ ]]; then
  echo 'Usage: sudo bash configure-public-http.sh APP_PUBLIC_IPV4' >&2
  exit 2
fi
public_ip=$1
IFS=. read -r -a octets <<< "$public_ip"
for octet in "${octets[@]}"; do
  (( octet <= 255 )) || { echo 'Invalid IPv4 address.' >&2; exit 2; }
done

available=/etc/nginx/sites-available
enabled=/etc/nginx/sites-enabled
preview=$available/domrov-preview
public=$available/domrov-public-http
staging=$(mktemp -d)
added=()
complete=0
reloaded=0
cleanup() {
  if (( ! complete && ${#added[@]} > 0 )); then
    rm -f -- "${added[@]}"
    if (( reloaded )); then
      nginx -t && systemctl reload nginx
    fi
  fi
  rm -rf -- "$staging"
}
trap cleanup EXIT
exec 9>/run/lock/domrov-public-http.lock
flock 9

for endpoint in domrov.example:5173 api.domrov.example:8088 admin.domrov.example:5174; do
  cat <<NGINX
server {
    listen 127.0.0.1:8180;
    server_name ${endpoint%:*};
    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:${endpoint##*:};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
NGINX
done > "$staging/domrov-preview"

cat > "$staging/domrov-public-http" <<NGINX
server {
    listen 80;
    server_name $public_ip;

    location / {
        proxy_pass http://127.0.0.1:8180;
        proxy_http_version 1.1;
        proxy_set_header Host domrov.example;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
NGINX

# Preserve the existing preview and refuse to overwrite a different public site file.
if [[ -e "$public" || -L "$public" ]]; then
  cmp -s "$staging/domrov-public-http" "$public" || { echo "Existing configuration differs at $public." >&2; exit 1; }
else
  install -m 0644 "$staging/domrov-public-http" "$public"
  added+=("$public")
fi
if [[ ! -e "$preview" && ! -L "$preview" ]]; then
  install -m 0644 "$staging/domrov-preview" "$preview"
  added+=("$preview")
fi

for site in domrov-preview domrov-public-http; do
  if [[ -e "$enabled/$site" || -L "$enabled/$site" ]]; then
    [[ -L "$enabled/$site" && "$(readlink -f "$enabled/$site")" == "$available/$site" ]] || {
      echo "Unexpected site at $enabled/$site." >&2
      exit 1
    }
  fi
done
for site in domrov-preview domrov-public-http; do
  if [[ ! -L "$enabled/$site" ]]; then
    ln -s "$available/$site" "$enabled/$site"
    added+=("$enabled/$site")
  fi
done

if ! nginx -t > "$staging/nginx-test" 2>&1; then
  cat "$staging/nginx-test" >&2
  exit 1
fi
cat "$staging/nginx-test"
if grep -Fq "conflicting server name \"$public_ip\"" "$staging/nginx-test"; then
  exit 1
fi

systemctl reload nginx
reloaded=1
for attempt in 1 2 3; do
  if curl -fsS --max-time 5 -H 'Host: domrov.example' http://127.0.0.1:8180/ -o "$staging/preview.html" &&
    curl -fsS --max-time 5 -H "Host: $public_ip" http://127.0.0.1/ -o "$staging/public.html" &&
    cmp -s "$staging/preview.html" "$staging/public.html"; then
    complete=1
    break
  fi
  sleep 1
done
if (( ! complete )); then
  echo 'The public IP site did not return the Domrov preview.' >&2
  exit 1
fi
