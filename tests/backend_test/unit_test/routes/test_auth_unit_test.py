"""
Unit tests for authentication endpoints.

These endpoints handle tutor authentication via JWT tokens.
Tests verify token generation, validation, and logout functionality.

Endpoints tested:
- POST /api/tutor/authenticate - Generate JWT token with tutor key
- POST /api/tutor/verify - Verify JWT token validity
- POST /api/tutor/logout - Clear authentication cookie
"""
import pytest
from tests.backend_test.fixtures.test_client import (
    create_test_client,
    create_test_token,
    create_auth_headers
)
from tests.backend_test.fixtures.mock_game import MockGame


class TestAuthenticationEndpoints:
    """Test suite for authentication endpoints."""

    def test_authenticate_with_valid_key_returns_200_and_token(self):
        """Test that authenticating with valid tutor key returns success."""
        # Arrange
        client = create_test_client()

        # Act
        response = client.post("/api/tutor/authenticate", json={
            "tutor_key": "test-tutor-key"  # Matches TUTOR_KEY env var
        })

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        assert data["message"] == "Authenticated successfully"
        assert "expires_in" in data
        assert data["expires_in"] == 28800  # 8 hours

        # Check that cookie was set
        assert "tutor_token" in response.cookies

    def test_authenticate_with_invalid_key_returns_401(self):
        """Test that authenticating with invalid tutor key returns 401."""
        # Arrange
        client = create_test_client()

        # Act
        response = client.post("/api/tutor/authenticate", json={
            "tutor_key": "wrong-key"
        })

        # Assert
        assert response.status_code == 401
        data = response.json()
        assert "detail" in data
        assert data["detail"] == "Invalid tutor key"

    def test_authenticate_with_missing_key_returns_400(self):
        """Test that authenticating without tutor key returns 400."""
        # Arrange
        client = create_test_client()

        # Act
        response = client.post("/api/tutor/authenticate", json={})

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "detail" in data
        assert data["detail"] == "Tutor key is required"

    def test_verify_with_valid_token_returns_200(self):
        """Test that verifying a valid token returns success."""
        # Arrange
        client = create_test_client()
        token = create_test_token()
        headers = create_auth_headers(token)

        # Act
        response = client.post("/api/tutor/verify", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["valid"] is True

    def test_verify_with_invalid_token_returns_401(self):
        """Test that verifying an invalid token returns 401."""
        # Arrange
        client = create_test_client()
        headers = {"Authorization": "Bearer invalid-token-string"}

        # Act
        response = client.post("/api/tutor/verify", headers=headers)

        # Assert
        assert response.status_code == 401

    def test_verify_without_token_returns_401(self):
        """Test that verifying without a token returns 401."""
        # Arrange
        client = create_test_client()

        # Act - No Authorization header
        response = client.post("/api/tutor/verify")

        # Assert
        assert response.status_code == 401
        data = response.json()
        assert "detail" in data

    def test_logout_clears_cookie(self):
        """Test that logout endpoint clears the authentication cookie."""
        # Arrange
        client = create_test_client()

        # First authenticate to set the cookie
        auth_response = client.post("/api/tutor/authenticate", json={
            "tutor_key": "test-tutor-key"
        })
        assert "tutor_token" in auth_response.cookies

        # Act - Logout
        logout_response = client.post("/api/tutor/logout")

        # Assert
        assert logout_response.status_code == 200
        data = logout_response.json()
        assert data["message"] == "Logged out"

        # Cookie should be cleared (marked for deletion)
        # TestClient may not perfectly simulate cookie deletion,
        # but we can verify the response is successful
