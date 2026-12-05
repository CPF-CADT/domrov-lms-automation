#!/usr/bin/env python3
"""Stop the DOMROV production containers on VPS 1."""

import ipaddress
import json
import subprocess
import sys

from up import SSH_KEY, TERRAFORM


SSH_USER = "ubuntu"
DEPLOY_ROOT = "/srv/domrov"
PROJECT = "domrov-prod"


def main():
    if len(sys.argv) != 1:
        raise SystemExit("Run down.py without arguments.")
    if not SSH_KEY.is_file():
        raise SystemExit(f"Missing SSH private key at {SSH_KEY}.")
    output = subprocess.check_output(
        [*TERRAFORM, "output", "-json", "app_public_ip"], text=True,
    )
    app_ip = ipaddress.IPv4Address(json.loads(output))
    subprocess.run([
        "ssh", "-i", str(SSH_KEY), "-o", "IdentitiesOnly=yes",
        "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
        f"{SSH_USER}@{app_ip}", "sudo", "-n", "docker", "compose",
        "--project-directory", DEPLOY_ROOT, "--project-name", PROJECT,
        "--env-file", f"{DEPLOY_ROOT}/.env.production",
        "-f", f"{DEPLOY_ROOT}/infra/deploy/compose.prod.yml",
        "--profile", "'*'", "stop",
    ], check=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
