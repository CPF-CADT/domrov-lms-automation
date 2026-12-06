"""Exercise the VPS release script in a temporary directory with mocked Compose."""

import io
import os
from pathlib import Path
import stat
import subprocess
import sys
import tarfile
import tempfile


RELEASE_SCRIPT = Path(__file__).resolve().parents[1] / "scripts/deploy-release.py"
SHA = "a" * 40
BACKENDS = {
    "user": "USER_IMAGE_TAG",
    "academic-service": "ACADEMIC_IMAGE_TAG",
    "payment-service": "PAYMENT_IMAGE_TAG",
    "evaluation-service": "EVALUATION_IMAGE_TAG",
    "code-execution": "CODE_EXECUTION_IMAGE_TAG",
}

DOCKER_STUB = """#!/usr/bin/env bash
set -euo pipefail
if [[ $1 == container ]]; then
  [[ $2 == prune && $3 == --force ]]
  printf '%s\\n' "${*:1}" >> compose.calls
  exit 0
fi
if [[ $1 == image || $1 == builder ]]; then
  [[ $2 == prune && $3 == --all && $4 == --force ]]
  printf '%s\\n' "${*:1}" >> compose.calls
  exit 0
fi
[[ $1 == compose && $2 == --project-directory && $3 == . ]]
shift 2
compose_file=$5
[[ $2 == --env-file && $4 == -f && $compose_file == "${EXPECTED_COMPOSE_FILE:-infra/deploy/compose.prod.yml}" ]]
grep -qx 'DEMO_SECRET=local-test-value' "$3"
printf '%s\\n' "${*:6}" >> compose.calls
case "$6" in
  config|pull|run) ;;
  image) [[ $2 == prune && $3 == --all && $4 == --force ]] ;;
  up) [[ ${FAIL_ROLLOUT:-0} == 0 ]] ;;
  exec)
    [[ ${FAIL_FRONTEND:-0} == 0 ]] || exit 1
    cmp -s "frontend/${11##*/domrov/}" -
    ;;
  *) exit 2 ;;
esac
"""


def write_stub(bin_dir, name, content):
    path = bin_dir / name
    path.write_text(content)
    path.chmod(0o700)


def frontend_archive():
    archive = io.BytesIO()
    with tarfile.open(fileobj=archive, mode="w") as bundle:
        contents = b"<html>New frontend release</html>"
        entry = tarfile.TarInfo("index.html")
        entry.size = len(contents)
        bundle.addfile(entry, io.BytesIO(contents))
    return archive.getvalue()


def run_test():
    with tempfile.TemporaryDirectory(prefix="domrov-cd-") as directory:
        work = Path(directory)
        bin_dir = work / "bin"
        bin_dir.mkdir()
        write_stub(bin_dir, "docker", DOCKER_STUB)
        write_stub(bin_dir, "flock", "#!/usr/bin/env bash\nexit 0\n")
        # Match the two-operand GNU mv invocation on macOS.
        write_stub(
            bin_dir,
            "mv",
            """#!/usr/bin/env python3
import os
import sys

if sys.argv[1] == "-Tf":
    os.replace(sys.argv[3], sys.argv[4])
else:
    os.execv("/bin/mv", ["mv", *sys.argv[1:]])
""",
        )
        env = os.environ | {"PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}"}
        config = work / ".env.production"
        expected = "DEMO_SECRET=local-test-value\n" + "".join(
            f"{key}=old-tag\n" for key in BACKENDS.values()
        )
        config.write_text(expected)

        def deploy(target, run_number=2, *, archive=b"", fail=None):
            result = subprocess.run(
                [sys.executable, str(RELEASE_SCRIPT), target, SHA, str(run_number)],
                input=archive, cwd=work, env=env | ({fail: "1"} if fail else {}),
                capture_output=True,
            )
            assert (result.returncode == 0) == (fail is None), (
                target, result.returncode, result.stderr.decode()
            )

        calls = work / "compose.calls"
        env["EXPECTED_COMPOSE_FILE"] = "compose.prod.yml"
        deploy("payment-service", fail="FAIL_ROLLOUT")
        assert config.read_text() == expected
        assert not (work / ".deploy-state/payment-service").exists()

        compose_file = work / "infra/deploy/compose.prod.yml"
        compose_file.parent.mkdir(parents=True)
        compose_file.touch()
        env.pop("EXPECTED_COMPOSE_FILE")

        for target, tag_key in BACKENDS.items():
            calls.write_text("")
            deploy(target)
            expected = expected.replace(f"{tag_key}=old-tag", f"{tag_key}={SHA}")
            assert config.read_text() == expected
            assert stat.S_IMODE(config.stat().st_mode) == 0o600
            assert (work / f".deploy-state/{target}.previous-tag").read_text() == f"{tag_key}=old-tag\n"
            commands = calls.read_text().splitlines()
            assert f"pull {target}" in commands
            assert f"up -d --no-deps --no-build --pull never --wait --wait-timeout 180 {target}" in commands
            assert "container prune --force --filter until=1h" in commands
            assert "image prune --all --force --filter until=1h" in commands
            assert "builder prune --all --force --filter until=1h" in commands
            if target in {"user", "academic-service"}:
                assert f"run --rm --no-deps --pull never {target} npm run migration:run" in commands
            deploy(target, run_number=1)
            assert calls.read_text().splitlines() == commands
            print(f"PASS {target} CD")

        artifact = frontend_archive()
        for target in ("client", "admin"):
            destination = work / "frontend" / target
            destination.mkdir(parents=True)
            (destination / "index.html").write_text("Old build")
            releases = work / "frontend" / ".releases"
            for index in range(6):
                old = releases / f"{target}-old-{index}"
                old.mkdir(parents=True, exist_ok=True)
                (old / "index.html").write_text("Old release")
            deploy(target, archive=artifact, fail="FAIL_FRONTEND")
            assert (destination / "index.html").read_text() == "Old build"
            deploy(target, archive=artifact)
            assert destination.is_symlink()
            assert (destination / "index.html").read_text() == "<html>New frontend release</html>"
            assert len([path for path in releases.iterdir() if path.is_dir() and not path.is_symlink() and path.name.startswith(f"{target}-")]) <= 3
            print(f"PASS {target} CD and rollback")


if __name__ == "__main__":
    run_test()
