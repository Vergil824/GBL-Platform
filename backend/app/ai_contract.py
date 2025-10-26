"""
    AI Contract interface and VertexAI implementation.
    Fully async version using asyncio instead of threading.
"""
import abc
import asyncio
import json
from typing import Tuple, Dict

try:
    import google.genai as genai
    import google.genai.types as types
except ImportError:
    print("Warning: google.genai not installed. AI features will be disabled.")
    genai = None
    types = None

from game.Player import Player
from app.prompt import get_prompt


class AIContract(abc.ABC):
    """
    Abstract Base Class for AI interaction.
    Defines contract for sending queries to AI and receiving responses.
    Fully async implementation.
    """
    
    @abc.abstractmethod
    async def send_query(self, player: Player, prompt: str):
        """
        Queries the AI with the given prompt asynchronously.
        AI responses are buffered in internal queue for later retrieval.

        Args:
            player (Player): Player object to correlate response.
            prompt (str): Query string to send to AI.
        """
        
    @abc.abstractmethod
    async def get_response(self) -> Tuple[Player, str]:
        """
        Fetches content from response buffer asynchronously.

        Returns:
            Tuple[Player, str]: (player, AI response as JSON string).

        Raises:
            Exception: If response buffer is empty.
        """
        
    @abc.abstractmethod
    def has_response(self) -> bool:
        """
        Checks if there are any buffered AI responses available.
        (Synchronous for quick polling)

        Returns:
            bool: True if buffered messages exist.
        """


class VertexAI(AIContract):
    """
    Async implementation of AIContract for Google Vertex AI.
    Uses asyncio instead of threading for better FastAPI integration.
    Handles multiple model endpoints (round-robin) and processes
    AI responses in structured JSON format.
    """
    
    def __init__(self):
        """Initialize VertexAI client, endpoints, and response queue."""
        # Use asyncio.Queue instead of queue.Queue
        self.responses: asyncio.Queue[Tuple[Player, str]] = asyncio.Queue()
        self._endpoint_lock = asyncio.Lock()

        if genai is None:
            raise ImportError("google.genai is not installed. Install with: pip install google-genai")

        # Set up Vertex AI client
        self.client = genai.Client(
            vertexai=True,
            project="767097193836",
            location="us-central1",
        )

        self.current_endpoint = 0
        self.endpoints = [
            #"projects/767097193836/locations/us-central1/models/6535818172895854592",
            "projects/767097193836/locations/us-central1/endpoints/5766273283150315520",
            "projects/767097193836/locations/us-central1/endpoints/7414027796814495744"
        ]

        # Get system prompt
        system_prompt = get_prompt()

        self.generate_content_config = types.GenerateContentConfig(
            system_instruction=system_prompt,
            temperature=1,
            top_p=1,
            seed=42,
            max_output_tokens=65535,
            safety_settings=[
                types.SafetySetting(
                    category="HARM_CATEGORY_HATE_SPEECH",
                    threshold="OFF"
                ),
                types.SafetySetting(
                    category="HARM_CATEGORY_DANGEROUS_CONTENT",
                    threshold="OFF"
                ),
                types.SafetySetting(
                    category="HARM_CATEGORY_SEXUALLY_EXPLICIT",
                    threshold="OFF"
                ),
                types.SafetySetting(
                    category="HARM_CATEGORY_HARASSMENT",
                    threshold="OFF"
                )
            ],
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(
                thinking_budget=-1,
            ),
        )
    
    def _parse_ai_response(self, response_text: str) -> dict:
        """
        Parse raw AI response text into standardized dict format.

        Args:
            response_text (str): Raw text response from AI.

        Returns:
            dict: Parsed AI response.
        
        Raises:
            ValueError: If parsing fails.
        """
        try:
            ai_json = json.loads(response_text)
            if isinstance(ai_json, dict):
                return ai_json
            raise ValueError("AI response is not a dict")
        except json.JSONDecodeError as e:
            raise ValueError(f"Failed to parse AI response: {e}")
    
    async def _message_handler(self, player: Player, prompt: str):
        """
        Async handler that queries AI API.
        Selects endpoint round-robin, sends prompt, accumulates streaming response,
        and places final JSON response into responses queue.

        Args:
            player (Player): Player object to tag response.
            prompt (str): Query string for AI.
        """
        # Round-robin endpoint selection (async lock)
        async with self._endpoint_lock:
            self.current_endpoint = (self.current_endpoint + 1) % len(self.endpoints)
        model = self.endpoints[self.current_endpoint]

        # Accumulate complete response from streaming chunks
        complete_response = ""
        
        try:
            # Run the synchronous streaming API in executor to avoid blocking
            loop = asyncio.get_event_loop()
            
            # Define sync function to call streaming API
            def _sync_stream():
                response_text = ""
                for chunk in self.client.models.generate_content_stream(
                    model=model,
                    contents=prompt,
                    config=self.generate_content_config,
                ):
                    if not chunk.candidates or not chunk.candidates[0].content or not chunk.candidates[0].content.parts:
                        continue
                    response_text += chunk.text
                return response_text
            
            # Run in executor to not block event loop
            complete_response = await loop.run_in_executor(None, _sync_stream)
            
            # Parse structured response into required JSON format
            parsed_response = self._parse_ai_response(complete_response)
            json_response = json.dumps(parsed_response)
            # Tag with player object to avoid mismatches
            await self.responses.put((player, json_response))
            
        except Exception as e:
            # If parsing fails, put raw response with error info
            print(f"[VertexAI] AI response error for {player.display_name}: {e}")
            print(f"[VertexAI] Raw response: '{complete_response}'")
            
            # Create a fallback response with minimal score
            fallback_response = {
                "SESSION LOG": "AI Processing Error",
                "THE PLAYER'S MOVE": f"Player submitted an answer but AI processing failed: {str(e)}",
                "AI NARRATOR": "The AI grading system encountered an error while processing this response. This may be due to content filters or technical issues.",
                "OUTCOME": "PROCESSING ERROR",
                "SCORE": 0,
                "MISSION DEBRIEFING": {
                    "Overall Analysis": "AI grading failed due to technical issues. Manual review may be required.",
                    "Rubric Breakdown": ["AI processing error - unable to evaluate response"]
                },
                "SURVIVAL TIP": "Technical difficulties can happen. The important thing is to keep learning!",
                "error": "Failed to parse AI response",
                "raw_response": complete_response,
                "error_details": str(e)
            }
            await self.responses.put((player, json.dumps(fallback_response)))

    def has_response(self) -> bool:
        """Check if responses are available (synchronous for quick polling)."""
        return not self.responses.empty()
    
    async def get_response(self) -> Tuple[Player, str]:
        """
        Get next response from queue asynchronously.
        
        Returns:
            Tuple[Player, str]: (player, JSON response string)
        
        Raises:
            Exception: If queue is empty.
        """
        if self.responses.empty():
            raise Exception("No messages in queue")
        
        return await self.responses.get()
    
    async def send_query(self, player: Player, prompt: str):
        """
        Send query to AI as async task (non-blocking).
        
        Args:
            player (Player): Player object for correlation.
            prompt (str): Query prompt.
        """
        # Create async task instead of thread
        asyncio.create_task(self._message_handler(player, prompt))
        print(f"[VertexAI] Query sent for {player.display_name}")

