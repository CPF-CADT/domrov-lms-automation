#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
compose=(docker compose --env-file deployment/app.env -f docker-compose.yml -f docker-compose.production.yml)
unset COMPOSE_PROFILES
if [[ ! -s deployment/database-ca.crt ]]; then
  echo 'Copy the database server certificate to deployment/database-ca.crt first.' >&2
  exit 2
fi
"${compose[@]}" config --quiet
"${compose[@]}" build
"${compose[@]}" up -d --wait --wait-timeout 150 rabbitmq
"${compose[@]}" exec -T rabbitmq rabbitmqctl import_definitions /etc/rabbitmq/definitions.json
"${compose[@]}" up -d --wait --wait-timeout 240
frontend_root=${DOMROV_FRONTEND_DIR:-/srv/domrov/frontend}
if [[ -L "$frontend_root/.current" ]]; then
  api_url=$("${compose[@]}" config --format json |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["services"]["react-client"]["environment"]["API_BASE_URL"])')
  bash deployment/publish-frontends.sh "$api_url" "$frontend_root"
fi
if [[ $# != 0 ]]; then
  bash deployment/configure-public-http.sh "$@"
fi
