"""
Integration tests for async_round_handler and fastapi_game modules.

These tests verify the coordination between multiple components:
- FastAPIGame game session management
- AsyncRoundHandler round lifecycle
- PlayerList player management
- WebSocket message handling
- Game loop and state transitions
"""
import pytest
import pytest_asyncio
import asyncio
import json
from unittest.mock import Mock, AsyncMock, MagicMock, patch
from typing import List, Dict, Any

from app.fastapi_game import FastAPIGame, PlayerList
from app.async_round_handler import AsyncRoundHandler
from app.async_round import AsyncRound
from app.WebsocketPayload import WebsocketPayload
from app.ai_contract import AIContract
from game.Player import Player


# ============================================================================
# Fixtures
# ============================================================================

@pytest.fixture
def mock_sio():
    """Mock Socket.IO server for testing."""
    sio = Mock()
    sio.emit = AsyncMock()
    sio.enter_room = Mock()
    sio.leave_room = Mock()
    return sio


@pytest.fixture
def mock_app():
    """Mock FastAPI app."""
    app = Mock()
    app.state = Mock()
    return app


@pytest.fixture
def mock_ai():
    """Mock AI instance for testing."""
    ai = Mock(spec=AIContract)
    ai.grade_answer = AsyncMock(return_value={
        "isCorrect": True,
        "score": 100,
        "feedback": "Correct answer!"
    })
    return ai


@pytest_asyncio.fixture
async def game(mock_sio, mock_app, mock_ai):
    """Create a FastAPIGame instance for testing."""
    game_instance = FastAPIGame(mock_sio, mock_app)
    game_instance.ai_instance = mock_ai
    yield game_instance
    
    # Cleanup
    if game_instance._game_active:
        await game_instance.stop_game()


@pytest.fixture
def sample_questions():
    """Sample questions for testing."""
    return [
        {
            "type": "mcq",
            "title": "Question 1",
            "body": "What is 2+2?",
            "choices": ["3", "4", "5"],
            "correctAnswer": 1
        },
        {
            "type": "plain",
            "title": "Question 2",
            "body": "What is the capital of France?",
            "correctAnswer": "Paris"
        }
    ]


# ============================================================================
# PlayerList Tests
# ============================================================================

@pytest.mark.asyncio
class TestPlayerList:
    """Test PlayerList functionality."""

    async def test_add_player(self):
        """Test adding a player to the list."""
        player_list = PlayerList()
        player = Player("test_id", Mock(), "Test Player")
        
        await player_list.add(player)
        
        assert len(player_list.players) == 1
        assert player_list.players[0].ID == "test_id"
        assert player_list.players[0].display_name == "Test Player"

    async def test_remove_player(self):
        """Test removing a player from the list."""
        player_list = PlayerList()
        player1 = Player("id1", Mock(), "Player 1")
        player2 = Player("id2", Mock(), "Player 2")
        
        await player_list.add(player1)
        await player_list.add(player2)
        await player_list.remove_with_id("id1")
        
        assert len(player_list.players) == 1
        assert player_list.players[0].ID == "id2"

    async def test_get_player(self):
        """Test getting a player by ID."""
        player_list = PlayerList()
        player = Player("test_id", Mock(), "Test Player")
        await player_list.add(player)
        
        found = await player_list.get("test_id")
        
        assert found is not None
        assert found.ID == "test_id"

    async def test_get_nonexistent_player(self):
        """Test getting a player that doesn't exist."""
        player_list = PlayerList()
        
        found = await player_list.get("nonexistent")
        
        assert found is None

    async def test_list_names(self):
        """Test listing player names."""
        player_list = PlayerList()
        await player_list.add(Player("id1", Mock(), "Player 1"))
        await player_list.add(Player("id2", Mock(), "Player 2"))
        
        names = await player_list.list_names()
        
        assert names == ["Player 1", "Player 2"]

    async def test_is_name_taken(self):
        """Test checking if a name is taken."""
        player_list = PlayerList()
        await player_list.add(Player("id1", Mock(), "Taken Name"))
        
        assert await player_list.is_name_taken("Taken Name")
        assert not await player_list.is_name_taken("Available Name")

    async def test_is_name_taken_exclude_id(self):
        """Test checking if a name is taken excluding a specific player."""
        player_list = PlayerList()
        await player_list.add(Player("id1", Mock(), "Player"))
        
        # Should return False when excluding the player with that name
        assert not await player_list.is_name_taken("Player", exclude_id="id1")
        # Should return True for different ID
        assert await player_list.is_name_taken("Player", exclude_id="different_id")


