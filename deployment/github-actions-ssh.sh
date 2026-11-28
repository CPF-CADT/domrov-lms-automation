#!/usr/bin/env bash
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

command=${SSH_ORIGINAL_COMMAND:-}
if [[ "$command" == domrov-preflight ]]; then
  test -s /opt/domrov/deployment/app.env
  test -s /opt/domrov/deployment/database-ca.crt
  /usr/bin/curl --noproxy '*' -fsS --max-time 8 http://127.0.0.1:8088/health
  printf '\n'
elif [[ "$command" =~ ^domrov-deploy\ ([a-f0-9]{40})$ ]]; then
  if [[ ! -x /usr/local/sbin/domrov-deploy-release ]]; then
    echo 'Automated releases are disabled on this server.' >&2
    exit 1
  fi
  /usr/bin/sudo -n /usr/local/sbin/domrov-deploy-release <<< "${BASH_REMATCH[1]}"
else
  echo 'Unsupported Domrov deployment command.' >&2
  exit 1
fi
