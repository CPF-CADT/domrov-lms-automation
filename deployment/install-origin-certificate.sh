#!/usr/bin/env bash
set -euo pipefail

check_only=false
if [[ "${1:-}" == --check ]]; then
  check_only=true
  shift
fi
if [[ $# -lt 4 || ( "$EUID" != 0 && "$check_only" == false ) ]]; then
  echo 'Usage: install-origin-certificate.sh [--check] CERT KEY CLOUDFLARE_CA APP_HOST [OTHER_HOSTS...]' >&2
  exit 2
fi
cert=$1
key=$2
ca=$3
apex=$4
for file in "$cert" "$key" "$ca"; do
  if [[ ! -f "$file" || -L "$file" || ! -s "$file" ]]; then
    echo "Expected a regular, nonempty certificate input at $file." >&2
    exit 1
  fi
done

cert_key=$(openssl x509 -in "$cert" -pubkey -noout | openssl pkey -pubin -outform DER | openssl dgst -sha256)
private_key=$(openssl pkey -in "$key" -passin pass: -pubout -outform DER | openssl dgst -sha256)
if [[ "$cert_key" != "$private_key" ]]; then
  echo 'Certificate and private key do not match.' >&2
  exit 1
fi
sans=$(openssl x509 -in "$cert" -noout -ext subjectAltName)
if ! printf '%s\n' "$sans" | tr ',' '\n' | awk '{$1=$1; print}' | grep -Fx "DNS:*.$apex" >/dev/null; then
  echo "Certificate is missing the *.$apex wildcard." >&2
  exit 1
fi
for host in "${@:4}"; do
  openssl verify -purpose sslserver -CAfile "$ca" -verify_hostname "$host" "$cert" >/dev/null
done
openssl x509 -in "$cert" -noout -checkend 0 -dates -ext subjectAltName
if "$check_only"; then
  exit 0
fi

umask 077
target=/etc/nginx/ssl
if [[ -L "$target" || ( -e "$target" && ! -d "$target" ) ]]; then
  echo "Existing SSL directory needs review at $target." >&2
  exit 1
fi
if [[ ! -d "$target" ]]; then
  install -d -m 0755 -o root -g root "$target"
fi
exec 9>/run/lock/domrov-origin-install.lock
flock 9
staging=$(mktemp -d "$target/.domrov-origin.XXXXXX")
trap 'rm -rf -- "$staging"' EXIT
install -m 0644 -o root -g root "$cert" "$staging/domrov.pem"
install -m 0600 -o root -g root "$key" "$staging/domrov.key"
install -m 0644 -o root -g root "$ca" "$staging/cloudflare-origin-ca.pem"
files=(domrov.pem domrov.key cloudflare-origin-ca.pem)
for name in "${files[@]}"; do
  if [[ -e "$target/$name" || -L "$target/$name" ]]; then
    if [[ ! -f "$target/$name" || -L "$target/$name" ]] || ! cmp -s "$staging/$name" "$target/$name"; then
      echo "Existing SSL file needs review at $target/$name. No installed files were changed." >&2
      exit 1
    fi
  fi
done
for name in "${files[@]}"; do
  if [[ ! -e "$target/$name" ]]; then
    mv -- "$staging/$name" "$target/$name"
  else
    chown root:root "$target/$name"
    chmod --reference="$staging/$name" "$target/$name"
  fi
done
stat -c '%U:%G %a %n' "$target/domrov.pem" "$target/domrov.key" "$target/cloudflare-origin-ca.pem"