# ============================================================================
# FastAPIGame Session Management Tests
# ============================================================================

@pytest.mark.asyncio
class TestFastAPIGameSession:
    """Test FastAPIGame session management."""

    async def test_create_game_session(self, game):
        """Test creating a game session."""
        game.create_game_session("123456", answering_time=60)
        
        assert game.pin == "123456"
        assert game.answering_time == 60
        assert game.session_payload == {}
        assert game.session_questions == []
        assert game._question_pointer == 0

    async def test_create_game_session_invalid_pin(self, game):
        """Test creating a session with invalid PIN."""
        with pytest.raises(ValueError, match="PIN must be 6-character string"):
            game.create_game_session("12345")  # Too short

    async def test_stop_game_session(self, game):
        """Test stopping a game session."""
        game.create_game_session("123456")
        game.stop_game_session()
        
        assert game.pin is None
        assert game.round_state_snapshot is None
        assert game.review_payload == []

    async def test_configure_game_session(self, game, sample_questions):
        """Test configuring a game session with questions."""
        game.create_game_session("123456")
        payload = {"questions": sample_questions}
        
        game.configure_game_session(payload, answering_time=45)
        
        assert game.session_questions == sample_questions
        assert game.answering_time == 45
        assert game._question_pointer == 0

    async def test_configure_game_session_default_time(self, game, sample_questions):
        """Test configuring session with default answering time."""
        game.create_game_session("123456")
        payload = {"questions": sample_questions, "answering_time": 90}
        
        game.configure_game_session(payload)
        
        assert game.answering_time == 90  # From payload

    async def test_get_next_question_bundle(self, game, sample_questions):
        """Test getting next question bundle."""
        game.create_game_session("123456")
        game.configure_game_session({"questions": sample_questions})
        
        bundle = game.get_next_question_bundle()
        
        assert bundle is not None
        assert bundle["question"] == sample_questions[0]
        assert bundle["meta"]["index"] == 1
        assert bundle["meta"]["total"] == 2
        assert game._question_pointer == 1

    async def test_get_next_question_no_more_questions(self, game):
        """Test getting next question when none remain."""
        game.create_game_session("123456")
        game.configure_game_session({"questions": []})
        
        bundle = game.get_next_question_bundle()
        
        assert bundle is None

    async def test_peek_next_question(self, game, sample_questions):
        """Test peeking at next question without consuming."""
        game.create_game_session("123456")
        game.configure_game_session({"questions": sample_questions})
        
        peeked = game.peek_next_question()
        
        assert peeked == sample_questions[0]
        assert game._question_pointer == 0  # Not consumed


# ============================================================================
# FastAPIGame Message Handling Tests
# ============================================================================

