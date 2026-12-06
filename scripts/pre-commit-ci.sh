#!/usr/bin/env bash
# Run the same checks as GitHub Actions CI, only for the parts you changed.
#
#   bash scripts/pre-commit-ci.sh         # staged files (what the hook does)
#   bash scripts/pre-commit-ci.sh --all   # every service
#
# DOMROV_INTEGRATION=1 also runs the User RabbitMQ tests (needs Docker).
# Keep this in step with .github/workflows/*-ci.yml.
set -uo pipefail

cd "$(git rev-parse --show-toplevel)" || exit 1

all=0
case "${1-}" in
  --all) all=1 ;;
  '') ;;
  *) echo 'Usage: scripts/pre-commit-ci.sh [--all]' >&2; exit 2 ;;
esac

files=$(git diff --cached --name-only --no-renames) || exit 1
unstaged=$( { git diff --name-only; git ls-files --others --exclude-standard; } )

# Hooks inherit GIT_INDEX_FILE and friends; do not leak them into tests.
unset $(git rev-parse --local-env-vars)
export CI=true

changed() {
  (( all )) && return 0
  grep -qE "^($1|\.github/rebuild-all\.txt)" <<<"$files"
}

shared='contracts/|infra/rabbitmq/|\.github/workflows/_image-ci\.yml'
passed=''
failed=''

run_check() {
  local name=$1
  shift
  printf '\n==> %s\n' "$name"
  if "$@"; then
    passed="$passed $name"
  else
    failed="$failed $name"
  fi
}

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "Missing tool: $1" >&2; return 1; }
}

# Run npm ci only when dependencies are missing or the lockfile changed.
install_deps() {
  local dir=$1 marker=$1/node_modules/.package-lock.json
  if [[ ! -f $marker || $dir/package-lock.json -nt $marker || $dir/package.json -nt $marker ]]; then
    (cd "$dir" && npm ci)
  fi
}

backend_check() {
  local dir=apps/backend/$1
  need npm && install_deps "$dir" &&
    (cd "$dir" && npx jest --runInBand --coverage && npm run build)
}

frontend_check() {
  local dir=apps/$1
  need npm && install_deps "$dir" &&
    (cd "$dir" && VITE_API_URL="${VITE_API_URL:-https://api.domrov.me}" npm run build)
}

go_check() (
  need go || exit 1
  cd apps/backend/code-execution-go || exit 1
  out=$(mktemp -d) || exit 1
  trap 'rm -rf -- "$out"' EXIT
  race=-race
  if [[ $(go env CGO_ENABLED) != 1 ]] || ! command -v "$(go env CC)" >/dev/null 2>&1; then
    echo 'Warning: no C compiler, running tests without -race (CI uses -race).'
    race=''
  fi
  go test $race ./... && go vet ./... && go build -o "$out/server" ./cmd/server
)

rabbitmq_check() (
  need docker && need npm && install_deps apps/backend/user || exit 1
  compose() {
    docker compose -p domrov-precommit -f integration-testing/compose.integration.yml "$@"
  }
  trap 'compose down --volumes --remove-orphans' EXIT
  compose up -d --wait || exit 1
  compose exec -T rabbitmq rabbitmqctl await_startup --timeout 60 || exit 1
  compose exec -T rabbitmq rabbitmqctl import_definitions /etc/rabbitmq/definitions.json || exit 1
  ready=0
  for _ in {1..20}; do
    if compose exec -T rabbitmq rabbitmqctl list_policies | grep -q evaluation-dead-letter; then
      ready=1
      break
    fi
    sleep 1
  done
  (( ready )) || { echo 'RabbitMQ definitions did not finish importing' >&2; exit 1; }
  cd apps/backend/user && npm run test:all
)

if command -v node >/dev/null 2>&1 && [[ $(node -v) != v22.* ]]; then
  echo "Warning: CI uses Node 22, you have $(node -v)."
fi

for service in user academic payment evaluation; do
  paths="apps/backend/$service/|$shared|\.github/workflows/($service-ci|_node-service-tests)\.yml"
  [[ $service == user ]] && paths="$paths|integration-testing/"
  if changed "$paths"; then
    run_check "$service" backend_check "$service"
    if [[ $service == user ]]; then
      if [[ ${DOMROV_INTEGRATION-} == 1 ]]; then
        run_check user-rabbitmq rabbitmq_check
      else
        echo 'Skipped User RabbitMQ tests (set DOMROV_INTEGRATION=1 to run them).'
      fi
    fi
  fi
done

if changed "apps/backend/code-execution-go/|$shared|\.github/workflows/(code-execution-c[id]|_go-service-tests)\.yml"; then
  run_check code-execution go_check
fi

for app in admin react-client; do
  if changed "apps/$app/|\.github/workflows/$app-ci\.yml"; then
    run_check "$app" frontend_check "$app"
  fi
done

if [[ -z $passed$failed ]]; then
  echo 'pre-commit: no CI-checked files changed, nothing to run.'
  exit 0
fi

if (( ! all )) && [[ -n $unstaged ]]; then
  printf '\nWarning: checks used your working folder, which has changes that are not staged:\n'
  sed 's/^/  /' <<<"$unstaged"
fi

printf '\nPassed:%s\n' "${passed:- none}"
if [[ -n $failed ]]; then
  printf 'FAILED:%s\n' "$failed" >&2
  echo 'Commit blocked. Fix the errors above (emergency skip: git commit --no-verify).' >&2
  exit 1
fi
