"""
Unit tests for session query endpoints (GET /api/session, /api/lobby, etc.)

These tests verify public query endpoints that students and tutors use to
fetch session state, lobby info, and round snapshots.

Phase 2: Query Routes - Session Queries
"""
import pytest
from unittest.mock import AsyncMock
from tests.backend_test.fixtures.test_client import create_test_client
from tests.backend_test.fixtures.mock_game import MockGame


class TestSessionQueries:
    """Test suite for session query endpoints"""

    def test_get_session_returns_pin_when_game_exists(self):
        """GET /api/session should return PIN when game is active"""
        # Arrange
        mock_game = MockGame()
        mock_game.pin = "ABC123"
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/session")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["pin"] == "ABC123"

    def test_get_session_returns_null_when_no_game(self):
        """GET /api/session should return null PIN when no game exists"""
        # Arrange
        client = create_test_client(None)

        # Act
        response = client.get("/api/session")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["pin"] is None

    def test_get_lobby_returns_player_list(self):
        """GET /api/lobby should return list of player names"""
        # Arrange
        mock_game = MockGame()
        # Mock the player_list.list_names() async method
        mock_game.player_list.list_names = AsyncMock(return_value=["Alice", "Bob", "Charlie"])
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/lobby")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert "players" in data
        assert data["players"] == ["Alice", "Bob", "Charlie"]
        mock_game.player_list.list_names.assert_awaited_once()

    def test_get_lobby_returns_empty_when_no_game(self):
        """GET /api/lobby should return empty list when no game exists"""
        # Arrange
        client = create_test_client(None)

        # Act
        response = client.get("/api/lobby")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["players"] == []


class TestRoundStateQueries:
    """Test suite for round state query endpoints"""

    def test_get_round_snapshot_returns_state_when_active(self):
        """GET /api/round/snapshot should return round state when game is active"""
        # Arrange
        mock_game = MockGame()
        # Set the internal state that _get_round_state returns
        mock_game.round_state_snapshot = {
            "phase": "ANSWERING",
            "timeRemaining": 30,
            "questionText": "What is PMBOK?"
        }
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/round/snapshot")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["active"] is True
        assert data["phase"] == "ANSWERING"
        assert data["timeRemaining"] == 30
        assert data["questionText"] == "What is PMBOK?"
        mock_game.get_round_state.assert_called_once()

    def test_get_round_snapshot_returns_inactive_when_no_game(self):
        """GET /api/round/snapshot should return inactive state when no game"""
        # Arrange
        client = create_test_client(None)

        # Act
        response = client.get("/api/round/snapshot")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["active"] is False
        assert data["phase"] == "lobby"

    def test_get_review_state_returns_current_review(self):
        """GET /api/game/review should return current review state"""
        # Arrange
        mock_game = MockGame()
        # Set the review payload and index that _get_review_state uses
        mock_game.review_payload = [
            {"studentName": "Bob", "answer": "Wrong answer", "score": 45},
            {"studentName": "Charlie", "answer": "Another answer", "score": 60},
            {"studentName": "Alice", "answer": "PMBOK is a project management guide", "score": 85},
            {"studentName": "David", "answer": "PMBOK guide", "score": 70},
            {"studentName": "Eve", "answer": "Project management", "score": 55}
        ]
        mock_game.review_index = 2  # Points to Alice's response
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/game/review")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["index"] == 2
        assert data["total"] == 5
        assert data["response"]["studentName"] == "Alice"
        assert data["response"]["score"] == 85
        mock_game.get_review_state.assert_called_once()

    def test_get_review_state_returns_empty_when_no_game(self):
        """GET /api/game/review should return empty state when no game"""
        # Arrange
        client = create_test_client(None)

        # Act
        response = client.get("/api/game/review")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["index"] == 0
        assert data["total"] == 0
        assert data["response"] is None

    def test_get_leaderboard_state_returns_payload_when_active(self):
        """GET /api/game/leaderboard should return leaderboard when active"""
        # Arrange
        mock_game = MockGame()
        # Set the internal leaderboard_payload that _get_leaderboard_state returns
        mock_game.leaderboard_payload = {
            "active": True,
            "entries": [
                {"name": "Alice", "score": 95},
                {"name": "Bob", "score": 80}
            ],
            "questionMeta": {"index": 3, "total": 5}
        }
        client = create_test_client(mock_game)

        # Act
        response = client.get("/api/game/leaderboard")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["active"] is True
        assert len(data["entries"]) == 2
        assert data["entries"][0]["name"] == "Alice"
        assert data["questionMeta"]["index"] == 3
        mock_game.get_leaderboard_state.assert_called_once()

    def test_get_leaderboard_state_returns_inactive_when_no_game(self):
        """GET /api/game/leaderboard should return inactive when no game"""
        # Arrange
        client = create_test_client(None)

        # Act
        response = client.get("/api/game/leaderboard")

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["active"] is False
