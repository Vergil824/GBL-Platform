"""
Unit tests for health check endpoints.

These endpoints are used to verify the server is running correctly.
They require no authentication and have no dependencies on game state.

Endpoints tested:
- GET /readyz - Readiness check
- GET /healthz - Health check
"""
import pytest
from tests.backend_test.fixtures.test_client import create_test_client
from tests.backend_test.fixtures.mock_game import MockGame


class TestHealthEndpoints:
    """Test suite for health check endpoints."""

    def test_readyz_returns_200_ok(self):
        """Test that /readyz endpoint returns 200 with ok status."""
        # Arrange
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.get("/readyz")

        # Assert
        assert response.status_code == 200
        assert response.json() == {"ok": True}

    def test_healthz_returns_200_ok(self):
        """Test that /healthz endpoint returns 200 with ok status."""
        # Arrange
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.get("/healthz")

        # Assert
        assert response.status_code == 200
        assert response.json() == {"ok": True}

    def test_health_endpoints_work_without_game_state(self):
        """Test that health checks work regardless of game state."""
        # Arrange - Create client without any game setup
        client = create_test_client()

        # Act - Both endpoints should still work
        readyz_response = client.get("/readyz")
        healthz_response = client.get("/healthz")

        # Assert - Both should return success
        assert readyz_response.status_code == 200
        assert healthz_response.status_code == 200
        assert readyz_response.json()["ok"] is True
        assert healthz_response.json()["ok"] is True
