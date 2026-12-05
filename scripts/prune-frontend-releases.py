#!/usr/bin/env python3
"""Remove stale frontend releases while preserving active rollback targets."""

from pathlib import Path
import os
import shutil


ROOT = Path("/srv/domrov/frontend")
RETENTION = 3


def prune_target(target: str) -> int:
    releases = ROOT / ".releases"
    state = ROOT.parent / ".deploy-state" / target
    if not releases.is_dir():
        return 0

    protected: set[str] = set()
    destination = ROOT / target
    if destination.is_symlink():
        current = (destination.parent / os.readlink(destination)).resolve(strict=False)
        if current.parent == releases.resolve():
            protected.add(current.name)

    previous_file = state.with_suffix(".previous-frontend")
    if previous_file.is_file():
        previous = previous_file.read_text().strip()
        if previous.startswith(".releases/"):
            protected.add(Path(previous).name)

    candidates = sorted(
        (path for path in releases.iterdir() if path.is_dir() and not path.is_symlink() and path.name.startswith(f"{target}-")),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )
    protected.update(path.name for path in candidates[:RETENTION])
    removed = 0
    for path in candidates:
        if path.name not in protected:
            shutil.rmtree(path)
            removed += 1
    return removed


def main() -> None:
    removed = prune_target("client") + prune_target("admin")
    print(f"Removed {removed} stale frontend release directories.")


if __name__ == "__main__":
    main()