@pytest.mark.asyncio
class TestFastAPIGameMessaging:
    """Test FastAPIGame WebSocket message handling."""

    async def test_handle_handshake_no_session(self, game, mock_sio):
        """Test handshake when no session exists."""
        payload = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player", "pin": "123456"}))
        
        await game.receive_msg("player_id", payload)
        
        # Should send failed handshake
        mock_sio.emit.assert_called_once()
        call_args = mock_sio.emit.call_args
        assert call_args[0][0] == 'message'
        
        # Decode the message
        sent_payload = WebsocketPayload.decode(call_args[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is False
        assert body["reason"] == "no_session"

    async def test_handle_handshake_invalid_pin(self, game, mock_sio):
        """Test handshake with wrong PIN."""
        game.create_game_session("123456")
        payload = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player", "pin": "wrong"}))
        
        await game.receive_msg("player_id", payload)
        
        # Check the response
        sent_payload = WebsocketPayload.decode(mock_sio.emit.call_args[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is False
        assert body["reason"] == "invalid_pin"

    async def test_handle_handshake_success(self, game, mock_sio):
        """Test successful handshake."""
        game.create_game_session("123456")
        payload = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player1", "pin": "123456"}))
        
        await game.receive_msg("player_id", payload)
        
        # Should send success and lobby update
        assert mock_sio.emit.call_count >= 2
        
        # Check handshake response
        first_call = mock_sio.emit.call_args_list[0]
        sent_payload = WebsocketPayload.decode(first_call[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is True

    async def test_handle_handshake_name_taken(self, game, mock_sio):
        """Test handshake with taken name."""
        game.create_game_session("123456")
        
        # First player joins
        payload1 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player", "pin": "123456"}))
        await game.receive_msg("player1", payload1)
        mock_sio.emit.reset_mock()
        
        # Second player tries same name
        payload2 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player", "pin": "123456"}))
        await game.receive_msg("player2", payload2)
        
        # Check the response
        sent_payload = WebsocketPayload.decode(mock_sio.emit.call_args[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is False
        assert body["reason"] == "name_taken"

    async def test_handle_disconnect(self, game, mock_sio):
        """Test player disconnect."""
        game.create_game_session("123456")
        
        # Add a player
        payload = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player", "pin": "123456"}))
        await game.receive_msg("player_id", payload)
        mock_sio.emit.reset_mock()
        
        # Disconnect the player
        await game.handle_disconnect("player_id")
        
        # Player should be removed
        names = await game.player_list.list_names()
        assert len(names) == 0
        
        # Lobby update should be broadcast
        mock_sio.emit.assert_called()


# ============================================================================
# FastAPIGame State Management Tests
# ============================================================================

@pytest.mark.asyncio
class TestFastAPIGameState:
    """Test FastAPIGame state management."""

    async def test_get_player_state_not_connected(self, game):
        """Test getting state for non-existent player."""
        state = await game.get_player_state("nonexistent")
        
        assert state["connected"] is False
        assert "timestamp" in state

    async def test_get_player_state_connected(self, game):
        """Test getting state for connected player."""
        game.create_game_session("123456")
        
        # Add player
        player = Player("player_id", game, "TestPlayer")
        await game.player_list.add(player)
        
        state = await game.get_player_state("player_id")
        
        assert state["connected"] is True
        assert state["playerName"] == "TestPlayer"
        assert state["pin"] == "123456"
        assert state["phase"] == "lobby"

    async def test_update_round_state(self, game):
        """Test updating round state."""
        game.create_game_session("123456")
        
        # Add some players
        await game.player_list.add(Player("p1", game, "Player1"))
        await game.player_list.add(Player("p2", game, "Player2"))
        
        snapshot = {
            "phase": "answering",
            "answeredNames": ["Player1"],
            "answeredIds": []
        }
        
        game.update_round_state(snapshot)
        
        assert game.round_state_snapshot["totalPlayers"] == 2
        assert len(game.round_state_snapshot["statuses"]) == 2
        assert game.round_state_snapshot["statuses"][0]["submitted"] is True
        assert game.round_state_snapshot["statuses"][1]["submitted"] is False

    async def test_get_round_state(self, game):
        """Test getting round state."""
        game.round_state_snapshot = {"phase": "answering"}
        
        state = game.get_round_state()
        
        assert state == {"phase": "answering"}


# ============================================================================
# FastAPIGame Review and Leaderboard Tests
# ============================================================================

@pytest.mark.asyncio
class TestFastAPIGameReviewAndLeaderboard:
    """Test review and leaderboard functionality."""

    async def test_get_review_state_empty(self, game):
        """Test getting review state when empty."""
        state = game.get_review_state()
        
        assert state["total"] == 0
        assert state["index"] == 0
        assert state["current"] is None
        assert state["responses"] == []

    async def test_update_review_payload(self, game, mock_sio):
        """Test updating review payload."""
        responses = [
            {"player": "P1", "answer": "A1"},
            {"player": "P2", "answer": "A2"}
        ]
        
        game.update_review_payload(responses)
        
        assert game.review_payload == responses
        assert game.review_index == 0
        # Wait for async broadcast
        await asyncio.sleep(0.1)
        mock_sio.emit.assert_called()  # Broadcast called

    async def test_set_review_index(self, game):
        """Test setting review index."""
        game.review_payload = [{"p": "1"}, {"p": "2"}, {"p": "3"}]
        game.review_index = 0
        
        result = game.set_review_index(1)
        
        assert result is True
        assert game.review_index == 1

    async def test_set_review_index_bounds(self, game):
        """Test review index bounds checking."""
        game.review_payload = [{"p": "1"}, {"p": "2"}]
        
        # Try to set beyond bounds
        game.set_review_index(5)
        assert game.review_index == 1  # Clamped to max
        
        game.set_review_index(-5)
        assert game.review_index == 0  # Clamped to min

    async def test_move_review_index(self, game):
        """Test moving review index."""
        game.review_payload = [{"p": "1"}, {"p": "2"}, {"p": "3"}]
        game.review_index = 1
        
        result = game.move_review_index(1)
        
        assert result is True
        assert game.review_index == 2

    async def test_set_leaderboard_state(self, game, mock_sio):
        """Test setting leaderboard state."""
        leaderboard = {
            "active": True,
            "players": [{"name": "P1", "score": 100}]
        }
        
        game.set_leaderboard_state(leaderboard)
        
        assert game.leaderboard_payload == leaderboard
        # Wait for async broadcast
        await asyncio.sleep(0.1)
        mock_sio.emit.assert_called()

    async def test_get_leaderboard_state(self, game):
        """Test getting leaderboard state."""
        game.leaderboard_payload = {"active": True}
        
        state = game.get_leaderboard_state()
        
        assert state == {"active": True}

    async def test_broadcast_review_state(self, game, mock_sio):
        """Test broadcasting review state."""
        game.review_payload = [{"player": "P1"}]
        game.review_index = 0
        
        await game.broadcast_review_state()
        
        mock_sio.emit.assert_called_once()
        call_args = mock_sio.emit.call_args[0]
        assert call_args[0] == 'message'
        
        payload = WebsocketPayload.decode(call_args[1])
        assert payload.type == "PM_REVIEW"

    async def test_broadcast_leaderboard_state(self, game, mock_sio):
        """Test broadcasting leaderboard state."""
        game.leaderboard_payload = {"active": True}
        
        await game.broadcast_leaderboard_state()
        
        mock_sio.emit.assert_called_once()
        payload = WebsocketPayload.decode(mock_sio.emit.call_args[0][1])
        assert payload.type == "PM_LEADERBOARD"


# ============================================================================
# FastAPIGame Lifecycle Tests
# ============================================================================

@pytest.mark.asyncio
class TestFastAPIGameLifecycle:
    """Test game lifecycle and loop."""

    async def test_init_handler(self, game, mock_ai):
        """Test initializing round handler."""
        game.init_handler()
        
        assert game.handler is not None
        assert isinstance(game.handler, AsyncRoundHandler)
        assert game.handler.ai_instance == mock_ai

    async def test_start_game(self, game):
        """Test starting the game."""
        game.init_handler()
        
        await game.start_game()
        
        assert game._game_active is True
        assert game._game_task is not None

    async def test_stop_game(self, game):
        """Test stopping the game."""
        game.init_handler()
        await game.start_game()
        await asyncio.sleep(0.1)
        
        await game.stop_game()
        
        assert game._game_active is False
        assert game.round_state_snapshot is None

    async def test_start_game_already_active(self, game):
        """Test starting game when already active."""
        game.init_handler()
        await game.start_game()
        await asyncio.sleep(0.1)
        
        # Try to start again
        await game.start_game()
        
        # Should still be active
        assert game._game_active is True

    async def test_advance_to_next_round(self, game):
        """Test advancing to next round."""
        game.init_handler()
        
        # Create a mock round
        mock_round = Mock()
        mock_round._active = True
        game.handler.current_round = mock_round
        
        result = game.advance_to_next_round()
        
        assert result is True
        assert mock_round._active is False

    async def test_advance_no_current_round(self, game):
        """Test advancing when no current round."""
        game.init_handler()
        
        result = game.advance_to_next_round()
        
        assert result is False


# ============================================================================
# AsyncRoundHandler Tests
# ============================================================================

@pytest.mark.asyncio
class TestAsyncRoundHandler:
    """Test AsyncRoundHandler functionality."""

    async def test_init(self, game, mock_sio, mock_ai):
        """Test handler initialization."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        
        assert handler.game == game
        assert handler.sio == mock_sio
        assert handler.ai_instance == mock_ai
        assert handler.current_round is None

    async def test_try_start_round_no_questions(self, game, mock_sio, mock_ai):
        """Test starting round when no questions available."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        game.create_game_session("123456")
        game.configure_game_session({"questions": []})
        
        await handler.try_start_round()
        
        assert handler.current_round is None

    async def test_try_start_round_success(self, game, mock_sio, mock_ai, sample_questions):
        """Test successfully starting a round."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        game.create_game_session("123456")
        game.configure_game_session({"questions": sample_questions})
        
        # Add a player
        await game.player_list.add(Player("p1", game, "Player1"))
        
        await handler.try_start_round()
        await asyncio.sleep(0.2)  # Allow round to start
        
        assert handler.current_round is not None
        assert isinstance(handler.current_round, AsyncRound)

    async def test_end_round(self, game, mock_sio, mock_ai):
        """Test ending a round."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        
        # Create a mock round
        mock_round = AsyncMock()
        mock_round.on_end = AsyncMock()
        handler.current_round = mock_round
        
        await handler.end_round()
        
        mock_round.on_end.assert_called_once()
        assert handler.current_round is None

    @patch('app.async_round_handler.AsyncRound')
    async def test_receive_msg_async(self, MockAsyncRound, game, mock_sio, mock_ai):
        """Test receiving message from player."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        
        # Create mock round
        mock_round = AsyncMock()
        mock_round.on_msg = AsyncMock()
        handler.current_round = mock_round
        
        player = Player("p1", game, "Player1")
        msg = WebsocketPayload("ANSWER", "test")
        
        await handler.receive_msg_async(player, msg)
        
        mock_round.on_msg.assert_called_once_with(player, msg)


# ============================================================================
# Integration Tests - Full Workflow
# ============================================================================

@pytest.mark.asyncio
class TestFullGameWorkflow:
    """Test complete game workflows."""

    async def test_complete_game_session_workflow(self, game, mock_sio, sample_questions):
        """Test a complete game session from creation to completion."""
        # 1. Create session
        game.create_game_session("123456", answering_time=60)
        assert game.pin == "123456"
        
        # 2. Configure with questions
        game.configure_game_session({"questions": sample_questions})
        assert len(game.session_questions) == 2
        
        # 3. Add players
        await game.player_list.add(Player("p1", game, "Player1"))
        await game.player_list.add(Player("p2", game, "Player2"))
        names = await game.player_list.list_names()
        assert len(names) == 2
        
        # 4. Initialize handler and start game
        game.init_handler()
        await game.start_game()
        await asyncio.sleep(0.1)
        assert game._game_active is True
        
        # 5. Stop game
        await game.stop_game()
        assert game._game_active is False
        
        # 6. Stop session
        game.stop_game_session()
        assert game.pin is None

    async def test_player_join_and_leave_workflow(self, game, mock_sio):
        """Test players joining and leaving during a session."""
        game.create_game_session("123456")
        
        # Player 1 joins
        payload1 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player1", "pin": "123456"}))
        await game.receive_msg("p1", payload1)
        
        names = await game.player_list.list_names()
        assert "Player1" in names
        
        # Player 2 joins
        payload2 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player2", "pin": "123456"}))
        await game.receive_msg("p2", payload2)
        
        names = await game.player_list.list_names()
        assert len(names) == 2
        
        # Player 1 disconnects
        await game.handle_disconnect("p1")
        
        names = await game.player_list.list_names()
        assert len(names) == 1
        assert "Player2" in names

    async def test_review_workflow(self, game, mock_sio):
        """Test complete review workflow."""
        game.create_game_session("123456")
        
        # Setup review data
        responses = [
            {"player": "P1", "answer": "A1", "correct": True},
            {"player": "P2", "answer": "A2", "correct": False},
            {"player": "P3", "answer": "A3", "correct": True}
        ]
        
        # Update review payload
        game.update_review_payload(responses)
        
        # Navigate through reviews
        assert game.review_index == 0
        game.move_review_index(1)
        assert game.review_index == 1
        game.move_review_index(1)
        assert game.review_index == 2
        
        # Try to go past end
        game.move_review_index(1)
        assert game.review_index == 2  # Stays at last
        
        # Go back
        game.move_review_index(-1)
        assert game.review_index == 1

    async def test_leaderboard_workflow(self, game, mock_sio):
        """Test leaderboard display workflow."""
        game.create_game_session("123456")
        
        # Set leaderboard
        leaderboard = {
            "active": True,
            "players": [
                {"name": "P1", "score": 300, "rank": 1},
                {"name": "P2", "score": 200, "rank": 2},
                {"name": "P3", "score": 100, "rank": 3}
            ]
        }
        
        game.set_leaderboard_state(leaderboard)
        await asyncio.sleep(0.1)
        
        # Verify state
        state = game.get_leaderboard_state()
        assert state["active"] is True
        assert len(state["players"]) == 3
        
        # Clear leaderboard
        await game.clear_leaderboard_state(broadcast=True)
        await asyncio.sleep(0.1)
        
        state = game.get_leaderboard_state()
        assert state is None

    async def test_concurrent_player_operations(self, game):
        """Test concurrent player operations."""
        game.create_game_session("123456")
        
        # Add players concurrently
        async def add_player(player_id: str, name: str):
            player = Player(player_id, game, name)
            await game.player_list.add(player)
        
        # Add 5 players concurrently
        tasks = [
            add_player(f"p{i}", f"Player{i}")
            for i in range(5)
        ]
        await asyncio.gather(*tasks)
        
        names = await game.player_list.list_names()
        assert len(names) == 5
        
        # Remove players concurrently
        remove_tasks = [
            game.player_list.remove_with_id(f"p{i}")
            for i in range(3)
        ]
        await asyncio.gather(*remove_tasks)
        
        names = await game.player_list.list_names()
        assert len(names) == 2


# ============================================================================
# Edge Cases and Error Handling
# ============================================================================

@pytest.mark.asyncio
class TestEdgeCases:
    """Test edge cases and error handling."""

    async def test_handshake_bad_json(self, game, mock_sio):
        """Test handshake with invalid JSON."""
        game.create_game_session("123456")
        payload = WebsocketPayload("HANDSHAKE", "not json")
        
        await game.receive_msg("player_id", payload)
        
        sent_payload = WebsocketPayload.decode(mock_sio.emit.call_args[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is False
        assert body["reason"] == "bad_payload"

    async def test_handshake_missing_fields(self, game, mock_sio):
        """Test handshake with missing required fields."""
        game.create_game_session("123456")
        payload = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player"}))  # Missing pin
        
        await game.receive_msg("player_id", payload)
        
        sent_payload = WebsocketPayload.decode(mock_sio.emit.call_args[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is False
        assert body["reason"] == "missing_fields"

    async def test_get_next_question_after_all_consumed(self, game, sample_questions):
        """Test getting questions after all have been consumed."""
        game.create_game_session("123456")
        game.configure_game_session({"questions": sample_questions})
        
        # Consume all questions
        game.get_next_question_bundle()
        game.get_next_question_bundle()
        
        # Try to get another
        bundle = game.get_next_question_bundle()
        assert bundle is None

    async def test_set_review_index_empty_payload(self, game):
        """Test setting review index when payload is empty."""
        result = game.set_review_index(5)
        
        assert result is False
        assert game.review_index == 0

    async def test_move_review_index_empty_payload(self, game):
        """Test moving review index when payload is empty."""
        result = game.move_review_index(1)
        
        assert result is False

    async def test_advance_to_next_round_no_handler(self, game):
        """Test advancing when handler not initialized."""
        result = game.advance_to_next_round()
        
        assert result is False

    async def test_player_reconnection(self, game, mock_sio):
        """Test player reconnection with same ID."""
        game.create_game_session("123456")
        
        # First connection
        payload1 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player", "pin": "123456"}))
        await game.receive_msg("player_id", payload1)
        mock_sio.emit.reset_mock()
        
        # Reconnect with same ID and name
        await game.receive_msg("player_id", payload1)
        
        # Should succeed without creating duplicate
        sent_payload = WebsocketPayload.decode(mock_sio.emit.call_args[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is True
        
        names = await game.player_list.list_names()
        assert len(names) == 1

    async def test_player_name_change(self, game, mock_sio):
        """Test player changing their name."""
        game.create_game_session("123456")
        
        # First connection
        payload1 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "OldName", "pin": "123456"}))
        await game.receive_msg("player_id", payload1)
        mock_sio.emit.reset_mock()
        
        # Reconnect with new name
        payload2 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "NewName", "pin": "123456"}))
        await game.receive_msg("player_id", payload2)
        
        names = await game.player_list.list_names()
        assert "NewName" in names
        assert "OldName" not in names

    async def test_player_name_change_to_taken_name(self, game, mock_sio):
        """Test player trying to change to a name already taken."""
        game.create_game_session("123456")
        
        # Player 1 joins
        payload1 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player1", "pin": "123456"}))
        await game.receive_msg("p1", payload1)
        
        # Player 2 joins
        payload2 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player2", "pin": "123456"}))
        await game.receive_msg("p2", payload2)
        mock_sio.emit.reset_mock()
        
        # Player 2 tries to change name to Player1
        payload3 = WebsocketPayload("HANDSHAKE", json.dumps({"name": "Player1", "pin": "123456"}))
        await game.receive_msg("p2", payload3)
        
        # Should be rejected
        sent_payload = WebsocketPayload.decode(mock_sio.emit.call_args[0][1])
        body = json.loads(sent_payload.body)
        assert body["success"] is False
        assert body["reason"] == "name_taken"

@pytest.mark.asyncio
class TestAdditionalCoverage:
    """Additional tests to improve coverage to 90%+."""

    async def test_receive_non_handshake_message(self, game, mock_sio):
        """Test receiving non-HANDSHAKE message from valid player."""
        game.create_game_session("123456")
        game.init_handler()
        
        # Add player
        player = Player("p1", game, "Player1")
        await game.player_list.add(player)
        
        # Create a mock round
        mock_round = AsyncMock()
        mock_round.on_msg = AsyncMock()
        game.handler.current_round = mock_round
        
        # Send non-HANDSHAKE message
        payload = WebsocketPayload("ANSWER", json.dumps({"answer": "test"}))
        await game.receive_msg("p1", payload)
        
        # Should be passed to round handler
        mock_round.on_msg.assert_called_once()

    async def test_get_player_names_async(self, game):
        """Test getting player names asynchronously."""
        game.create_game_session("123456")
        await game.player_list.add(Player("p1", game, "Player1"))
        await game.player_list.add(Player("p2", game, "Player2"))
        
        # Call async method directly
        names = await game.player_list.list_names()
        
        assert len(names) == 2
        assert "Player1" in names
        assert "Player2" in names

    async def test_update_round_state_none(self, game):
        """Test updating round state to None."""
        game.create_game_session("123456")
        game.round_state_snapshot = {"phase": "answering"}
        
        game.update_round_state(None)
        
        assert game.round_state_snapshot is None

    async def test_clear_leaderboard_no_broadcast(self, game, mock_sio):
        """Test clearing leaderboard without broadcasting."""
        game.leaderboard_payload = {"active": True}
        
        await game.clear_leaderboard_state(broadcast=False)
        
        assert game.leaderboard_payload is None
        # Should not broadcast
        mock_sio.emit.assert_not_called()

    async def test_try_start_round_after_all_questions(self, game, mock_sio, mock_ai, sample_questions):
        """Test trying to start round after all questions consumed."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        game.create_game_session("123456")
        game.configure_game_session({"questions": sample_questions})
        
        # Consume all questions
        game.get_next_question_bundle()
        game.get_next_question_bundle()
        
        # Try to start round - should stop game
        await handler.try_start_round()
        
        # Game should have no current round
        assert handler.current_round is None

    async def test_game_loop_error_handling(self, game, mock_sio):
        """Test game loop handles errors gracefully."""
        game.init_handler()
        game.create_game_session("123456")
        
        await game.start_game()
        await asyncio.sleep(0.2)
        
        # Game should still be active even with no questions
        assert game._game_active is True
        
        await game.stop_game()

    async def test_broadcast_review_state_error_handling(self, game, mock_sio):
        """Test broadcast review state handles errors."""
        # Set invalid review state
        game.review_payload = []
        game.review_index = 5  # Invalid index
        
        # Should not raise exception
        await game.broadcast_review_state()

    async def test_send_to_client_and_all(self, game, mock_sio):
        """Test sending messages to client and all."""
        payload = WebsocketPayload("TEST", "test body")
        
        # Send to specific client
        await game.send_to_client("client_id", payload)
        mock_sio.emit.assert_called_with('message', payload.encode(), room="client_id")
        
        mock_sio.emit.reset_mock()
        
        # Send to all
        await game.send_to_all(payload)
        mock_sio.emit.assert_called_with('message', payload.encode())

    async def test_get_player_state_with_round(self, game):
        """Test getting player state when round is active."""
        game.create_game_session("123456")
        player = Player("p1", game, "Player1")
        await game.player_list.add(player)
        
        # Set round state
        game.round_state_snapshot = {
            "phase": "answering",
            "question": {"title": "Test"}
        }
        
        state = await game.get_player_state("p1")
        
        assert state["phase"] == "answering"
        assert state["round"] is not None

    async def test_set_review_index_no_change(self, game):
        """Test setting review index to same value."""
        game.review_payload = [{"p": "1"}, {"p": "2"}]
        game.review_index = 1
        
        # Set to same index
        result = game.set_review_index(1)
        
        assert result is True
        assert game.review_index == 1

    async def test_end_round_with_no_round(self, game, mock_sio, mock_ai):
        """Test ending round when no round exists."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        
        # Call end_round with no current round
        await handler.end_round()
        
        # Should not raise exception
        assert handler.current_round is None

    async def test_receive_msg_async_no_round(self, game, mock_sio, mock_ai):
        """Test receiving message when no round is active."""
        handler = AsyncRoundHandler(game, mock_sio, mock_ai)
        player = Player("p1", game, "Player1")
        msg = WebsocketPayload("ANSWER", "test")
        
        # Call with no current round
        await handler.receive_msg_async(player, msg)
        
        # Should not raise exception
        assert handler.current_round is None

    async def test_receive_msg_nonexistent_player(self, game, mock_sio):
        """Test receiving non-HANDSHAKE message from nonexistent player."""
        game.create_game_session("123456")
        
        # Send message from player that doesn't exist
        payload = WebsocketPayload("ANSWER", json.dumps({"answer": "test"}))
        result = await game.receive_msg("nonexistent", payload)
        
        # Should return early without error
        assert result is None

    async def test_receive_msg_no_handler(self, game, mock_sio):
        """Test receiving message when handler not initialized."""
        game.create_game_session("123456")
        player = Player("p1", game, "Player1")
        await game.player_list.add(player)
        
        # Don't initialize handler
        payload = WebsocketPayload("ANSWER", json.dumps({"answer": "test"}))
        result = await game.receive_msg("p1", payload)
        
        # Should return without error
        assert result is None

    async def test_game_loop_with_round_disposal(self, game, mock_sio, sample_questions):
        """Test game loop disposes completed rounds."""
        game.create_game_session("123456")
        game.configure_game_session({"questions": sample_questions})
        game.init_handler()
        
        await game.start_game()
        await asyncio.sleep(0.1)
        
        # Manually create a completed round using AsyncMock
        mock_round = AsyncMock()
        mock_round.can_dispose = Mock(return_value=True)
        mock_round._active = False
        mock_round.on_end = AsyncMock()
        game.handler.current_round = mock_round
        
        # Wait for game loop to dispose it
        await asyncio.sleep(0.3)
        
        # Round should be disposed
        assert game.handler.current_round is None
        
        await game.stop_game()

    async def test_peek_next_question_at_end(self, game, sample_questions):
        """Test peeking at next question when at the end."""
        game.create_game_session("123456")
        game.configure_game_session({"questions": sample_questions})
        
        # Consume all questions
        game.get_next_question_bundle()
        game.get_next_question_bundle()
        
        # Peek should return None
        result = game.peek_next_question()
        assert result is None

    async def test_configure_game_session_none_payload(self, game):
        """Test configuring game with None payload."""
        game.create_game_session("123456")
        
        game.configure_game_session(None, answering_time=45)
        
        assert game.session_payload == {}
        assert game.session_questions == []
        assert game.answering_time == 45

    async def test_configure_game_session_invalid_questions(self, game):
        """Test configuring game with invalid questions format."""
        game.create_game_session("123456")
        
        # Provide questions as a non-list
        game.configure_game_session({"questions": "not a list"})
        
        assert game.session_questions == []

    async def test_stop_game_session_broadcasts_lobby(self, game, mock_sio):
        """Test stop_game_session broadcasts lobby update."""
        game.create_game_session("123456")
        await game.player_list.add(Player("p1", game, "Player1"))
        mock_sio.emit.reset_mock()
        
        game.stop_game_session()
        
        # Wait for async broadcast
        await asyncio.sleep(0.1)
        # Should have broadcast lobby update
        assert mock_sio.emit.called

