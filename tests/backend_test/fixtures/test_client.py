"""
TestClient factory and authentication helpers for route testing.

This module provides utilities to create FastAPI TestClient instances
with mocked dependencies and authentication.
"""
from fastapi.testclient import TestClient
from itsdangerous import URLSafeTimedSerializer
from typing import Optional, Dict, Any
import os

from tests.backend_test.fixtures.mock_game import MockGame


def get_secret_key() -> str:
    """
    Get the secret key for token generation.
    Uses the same key as the actual app for compatibility.
    """
    # Try to get from environment, fallback to test default
    return os.getenv("SECRET_KEY", "test-secret-key-for-testing-only")


def create_test_token(role: str = "tutor", max_age: Optional[int] = None) -> str:
    """
    Create a valid JWT token for testing.

    Args:
        role: The role to encode in the token (default: "tutor")
        max_age: Optional max age override (default: use serializer default)

    Returns:
        A valid JWT token string
    """
    secret_key = get_secret_key()
    serializer = URLSafeTimedSerializer(secret_key)
    return serializer.dumps({"role": role})


def create_auth_headers(token: Optional[str] = None) -> Dict[str, str]:
    """
    Create authentication headers for requests.

    Args:
        token: Optional token string. If None, generates a new valid token.

    Returns:
        Dict with Authorization header
    """
    if token is None:
        token = create_test_token()

    return {
        "Authorization": f"Bearer {token}"
    }


def create_test_client(mock_game: Optional[MockGame] = None) -> TestClient:
    """
    Create a FastAPI TestClient with mocked game object.

    Args:
        mock_game: Optional MockGame instance. If None, creates a new one.

    Returns:
        TestClient instance with mocked dependencies and startup events triggered

    Example:
        client = create_test_client()
        response = client.get("/api/session")
    """
    # Import here to avoid circular dependency
    from app.main import app

    # Create or use provided mock game
    if mock_game is None:
        mock_game = MockGame()

    # Create TestClient and explicitly trigger startup events
    client = TestClient(app)
    client.__enter__()  # Trigger lifespan startup

    # Inject mock game into app state AFTER lifespan
    # (lifespan creates a real FastAPIGame, so we overwrite it with our mock)
    app.state.game_obj = mock_game

    return client


def create_authenticated_client(mock_game: Optional[MockGame] = None) -> tuple[TestClient, str, Dict[str, str]]:
    """
    Create a TestClient with authentication pre-configured.

    Args:
        mock_game: Optional MockGame instance

    Returns:
        Tuple of (client, token, headers)
        - client: TestClient instance
        - token: Valid JWT token
        - headers: Dict with Authorization header

    Example:
        client, token, headers = create_authenticated_client()
        response = client.post("/api/tutor/session/create", headers=headers, json={...})
    """
    client = create_test_client(mock_game)
    token = create_test_token()
    headers = create_auth_headers(token)

    return client, token, headers


class TestClientFactory:
    """
    Factory class for creating test clients with various configurations.

    This provides a more object-oriented approach for tests that need
    multiple client configurations.
    """

    def __init__(self):
        self.mock_game: Optional[MockGame] = None
        self.client: Optional[TestClient] = None
        self.token: Optional[str] = None
        self.headers: Optional[Dict[str, str]] = None

    def setup(self, mock_game: Optional[MockGame] = None) -> TestClient:
        """
        Set up a test client with optional mock game.

        Args:
            mock_game: Optional MockGame instance

        Returns:
            TestClient instance
        """
        self.mock_game = mock_game or MockGame()
        self.client = create_test_client(self.mock_game)
        return self.client

    def setup_authenticated(self, mock_game: Optional[MockGame] = None) -> TestClient:
        """
        Set up an authenticated test client.

        Args:
            mock_game: Optional MockGame instance

        Returns:
            TestClient instance (with self.token and self.headers set)
        """
        self.mock_game = mock_game or MockGame()
        self.client, self.token, self.headers = create_authenticated_client(self.mock_game)
        return self.client

    def get_headers(self) -> Dict[str, str]:
        """Get authentication headers."""
        if self.headers is None:
            raise RuntimeError("Headers not available. Call setup_authenticated() first.")
        return self.headers

    def get_token(self) -> str:
        """Get authentication token."""
        if self.token is None:
            raise RuntimeError("Token not available. Call setup_authenticated() first.")
        return self.token

    def get_mock_game(self) -> MockGame:
        """Get the mock game instance."""
        if self.mock_game is None:
            raise RuntimeError("Mock game not available. Call setup() or setup_authenticated() first.")
        return self.mock_game

    def teardown(self):
        """Clean up resources."""
        if self.client:
            self.client.close()
        self.client = None
        self.token = None
        self.headers = None
        self.mock_game = None
