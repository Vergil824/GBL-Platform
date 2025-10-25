"""
Unit tests for round control endpoints (POST /api/tutor/round/*)

These tests verify authenticated endpoints that tutors use to control round flow:
advancing to results, moving to next question, etc.

Phase 3: Mutation Routes - Round Control
"""
import pytest
from tests.backend_test.fixtures.test_client import create_authenticated_client
from tests.backend_test.fixtures.mock_game import MockGame, MockRound


class TestShowResults:
    """Test suite for show results endpoint"""

    def test_show_results_advances_to_results_phase(self):
        """POST /api/tutor/round/show-results should advance to RESULTS phase"""
        # Arrange
        mock_game = MockGame()
        mock_round = MockRound()
        mock_round.round_state = "WAITING_FOR_TUTOR"  # Correct initial state
        mock_game.handler.current_round = mock_round
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/show-results", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["phase"] == "RESULTS"
        # Verify round state changed to RESULTS
        assert mock_round.round_state == "RESULTS"

    def test_show_results_returns_400_when_no_round(self):
        """POST /api/tutor/round/show-results should return 400 when no round is active"""
        # Arrange
        mock_game = MockGame()
        mock_game.handler.current_round = None  # No active round
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/show-results", headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "No active round" in data["detail"]

    def test_show_results_returns_400_when_wrong_phase(self):
        """POST /api/tutor/round/show-results should reject if not in WAITING_FOR_TUTOR phase"""
        # Arrange
        mock_game = MockGame()
        mock_round = MockRound()
        mock_round.round_state = "ANSWERING"  # Wrong phase
        mock_game.handler.current_round = mock_round
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/show-results", headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "Cannot show results from phase" in data["detail"]

    def test_show_results_requires_authentication(self):
        """POST /api/tutor/round/show-results should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/show-results")

        # Assert
        assert response.status_code == 401


class TestNextQuestion:
    """Test suite for next question endpoint"""

    def test_next_question_signals_round_completion(self):
        """POST /api/tutor/round/next should signal round to complete"""
        # Arrange
        mock_game = MockGame()
        mock_round = MockRound()
        mock_round.round_state = "RESULTS"  # Correct state for advancing
        mock_game.handler.current_round = mock_round
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/next", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        # Verify round is marked for disposal
        assert mock_round._active is False

    def test_next_question_returns_400_when_no_round(self):
        """POST /api/tutor/round/next should return 400 when no round is active"""
        # Arrange
        mock_game = MockGame()
        mock_game.handler.current_round = None
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/next", headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "No active round" in data["detail"]

    def test_next_question_returns_400_when_wrong_phase(self):
        """POST /api/tutor/round/next should reject if not in RESULTS phase"""
        # Arrange
        mock_game = MockGame()
        mock_round = MockRound()
        mock_round.round_state = "ANSWERING"  # Wrong phase
        mock_game.handler.current_round = mock_round
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/next", headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "Cannot advance from phase" in data["detail"]

    def test_next_question_requires_authentication(self):
        """POST /api/tutor/round/next should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/next")

        # Assert
        assert response.status_code == 401


class TestStartNextQuestion:
    """Test suite for start next question endpoint"""

    def test_start_next_question_returns_success_when_questions_available(self):
        """POST /api/tutor/round/start-next should start next question when available"""
        # Arrange
        mock_game = MockGame()
        mock_game.handler.current_round = None  # Previous round disposed
        # Mock having a next question available
        mock_game.session_questions = [
            {"id": 1, "text": "Question 1"},
            {"id": 2, "text": "Question 2"}
        ]
        mock_game._question_pointer = 0  # Still have questions
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/start-next", headers=headers)

        # Assert
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert "question_index" in data

    def test_start_next_question_returns_400_when_no_questions_left(self):
        """POST /api/tutor/round/start-next should return 400 when no more questions"""
        # Arrange
        mock_game = MockGame()
        mock_game.handler.current_round = None
        # No more questions available
        mock_game.session_questions = [{"id": 1, "text": "Question 1"}]
        mock_game._question_pointer = 1  # Pointer past end
        client, token, headers = create_authenticated_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/start-next", headers=headers)

        # Assert
        assert response.status_code == 400
        data = response.json()
        assert "No more questions available" in data["detail"]

    def test_start_next_question_requires_authentication(self):
        """POST /api/tutor/round/start-next should require authentication"""
        # Arrange
        from tests.backend_test.fixtures.test_client import create_test_client
        mock_game = MockGame()
        client = create_test_client(mock_game)

        # Act
        response = client.post("/api/tutor/round/start-next")

        # Assert
        assert response.status_code == 401
