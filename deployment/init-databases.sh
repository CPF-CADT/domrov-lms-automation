#!/usr/bin/env bash
set -euo pipefail

provision=true
password=
case "$#:${1:-}" in
  0:)
    if ! read -r username password extra || [[ "$username" != dev || ! "$password" =~ ^[0-9a-f]{64}$ || -n "$extra" ]] || read -r extra || [[ -n "$extra" ]]; then
      echo 'Expected one dev credential from create-env.sh (database-dev.env).' >&2
      exit 2
    fi
    ;;
  1:--existing)
    provision=false
    ;;
  *)
    echo 'Usage: init-databases.sh < database-dev.env | init-databases.sh --existing' >&2
    exit 2
    ;;
esac

services=(auth academic payment evaluation execution)
# Give psql no controlling terminal so \password reads the piped credentials.
{
  cat <<'SQL'
-- Serialize initializations on this cluster. CREATE DATABASE must run outside a transaction.
SELECT pg_advisory_lock(1146047826, 1);
SELECT set_config('domrov.provision', :'provision', false);

DO $preflight$
DECLARE
  service text;
  owner_role text;
  database_name text;
  current_owner text;
BEGIN
  IF current_setting('server_version_num')::int < 160000 THEN
    RAISE EXCEPTION 'Domrov requires PostgreSQL 16 or later';
  END IF;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'dev'
    AND (NOT rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Unexpected attributes on the existing dev role';
  END IF;
  IF NOT current_setting('domrov.provision')::boolean
    AND NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dev') THEN
    RAISE EXCEPTION 'Expected an existing dev login';
  END IF;

  FOREACH service IN ARRAY ARRAY['auth', 'academic', 'payment', 'evaluation', 'execution'] LOOP
    owner_role := 'domrov_' || service;
    database_name := service || '_db';
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = owner_role
      AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
      RAISE EXCEPTION 'Unexpected privileges on role %', owner_role;
    END IF;

    SELECT pg_get_userbyid(datdba) INTO current_owner FROM pg_database WHERE datname = database_name;
    IF current_owner IS DISTINCT FROM owner_role
      AND (current_owner IS NOT NULL OR NOT current_setting('domrov.provision')::boolean) THEN
      RAISE EXCEPTION 'Expected database % owned by %', database_name, owner_role;
    END IF;
  END LOOP;
END
$preflight$;

SELECT NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dev') AS create_dev \gset
\if :create_dev
BEGIN;
SET LOCAL password_encryption = 'scram-sha-256';
CREATE ROLE dev LOGIN;
\password dev
SQL
  printf '%s\n%s\n' "$password" "$password"
  cat <<'SQL'
COMMIT;
\endif
SQL

  for service in "${services[@]}"; do
    role=domrov_$service
    database=${service}_db
    cat <<SQL
SELECT 'CREATE ROLE $role NOLOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$role') \gexec

SELECT 'CREATE DATABASE $database OWNER $role' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$database') \gexec

GRANT CONNECT ON DATABASE $database TO dev;
GRANT $role TO dev WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
\\if :provision
REVOKE CONNECT ON DATABASE $database FROM PUBLIC;
\\endif
SQL
  done

  cat <<'SQL'
\connect auth_db
BEGIN;
SELECT pg_advisory_xact_lock(1146047826, 1);
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
COMMIT;
\connect academic_db
BEGIN;
SELECT pg_advisory_xact_lock(1146047826, 1);
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
COMMIT;
\connect payment_db
BEGIN;
SELECT pg_advisory_xact_lock(1146047826, 1);
CREATE EXTENSION IF NOT EXISTS pgcrypto;
COMMIT;
SQL
} | sudo -u postgres setsid -w psql -X -qAt -v ON_ERROR_STOP=1 -v provision="$provision" -d postgres
