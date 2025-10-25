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
            "SESSION LOG": "The Shadows in the Backlog",
            "THE PLAYER'S MOVE": (
                "Faced with a development jungle where crucial infrastructure work was being swallowed "
                "by the quicksand of 'feature pressure,' the player, Vergil, refused to let his team "
                "operate in the dark. He proposed a radical act of transparency: making the invisible visible. "
                "He advocated for treating foundational tasks—architecture, research, and technical debt—not as "
                "afterthoughts hidden in other tickets, but as first-class citizens in the backlog. These 'enabler stories' "
                "would have their own value, their own acceptance criteria, and their own place in the sprint, ensuring that "
                "the team was building not just for today, but for a sustainable future."
            ),
            "AI NARRATOR": (
                "The effect was immediate and profound. The once-murky backlog, a swamp of poorly defined feature requests, "
                "became a clear, strategic map. Stakeholders, who had previously only understood feature points, could now see "
                "a direct link between an 'enabler' story for a new database and the fast-loading user dashboard they craved. "
                "The team's planning sessions transformed from tense guessing games into mature, data-driven conversations about "
                "trade-offs. By making the cost of long-term health visible, Vergil empowered the entire team to make smarter decisions, "
                "resulting in a more predictable velocity and a far more robust final product."
            ),
            "OUTCOME": "MISSION SUCCESS",
            "SCORE": "100",
            "MISSION DEBRIEFING": {
                "Overall Analysis": (
                    "This is a flawless response. The player has provided a comprehensive, well-articulated, and textbook-perfect "
                    "solution to a common and difficult Agile challenge. The answer demonstrates not just knowledge of the terms, "
                    "but a deep, practical understanding of the underlying principles of value delivery and sustainable pace."
                ),
                "Rubric Breakdown": [
                    "Clarity and Viability of Solution (40/40 pts): The proposed solution is exceptionally clear and actionable. "
                    "The player describes not just what to do (create enabler stories) but how to do it effectively (give them clear "
                    "outcomes, link to features, schedule them alongside value stories).",
                    "Value-Orientation (30/30 pts): The answer is relentlessly focused on value. It brilliantly connects seemingly "
                    "non-valuable technical work back to the ultimate business value it enables, which is the key to getting stakeholder buy-in.",
                    "Agile Principles (20/20 pts): This response is a masterclass in Agile principles. It champions Transparency "
                    "(making all work visible), Sustainable Pace (balancing short and long-term needs), and Simplicity (by providing "
                    "a clean way to manage complexity).",
                    "Terminology (10/10 pts): The player's use of Agile and SAFe terminology—'enabler stories,' 'spikes,' 'cadence'—"
                    "is precise and correct. They are not just buzzwords; they are used in the proper context to build a coherent strategy."
                ],
            },
            "SURVIVAL TIP": (
                "In the jungle of development, the work that is not visible on the backlog does not exist. "
                "To build a sustainable path, you must make the foundational work a first-class citizen."
            ),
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
            "SESSION LOG": "The Shadows in the Backlog",
            "THE PLAYER'S MOVE": (
                "Faced with a development jungle where crucial infrastructure work was being swallowed "
                "by the quicksand of 'feature pressure,' the player, Vergil, refused to let his team "
                "operate in the dark. He proposed a radical act of transparency: making the invisible visible. "
                "He advocated for treating foundational tasks—architecture, research, and technical debt—not as "
                "afterthoughts hidden in other tickets, but as first-class citizens in the backlog. These 'enabler stories' "
                "would have their own value, their own acceptance criteria, and their own place in the sprint, ensuring that "
                "the team was building not just for today, but for a sustainable future."
            ),
            "AI NARRATOR": (
                "The effect was immediate and profound. The once-murky backlog, a swamp of poorly defined feature requests, "
                "became a clear, strategic map. Stakeholders, who had previously only understood feature points, could now see "
                "a direct link between an 'enabler' story for a new database and the fast-loading user dashboard they craved. "
                "The team's planning sessions transformed from tense guessing games into mature, data-driven conversations about "
                "trade-offs. By making the cost of long-term health visible, Vergil empowered the entire team to make smarter decisions, "
                "resulting in a more predictable velocity and a far more robust final product."
            ),
            "OUTCOME": "MISSION SUCCESS",
            "SCORE": "100",
            "MISSION DEBRIEFING": {
                "Overall Analysis": (
                    "This is a flawless response. The player has provided a comprehensive, well-articulated, and textbook-perfect "
                    "solution to a common and difficult Agile challenge. The answer demonstrates not just knowledge of the terms, "
                    "but a deep, practical understanding of the underlying principles of value delivery and sustainable pace."
                ),
                "Rubric Breakdown": [
                    "Clarity and Viability of Solution (40/40 pts): The proposed solution is exceptionally clear and actionable. "
                    "The player describes not just what to do (create enabler stories) but how to do it effectively (give them clear "
                    "outcomes, link to features, schedule them alongside value stories).",
                    "Value-Orientation (30/30 pts): The answer is relentlessly focused on value. It brilliantly connects seemingly "
                    "non-valuable technical work back to the ultimate business value it enables, which is the key to getting stakeholder buy-in.",
                    "Agile Principles (20/20 pts): This response is a masterclass in Agile principles. It champions Transparency "
                    "(making all work visible), Sustainable Pace (balancing short and long-term needs), and Simplicity (by providing "
                    "a clean way to manage complexity).",
                    "Terminology (10/10 pts): The player's use of Agile and SAFe terminology—'enabler stories,' 'spikes,' 'cadence'—"
                    "is precise and correct. They are not just buzzwords; they are used in the proper context to build a coherent strategy."
                ],
            },
            "SURVIVAL TIP": (
                "In the jungle of development, the work that is not visible on the backlog does not exist. "
                "To build a sustainable path, you must make the foundational work a first-class citizen."
            ),
        }
