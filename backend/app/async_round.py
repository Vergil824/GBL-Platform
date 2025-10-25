"""
    Async version of the Round class.
    Handles round phases:
    - Reading -> Answering -> Results using async/await
    - Includes AI grading integration for player responses
"""
import asyncio
import json
import time
from typing import Dict, List, Optional, Set

from app.WebsocketPayload import WebsocketPayload
from app.models import AIResponse
from game.Player import Player


class AsyncRound:
    """
        Async round.
        Phases are hybrid:
        - Some advance automatically
        - Some wait for the tutor to advance
        Current Phases:
        - READING -> ANSWERING -> WAITING_FOR_TUTOR -> RESULTS
    """

    def __init__(self, async_round_handler, players: List[Player], **kwargs):
        self.async_round_handler = async_round_handler
        self.existing_players = players
        self.sio = kwargs.get("sio")

        # Timing configurations
        self.READING_TIME = 5 # Fixed for testing TODO: Make configurable
        self.ANSWERING_TIME = kwargs.get("answering_time", 60)

        # The actual question data
        self.question_payload = kwargs.get("question_payload", {})
        self.question_meta = kwargs.get("question_meta", {})

        # Store Round state and responses
        self.round_state = "READING"
        self.player_responses: Dict[Player, any] = {}
        self.response_order: List[Player] = []

        # AI grading integration
        self.ai_instance = kwargs.get("ai_instance")  # VertexAI instance
        self.ai_responses: Dict[Player, AIResponse] = {}
        self.pending_ai_responses: Set[Player] = set()

        # Timestamps
        self.start_timestamp = time.time() # During READING
        self.answer_start = self.start_timestamp # During ANSWERING
        self.results_start = self.start_timestamp # During RESULTS

        # Tutor control flags
        self._waiting_for_tutor_results = True # Pause after ANSWERING
        self._waiting_for_next_question = True # Pause after RESULTS

        self._active = True
        self._phase_task: Optional[asyncio.Task] = None
    

    def can_dispose(self) -> bool:
        """Check if round is finished."""
        return not self._active
    

    async def start(self):
        """
            Start the round and handle all phase transitions.
            Includes tutor control points.
        """
        print(f"[AsyncRound] Starting - Question {self.question_meta.get('index')}")

        # clear previous states
        game = self.async_round_handler.game
        game.review_payload = []
        game.review_index = 0

        # Phase 1: Reading time (auto-advances)
        await self.phase_reading()

        # Phase 2: Answering time (auto-advances)
        if self._active:
            await self.phase_answering()

        # Phase 3: Wait for tutor to click "Show Results"
        if self._active:
            await self.phase_waiting_for_tutor()
        
        # Phase 4: Results (Show student responses)
        if self._active:
            await self.phase_results()

        # Phase 5: Wait for tutor to click "Next Question"
        if self._active:
            await self.phase_waiting_for_next()
        
        # Round done
        self._active = False
        print(f"[AsyncRound] Complete - Question {self.question_meta.get('index')}")

    
    async def phase_reading(self):
        """Reading phase - show the question (5s)"""

        self.round_state = "READING"
        self.start_timestamp = time.time()

        print(f"[AsyncRound] READING phase ({self.READING_TIME}s)")

        # Broadcast question to all players
        payload = {
            "time": self.READING_TIME,
            "answeringTime": self.ANSWERING_TIME,
            "qn": self.question_payload,
            "questionMeta": self.question_meta,
            "issuedAt": self.start_timestamp
        }

        msg = WebsocketPayload("PM_QN", json.dumps(payload))
        for player in self.existing_players:
            await self.send_to_player(player, msg)
        
        # update state
        self._notify_state()

        # wait for reading time (non-blocking)
        if self.READING_TIME > 0:
            await asyncio.sleep(self.READING_TIME)
    

    async def phase_answering(self):
        """
            Answering phase - collect responses.
            Auto-advances after timeout.
        """

        self.round_state = "ANSWERING"
        self.answer_start = time.time()
        self.response_order = []

        print(f"[AsyncRound] ANSWERING phase ({self.ANSWERING_TIME}s)")

        # Tell players its time to submit answers
        payload = {
            "answeringTime": self.ANSWERING_TIME,
            "issuedAt": self.answer_start
        }

        pload = WebsocketPayload("PM_SUBM", json.dumps(payload))
        
        for p in self.existing_players:
            await self.send_to_player(p, pload)
        
        self._notify_state()

        # Wait for answering time or all players to submit
        start_time = time.time()
        while (time.time() - start_time < self.ANSWERING_TIME):
            # Check if all players submitted (only if there are players)
            if len(self.existing_players) > 0 and len(self.player_responses) >= len(self.existing_players):
                print(f"[AsyncRound] All players submitted! Moving to waiting phase.")
                break

            # Check every 0.5s
            await asyncio.sleep(0.5)
        
        # Time's up - auto-submit for students who didn't answer
        await self._auto_submit_missing_players()

        # If AI grading is enabled and question type is 'plain', wait for all AI responses
        if self.ai_instance and (self.question_payload.get("type") == "plain"):
            print(f"[AsyncRound] Waiting for AI responses...")
            await self._wait_for_ai_responses()

    
    async def _auto_submit_missing_players(self):
        """
            Auto-submit blank answers for students who didn't answer.
        """
        for player in self.existing_players:
            if player not in self.player_responses:
                # Submit a blank answer
                self.player_responses[player] = ""
                self.response_order.append(player)
                print(f"[AsyncRound] Auto-submitted blank for {player.display_name}")
        
        self._notify_state()

    
    async def phase_waiting_for_tutor(self):
        """
            Wait for tutor to click "Show Results"
        """
        self.round_state = "WAITING_FOR_TUTOR"
        self._notify_state()

        print(f"[AsyncRound] WAITING_FOR_TUTOR phase - paused")

        # Wait indefinitely until tutor signals
        while self._waiting_for_tutor_results and self._active:
            await asyncio.sleep(0.5)

        print(f"[AsyncRound] Tutor clicked 'Show Results' - advancing to RESULTS")
    

    async def phase_results(self):
        """Results phase - show responses with AI grading"""
        self.round_state = "RESULTS"
        self.results_start = time.time()

        print(f"[AsyncRound] RESULTS phase")

        # Collect results with AI grading if available
        results = []
        for player in self.response_order:
            response = self.player_responses.get(player)
            if response is None:
                continue

            body_text = response
            if isinstance(response, dict):
                body_text = response.get("answer") or response.get("body") or json.dumps(response)
            
            result_entry = {
                "name": player.display_name,
                "body": body_text
            }

            # Include AI grading if available
            if player in self.ai_responses:
                ai_resp = self.ai_responses[player]
                result_entry["ai_grading"] = ai_resp.to_dict()
            
            results.append(result_entry)

        # Broadcast results to students (optional - for "See Tutor's screen" page)
        
        payload = WebsocketPayload("PM_RESP", json.dumps(results))
        for p in self.existing_players:
            await self.send_to_player(p, payload)
        
        
        # Update game review payload for tutor
        game = self.async_round_handler.game
        game.review_payload = results
        game.review_index = 0
        await game.broadcast_review_state()

        self._notify_state()

    
    async def phase_waiting_for_next(self):
        """Wait for tutor to click 'Next Question'"""
        print(f"[AsyncRound] Waiting for tutor to click 'Next Question'")

        # Results are already show, so we wait for next signal
        while self._waiting_for_next_question and self._active:
            await asyncio.sleep(0.5)

        print(f"[AsyncRound] Tutor clicked 'Next Question' - round ending")


    def tutor_show_results(self):
        """Called by tutor endpoint when 'Show Results' is clicked"""
        print(f"[AsyncRound] Tutor triggered 'Show Results'")
        self._waiting_for_tutor_results = False

    
    def tutor_next_question(self):
        """Called by tutor endpoint when 'Next Question' is clicked"""
        print(f"[AsyncRound] Tutor triggered 'Next Question'")
        self._waiting_for_next_question = False

    
    def tutor_force_end(self):
        """Called by tutor endpoint when 'End Game' is clicked"""
        print(f"[AsyncRound] Tutor force-ended round")
        self._active = False
        self._waiting_for_tutor_results = False
        self._waiting_for_next_question = False


    async def on_msg(self, sender: Player, content: WebsocketPayload):
        """Handle player message (submission)"""
        if content.type == "PM_SUBM":
            # Only accept submissions during the ANSWERING phase
            if self.round_state != "ANSWERING":
                print(f"[AsyncRound] Ignoring submission from {sender.display_name} (wrong phase: {self.round_state})")
                return
            
            try:
                parsed = json.loads(content.body)
            except Exception:
                parsed = content.body
            
            # Record submission (idempotent)
            first_entry = sender not in self.player_responses
            self.player_responses[sender] = parsed

            if first_entry:
                self.response_order.append(sender)
                print(f"[AsyncRound] {sender.display_name} submitted ({len(self.player_responses)}/{len(self.existing_players)})")
                
                # Send to AI for grading only for 'plain' questions
                if self.ai_instance and (self.question_payload.get("type") == "plain"):
                    free_response_payload = self.question_payload.get("data")
                    answer_dict = json.loads(content.body)
                    grading_payload = {
                        "title": free_response_payload.get("title"),
                        "scenario": free_response_payload.get("scenario"),
                        "questionText": free_response_payload.get("questionText"),
                        "answer": answer_dict.get("answer"),
                        "marking_criteria": free_response_payload.get("marking_criteria")
                    }
                    json_string = json.dumps(grading_payload)
                    print(f"[Asyncround] Grading string: {json_string}")
                    await self._send_to_ai(sender, json_string)
            else:
                print(f"[AsyncRound] {sender.display_name} re-submitted (updating answer)") # not allowed technically
            
            self._notify_state()
        

    async def on_end(self):
        """Clean up round"""
        self._notify_state()
        print(f"[AsyncRound] Ended")
    

    def _notify_state(self):
        """Update game state snapshot"""
        snapshot = self._build_snapshot()
        game = self.async_round_handler.game
        game.update_round_state(snapshot)
    

    def _build_snapshot(self) -> Dict:
        """Build state snapshot for API"""
        answered_names = [p.display_name for p in self.player_responses.keys() if p.display_name]
        answered_ids = [p.ID for p in self.player_responses.keys() if p.ID]
        
        if self.round_state == "READING":
            issued_at = self.start_timestamp
        elif self.round_state == "ANSWERING":
            issued_at = self.answer_start
        elif self.round_state == "WAITING_FOR_TUTOR":
            issued_at = self.answer_start # Use answer start time
        elif self.round_state == "RESULTS":
            issued_at = self.results_start
        else:
            issued_at = time.time()
        
        return {
            "phase": self.round_state,
            "question": self.question_payload,
            "questionMeta": self.question_meta,
            "issuedAt": issued_at,
            "serverTime": time.time(),
            "answeringTime": self.ANSWERING_TIME,
            "readingTime": self.READING_TIME,
            "answeredNames": answered_names,
            "answeredIds": answered_ids,
        }
    

    async def send_to_player(self, player: Player, msg: WebsocketPayload):
        """Send message to player"""
        encoded = msg.encode()
        await self.sio.emit('message', encoded, room=player.ID)
    

    async def _send_to_ai(self, player: Player, response: str):
        """
        Send player's response to AI for evaluation asynchronously.
        Tags with player object to correlate async response from shared queue.
        
        Args:
            player (Player): Player who submitted the response.
            response (str): Player's answer text.
        """
        if not self.ai_instance:
            return
        
        self.pending_ai_responses.add(player)
        # Send async query with player object identifier
        # The AI will process in background asyncio task
        await self.ai_instance.send_query(player, response)
        print(f"[AsyncRound] Sent {player.display_name}'s response to AI for grading")
    

    async def _wait_for_ai_responses(self, timeout: float = 60.0):
        """
        Wait for all pending AI responses to complete.
        Polls the AI response queue and processes responses as they arrive.
        
        Args:
            timeout (float): Maximum time to wait for AI responses in seconds.
        """
        if not self.ai_instance or not self.pending_ai_responses:
            return
        
        start_time = time.time()
        
        while self.pending_ai_responses and (time.time() - start_time < timeout):
            # Check if AI has responses available
            if self.ai_instance.has_response():
                try:
                    # Use async get_response
                    player_obj, response_json = await self.ai_instance.get_response()
                    player = player_obj
                    
                    if player:
                        # Parse to AIResponse
                        try:
                            print(response_json)
                            parsed = json.loads(response_json)
                            ai_response_obj = AIResponse.from_dict(parsed)
                            self.ai_responses[player] = ai_response_obj
                            print(f"[AsyncRound] Received AI grading for {player.display_name}")

                            if ai_response_obj.score > 0:
                                player.add_score(ai_response_obj.score)
                                print(f"[AsyncRound] Added {ai_response_obj.score} to {player.display_name}'s total. New score: {player.score}")
                        except Exception as e:
                            print(f"[AsyncRound] Failed to parse AI response for {player.display_name}: {e}")
                            # Store raw response as fallback
                            self.ai_responses[player] = response_json
                        
                        # Mark as done
                        if player in self.pending_ai_responses:
                            self.pending_ai_responses.remove(player)
                            
                except Exception as e:
                    print(f"[AsyncRound] AI response processing error: {e}")
            
            # Small sleep to prevent busy loop
            await asyncio.sleep(0.1)
        
        # Check if timeout occurred
        if self.pending_ai_responses:
            print(f"[AsyncRound] Warning: AI grading timeout. {len(self.pending_ai_responses)} responses still pending.")
            # Clear pending set to avoid blocking
            self.pending_ai_responses.clear()
        else:
            print(f"[AsyncRound] All AI responses received ({len(self.ai_responses)} total)")
