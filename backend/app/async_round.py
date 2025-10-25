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
            Mark these as auto-submitted so they can be updated later.
        """
        for player in self.existing_players:
            if player not in self.player_responses:
                # Submit a blank answer and mark it as auto-submitted
                self.player_responses[player] = ""
                self.response_order.append(player)
                print(f"[AsyncRound] Auto-submitted blank for {player.display_name}")
        
        self._notify_state()

    
    async def phase_waiting_for_tutor(self):
        """
            Wait for tutor to click "Show Results"
            Continue processing any late AI responses during this phase
        """
        self.round_state = "WAITING_FOR_TUTOR"
        self._notify_state()

        print(f"[AsyncRound] WAITING_FOR_TUTOR phase - paused")

        # Wait indefinitely until tutor signals, but continue processing AI responses
        while self._waiting_for_tutor_results and self._active:
            # Check for any pending AI responses during waiting
            if self.ai_instance and self.pending_ai_responses:
                await self._process_available_ai_responses()
            await asyncio.sleep(0.5)

        # Final check for any remaining AI responses before moving to results
        if self.ai_instance and self.pending_ai_responses:
            print(f"[AsyncRound] Final AI response check before results...")
            await self._wait_for_ai_responses(timeout=10.0)  # Short timeout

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

            # Format response based on question type
            body_text, mcq_grading = self._format_response_for_display(response, player)
            
            result_entry = {
                "name": player.display_name,
                "body": body_text
            }

            # Include AI grading if available (for plain questions)
            if player in self.ai_responses:
                ai_resp = self.ai_responses[player]
                result_entry["ai_grading"] = ai_resp.to_dict()
            # Include MCQ grading if available (for MCQ questions)
            elif mcq_grading:
                result_entry["ai_grading"] = mcq_grading
            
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
            # Accept submissions during ANSWERING and WAITING_FOR_TUTOR phases
            if self.round_state not in ["ANSWERING", "WAITING_FOR_TUTOR"]:
                print(f"[AsyncRound] Ignoring submission from {sender.display_name} (wrong phase: {self.round_state})")
                return
            
            try:
                parsed = json.loads(content.body)
            except Exception:
                parsed = content.body
            
            # Record submission (idempotent)
            prev_response = self.player_responses.get(sender)
            first_entry = sender not in self.player_responses
            # Detect only the auto-submitted blank case (not first entry, and previous was blank)
            was_blank_auto_submit = (not first_entry and prev_response == "")
            self.player_responses[sender] = parsed

            # Determine if we should send to AI for grading
            should_send_to_ai = False
            
            if first_entry:
                self.response_order.append(sender)
                print(f"[AsyncRound] {sender.display_name} submitted ({len(self.player_responses)}/{len(self.existing_players)})")
                should_send_to_ai = True
            else:
                # Re-submission case - send to AI if it's a meaningful update from blank
                if was_blank_auto_submit and parsed and str(parsed).strip():
                    print(f"[AsyncRound] {sender.display_name} updated from blank auto-submit - sending to AI")
                    should_send_to_ai = True
                else:
                    print(f"[AsyncRound] {sender.display_name} re-submitted (updating answer)")
            
            # Send to AI for grading only for 'plain' questions
            # MCQ questions are handled automatically in phase_results
            if should_send_to_ai and self.ai_instance and (self.question_payload.get("type") == "plain"):
                try:
                    free_response_payload = self.question_payload.get("data")
                    answer_dict = json.loads(content.body) if isinstance(content.body, str) else content.body
                    
                    # Handle case where answer might be directly in the content
                    answer_text = ""
                    if isinstance(answer_dict, dict):
                        answer_text = answer_dict.get("answer", "")
                    else:
                        answer_text = str(answer_dict)
                    
                    # Only send non-empty answers to AI
                    if answer_text and answer_text.strip():
                        grading_payload = {
                            "title": free_response_payload.get("title"),
                            "scenario": free_response_payload.get("scenario"),
                            "questionText": free_response_payload.get("questionText"),
                            "answer": answer_text,
                            "marking_criteria": free_response_payload.get("marking_criteria")
                        }
                        json_string = json.dumps(grading_payload)
                        print(f"[AsyncRound] Grading string: {json_string}")
                        await self._send_to_ai(sender, json_string)
                    else:
                        print(f"[AsyncRound] Skipping AI grading for {sender.display_name} - empty answer")
                except Exception as e:
                    print(f"[AsyncRound] Error preparing AI grading for {sender.display_name}: {e}")
            elif should_send_to_ai and (self.question_payload.get("type") == "mcq"):
                print(f"[AsyncRound] MCQ submission from {sender.display_name} - scoring will be handled in results phase")
            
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
    
    def _format_response_for_display(self, response, player):
        """
        Format player response for display in results.
        Returns (formatted_text, mcq_grading_dict_or_none)
        """
        question_type = self.question_payload.get("type", "plain")
        
        if question_type == "mcq":
            return self._format_mcq_response(response, player)
        else:
            # Plain question - return as-is
            body_text = response
            if isinstance(response, dict):
                body_text = response.get("answer") or response.get("body") or json.dumps(response)
            return str(body_text), None
    
    def _format_mcq_response(self, response, player):
        """
        Format MCQ response and generate scoring.
        Returns (formatted_answer_text, grading_dict)
        """
        try:
            # Extract the selected option index
            selected_index = None
            if isinstance(response, dict):
                selected_index = response.get("answer")
            else:
                selected_index = response
            
            # Convert to int if it's a string
            if isinstance(selected_index, str) and selected_index.isdigit():
                selected_index = int(selected_index)
            
            # Get question data
            question_data = self.question_payload.get("data", {})
            options = question_data.get("options", [])
            correct_answer_index = question_data.get("answerIndex", 0)
            question_text = question_data.get("question", "")
            
            # Validate selected index
            if not isinstance(selected_index, int) or selected_index < 0 or selected_index >= len(options):
                return "Invalid selection", self._create_mcq_grading(
                    question_text, "Invalid", "", False, 0
                )
            
            # Get the selected answer text
            selected_answer_text = options[selected_index]
            correct_answer_text = options[correct_answer_index] if correct_answer_index < len(options) else ""
            
            # Check if answer is correct
            is_correct = selected_index == correct_answer_index
            score = 100 if is_correct else 0
            
            # Add score to player
            if is_correct:
                player.add_score(score)
                print(f"[AsyncRound] MCQ: Added {score} to {player.display_name}'s total. New score: {player.score}")
            
            # Format display text
            display_text = f"{selected_answer_text} {'✓' if is_correct else '✗'}"
            
            # Create grading response
            grading = self._create_mcq_grading(
                question_text, selected_answer_text, correct_answer_text, is_correct, score
            )
            
            return display_text, grading
            
        except Exception as e:
            print(f"[AsyncRound] Error formatting MCQ response for {player.display_name}: {e}")
            return str(response), self._create_mcq_grading("", "Error processing response", "", False, 0)
    
    def _create_mcq_grading(self, question, selected_answer, correct_answer, is_correct, score):
        """Create a grading response for MCQ questions in the same format as AI responses"""
        outcome = "CORRECT ANSWER" if is_correct else "INCORRECT ANSWER"
        session_log = "Multiple Choice Challenge"
        
        if is_correct:
            players_move = f"The player selected the correct answer: '{selected_answer}'"
            narrator = f"With confidence and precision, the player identified the correct solution. Their understanding of the concept is clearly demonstrated through this accurate selection."
            survival_tip = "Great job! Your understanding of the concept is solid. Keep building on this foundation."
        else:
            players_move = f"The player selected '{selected_answer}', but the correct answer was '{correct_answer}'"
            narrator = f"The player's choice led them down an incorrect path. While the selected option might seem plausible, the correct answer demonstrates a deeper understanding of the underlying principles."
            survival_tip = "Review the correct answer and understand why it's the best choice. Learning from mistakes is key to mastery."
        
        return {
            "SESSION LOG": session_log,
            "THE PLAYER'S MOVE": players_move,
            "AI NARRATOR": narrator,
            "OUTCOME": outcome,
            "SCORE": score,
            "MISSION DEBRIEFING": {
                "Overall Analysis": f"This was a multiple choice question testing conceptual understanding. The correct answer was '{correct_answer}'. {'The player demonstrated solid knowledge by selecting the correct option.' if is_correct else 'The player needs to review this concept for better understanding.'}",
                "Rubric Breakdown": [
                    f"Correct Answer Selection ({score}/100 pts): {'Full points awarded for selecting the correct answer.' if is_correct else 'No points awarded as the selected answer was incorrect.'}"
                ]
            },
            "SURVIVAL TIP": survival_tip
        }
    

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
    

    async def _process_available_ai_responses(self):
        """
        Process any AI responses that are currently available without waiting.
        Used during the waiting phase to handle late submissions.
        """
        if not self.ai_instance:
            return
            
        while self.ai_instance.has_response():
            try:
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
                            "raw_response": response_json,
                            "error_details": str(e)
                        }
                        # Store raw response as fallback
                        self.ai_responses[player] = json.dumps(fallback_response)
                    
                    # Mark as done
                    if player in self.pending_ai_responses:
                        self.pending_ai_responses.remove(player)
                        
            except Exception as e:
                print(f"[AsyncRound] AI response processing error: {e}")
                break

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
            # Process any available responses
            await self._process_available_ai_responses()
            
            # Small sleep to prevent busy loop
            await asyncio.sleep(0.1)
        
        # Check if timeout occurred
        if self.pending_ai_responses:
            print(f"[AsyncRound] Warning: AI grading timeout. {len(self.pending_ai_responses)} responses still pending.")
            # Clear pending set to avoid blocking
            self.pending_ai_responses.clear()
        else:
            print(f"[AsyncRound] All AI responses received ({len(self.ai_responses)} total)")
