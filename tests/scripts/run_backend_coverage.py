#!/usr/bin/env python3
"""Run backend tests with coverage and emit a single HTML report."""

from __future__ import annotations

import argparse
import os
import shutil
import sys
import tokenize
from pathlib import Path
from typing import Iterable

import coverage
import pytest
from coverage.exceptions import CoverageException


SUITES = {
    "unit": {
        "tests_path": Path("tests/backend_test/unit_test"),
        "report_dir": Path("tests/reports/unit"),
        "coverage_stub": ".coverage_backend_unit",
        "pattern": "*_unit_test.py",
    },
    "integration": {
        "tests_path": Path("tests/backend_test/integration_test"),
        "report_dir": Path("tests/reports/integration"),
        "coverage_stub": ".coverage_backend_integration",
        "pattern": "*_integration_test.py",
    },
}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run backend unit or integration tests with coverage."
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "-u",
        "--unit",
        dest="suite",
        action="store_const",
        const="unit",
        help="Run backend unit tests (default).",
    )
    group.add_argument(
        "-i",
        "--integration",
        dest="suite",
        action="store_const",
        const="integration",
        help="Run backend integration tests.",
    )
    return parser.parse_args(argv)


def touch_backend_files(cov: coverage.Coverage, project_root: Path) -> None:
    """Ensure backend modules appear in the HTML report even if unimported."""

    data = cov.get_data()
    backend_dir = project_root / "backend"
    for py_file in backend_dir.rglob("*.py"):
        rel_parts = py_file.relative_to(project_root).parts
        if ".venv" in rel_parts or "__pycache__" in rel_parts:
            continue

        try:
            with tokenize.open(py_file) as fh:
                source = fh.read()
            compile(source, str(py_file), "exec")
        except (OSError, SyntaxError, ValueError, CoverageException):
            continue

        data.touch_file(str(py_file))


def build_coverage(data_file: Path) -> coverage.Coverage:
    return coverage.Coverage(
        data_file=str(data_file),
        branch=True,
        source=["backend"],
        omit=[
            "backend/.venv/*",
            "*/__pycache__/*",
        ],
    )


def build_pytest_args(test_files: Iterable[Path]) -> list[str]:
    args = ["--cache-clear"]
    args.extend(str(path) for path in test_files)
    return args


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    suite_key = args.suite or "unit"
    suite = SUITES[suite_key]

    project_root = Path(__file__).resolve().parents[2]
    tests_root = project_root / "tests"
    report_dir = project_root / suite["report_dir"]
    data_file = tests_root / suite["coverage_stub"]

    # Ensure we don't leave behind bytecode caches under tests/.
    os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")

    if report_dir.exists():
        shutil.rmtree(report_dir)
    report_dir.mkdir(parents=True, exist_ok=True)

    cov = build_coverage(data_file)
    cov.erase()
    cov.start()
    os.chdir(project_root)

    tests_dir = suite["tests_path"]
    test_files = sorted((project_root / tests_dir).glob(suite["pattern"]))
    if not test_files:
        print(f"No tests found for suite '{suite_key}' in {tests_dir}")
        sys.exit(1)

    args = build_pytest_args(test_files)

    try:
        exit_code = pytest.main(args)
    finally:
        cov.stop()
        touch_backend_files(cov, project_root)
        cov.save()
        cov.report(
            show_missing=True,
            skip_covered=False,
            precision=1,
            file=sys.stdout,
        )
        cov.html_report(directory=str(report_dir))
        if data_file.exists():
            data_file.unlink()

    if exit_code != 0:
        sys.exit(exit_code)

    print(report_dir / "index.html")


if __name__ == "__main__":
    main()
