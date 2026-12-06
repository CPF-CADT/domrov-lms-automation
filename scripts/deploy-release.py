#!/usr/bin/env python3
"""Deploy a single production release while holding the VPS deployment lock."""

import argparse
import fcntl
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time


IMAGE_TAGS = {
    "user": "USER_IMAGE_TAG",
    "academic-service": "ACADEMIC_IMAGE_TAG",
    "payment-service": "PAYMENT_IMAGE_TAG",
    "evaluation-service": "EVALUATION_IMAGE_TAG",
    "code-execution": "CODE_EXECUTION_IMAGE_TAG",
}
ENV_FILE = Path(".env.production")
FRONTEND_RELEASE_RETENTION = 3


def compose(env_file, *arguments, **kwargs):
    file = Path("infra/deploy/compose.prod.yml")
    if not file.is_file():
        file = Path("compose.prod.yml")
    environment = {name: value for name, value in os.environ.items() if name not in IMAGE_TAGS.values()}
    return subprocess.run(
        ["docker", "compose", "--project-directory", ".", "--env-file", str(env_file), "-f", str(file), *arguments],
        env=environment, check=True, **kwargs,
    )


def atomic_write(path, contents):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=f"{path.name}.", delete=False, mode="w") as output:
        temporary = Path(output.name)
        try:
            with output:
                output.write(contents)
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def deploy_image(target, sha, status):
    key = IMAGE_TAGS[target]
    lines = ENV_FILE.read_text().splitlines(keepends=True)
    pattern = re.compile(rf"^\s*(?:export\s+)?{key}\s*=")
    previous = next((line.split("=", 1)[1].strip() for line in reversed(lines) if pattern.match(line)), "")
    position = next((index for index, line in enumerate(lines) if pattern.match(line)), len(lines))
    lines = [line for line in lines if not pattern.match(line)]
    if position == len(lines) and lines and not lines[-1].endswith("\n"):
        lines[-1] += "\n"
    lines.insert(position, f"{key}={sha}\n")
    with tempfile.NamedTemporaryFile(dir=".", prefix=".env.production.staged.", mode="w", delete=False) as output:
        candidate = Path(output.name)
        try:
            with output:
                output.write("".join(lines))
            compose(candidate, "config", "--quiet")
            compose(candidate, "pull", target)
            if target in {"user", "academic-service"}:
                compose(candidate, "run", "--rm", "--no-deps", "--pull", "never", target, "npm", "run", "migration:run")
            try:
                compose(candidate, "up", "-d", "--no-deps", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "180", target)
            except subprocess.CalledProcessError:
                sys.stderr.write(f"Rollout failed for {target}. Check the running container and database before rolling back.\n")
                raise
            atomic_write(status.with_suffix(".previous-tag"), f"{key}={previous}\n")
            candidate.replace(ENV_FILE)
        finally:
            candidate.unlink(missing_ok=True)


def env_value(name):
    pattern = re.compile(rf"^\s*(?:export\s+)?{re.escape(name)}\s*=\s*(.*?)\s*$")
    for line in reversed(ENV_FILE.read_text().splitlines()):
        match = pattern.match(line)
        if match:
            return match.group(1).strip().strip("'\"")
    return ""


def remove_previous_service_images(target, sha):
    """Remove old tags for one service after its new container is running."""
    registry = env_value("DOCKER_REGISTRY")
    if not registry:
        return
    repository = f"{registry}/domrov-{target}"
    current_ref = f"{repository}:{sha}"
    try:
        references = subprocess.run(
            ["docker", "image", "ls", repository, "--format", "{{.Repository}}:{{.Tag}}"],
            check=True, capture_output=True, text=True,
        ).stdout.splitlines()
        for reference in references:
            if reference and reference != current_ref:
                subprocess.run(["docker", "image", "rm", reference], check=False, capture_output=True, text=True)
    except (OSError, subprocess.CalledProcessError) as error:
        print(f"Warning: previous {target} image cleanup failed: {error}", file=sys.stderr)


def prune_unused_docker_objects():
    """Bound deployment storage without touching running containers or volumes."""
    try:
        subprocess.run(
            ["docker", "container", "prune", "--force", "--filter", "until=1h"],
            check=True,
        )
        subprocess.run(
            ["docker", "image", "prune", "--all", "--force", "--filter", "until=1h"],
            check=True,
        )
        subprocess.run(
            ["docker", "builder", "prune", "--all", "--force", "--filter", "until=1h"],
            check=True,
        )
    except (OSError, subprocess.CalledProcessError) as error:
        print(f"Warning: Docker image cleanup failed: {error}", file=sys.stderr)


