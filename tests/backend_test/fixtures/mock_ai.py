"""
Mock AIContract for testing AI-dependent routes.

This module provides MockAI that implements the AIContract interface
without making real API calls to Vertex AI.
"""
import asyncio
import json
from typing import Tuple, List, Dict, Any
from unittest.mock import Mock


class MockPlayer:
    """Mock Player object for AI testing."""

    def __init__(self, player_id: str, display_name: str):
        self.ID = player_id
        self.display_name = display_name


class MockAI:
    """
    Mock implementation of AIContract for testing.

    This mock allows tests to:
    - Set canned responses for queries
    - Track what prompts were sent
    - Simulate AI response delays
    - Simulate AI errors
    """

    def __init__(self):
        self.query_queue: List[Tuple[MockPlayer, str]] = []
        self.response_queue: asyncio.Queue = asyncio.Queue()
        self.canned_responses: Dict[str, str] = {}
        self.default_response: Dict[str, Any] = {
            "score": 85,
            "total_score": 100,
            "explanation": "Good answer with room for improvement.",
            "mission_debriefing": {
                "criteria_breakdown": [
                    {
                        "criterion": "Understanding of concept",
                        "points_earned": 20,
                        "points_possible": 25,
                        "feedback": "Demonstrated solid understanding."
                    },
                    {
                        "criterion": "Application of knowledge",
                        "points_earned": 40,
                        "points_possible": 50,
                        "feedback": "Applied knowledge effectively."
                    },
                    {
                        "criterion": "Completeness",
                        "points_earned": 25,
                        "points_possible": 25,
                        "feedback": "Answer was complete."
                    }
                ]
            }
        }
        self._simulate_delay = False
        self._should_error = False
        self._error_message = "Mock AI error"

    async def send_query(self, player, prompt: str):
        """
        Mock sending a query to AI.

        Args:
            player: Player object (can be MockPlayer or real Player)
            prompt: The prompt string
        """
        # Track the query
        self.query_queue.append((player, prompt))

        # Simulate processing delay if enabled
        if self._simulate_delay:
            await asyncio.sleep(0.1)

        # Simulate error if enabled
        if self._should_error:
            error_response = {
                "error": self._error_message,
                "raw_response": "",
                "error_details": "Simulated AI error for testing"
            }
            await self.response_queue.put((player, json.dumps(error_response)))
            return

        # Return canned response if available for this player
        player_key = getattr(player, 'display_name', str(player))
        if player_key in self.canned_responses:
            response = self.canned_responses[player_key]
        else:
            response = json.dumps(self.default_response)

        await self.response_queue.put((player, response))

    async def get_response(self) -> Tuple[Any, str]:
        """
        Get next response from the queue.

        Returns:
            Tuple[Player, str]: (player, JSON response string)

        Raises:
            Exception: If queue is empty
        """
        if self.response_queue.empty():
            raise Exception("No messages in queue")

        return await self.response_queue.get()

    def has_response(self) -> bool:
        """Check if responses are available."""
        return not self.response_queue.empty()

    def set_response_for_player(self, player_name: str, response: Dict[str, Any]):
        """
        Set a canned response for a specific player.

        Args:
            player_name: The player's display name
            response: The response dict (will be JSON-encoded)
        """
        self.canned_responses[player_name] = json.dumps(response)

    def set_default_response(self, response: Dict[str, Any]):
        """
        Set the default response for all queries.

        Args:
            response: The response dict (will be JSON-encoded)
        """
        self.default_response = response

    def enable_delay(self, enabled: bool = True):
        """
        Enable/disable simulated processing delay.

        Args:
            enabled: Whether to simulate delay
        """
        self._simulate_delay = enabled

    def simulate_error(self, should_error: bool = True, error_message: str = "Mock AI error"):
        """
        Configure mock to return errors.

        Args:
            should_error: Whether to return errors
            error_message: The error message to return
        """
        self._should_error = should_error
        self._error_message = error_message

    def get_queries(self) -> List[Tuple[Any, str]]:
        """
        Get all queries that were sent.

        Returns:
            List of (player, prompt) tuples
        """
        return self.query_queue.copy()

    def get_query_count(self) -> int:
        """Get the number of queries sent."""
        return len(self.query_queue)

    def reset(self):
        """Reset the mock state."""
        self.query_queue.clear()
        self.response_queue = asyncio.Queue()
        self.canned_responses.clear()
        self._simulate_delay = False
        self._should_error = False
        self.default_response = {
            "score": 85,
            "total_score": 100,
            "explanation": "Good answer with room for improvement.",
            "mission_debriefing": {
                "criteria_breakdown": [
                    {
                        "criterion": "Understanding of concept",
                        "points_earned": 20,
                        "points_possible": 25,
                        "feedback": "Demonstrated solid understanding."
                    },
                    {
                        "criterion": "Application of knowledge",
                        "points_earned": 40,
                        "points_possible": 50,
                        "feedback": "Applied knowledge effectively."
                    },
                    {
                        "criterion": "Completeness",
                        "points_earned": 25,
                        "points_possible": 25,
                        "feedback": "Answer was complete."
                    }
                ]
            }
        }
