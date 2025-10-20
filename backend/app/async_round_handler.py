"""
    Async version of the RoundHandler class.
    Includes AI grading integration.
"""
import asyncio
from typing import Optional

from app.WebsocketPayload import WebsocketPayload
from app.async_round import AsyncRound
from game.Player import Player


class AsyncRoundHandler:
    """
        Handles round lifecycle with async/await.
        Replaces previous RoundHandler class.
        Supports AI grading integration.
    """

    def __init__(self, game, sio, ai_instance=None):
        self.game = game # FastAPIGame instance
        self.sio = sio # Socket.IO server
        self.current_round: Optional['AsyncRound'] = None
        self.ai_instance = ai_instance  # VertexAI instance for grading
    
    async def try_start_round(self):
        """Try to start a new round."""

        # get next question
        bundle = self.game.get_next_question_bundle()
        if not bundle:
            # no more questions
            total = len(self.game.session_questions)
            pointer = self.game._question_pointer
            if pointer >= total and total > 0:
                self.game.update_round_state(None)
                await self.game.stop_game()
            return
        
        # Get current players
        players = list(self.game.player_list.players)
        # Note: Allow starting with 0 players for testing purposes
        # if not players:
        #     # no players, rewind the pointer
        #     self.game._question_pointer = max(self.game._question_pointer - 1, 0)
        #     return
        
        # Create a new async round
        from app.async_round import AsyncRound

        question_payload = bundle.get("question")
        question_meta = bundle.get("meta", {})
        answering_time = self.game.answering_time or 60

        self.current_round = AsyncRound(
            async_round_handler=self,
            players=players,
            answering_time=answering_time,
            question_payload=question_payload,
            question_meta=question_meta,
            sio=self.sio,
            ai_instance=self.ai_instance  # Pass AI instance for grading
        )

        # Start the round in the background (don't block)
        import asyncio
        asyncio.create_task(self.current_round.start())
        print("[AsyncRoundHandler] Round started in background")
    

    async def end_round(self):
        """End the current round."""
        if self.current_round:
            await self.current_round.on_end()
            self.current_round = None
    

    async def receive_msg_async(self, player: Player, msg: WebsocketPayload):
        """Handle message from player."""
        if self.current_round:
            await self.current_round.on_msg(player, msg)
