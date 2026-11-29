#!/usr/bin/env python3
"""Run the existing CI Compose smoke test and remove its temporary stack."""

import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import uuid


PORTS = {"user": 3001, "academic-service": 3002, "payment-service": 3003, "evaluation-service": 3004, "code-execution": 3005}
REPO = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=[*PORTS, "client", "admin"])
    parser.add_argument("artifact", type=Path)
    args = parser.parse_args()
    frontend = args.target not in PORTS
    container = "frontend" if frontend else "backend"
    port = PORTS.get(args.target, 80)
    health = "/" if frontend else "/api/academic/health/ready" if args.target == "academic-service" else "/health/ready"
    env = os.environ | {"DEMO_PORT": str(port)}
    if frontend:
        path = args.artifact.resolve()
        if not (path / "index.html").is_file():
            parser.error("Frontend artifact must contain index.html.")
        app = "react-client" if args.target == "client" else "admin"
        env |= {"DEMO_FRONTEND_DIR": str(path), "DEMO_NGINX_CONFIG": str(REPO / "apps" / app / "nginx.conf")}
        if args.target == "client":
            (path / "runtime-config.js").write_text('window.__DOMROV_CONFIG__ = { apiBaseUrl: "https://api.example.invalid" };\n')
    elif not env.get("DEMO_IMAGE"):
        parser.error("Set the published backend image through DEMO_IMAGE.")
    project = "domrov-demo-" + uuid.uuid4().hex
    base = ["docker", "compose", "--env-file", "/dev/null", "-p", project, "-f", "infra/deploy/compose.demo.yml"]

    def compose(*arguments, **kwargs):
        return subprocess.run([*base, *arguments], cwd=REPO, env=env, **kwargs)

    def terminate(signum, frame):
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGTERM, terminate)
    success = False
    try:
        if frontend:
            compose("pull", container, check=True)
        else:
            compose("pull", "backend", "postgres", "rabbitmq", check=True)
            compose("up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "120", "postgres", "rabbitmq", check=True)
            compose("exec", "-T", "rabbitmq", "rabbitmqctl", "import_definitions", "/etc/rabbitmq/definitions.json", check=True)
            if args.target in {"user", "academic-service"}:
                compose("run", "--rm", "--no-deps", "--pull", "never", "backend", "npm", "run", "migration:run", check=True)
        compose("up", "-d", "--no-deps", "--no-build", "--pull", "never", container, check=True)
        address = compose("port", container, str(port), capture_output=True, text=True, check=True).stdout.strip()

        def probe(endpoint):
            return subprocess.check_output(["curl", "--fail", "--silent", "--show-error", "--retry", "45",
                                            "--retry-all-errors", "--retry-delay", "2", "--retry-max-time", "120",
                                            "--max-time", "5", f"http://{address}{endpoint}"])

        response = probe(health)
        if frontend:
            if response != (path / "index.html").read_bytes():
                raise ValueError("The served frontend does not match the CI artifact.")
            if args.target == "client" and probe("/runtime-config.js") != (path / "runtime-config.js").read_bytes():
                raise ValueError("The served runtime config does not match the expected file.")
        elif json.loads(response).get("status") != "ok":
            raise ValueError("Backend readiness did not report ok.")
        print(f"{args.target} passed its HTTP check.")
        success = True
    finally:
        if not success:
            compose("logs", "--no-color", "--tail", "100")
        compose("down", "--volumes", "--remove-orphans", check=success)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
