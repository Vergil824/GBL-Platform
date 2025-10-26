# Test Workspace

All testing utilities, configuration, and documentation now live under this `tests/` folder so the project root stays tidy.

## Directory Overview

```
tests/
|- backend_test/          # FastAPI backend suites
|  |- integration_test/   # Integration tests + README
|  |- fuzz_test/          # Hypothesis fuzz/property suites
|  \- unit_test/          # Unit tests + README
|- frontend_test/         # Frontend Jest/Playwright suites and config
|- reports/               # Coverage reports (generated)
\- scripts/               # Helper scripts (e.g. run_backend_coverage.py)
```

## Running Back-end Suites with Coverage

From the project root:

```bash
python tests/scripts/run_backend_coverage.py -u  # Backend unit tests
python tests/scripts/run_backend_coverage.py -i  # Backend integration tests
python tests/scripts/run_backend_coverage.py -f  # Backend fuzz/property tests
python tests/scripts/run_backend_coverage.py -s  # Backend stress/soak tests
```

These commands clear the pytest cache automatically, measure coverage for `backend/`, and write a single HTML report to:

- `tests/reports/unit/index.html`
- `tests/reports/integration/index.html`
- stress suite does not generate coverage HTML (execution-only summary)

The script streams the coverage table (including missing line numbers) to the terminal so you can review gaps immediately. Bytecode generation is disabled during the run, so `.pyc` files and `__pycache__` folders are not created.

## Plain Pytest Invocations

When calling `pytest` directly, target whichever test module you need:

```bash
pytest tests/backend_test/unit_test/WebsocketPayload_unit_test.py
pytest tests/backend_test/integration_test/WebsocketPayload_integration_test.py
pytest tests/backend_test/fuzz_test/test_websocketpayload_fuzz.py
```

If you would like to replicate the script’s behaviour (coverage + clean-up), invoke `coverage run -m pytest ...` and delete any temporary `.coverage*` files afterwards.

## Backend Fuzz Tests

Lightweight property-based fuzz suites now live under `tests/backend_test/fuzz_test/`. They rely on
[`hypothesis`](https://hypothesis.readthedocs.io/en/latest/) (already added to `backend/requirements.txt`), so no extra setup is required beyond your usual backend virtualenv.

Run them just like the rest of the backend suites:

```bash
python tests/scripts/run_backend_coverage.py -f          # recommended helper (prints summary only)
python -m pytest tests/backend_test/fuzz_test          # system Python
.\.venv\Scripts\python -m pytest tests/backend_test/fuzz_test  # repo virtualenv on Windows
```

You can control the search space by exporting Hypothesis settings before running the suite, e.g.
`set HYPOTHESIS_MAX_EXAMPLES=200` (Windows) or `export HYPOTHESIS_MAX_EXAMPLES=200` (Unix) for
larger fuzz sweeps.

## Running Front-end Unit Tests

Front-end unit tests live under `tests/frontend_test/` and use Jest + React Testing Library.

```bash
python tests/scripts/run_frontend_unit_tests.py
```

The script installs Node dependencies on first run, executes `npm run test:unit`, and prints the HTML entry point (`tests/reports/frontend_unit/index.html`). The terminal coverage table mirrors the backend format—every file under `frontend/src` appears with its coverage percentage so gaps are easy to spot.

To run Jest manually:

```bash
cd tests/frontend_test
npm install          # first time only
npm run test:unit
```

Frontend test files follow the `_unit_test.tsx` pattern (for example `GameLobbyPage_unit_test.tsx`) so they align with the backend naming scheme.
