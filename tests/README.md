# Test Workspace

## Backend

From the project root:

```bash
# Activate backend virtualenv first (contains pytest, coverage, hypothesis)
# Windows:
.\.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

python tests/scripts/run_backend_coverage.py -u  # Backend unit tests
python tests/scripts/run_backend_coverage.py -i  # Backend integration tests
python tests/scripts/run_backend_coverage.py -f  # Backend fuzz tests
python tests/scripts/run_backend_coverage.py -s  # Backend stress tests
```


## Frontend

To run Jest manually:

```bash
cd tests/frontend_test
npm install          # first time only
npm run test:unit
```

The stress and fuzz suite runs without generating coverage HTML; the others will output reports under `tests/reports/`.
