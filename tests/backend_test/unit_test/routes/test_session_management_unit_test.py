"""
Unit tests for session management endpoints (POST /api/tutor/session/*)

These tests verify authenticated endpoints that tutors use to create and stop
game sessions with PINs.

Phase 3: Mutation Routes - Session Management
"""
import pytest
from tests.backend_test.fixtures.test_client import create_authenticated_client
from tests.backend_test.fixtures.mock_game import MockGame


class TestSessionCreation:
    """Test suite for session creation endpoint"""

    def test_create_session_with_valid_pin_returns_success(self):
        """POST /api/tutor/session/create should create session with valid 6-char PIN"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "pin": "ABC123",
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/session/create", json=payload, headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["message"] == "Game session created"
        assert data["pin"] == "ABC123"
        # Verify game method was called
        mock_game.create_game_session.assert_called_once_with("ABC123", answering_time=60)

    def test_create_session_with_invalid_pin_length_returns_400(self):
        """POST /api/tutor/session/create should reject PIN that's not 6 characters"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "pin": "ABC",  # Too short (3 chars instead of 6)
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/session/create", json=payload, headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "PIN must be a 6-character string" in data["detail"]
        # Verify game method was NOT called
        mock_game.create_game_session.assert_not_called()

    def test_create_session_with_missing_pin_returns_400(self):
        """POST /api/tutor/session/create should reject request without PIN"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "answering_time": 60
            # PIN is missing
        }

        # Act
        response = client.post("/api/tutor/session/create", json=payload, headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "PIN must be a 6-character string" in data["detail"]

    def test_create_session_with_non_string_pin_returns_400(self):
        """POST /api/tutor/session/create should reject non-string PIN"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "pin": 123456,  # Number instead of string
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/session/create", json=payload, headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "PIN must be a 6-character string" in data["detail"]

    def test_create_session_stores_pin_in_game(self):
        """POST /api/tutor/session/create should store PIN in game object"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "pin": "XYZ789",
            "answering_time": 45
        }

        # Act
        response = client.post("/api/tutor/session/create", json=payload, headers=headers)

        # Assert
        assert response.status_code == 200
        # Check that the mock game's pin attribute was set (via side_effect)
        assert mock_game.pin == "XYZ789"
        assert mock_game.answering_time == 45

    def test_create_session_requires_authentication(self):
        """POST /api/tutor/session/create should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)
        payload = {
            "pin": "ABC123",
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/session/create", json=payload)

        # Assert
        assert response.status_code == 401


class TestSessionStop:
    """Test suite for session stop endpoint"""

    def test_stop_session_returns_success(self):
        """POST /api/tutor/session/stop should stop the session successfully"""
        # Arrange
        mock_game = MockGame()
        mock_game.pin = "ABC123"  # Simulate active session
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/session/stop", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["message"] == "Game session stopped"
        # Verify game method was called
        mock_game.stop_game_session.assert_called_once()

    def test_stop_session_clears_pin_from_game(self):
        """POST /api/tutor/session/stop should clear PIN from game object"""
        # Arrange
        mock_game = MockGame()
        mock_game.pin = "ABC123"  # Set initial PIN
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/session/stop", headers=headers)

        # Assert
        assert response.status_code == 200
        # Check that the mock game's pin was cleared (via side_effect)
        assert mock_game.pin is None

    def test_stop_session_when_no_session_still_succeeds(self):
        """POST /api/tutor/session/stop should succeed even when no session exists"""
        # Arrange
        mock_game = MockGame()
        mock_game.pin = None  # No active session
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/session/stop", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["message"] == "Game session stopped"

    def test_stop_session_requires_authentication(self):
        """POST /api/tutor/session/stop should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.post("/api/tutor/session/stop")

        # Assert
        assert response.status_code == 401
