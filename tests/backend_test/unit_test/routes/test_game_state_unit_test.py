"""
Unit tests for game state query endpoints (tutor dashboard, game state, etc.)

These tests verify authenticated endpoints that tutors use to query game state,
student information, and review progress.

Phase 2: Query Routes - Game State
"""
import pytest
from tests.backend_test.fixtures.test_client import create_authenticated_client
from tests.backend_test.fixtures.mock_game import MockGame


class TestTutorDashboardQueries:
    """Test suite for tutor dashboard query endpoints"""

    def test_tutor_homepage_returns_dashboard_data(self):
        """GET /api/tutor/ should return tutor dashboard data"""
        # Arrange
        client, token, headers = create_authenticated_client()

        # Act
        response = client.get("/api/tutor/", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["role"] == "tutor"
        assert "session_pin" in data
        assert "active_sessions" in data
        assert "connected_students" in data

    def test_tutor_homepage_requires_authentication(self):
        """GET /api/tutor/ should require valid authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        client = create_test_client()

        # Act
        response = client.get("/api/tutor/")

        # Assert
        assert response.status_code == 401


class TestGameStateQueries:
    """Test suite for game state query endpoints"""

    def test_get_game_state_returns_round_state_when_active(self):
        """GET /api/tutor/game/state should return round state when game is active"""
        # Arrange
        mock_game = MockGame()
        # Set the internal round state snapshot
        mock_game.round_state_snapshot = {
            "phase": "ANSWERING",
            "timeRemaining": 45,
            "questionText": "What is the critical path method?",
            "questionMeta": {"index": 2, "total": 10}
        }
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.get("/api/tutor/game/state", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["active"] is True
        assert data["phase"] == "ANSWERING"
        assert data["timeRemaining"] == 45
        assert data["questionMeta"]["index"] == 2
        mock_game.get_round_state.assert_called_once()

    def test_get_game_state_returns_inactive_when_no_round(self):
        """GET /api/tutor/game/state should return inactive when no round is active"""
        # Arrange
        mock_game = MockGame()
        mock_game.get_round_state.return_value = None
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.get("/api/tutor/game/state", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["active"] is False
        mock_game.get_round_state.assert_called_once()

    def test_get_students_returns_player_list(self):
        """GET /api/tutor/students should return list of connected students"""
        # Arrange
        from unittest.mock import Mock
        mock_game = MockGame()
        # Create mock players with display_name attribute
        player1 = Mock()
        player1.display_name = "Alice"
        player2 = Mock()
        player2.display_name = "Bob"
        player3 = Mock()
        player3.display_name = "Charlie"
        mock_game.player_list.players = [player1, player2, player3]
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.get("/api/tutor/students", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert "students" in data
        assert len(data["students"]) == 3
        # Each student should have id, name, and connected_at
        assert data["students"][0]["name"] == "Alice"
        assert data["students"][1]["name"] == "Bob"
        assert "connected_at" in data["students"][0]
        mock_game.get_player_names.assert_called_once()

    def test_get_students_returns_empty_when_no_players(self):
        """GET /api/tutor/students should return empty list when no players"""
        # Arrange
        mock_game = MockGame()
        mock_game.get_player_names.return_value = []
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.get("/api/tutor/students", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["students"] == []


class TestReviewStateQueries:
    """Test suite for review state query endpoints"""

    def test_get_review_state_returns_current_review(self):
        """GET /api/tutor/game/review should return current review state"""
        # Arrange
        mock_game = MockGame()
        # Set review payload and index
        mock_game.review_payload = [
            {"studentName": "Alice", "answer": "First answer", "score": 75},
            {"studentName": "Bob", "answer": "The critical path is the longest sequence of activities", "score": 92, "feedback": "Excellent understanding"},
            {"studentName": "Charlie", "answer": "Third answer", "score": 65},
            {"studentName": "David", "answer": "Fourth answer", "score": 88},
            {"studentName": "Eve", "answer": "Fifth answer", "score": 70},
            {"studentName": "Frank", "answer": "Sixth answer", "score": 82},
            {"studentName": "Grace", "answer": "Seventh answer", "score": 78},
            {"studentName": "Henry", "answer": "Eighth answer", "score": 85}
        ]
        mock_game.review_index = 1  # Points to Bob's response
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.get("/api/tutor/game/review", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["index"] == 1
        assert data["total"] == 8
        assert data["current"]["studentName"] == "Bob"
        assert data["current"]["score"] == 92
        mock_game.get_review_state.assert_called_once()

    def test_get_review_state_requires_authentication(self):
        """GET /api/tutor/game/review should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/tutor/game/review")

        # Assert
        assert response.status_code == 401

    def test_game_state_requires_authentication(self):
        """GET /api/tutor/game/state should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/tutor/game/state")

        # Assert
        assert response.status_code == 401

    def test_get_students_requires_authentication(self):
        """GET /api/tutor/students should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/tutor/students")

        # Assert
        assert response.status_code == 401
