#!/usr/bin/env bash
set -euo pipefail

if [[ "$EUID" != 0 || $# != 2 ]]; then
  echo 'Usage: sudo bash install-github-actions-ssh.sh FRIEND_PUBLIC_KEY_FILE CI_PUBLIC_KEY_FILE' >&2
  exit 2
fi
for key_file in "$@"; do
  ssh-keygen -lf "$key_file" -E sha256 >/dev/null
done

user=ubuntu
home=/home/ubuntu
ssh_dir=$home/.ssh
keys=$ssh_dir/authorized_keys
handler=/usr/local/libexec/domrov-actions-ssh
source_handler="$(dirname "$0")/github-actions-ssh.sh"

if [[ "$(getent passwd "$user" | cut -d: -f6)" != "$home" ]] ||
  [[ ! -d "$ssh_dir" || -L "$ssh_dir" || ! -f "$keys" || -L "$keys" || -L "$handler" ]] ||
  [[ "$(stat -c '%U' "$ssh_dir")" != "$user" || "$(stat -c '%U' "$keys")" != "$user" ]]; then
  echo 'Unexpected ubuntu SSH paths or ownership. Existing files were preserved.' >&2
  exit 1
fi
bash -n "$source_handler"
sshd -t
umask 077
exec 9>/run/lock/domrov-ssh-access.lock
flock 9
stage=$(mktemp -d "$ssh_dir/.domrov-keys.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT

python3 - "$keys" "$stage/authorized_keys" "$handler" "$@" <<'PY'
from pathlib import Path
import re
import sys

current, output, handler, friend_path, ci_path = sys.argv[1:]

def ed25519(path):
    lines = Path(path).read_bytes().strip().splitlines()
    fields = lines[0].split() if len(lines) == 1 else []
    if len(fields) < 2 or fields[0] != b"ssh-ed25519" or not re.fullmatch(rb"[A-Za-z0-9+/=]+", fields[1]):
        sys.exit("Expected one OpenSSH Ed25519 public key per input file.")
    return fields[1]

friend = ed25519(friend_path)
ci = ed25519(ci_path)
if friend == ci:
    sys.exit("Personal and CI public keys must differ.")

data = Path(current).read_bytes()
pattern = re.compile(rb'^\s*(?:((?:"(?:\\.|[^"\\])*"|[^"\s])+)[ \t]+)?ssh-ed25519[ \t]+(\S+)')
restrict = b'restrict,command="' + handler.encode() + b'"'
wanted = [(friend, None, b"domrov-friend-personal"), (ci, restrict, b"domrov-github-actions")]
existing = {}
for line in data.splitlines():
    if not line.lstrip().startswith(b"#"):
        match = pattern.match(line)
        if match:
            existing.setdefault(match[2], []).append(match[1])

for blob, options, label in wanted:
    entries = existing.get(blob, [])
    if entries:
        if entries != [options]:
            sys.exit(f"Existing {label.decode()} key is duplicated or has different options. Review the file before retrying.")
        continue
    if data and not data.endswith(b"\n"):
        data += b"\n"
    prefix = options + b" " if options else b""
    data += prefix + b"ssh-ed25519 " + blob + b" " + label + b"\n"
Path(output).write_bytes(data)
PY

if cmp -s "$keys" "$stage/authorized_keys" && cmp -s "$handler" "$source_handler" &&
  [[ "$(stat -c '%U:%G %a' "$ssh_dir" "$keys" "$handler")" == $'ubuntu:ubuntu 700\nubuntu:ubuntu 600\nroot:root 755' ]]; then
  echo 'All SSH keys and the restricted CI handler are already configured.'
  exit 0
fi

backup=$(mktemp -d /var/backups/domrov-ssh.XXXXXXXX)
cp -p -- "$keys" "$backup/authorized_keys"
tar -C /etc/ssh -czf "$backup/sshd-config.tar.gz" sshd_config sshd_config.d
if [[ -f "$handler" ]]; then
  cp -p -- "$handler" "$backup/previous-ci-handler"
fi
printf 'Protected SSH backup: %s\n' "$backup"

install -d -o root -g root -m 0755 /usr/local/libexec
install -o root -g root -m 0755 "$source_handler" "$handler"
chown ubuntu:ubuntu "$ssh_dir"
chmod 0700 "$ssh_dir"
chown ubuntu:ubuntu "$stage/authorized_keys"
chmod 0600 "$stage/authorized_keys"
mv -f -- "$stage/authorized_keys" "$keys"
echo 'Preserved existing SSH keys and installed separate personal and restricted CI access.'
