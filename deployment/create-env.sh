#!/usr/bin/env bash
set -euo pipefail
umask 077

if [[ $# != 5 ]]; then
  echo 'Usage: create-env.sh SECRET_DIR APP_HOST ADMIN_HOST API_HOST DB_PRIVATE_IP' >&2
  exit 2
fi

directory=$1
app=$2
admin=$3
api=$4
database=$5
for host in "$app" "$admin" "$api"; do
  if [[ ! "$host" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$ || ${#host} -gt 253 ]]; then
    echo 'Use lowercase fully qualified domain names.' >&2
    exit 2
  fi
done
if [[ "$app" == "$admin" || "$app" == "$api" || "$admin" == "$api" ]]; then
  echo 'Use three distinct hostnames.' >&2
  exit 2
fi
if [[ ! "$database" =~ ^(0|[1-9][0-9]{0,2})(\.(0|[1-9][0-9]{0,2})){3}$ ]]; then
  echo 'Use an IPv4 address from the database_private_ip Terraform output.' >&2
  exit 2
fi
IFS=. read -r -a octets <<< "$database"
for octet in "${octets[@]}"; do
  if (( octet > 255 )); then
    echo 'Use an IPv4 address from the database_private_ip Terraform output.' >&2
    exit 2
  fi
done

# Require a new directory. Deployment retries must reuse the original files.
mkdir -m 0700 -- "$directory"
app_env=$directory/app.env
db_credentials=$directory/database-dev.env
database_password=$(openssl rand -hex 32)
printf 'dev %s\n' "$database_password" > "$db_credentials"
{
  printf 'AUTH_CORS_ORIGIN=https://%s\n' "$app"
  printf 'ADMIN_CORS_ORIGIN=https://%s\n' "$admin"
  printf 'API_BASE_URL=https://%s\n' "$api"
  printf 'BACKEND_ENV_FILE=./deployment/user.env\n'
  printf 'EBS_MOUNT_PATH=/var/lib/domrov/payment-files\n'
  printf 'JWT_ACCESS_SECRET=%s\n' "$(openssl rand -hex 32)"
  printf 'JWT_REFRESH_SECRET=%s\n' "$(openssl rand -hex 32)"
  printf 'SERVICE_AUTH_TOKEN=%s\n' "$(openssl rand -hex 32)"
  printf 'DOMROV_RABBITMQ_PASSWORD=%s\n' "$(openssl rand -hex 32)"

  for service in auth academic payment evaluation execution; do
    printf 'DOMROV_%s_DATABASE_URL=postgresql://dev:%s@%s:5432/%s_db?sslmode=verify-full&sslrootcert=/run/domrov/database-ca.crt\n' \
      "$(printf '%s' "$service" | tr '[:lower:]' '[:upper:]')" "$database_password" "$database" "$service"
  done
} > "$app_env"
printf 'Created credentials in %s\n' "$directory"
