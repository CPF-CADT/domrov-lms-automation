#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || $1 != *..* || $1 == *...* ]]; then
  echo 'Usage: scripts/check-no-coauthor.sh <base>..<head>' >&2
  exit 2
fi

base=${1%%..*}
head=${1#*..}
base_sha=$(git rev-parse --verify --end-of-options "${base}^{commit}")
head_sha=$(git rev-parse --verify --end-of-options "${head}^{commit}")
commits=$(git rev-list --reverse "$base_sha..$head_sha")
failed=0

has_attribution() {
  printf '%s\n' "$1" | grep -Ei \
    '^[[:space:]]*co-authored-by:|generated (with|by).*(claude|codex|chatgpt|copilot)' >/dev/null
}

for commit in $commits; do
  message=$(git show -s --format=%B "$commit")
  identity=$(git show -s --format='%an%n%ae%n%cn%n%ce' "$commit")
  if has_attribution "$message"; then
    printf 'Commit %s contains a co-author trailer or generated attribution.\n' "$commit" >&2
    failed=1
  fi
  # The ordinary GitHub <noreply@github.com> web committer does not match.
  if printf '%s\n' "$identity" | grep -Ei 'claude|codex|anthropic|openai|chatgpt|copilot' >/dev/null; then
    printf 'Commit %s has a prohibited author or committer identity.\n' "$commit" >&2
    failed=1
  fi
done

for field in PR_TITLE PR_BODY; do
  if has_attribution "${!field-}"; then
    printf '%s contains a co-author trailer or generated attribution. Edit the PR text to remove it.\n' "$field" >&2
    failed=1
  fi
done

if (( failed )); then
  cat >&2 <<'EOF'
Remove all co-author and generated-attribution lines from affected commit messages.
For the latest commit, use git commit --amend; for earlier commits, use git rebase -i <base>.
If an identity is wrong, verify git config user.name and git config user.email,
then recreate the affected commit as that configured user (git commit --amend --reset-author).
Rerun this script before pushing. Never add attribution to commits or PRs.
EOF
  exit 1
fi

echo 'Commit and PR attribution policy passed.'
