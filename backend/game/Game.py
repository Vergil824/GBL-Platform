import queue, threading, enum, time, json, string, random
from .Player import Player
from .Gamemode import GameMode
from .RoundHandler import RoundHandler

from app.WebsocketPayload import WebsocketPayload

# Constants
GAME_LOOP_PERIOD = 1/32 # How long to sleep the game loop thread for each loop

class GameState(enum.Enum):
    NOT_STARTED = enum.auto()
    PLAYING = enum.auto()
    ENDED = enum.auto()

class PlayerList():
    '''
        Abstracted interface for the list of players the game has tracked to provide convenience methods
    '''
    players:list[Player]

    def __init__(self):
        self.players = []
        self._lock = threading.Lock()
    
    def __contains__(self, item) -> bool:
        with self._lock:
            if isinstance(item, str):
                for p in self.players:
                    if p.ID == item:
                        return True
                return False
            elif isinstance(item, Player):
                for p in self.players:
                    if item.ID == p.ID:
                        return True
                return False
            return False
    
    def get(self, id:str) -> Player:
        '''
            Returns the player instance given its ID. Returns None if there is no Player with the given ID
        '''
        with self._lock:
            for i in self.players:
                if i.ID == id:
                    return i
            return None
    
    def add(self, to_add:Player):
        with self._lock:
            self.players.append(to_add)
        
    def remove(self, to_rem:Player):
        with self._lock:
            for i in range(len(self.players)):
                if self.players[i].ID == to_rem.ID:
                    self.players.pop(i)
                    return
            
    def remove_with_id(self, to_rem_id:str):
        with self._lock:
            for i in range(len(self.players)):
                if self.players[i].ID == to_rem_id:
                    self.players.pop(i)
                    return

    def list_names(self) -> list[str]:
        with self._lock:
            return [p.display_name for p in self.players]

    def is_name_taken(self, name:str, exclude_id:str|None = None) -> bool:
        with self._lock:
            for p in self.players:
                if p.display_name == name and p.ID != exclude_id:
                    return True
            return False

