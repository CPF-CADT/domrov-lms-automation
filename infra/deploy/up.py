#!/usr/bin/env python3
"""Provision AWS and apply both DOMROV playbooks."""

import ipaddress
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys


INFRA = Path(__file__).resolve().parents[1]
ANSIBLE = INFRA / "ansible"

TERRAFORM = ["terraform", f"-chdir={INFRA / 'terraform'}"]
SSH_KEY = Path.home() / ".ssh/rag.pem"
VAULT = ANSIBLE / "vault.yml"
CLIENT_BUILD = INFRA.parent / "apps/react-client/dist"
ADMIN_BUILD = INFRA.parent / "apps/admin/dist"
FRONTEND_API_URL = "https://api.domrov.me"
BUILD_FRONTENDS = True
VAULT_ID = "prompt"
FRESH = True
CONFIGURE_ONLY = False


def main():
    if len(sys.argv) != 1:
        raise SystemExit("Run up.py without arguments. Edit the settings at the top of the file.")
    executables = ["terraform", "ansible-playbook", "ansible-vault", "ansible-galaxy"]
    if BUILD_FRONTENDS:
        executables.extend(("node", "npm"))
    for executable in executables:
        if not shutil.which(executable):
            raise SystemExit(f"Install {executable} before running deployment.")
    if not SSH_KEY.is_file():
        raise SystemExit(f"Missing SSH private key at {SSH_KEY}.")
    if not VAULT.is_file():
        raise SystemExit(f"Missing encrypted Ansible Vault file at {VAULT}.")
    with VAULT.open("rb") as source:
        if not source.readline().startswith(b"$ANSIBLE_VAULT;"):
            raise SystemExit("Encrypt the deployment variables with ansible-vault.")
    subprocess.run([
        "ansible-galaxy", "collection", "install", "-r", str(ANSIBLE / "requirements.yml"),
    ], check=True)
    for app, build in (
        ("react-client", CLIENT_BUILD),
        ("admin", ADMIN_BUILD),
    ):
        if BUILD_FRONTENDS:
            print(f"Building {app}", flush=True)
            source = INFRA.parent / "apps" / app
            subprocess.run(["npm", "ci"], cwd=source, check=True)
            subprocess.run(
                ["npm", "run", "build"], cwd=source, check=True,
                env={**os.environ, "VITE_API_URL": FRONTEND_API_URL},
            )
        if not (build / "index.html").is_file():
            raise SystemExit(f"Missing frontend index.html in {build}")

    extra = {
        "client_build": str(CLIENT_BUILD.resolve()),
        "admin_build": str(ADMIN_BUILD.resolve()),
        "allow_new_ssh_host_keys": FRESH,
        "domrov_ssh_key_file": str(SSH_KEY.resolve()),
        "refresh_image_tags": os.environ.get("DOMROV_REFRESH_IMAGE_TAGS") == "1",
    }
    if not CONFIGURE_ONLY:
        subprocess.run([*TERRAFORM, "init", "-input=false"], check=True)
        state = subprocess.run([*TERRAFORM, "state", "list"], capture_output=True, text=True)
        if state.returncode and not (FRESH and "No state file was found" in state.stderr):
            raise SystemExit(state.stderr.strip() or "Could not read the existing Terraform state.")
        required = {"aws_instance.app", "aws_instance.database", "aws_eip.app"}
        if not FRESH and not required <= set(state.stdout.splitlines()):
            raise SystemExit("Load the existing two-server Terraform state, or set FRESH = True for a new stack.")
        subprocess.run([*TERRAFORM, "apply"], check=True)

    for name in ("app_public_ip", "app_private_ip", "database_private_ip"):
        output = subprocess.check_output([*TERRAFORM, "output", "-json", name], text=True)
        extra[name] = str(ipaddress.IPv4Address(json.loads(output)))
    subprocess.run([
        "ansible-playbook", "-i", str(ANSIBLE / "inventory.yml"),
        "--vault-id", VAULT_ID, "-e", f"@{VAULT.resolve()}",
        "-e", json.dumps(extra), str(ANSIBLE / "site.yml"),
    ], check=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
