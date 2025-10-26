#!/usr/bin/env python3
"""Run frontend unit tests (Jest) and collect coverage reports."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path


def ensure_dependencies(installed_root: Path, env: dict[str, str]) -> None:
    """Install npm dependencies if node_modules is missing."""
    node_modules = installed_root / "node_modules"
    if node_modules.exists():
        return

    subprocess.run(
        ["npm", "install"],
        check=True,
        cwd=installed_root,
        env=env,
        shell=True,
    )


def main(argv: list[str] | None = None) -> None:
    project_root = Path(__file__).resolve().parents[2]
    tests_root = project_root / "tests"
    frontend_tests_root = tests_root / "frontend_test"
    reports_dir = tests_root / "reports" / "frontend_unit"

    env = os.environ.copy()
    env.setdefault("CI", "true")

    ensure_dependencies(frontend_tests_root, env)

    if reports_dir.exists():
        shutil.rmtree(reports_dir)
    reports_dir.mkdir(parents=True, exist_ok=True)

    subprocess.run(
        ["npm", "run", "test:unit"],
        check=True,
        cwd=frontend_tests_root,
        env=env,
        shell=True,
    )

    print(reports_dir / "index.html")


if __name__ == "__main__":
    main(sys.argv[1:])