class Game:
    '''
        A game instance represents one specific room running one specific game.
        Therefore, this should not be created until the server host has decided on a gamemode.
        
        load_gamemode() is separate from the creation of the Game instance 
        just for convenience and to avoid cluttering the arguments for the Game constructor.
        
        The game can maintain a "lobby" state by not calling start_game() in which the server can retrieve the list of players
    '''
    pin:str|None
    
    _game_active:bool
    
    outbound_data:queue.Queue[tuple[Player, WebsocketPayload]]
    inbound_data:queue.Queue[tuple[Player, WebsocketPayload]]
    
    player_list:PlayerList
    
    game_state:GameState
    game_thread:threading.Thread
    
    loaded_gamemode:GameMode
    handler:RoundHandler
    
    # The App (FlaskServer) class that instantiated this Game instance
    # This is marked as any to avoid circular imports since we need to
    # dependency-inject the instance on creation
    parent:any
    
    def __init__(self, parent):
        
        self.parent = parent
        self.handler = RoundHandler(self)

        self.outbound_data = queue.Queue()
        self.inbound_data = queue.Queue()
        self.player_list = PlayerList()

        self.pin = None # Set only when tutor creates a new game session (Create Game)
        self.answering_time = None
        self.session_payload = {}
        self.session_questions = []
        self._question_pointer = 0
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0
        self.leaderboard_payload = None
        self.review_payload:list[dict] = []
        self.review_index:int = 0
    
    
    def start_session(self, pin:str, answering_time: int | None = None):
        # expect a 6-char hexlike pin
        if not isinstance(pin, str) or len(pin) != 6:
            raise ValueError("PIN must be 6-character string")
        
        # Reset lobby playerlist and pin
        self.player_list = PlayerList()
        self.pin = pin
        self.answering_time = answering_time
        self.session_payload = {}
        self.session_questions = []
        self._question_pointer = 0
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0


    def _broadcast_lobby(self):
        """Broadcasts current playerlist to all players."""

        names = self.player_list.list_names()
        payload = WebsocketPayload("LOBBY_UPDATE", json.dumps({"players": names}))
        self.parent.send_to_all(payload) # method in FlaskServer
    

    def accept_connection(self, player_id:str, handshake_payload:WebsocketPayload) -> Player:
        '''
            Constructs a Player instance given the handshake payload from an incoming websocket.
            Within this payload is the game pin and player name.
        '''
        attr:dict[str, str] = json.loads(handshake_payload.body)
        if attr.get("pin") == None or attr.get("name") == None:
            raise Exception(f"malformed handshake packet. Expected JSON encodable object with \"pin\" and \"name\" attributes, got {handshake_payload.body}")
        
        reject = False
        # Reject if the pin doesn't match
        if attr["pin"] != self.pin:
            print("Rejected")
            reject = True
        
        # Send a websocket payload back detailling the result of the operation
        if reject:
            return None
        else:
            return Player(player_id, self, attr["name"])
    

    def _send_handshake(self, player_id:str, success:bool, reason:str|None = None):
        body = {"success": success}
        if not success and reason:
            body["reason"] = reason
        self.parent.send_to_client(player_id, WebsocketPayload("HANDSHAKE", json.dumps(body)))


    def _is_name_taken(self, name:str, exclude_id:str|None = None) -> bool:
        return self.player_list.is_name_taken(name, exclude_id=exclude_id)

    def get_player_names(self) -> list[str]:
        return self.player_list.list_names()


    def receive_msg(self, player_id:str, content:WebsocketPayload):
        '''
            Passes data sent from the connection identified by player_id with the payload content down into the guts of the game loop. 
        '''
        if content.type != "HANDSHAKE":
            plr = self.player_list.get(player_id)
            if plr is None:
                return
            self.inbound_data.put((plr, content))
            return

        # Handle the first-time handshake without a Player object yet
        # No active game session
        if not self.pin:
            self._send_handshake(player_id, False, "no_session")
            return
            
        try:
            attr:dict[str, str] = json.loads(content.body)
        except Exception:
            self._send_handshake(player_id, False, "bad_payload")
            return
    
        name = attr.get("name")
        pin = attr.get("pin")
        if not name or not pin:
            self._send_handshake(player_id, False, "missing_fields")
            return
            
        # Outdated game PIN
        if pin != self.pin:
            self._send_handshake(player_id, False, "invalid_pin")
            return
        
        # Idempotent for same SID
        existing = self.player_list.get(player_id)
        if existing:
            if existing.display_name == name:
                self._send_handshake(player_id, True)
                return
        
            # Reject name if taken by another SID
            if self._is_name_taken(name, exclude_id=player_id):
                self._send_handshake(player_id, False, "name_taken")
                return
                
            # Player Name updated successfully
            existing.display_name = name
            self._send_handshake(player_id, True)
            self._broadcast_lobby() # rebroadcast plist again with new name
            return

        # New connection path so enforce a unique name
        if self._is_name_taken(name):
            self._send_handshake(player_id, False, "name_taken")
            return
            
        # Accept and add the player if all checks pass
        new_player = Player(player_id, self, name)
        self.player_list.add(new_player)
        self._send_handshake(player_id, True)

        # Broadcast lobby update to everyone with the updated player list
        self._broadcast_lobby()
    

    def send_msg(self, player:Player, content:WebsocketPayload):
        '''
            Buffers the given message so that the game thread may send it to the given player whenever its available to.
        '''
        self.outbound_data.put((player, content))
    
    
    def recv_buffered(self):
        '''
            Empties the inbound_data queue and forwards each message to the Round handler.
            
            Only call this within _game_thread
        '''
        while not self.inbound_data.empty():
            recipient, content = self.inbound_data.get()            
            # Push data down to the Rounds
            self.handler.receive_msg(recipient, content)
        
    
    def send_buffered(self):
        '''
            Empties the outbound_data queue and sends each message to the respective players via the websocket.
            
            Only call this within _game_thread
        '''
        while not self.outbound_data.empty():
            destination, content = self.outbound_data.get()
            self.parent.send_to_client(destination.ID, content)
    

    def load_gamemode(self, to_load:GameMode):
        '''
            Initialises the given gamemode as the loaded gamemode.
            
            If this game instance already has a loaded gamemode then it will end the existing game mode
        '''
        self.loaded_gamemode = to_load
        self.handler._load_gamemode(to_load)
        to_load.on_start()
    

    def start_game(self):
        '''
            Starts up the game thread and calls on_start on the GameMode
        '''
        self._game_active = True
        self.game_thread = threading.Thread(target=self._game_thread, daemon=True)
        self.game_thread.start()


    def stop_game(self, join:bool = True):
        self._game_active = False
        if join and self.game_thread and self.game_thread.is_alive():
            self.game_thread.join(timeout=2.0)
        if hasattr(self.handler, "current_round"):
            self.handler.current_round = None
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0
        self.leaderboard_payload = None
        self.broadcast_review_state()
        self.clear_leaderboard_state(broadcast=False)


    def _game_thread(self):
        while self._game_active:
            self.recv_buffered() # handle inputs first
            self.handler.tick(GAME_LOOP_PERIOD) # Ideally this should be the time elapsed since last time this was called but I'm lazy so this'll do
            self.send_buffered() # flush outputs after tick            
            time.sleep(GAME_LOOP_PERIOD)


    def stop_session(self):
        '''
            Clear active game session so no new joins accepted.
        '''
        self.player_list = PlayerList()
        self.pin = None
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0
        self.broadcast_review_state()
        self.clear_leaderboard_state(broadcast=False)
        self._broadcast_lobby()

    # --- Extended helpers for session/round management ---
    def configure_session(self, payload:dict, answering_time: int | None = None):
        self.session_payload = payload or {}
        questions = self.session_payload.get("questions") or []
        if not isinstance(questions, list):
            questions = []
        self.session_questions = questions
        self._question_pointer = 0
        if answering_time is not None:
            self.answering_time = answering_time
        if self.answering_time is None:
            self.answering_time = self.session_payload.get("answering_time", 60)
        self.round_state_snapshot = None
        self.review_payload = []
        self.review_index = 0
        self.broadcast_review_state()
        self.clear_leaderboard_state(broadcast=False)

    def get_next_question_bundle(self):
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

    def _augment_round_snapshot(self, snapshot:dict | None):
        if not snapshot:
            return None
        snapshot = dict(snapshot)
        total_players = len(self.player_list.players)
        answered_names = set(snapshot.get("answeredNames") or [])
        answered_ids = set(snapshot.get("answeredIds") or [])
        statuses = []
        for player in self.player_list.players:
            display_name = player.display_name or "Player"
            statuses.append({
                "name": display_name,
                "submitted": (player.display_name in answered_names) or (player.ID in answered_ids)
            })
        snapshot["totalPlayers"] = total_players
        snapshot["statuses"] = statuses
        return snapshot

    def update_round_state(self, snapshot:dict | None):
        if snapshot is None:
            self.round_state_snapshot = None
            return
        augmented = self._augment_round_snapshot(snapshot)
        self.round_state_snapshot = augmented

    def get_round_state(self):
        current = self.round_state_snapshot
        round_obj = getattr(self.handler, "current_round", None)
        if round_obj is not None:
            builder = getattr(round_obj, "get_state_snapshot", None)
            if callable(builder):
                try:
                    built = builder()
                    augmented = self._augment_round_snapshot(built)
                    if augmented:
                        current = augmented
                        self.round_state_snapshot = augmented
                except Exception:
                    pass
        return current

    # --- Review helpers ---
    def update_review_payload(self, payload:list[dict] | None):
        if payload:
            self.review_payload = list(payload)
            self.review_index = 0
        else:
            self.review_payload = []
            self.review_index = 0
        self.broadcast_review_state()
        self.clear_leaderboard_state(broadcast=False)

    def clear_review_state(self):
        self.review_payload = []
        self.review_index = 0
        self.broadcast_review_state()

    def set_review_index(self, index:int) -> bool:
        if not self.review_payload:
            return False
        total = len(self.review_payload)
        index = max(0, min(index, total - 1))
        if index != self.review_index:
            self.review_index = index
            self.broadcast_review_state()
        return True

    def move_review_index(self, delta:int) -> bool:
        if not self.review_payload:
            return False
        return self.set_review_index(self.review_index + delta)

    def get_review_state(self) -> dict:
        total = len(self.review_payload)
        current = self.review_payload[self.review_index] if total else None
        return {
            "responses": self.review_payload,
            "index": self.review_index if total else 0,
            "total": total,
            "current": current,
        }

    def broadcast_review_state(self):
        try:
            total = len(self.review_payload)
            payload = {
                "index": self.review_index if total else 0,
                "total": total,
                "response": self.review_payload[self.review_index] if total else None,
            }
            self.parent.send_to_all(WebsocketPayload("PM_REVIEW", json.dumps(payload)))
        except Exception:
            pass

    # --- Leaderboard helpers ---
    def set_leaderboard_state(self, payload:dict | None):
        self.leaderboard_payload = payload or {}
        self.broadcast_leaderboard_state()

    def clear_leaderboard_state(self, broadcast:bool = True):
        self.leaderboard_payload = None
        if broadcast:
            self.broadcast_leaderboard_state()

    def get_leaderboard_state(self) -> dict | None:
        return self.leaderboard_payload

    def broadcast_leaderboard_state(self):
        payload = self.leaderboard_payload
        if payload is None:
            payload = {"active": False}
        try:
            self.parent.send_to_all(WebsocketPayload("PM_LEADERBOARD", json.dumps(payload)))
        except Exception:
            pass

    def advance_to_next_round(self) -> bool:
        current = getattr(self.handler, "current_round", None)
        if not current:
            return False
        self.clear_leaderboard_state(broadcast=False)
        self.clear_review_state()
        try:
            current.dispose()
            return True
        except Exception:
            return False