def deploy_frontend(target, sha, status):
    root = Path("frontend")
    releases = root / ".releases"
    releases.mkdir(exist_ok=True)
    releases.chmod(0o755)
    destination = root / target
    prune_frontend_releases(root, target, status)
    stage = Path(tempfile.mkdtemp(prefix=f"{target}-{sha}.", dir=releases))
    previous = None
    original_directory = False
    published = False
    committed = False
    try:
        with tarfile.open(fileobj=sys.stdin.buffer, mode="r|*") as bundle:
            for member in bundle:
                if not (member.isdir() or member.isfile()):
                    raise ValueError("Frontend archives may contain only regular files and directories.")
                bundle.extract(member, stage, filter="data")
        index = stage / "index.html"
        if not index.is_file() or not index.stat().st_size:
            raise ValueError("The frontend archive is missing index.html.")
        for path in [stage, *stage.rglob("*")]:
            path.chmod(0o755 if path.is_dir() else 0o644)
        next_link = releases / f".{stage.name}.next"
        next_link.symlink_to(stage.relative_to(root.resolve()))
        try:
            if destination.is_symlink():
                previous = os.readlink(destination)
            elif destination.is_dir():
                previous = f".releases/{stage.name}.previous"
                destination.rename(root / previous)
                original_directory = True
            next_link.replace(destination)
            published = True
            with index.open("rb") as expected:
                compose(ENV_FILE, "exec", "-T", "gateway", "cmp", "-s", f"/srv/domrov/{target}/index.html", "-", stdin=expected)
            if previous:
                atomic_write(status.with_suffix(".previous-frontend"), f"{previous}\n")
            committed = True
            prune_frontend_releases(root, target, status)
        finally:
            next_link.unlink(missing_ok=True)
            if not committed and (published or original_directory):
                if original_directory:
                    if published:
                        destination.unlink()
                    (root / previous).rename(destination)
                elif previous:
                    next_link.symlink_to(previous)
                    next_link.replace(destination)
                else:
                    destination.unlink(missing_ok=True)
    finally:
        if not committed:
            shutil.rmtree(stage, ignore_errors=True)


def prune_frontend_releases(root, target, status):
    """Keep rollback-safe frontend releases while removing stale deployment files."""
    releases = root / ".releases"
    if not releases.is_dir():
        return

    protected = set()
    destination = root / target
    if destination.is_symlink():
        current = (destination.parent / os.readlink(destination)).resolve(strict=False)
        if current.parent == releases.resolve():
            protected.add(current.name)

    previous_file = status.with_suffix(".previous-frontend")
    if previous_file.is_file():
        previous = previous_file.read_text().strip()
        if previous.startswith(".releases/"):
            protected.add(Path(previous).name)

    candidates = sorted(
        (path for path in releases.iterdir() if path.is_dir() and not path.is_symlink()),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )
    for path in candidates:
        if len(protected) >= FRONTEND_RELEASE_RETENTION:
            break
        protected.add(path.name)
    for path in candidates:
        if path.name not in protected:
            shutil.rmtree(path, ignore_errors=True)

    for path in releases.iterdir():
        if path.is_symlink() and path.name.endswith(".next"):
            path.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=[*IMAGE_TAGS, "client", "admin"])
    parser.add_argument("sha")
    parser.add_argument("run_number")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.sha) or not re.fullmatch(r"[1-9][0-9]{0,15}", args.run_number):
        parser.error("Expected a Git SHA and a positive CI run number.")
    os.umask(0o077)
    with Path(".deploy.lock").open("a") as lock:
        deadline = time.monotonic() + 300
        while True:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise TimeoutError("Timed out waiting for the deployment lock.")
                time.sleep(1)
        state = Path(".deploy-state")
        state.mkdir(exist_ok=True)
        status = state / args.target
        if status.is_file() and int(status.read_text().split()[0]) > int(args.run_number):
            print(f"Skipping older CI run {args.run_number} for {args.target}.")
            return
        deploy = deploy_image if args.target in IMAGE_TAGS else deploy_frontend
        deploy(args.target, args.sha, status)
        atomic_write(status, f"{args.run_number} {args.sha}\n")
        if args.target in IMAGE_TAGS:
            remove_previous_service_images(args.target, args.sha)
        prune_unused_docker_objects()
        print(f"Deployed {args.target} at {args.sha}.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError, tarfile.TarError) as error:
        sys.exit(str(error))
