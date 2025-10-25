"""
Unit tests for game lifecycle endpoints (POST /api/tutor/game/*)

These tests verify authenticated endpoints that tutors use to start and end
games with questions.

Phase 3: Mutation Routes - Game Lifecycle
"""
import pytest
from tests.backend_test.fixtures.test_client import create_authenticated_client
from tests.backend_test.fixtures.mock_game import MockGame, MockRound


class TestGameStart:
    """Test suite for game start endpoint"""

    def test_start_game_with_valid_payload_returns_success(self):
        """POST /api/tutor/game/start should start game with valid session payload"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "sessionPayload": {
                "questions": [
                    {"id": 1, "text": "What is PMBOK?"},
                    {"id": 2, "text": "Define critical path"}
                ]
            },
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/game/start", json=payload, headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["started"] is True
        # Verify game methods were called in correct order
        mock_game.configure_game_session.assert_called_once()
        mock_game.init_handler.assert_called_once()
        mock_game.start_game.assert_called_once()

    def test_start_game_with_invalid_payload_type_returns_400(self):
        """POST /api/tutor/game/start should reject non-dict session payload"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "sessionPayload": "invalid_string",  # Should be dict, not string
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/game/start", json=payload, headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "sessionPayload must be an dictionary object" in data["detail"]
        # Verify game methods were NOT called
        mock_game.configure_game_session.assert_not_called()

    def test_start_game_stops_existing_game_first(self):
        """POST /api/tutor/game/start should stop existing game before starting new one"""
        # Arrange
        mock_game = MockGame()
        mock_game._game_active = True  # Simulate active game
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "sessionPayload": {"questions": []},
            "answering_time": 45
        }

        # Act
        response = client.post("/api/tutor/game/start", json=payload, headers=headers)

        # Assert
        assert response.status_code == 200
        # Verify stop_game was called
        mock_game.stop_game.assert_called_once()
        # Verify start_game was called after stop
        mock_game.start_game.assert_called_once()

    def test_start_game_configures_session_with_answering_time(self):
        """POST /api/tutor/game/start should configure session with provided answering time"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        session_data = {
            "questions": [{"id": 1, "text": "Test question"}]
        }
        payload = {
            "sessionPayload": session_data,
            "answering_time": 90
        }

        # Act
        response = client.post("/api/tutor/game/start", json=payload, headers=headers)

        # Assert
        assert response.status_code == 200
        # Check configure was called with correct params
        mock_game.configure_game_session.assert_called_once_with(
            session_data,
            answering_time=90
        )

    def test_start_game_with_empty_session_payload_succeeds(self):
        """POST /api/tutor/game/start should accept empty dict as session payload"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)
        payload = {
            "sessionPayload": {},  # Empty but valid dict
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/game/start", json=payload, headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["started"] is True

    def test_start_game_requires_authentication(self):
        """POST /api/tutor/game/start should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)
        payload = {
            "sessionPayload": {"questions": []},
            "answering_time": 60
        }

        # Act
        response = client.post("/api/tutor/game/start", json=payload)

        # Assert
        assert response.status_code == 401


class TestGameEnd:
    """Test suite for game end endpoint"""

    def test_end_game_returns_success(self):
        """POST /api/tutor/game/end should end game successfully"""
        # Arrange
        mock_game = MockGame()
        mock_game._game_active = True
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/game/end", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["message"] == "Game ended successfully"

    def test_end_game_stops_game_and_session(self):
        """POST /api/tutor/game/end should call stop_game and stop_game_session"""
        # Arrange
        mock_game = MockGame()
        mock_game._game_active = True
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/game/end", headers=headers)

        # Assert
        assert response.status_code == 200
        # Verify both stop methods were called
        mock_game.stop_game.assert_called_once()
        mock_game.stop_game_session.assert_called_once()

    def test_end_game_forces_end_of_current_round(self):
        """POST /api/tutor/game/end should force end current round if exists"""
        # Arrange
        mock_game = MockGame()
        mock_round = MockRound()
        mock_game.handler.current_round = mock_round
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/game/end", headers=headers)

        # Assert
        assert response.status_code == 200
        # Verify round was force-ended (checking the mock's state)
        assert mock_round._active is False  # tutor_force_end() sets _active to False

    def test_end_game_broadcasts_to_all_players(self):
        """POST /api/tutor/game/end should broadcast GAME_ENDED message"""
        # Arrange
        mock_game = MockGame()
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/game/end", headers=headers)

        # Assert
        assert response.status_code == 200
        # Verify send_to_all was called
        mock_game.send_to_all.assert_called_once()
        # Check the broadcast message contains GAME_ENDED
        call_args = mock_game.send_to_all.call_args[0][0]
        assert call_args.type == "GAME_ENDED"

    def test_end_game_when_no_round_still_succeeds(self):
        """POST /api/tutor/game/end should succeed even when no round is active"""
        # Arrange
        mock_game = MockGame()
        mock_game.handler.current_round = None  # No active round
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/game/end", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True

    def test_end_game_requires_authentication(self):
        """POST /api/tutor/game/end should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.post("/api/tutor/game/end")

        # Assert
        assert response.status_code == 401
