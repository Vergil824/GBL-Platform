"""
    FastAPI-compatible Game class.
    Replaces the threading with async/await.
"""
import asyncio
import json
import time
from typing import Dict, Optional, List, Any


from app.WebsocketPayload import WebsocketPayload
from app.async_round_handler import AsyncRoundHandler
from app.async_round import AsyncRound
from game.Player import Player
from game.Gamemode import GameMode
from game.RoundHandler import RoundHandler
from deathbypm.GameMode import DeathByPM


class PlayerList:
    """Thread-safe player list that uses async"""
    def __init__(self):
        self.players: List[Player] = []
        self._lock = asyncio.Lock()
    
    async def add(self, player: Player):
        """Add a player to the player list"""
        async with self._lock:
            self.players.append(player)
    
    async def remove_with_id(self, player_id: str):
        """Remove a player from the player list using the player id"""
        async with self._lock:
            self.players = [p for p in self.players if p.ID != player_id]
    
    async def get(self, player_id: str) -> Optional[Player]:
        """Get a player from the player list using the player id"""
        async with self._lock:
            for p in self.players:
                if p.ID == player_id:
                    return p
            return None
    
    async def list_names(self) -> List[str]:
        """Returns a list of all player names in the current player list"""
        async with self._lock:
            return [p.display_name for p in self.players]

    async def is_name_taken(self, name: str, exclude_id: Optional[str] = None) -> bool:
        """
            Checks if a given name is taken by any player in the player list.
            Excluding the player with the given id exclude_id (if provided).
        """
        async with self._lock:
            for p in self.players:
                if p.display_name == name and p.ID != exclude_id:
                    return True
            return False


