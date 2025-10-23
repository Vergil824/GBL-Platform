# This helper ensures the backend package and tests stay importable when tests run from the project root.
from __future__ import annotations

import os
import sys
from pathlib import Path
import pytest


# Set required environment variables for testing BEFORE any imports
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-testing-only")
os.environ.setdefault("TUTOR_KEY", "test-tutor-key")
os.environ.setdefault("GOOGLE_CLOUD_API_KEY", "")  # Optional, set to empty
os.environ.setdefault("GOOGLE_APPLICATION_CREDENTIALS", "")  # Optional, set to empty


PROJECT_ROOT = Path(__file__).resolve().parents[2]
BACKEND_PATH = PROJECT_ROOT / "backend"

# Add backend to path for app imports
if str(BACKEND_PATH) not in sys.path:
    sys.path.insert(0, str(BACKEND_PATH))

# Add project root to path for test fixture imports
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))


@pytest.fixture(autouse=True)
def reset_test_environment():
    """
    Fixture that runs before each test to ensure clean state.

    This fixture:
    - Ensures environment variables are set
    - Can be extended for other test setup/teardown
    """
    # Ensure env vars are still set (in case a test modified them)
    os.environ.setdefault("SECRET_KEY", "test-secret-key-for-testing-only")
    os.environ.setdefault("TUTOR_KEY", "test-tutor-key")

    yield

    # Teardown: Could add cleanup here if needed
