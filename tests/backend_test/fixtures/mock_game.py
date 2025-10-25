"""
Mock FastAPIGame for route testing.

This module provides MockGame and MockRound classes that mimic
the behavior of the real game objects without requiring actual
Socket.IO connections or game state.
"""
from unittest.mock import Mock, AsyncMock
from typing import Optional, Dict, List, Any


class MockRound:
    """Mock AsyncRound for testing."""

    def __init__(self, round_state: str = "READING"):
        self.round_state = round_state
        self.question_meta = {"index": 1, "total": 5}
        self._active = True

    def can_dispose(self) -> bool:
        """Check if round can be disposed."""
        return not self._active

    def tutor_show_results(self):
        """Simulate tutor showing results."""
        self.round_state = "RESULTS"

    def tutor_next_question(self):
        """Simulate tutor advancing to next question."""
        self._active = False

    def tutor_force_end(self):
        """Simulate tutor force-ending the round."""
        self._active = False


class MockRoundHandler:
    """Mock AsyncRoundHandler for testing."""

    def __init__(self):
        self.current_round: Optional[MockRound] = None

    async def try_start_round(self):
        """Start a new mock round."""
        self.current_round = MockRound("READING")


class MockGame:
    """
    Mock FastAPIGame for route testing.

    This mock tracks method calls and allows setting state for tests.
    Use the spy methods (e.g., create_game_session.called) to verify
    that routes are calling the correct game methods.
    """

    def __init__(self):
        # Game state attributes
        self.pin: Optional[str] = None
        self.answering_time: Optional[int] = None
        self.session_payload: Dict = {}
        self.session_questions: List = []
        self._question_pointer: int = 0
        self.round_state_snapshot: Optional[Dict] = None
        self.review_payload: List[Dict] = []
        self.review_index: int = 0
        self.leaderboard_payload: Optional[Dict] = None
        self._game_active: bool = False

        # Mock handler
        self.handler: MockRoundHandler = MockRoundHandler()

        # Mock AI instance
        self.ai_instance = None

        # Mock player list
        self.player_list = Mock()
        self.player_list.players = []
        self.player_list.list_names = AsyncMock(return_value=[])

        # Spy on method calls using Mock
        self.create_game_session = Mock(side_effect=self._create_game_session)
        self.stop_game_session = Mock(side_effect=self._stop_game_session)
        self.configure_game_session = Mock(side_effect=self._configure_game_session)
        self.init_handler = Mock(side_effect=self._init_handler)
        self.start_game = AsyncMock(side_effect=self._start_game)
        self.stop_game = AsyncMock(side_effect=self._stop_game)
        self.get_round_state = Mock(side_effect=self._get_round_state)
        self.get_review_state = Mock(side_effect=self._get_review_state)
        self.get_leaderboard_state = Mock(side_effect=self._get_leaderboard_state)
        self.set_leaderboard_state = Mock(side_effect=self._set_leaderboard_state)
        self.set_review_index = Mock(side_effect=self._set_review_index)
        self.move_review_index = Mock(side_effect=self._move_review_index)
        self.update_review_payload = Mock(side_effect=self._update_review_payload)
        self.advance_to_next_round = Mock(side_effect=self._advance_to_next_round)
        self.get_player_names = Mock(side_effect=self._get_player_names)
        self.peek_next_question = Mock(side_effect=self._peek_next_question)
        self.get_next_question_bundle = Mock(side_effect=self._get_next_question_bundle)
        self.send_to_all = AsyncMock()
        self.broadcast_review_state = AsyncMock()
        self.broadcast_leaderboard_state = AsyncMock()

    # Implementation methods (actual behavior)

    def _create_game_session(self, pin: str, answering_time: Optional[int] = None):
        """Create a game session."""
        if not isinstance(pin, str) or len(pin) != 6:
            raise ValueError("PIN must be 6-character string")
        self.pin = pin
        self.answering_time = answering_time
        self.session_payload = {}
        self.session_questions = []
        self._question_pointer = 0

    def _stop_game_session(self):
        """Stop the game session."""
        self.pin = None
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0

    def _configure_game_session(self, payload: dict, answering_time: Optional[int] = None):
        """Configure game session with questions."""
        self.session_payload = payload or {}
        questions = self.session_payload.get("questions") or []
        self.session_questions = questions if isinstance(questions, list) else []
        self._question_pointer = 0
        if answering_time is not None:
            self.answering_time = answering_time
        if self.answering_time is None:
            self.answering_time = 60

    def _init_handler(self):
        """Initialize the round handler."""
        self.handler = MockRoundHandler()

    async def _start_game(self):
        """Start the game."""
        self._game_active = True

    async def _stop_game(self):
        """Stop the game."""
        self._game_active = False
        if self.handler:
            self.handler.current_round = None

    def _get_round_state(self) -> Optional[Dict]:
        """Get current round state."""
        return self.round_state_snapshot

    def _get_review_state(self) -> Dict:
        """Get current review state."""
        total = len(self.review_payload)
        current = self.review_payload[self.review_index] if total else None
        return {
            "responses": self.review_payload,
            "index": self.review_index if total else 0,
            "total": total,
            "current": current,
        }

    def _get_leaderboard_state(self) -> Optional[Dict]:
        """Get current leaderboard state."""
        return self.leaderboard_payload

    def _set_leaderboard_state(self, payload: Optional[Dict]):
        """Set leaderboard state."""
        self.leaderboard_payload = payload or {}

    def _set_review_index(self, index: int) -> bool:
        """Set review index."""
        if not self.review_payload:
            return False
        total = len(self.review_payload)
        index = max(0, min(index, total - 1))
        if index != self.review_index:
            self.review_index = index
        return True

    def _move_review_index(self, delta: int) -> bool:
        """Move review index by delta."""
        if not self.review_payload:
            return False
        return self._set_review_index(self.review_index + delta)

    def _update_review_payload(self, payload: List[Dict]):
        """Update review payload."""
        if payload:
            self.review_payload = list(payload)
            self.review_index = 0
        else:
            self.review_payload = []
            self.review_index = 0

    def _advance_to_next_round(self) -> bool:
        """Advance to next round."""
        if not self.handler or not self.handler.current_round:
            return False
        self.handler.current_round._active = False
        return True

    def _get_player_names(self) -> List[str]:
        """Get list of player names."""
        return [p.display_name for p in self.player_list.players]

    def _peek_next_question(self):
        """Peek at next question without consuming."""
        total = len(self.session_questions)
        if self._question_pointer >= total:
            return None
        return self.session_questions[self._question_pointer]

    def _get_next_question_bundle(self):
        """Get next question bundle."""
        total = len(self.session_questions)
        if self._question_pointer >= total:
            return None

        entry = self.session_questions[self._question_pointer]
        self._question_pointer += 1

        meta = {
            "index": self._question_pointer,
            "total": total
        }

        return {
            "question": entry,
            "meta": meta
        }

    def reset_mock(self):
        """Reset all mock call counts and state."""
        self.create_game_session.reset_mock()
        self.stop_game_session.reset_mock()
        self.configure_game_session.reset_mock()
        self.init_handler.reset_mock()
        self.start_game.reset_mock()
        self.stop_game.reset_mock()
        self.get_round_state.reset_mock()
        self.get_review_state.reset_mock()
        self.get_leaderboard_state.reset_mock()
        self.set_leaderboard_state.reset_mock()
        self.set_review_index.reset_mock()
        self.move_review_index.reset_mock()
        self.update_review_payload.reset_mock()
        self.advance_to_next_round.reset_mock()
        self.get_player_names.reset_mock()
        self.peek_next_question.reset_mock()
        self.get_next_question_bundle.reset_mock()
        self.send_to_all.reset_mock()
        self.broadcast_review_state.reset_mock()
        self.broadcast_leaderboard_state.reset_mock()