class FastAPIGame:
    """
        An async version of the game class.
        No threading but uses async/await instead.
    """

    def __init__(self, sio, app):
        self.sio = sio # SocketIO server
        self.app = app # FastAPI app

        # existing game states
        self.pin: Optional[str] = None
        self.answering_time: Optional[int] = None
        self.session_payload: Dict = {}
        self.session_questions: List = []
        self._question_pointer: int = 0
        self.round_state_snapshot: Optional[Dict] = None
        self.review_payload: List[Dict] = []
        self.review_index: int = 0
        self.leaderboard_payload: Optional[Dict] = None

        # Player management
        self.player_list = PlayerList()

        # Game loop components (will convert to async)
        self.handler: Optional[RoundHandler] = None
        self.loaded_gamemode: Optional[GameMode] = None
        self._game_active: bool = False
        self._game_task: Optional[asyncio.Task] = None


    # === Message handling ===
    async def receive_msg(self, player_id: str, content: WebsocketPayload):
        """
            Process incoming WebsocketPayload message.
        """
        if content.type != "HANDSHAKE":
            # find the player in player list
            player = await self.player_list.get(player_id)
            if player is None:
                return
            
            # Pass to round handler if the game is active
            if self.handler and self.handler.current_round:
                await self.handler.receive_msg_async(player, content)
            return

        # Handle HANDSHAKE message
        await self._handle_handshake(player_id, content)

    
    async def _handle_handshake(self, player_id: str, content: WebsocketPayload):
        """Handle new player joining"""
        # No active game session created
        if not self.pin:
            await self._send_handshake(player_id, False, "no_session")
            return
        
        try:
            attr: Dict[str, str] = json.loads(content.body)
        except Exception:
            await self._send_handshake(player_id, False, "bad_payload")
            return
        
        # These are the fields we expect in the payload body
        name = attr.get("name")
        pin = attr.get("pin")

        if not name or not pin:
            await self._send_handshake(player_id, False, "missing_fields")
            return
        
        # Wrong PIN or outdated pin
        if pin != self.pin:
            await self._send_handshake(player_id, False, "invalid_pin")
            return
        
        # Check if the player already exists (if this is a reconnection)
        existing = await self.player_list.get(player_id)
        if existing:
            if existing.display_name == name:
                await self._send_handshake(player_id, True)
                return
            
            # Name already taken by another player
            if await self.player_list.is_name_taken(name, exclude_id=player_id):
                await self._send_handshake(player_id, False, "name_taken")
                return
            
            # Update the player name
            existing.display_name = name
            await self._send_handshake(player_id, True)
            await self._broadcast_lobby()
            return
        
        # New player
        if await self.player_list.is_name_taken(name):
            await self._send_handshake(player_id, False, "name_taken")
            return
        
        # Add the player if all pass
        new_player = Player(player_id, self, name)
        await self.player_list.add(new_player)
        await self._send_handshake(player_id, True)
        await self._broadcast_lobby()
    

    async def _send_handshake(self, player_id: str, success: bool, reason: Optional[str] = None):
        """Send handshake response to player"""
        body = {"success": success}
        if not success and reason:
            body["reason"] = reason
        
        payload = WebsocketPayload("HANDSHAKE", json.dumps(body))
        await self.send_to_client(player_id, payload)
    

    async def send_to_client(self, client_id: str, msg: WebsocketPayload):
        """Send a message to a specific client"""
        encoded = msg.encode()
        await self.sio.emit('message', encoded, room=client_id)
    
    
    async def send_to_all(self, msg: WebsocketPayload):
        """Broadcast a message to all clients"""
        encoded = msg.encode()
        await self.sio.emit('message', encoded)
    

    async def _broadcast_lobby(self):
        """Broadcast updated player list"""
        names = await self.player_list.list_names()
        payload = WebsocketPayload("LOBBY_UPDATE", json.dumps({"players": names}))
        await self.send_to_all(payload)


    async def handle_disconnect(self, player_id: str):
        """Handle player disconnect"""
        await self.player_list.remove_with_id(player_id)
        await self._broadcast_lobby()

    
    # === Game Session management ===
    def create_game_session(self, pin: str, answering_time: Optional[int] = None):
        """Create a new game session"""

        if not isinstance(pin, str) or len(pin) != 6:
            raise ValueError("PIN must be 6-character string")
        
        self.player_list = PlayerList()
        self.pin = pin
        self.answering_time = answering_time
        self.session_payload = {}
        self.session_questions = []
        self._question_pointer = 0
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0

    
    def stop_game_session(self):
        """Stop the game session"""
        self.player_list = PlayerList()
        self.pin = None
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0
        asyncio.create_task(self._broadcast_lobby())
    

    def configure_game_session(self, payload: dict, answering_time: Optional[int] = None):
        """
            Configure the game session with questions created from frontend specifically.
            Technically overwrites some attributes in create_game_session().
        """
        self.session_payload = payload or {}
        questions = self.session_payload.get("questions") or []
        self.session_questions = questions if isinstance(questions, list) else []
        self._question_pointer = 0

        if answering_time is not None:
            self.answering_time = answering_time
        if self.answering_time is None:
            self.answering_time = self.session_payload.get("answering_time", 60) # defaults to 1 minute if not provided
        
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0
    

    def get_player_names(self) -> List[str]:
        """Sync version for the REST endpoints"""
        # create task and wait for it
        try:
            loop = asyncio.get_event_loop()
            return loop.run_until_complete(self.player_list.list_names())
        except:
            return []
    

    # === State Mangement (For GET_STATE endpoint) ===

    async def get_player_state(self, player_id: str) -> Dict:
        """Get the current game state for a player."""
        player = await self.player_list.get(player_id)

        if not player:
            return {
                "connected": False,
                "timestamp": int(time.time() * 1000)
            }
        
        # Get the current round state
        phase = "lobby"
        round_data = None

        if self.round_state_snapshot:
            phase = self.round_state_snapshot.get("phase", "lobby") # defualt lobby
            round_data = self.round_state_snapshot
        
        return {
            "playerName": player.display_name,
            "socketId": player_id,
            "pin": self.pin,
            "connected": True,
            "phase": phase,
            "round": round_data,
            "timestamp": int(time.time() * 1000)
        }


    # === Game Loop (Revised async version) ===
    def load_gamemode(self, gamemode: GameMode):
        """Load gamemode"""
        self.loaded_gamemode = gamemode
        self.handler = AsyncRoundHandler(self, self.sio)
        self.handler.loaded_gamemode = gamemode  # Set gamemode on handler too!

        # Call on_start if it exists
        if hasattr(gamemode, 'on_start'):
            gamemode.on_start()
    

    async def start_game(self):
        """Start the async game loop"""
        if self._game_active:
            print("[FastAPIGame] Game already active")
            return
        
        self._game_active = True

        # Start the game task
        self._game_task = asyncio.create_task(self._game_loop())
        print("[FastAPIGame] Async game loop started!")

    
    async def stop_game(self):
        """Stop the async game loop"""
        self._game_active = False

        if self._game_task:
            self._game_task.cancel()
            try:
                await self._game_task
            except asyncio.CancelledError:
                pass

        # Clean up current round states
        if self.handler:
            self.handler.current_round = None
        
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0
        self.leaderboard_payload = None

        await self.broadcast_review_state()
        await self.clear_leaderboard_state(broadcast=False)

        print("[FastAPIGame] Async game loop stopped!")
    

    async def _game_loop(self):
        """
            Async loop that drives round transitions.
            DOES NOT auto-start new rounds
            - tutor must explicitly trigger via /round/start-next
        """
        try:
            while self._game_active:
                if not self.handler:
                    await asyncio.sleep(1)
                    continue

                # Check if current round is done and dispose of it
                if self.handler.current_round:
                    if self.handler.current_round.can_dispose():
                        await self.handler.end_round()
                        print("[FastAPIGame] Round completed, waiting for tutor to start next question")

                # Small sleep to prevent busy loop
                await asyncio.sleep(0.1)
        except asyncio.CancelledError:
            print("[FastAPIGame] Game loop cancelled!")
        except Exception as e:
            print(f"[FastAPIGame] Game loop error: {e}")
            import traceback
            traceback.print_exc()
    
    
    # === Additional helper methods ===
    def get_next_question_bundle(self):
        """Get the next question"""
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

    
    def peek_next_question(self):
        """Check if there is a next question without consuming it"""
        total = len(self.session_questions)
        if self._question_pointer >= total:
            return None
        return self.session_questions[self._question_pointer]
    

    def update_round_state(self, snapshot: Optional[Dict]):
        """Update round state snaphot"""
        if snapshot is None:
            self.round_state_snapshot = None
            return
        
        # Augment with player statuses
        total_players = len(self.player_list.players)
        answered_names = set(snapshot.get("answeredNames") or [])
        answered_ids = set(snapshot.get("answeredIds") or [])

        statuses = []
        for player in self.player_list.players:
            statuses.append({
                "name": player.display_name or "Player",
                "submitted": (player.display_name in answered_names) or (player.ID in answered_ids)
            })
        
        snapshot["totalPlayers"] = total_players
        snapshot["statuses"] = statuses
        self.round_state_snapshot = snapshot
    

    def get_round_state(self) -> Optional[Dict]:
        """Get the current round state"""
        return self.round_state_snapshot
    

    async def broadcast_review_state(self):
        """Broadcast review state to all players"""
        try:
            total = len(self.review_payload)
            payload = {
                "index": self.review_index if total else 0,
                "total": total,
                "response": self.review_payload[self.review_index] if total else None,
            }
            ws_payload = WebsocketPayload("PM_REVIEW", json.dumps(payload))
            await self.send_to_all(ws_payload)
        except Exception:
            pass
    

    async def clear_leaderboard_state(self, broadcast: bool = True):
        """Clear leaderboard"""
        self.leaderboard_payload = None
        if broadcast:
            await self.broadcast_leaderboard_state()
    
    
    async def broadcast_leaderboard_state(self):
        """Broadcast leaderboard to all players"""
        payload = self.leaderboard_payload or {"active": False}
        try:
            ws_payload = WebsocketPayload("PM_LEADERBOARD", json.dumps(payload))
            await self.send_to_all(ws_payload)
        except Exception:
            pass
        
    
    # === Review state management ===
    
    def get_review_state(self) -> Dict:
        """Get current review state"""
        total = len(self.review_payload)
        current = self.review_payload[self.review_index] if total else None
        return {
            "responses": self.review_payload,
            "index": self.review_index if total else 0,
            "total": total,
            "current": current,
        }
    

    def get_leaderboard_state(self) -> Optional[Dict]:
        """Get current leaderboard state"""
        return self.leaderboard_payload
    

    def set_leaderboard_state(self, payload: Optional[Dict]):
        """Set leaderboard state and broadcast"""
        self.leaderboard_payload = payload or {}
        asyncio.create_task(self.broadcast_leaderboard_state())
    

    def set_review_index(self, index: int) -> bool:
        """Set review index to specific position"""
        if not self.review_payload:
            return False
        
        total = len(self.review_payload)
        index = max(0, min(index, total - 1))
        if index != self.review_index:
            self.review_index = index
            asyncio.create_task(self.broadcast_review_state())
        return True
    

    def move_review_index(self, delta: int) -> bool:
        """Move review index by delta (e.g., +1 for next, -1 for previous)"""
        if not self.review_payload:
            return False
        return self.set_review_index(self.review_index + delta)
    

    def update_review_payload(self, payload: List[Dict]):
        """Update review payload"""
        if payload:
            self.review_payload = list(payload)
            self.review_index = 0
        else:
            self.review_payload = []
            self.review_index = 0
        asyncio.create_task(self.broadcast_review_state())
    

    def advance_to_next_round(self) -> bool:
        """Advance to next round (called by tutor)"""
        if not self.handler or not self.handler.current_round:
            return False
        
        # Mark current round as disposable
        self.handler.current_round._active = False
        return True
