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
        Abstracted interface for the list of players the game has tracked to provide
        convenience methods
    '''
    players:list[Player]

    def __init__(self):
        self.players = []
    
    def __contains__(self, item) -> bool:
        if type(item) == str:
            for p in self.players:
                if p.ID == item:
                    return True
            return False
        elif type(item) == Player:
            for p in self.players:
                if item.ID == p.ID:
                    return True
            return False
        
        return False
    
    def get(self, id:str) -> Player:
        '''
            Returns the player instance given its ID. Returns None if there is no Player with the given ID
        '''
        for i in self.players:
            if i.ID == id:
                return i
        return None
    
    def add(self, to_add:Player):
        self.players.append(to_add)
        
    def remove(self, to_rem:Player):
        for i in range(len(self.players)):
            if self.players[i].ID == to_rem.ID:
                self.players.pop(i)
                return
            
    def remove_with_id(self, to_rem_id:str):
        for i in range(len(self.players)):
            if self.players[i].ID == to_rem_id:
                self.players.pop(i)
                return

class Game:
    '''
        A game instance represents one specific room running one specific game.
        Therefore, this should not be created until the server host has decided on a gamemode
        
        load_gamemode is separate from the creation of the Game instance 
        just for convenience and to avoid cluttering the arguments for the Game constructor.
        
        The game can maintain a "lobby" state by not calling start_game() in which
        the server can ping the list of players
    '''
    pin:str|None
    
    _game_active:bool
    
    outbound_data:queue.Queue[tuple[Player, WebsocketPayload]]
    inbound_data:queue.Queue[tuple[Player, WebsocketPayload]]
    
    players:PlayerList
    
    game_state:GameState
    game_thread:threading.Thread
    
    loaded_gamemode:GameMode
    handler:RoundHandler
    
    parent:any          # The app class that instantiated this Game instance.
                        # This is marked as any to avoid circular imports since we need to
                        # dependency-inject the instance on creation
    
    def __init__(self, parent):
        self.game_thread = threading.Thread()
        
        self.parent = parent
        self.handler = RoundHandler(self)

        self.outbound_data = queue.Queue()
        self.inbound_data = queue.Queue()
        self.players = PlayerList()

        self.pin = None # Set only when tutor starts a game session
        self.answering_time = None
    

    def start_session(self, pin:str, answering_time: int | None = None):
        # expect a 6-char hexlike pin
        if not isinstance(pin, str) or len(pin) != 6:
            raise ValueError("PIN must be 6-character string")
        
        # Reset lobby playerlist and pin
        self.players = PlayerList()
        self.pin = pin
        self.answering_time = answering_time


    def _broadcast_lobby(self):
        """Broadcasts the lobby state to all players"""

        names = [p.display_name for p in self.players.players]
        payload = WebsocketPayload("LOBBY_UPDATE", json.dumps({"players": names}))
        self.parent.send_to_all(payload)
    

    def accept_connection(self, player_id:str, handshake_payload:WebsocketPayload) -> Player:
        '''
            Constructs a Player instance given the handshake payload from an incoming websocket
            Within this payload is the game pin and player name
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
            ret_val = Player(player_id, self, attr["name"])
            
            return ret_val
        
    def receive_msg(self, player_id:str, content:WebsocketPayload):
        '''
            Passes data sent from the connection identified by player_id with the payload content
            down into the guts of the game loop. 
        '''
        # Handle the first-time handshake without a Player object yet
        if content.type == "HANDSHAKE":
            # No active session
            if not self.pin:
                self.parent.send_to_client(player_id, WebsocketPayload("HANDSHAKE", json.dumps({"success": False, "reason": "no_session"})))
                return
            
            try:
                attr:dict[str, str] = json.loads(content.body)
            except Exception:
                err = WebsocketPayload("HANDSHAKE", json.dumps({"success": False, "reason": "bad_payload"}))
                self.parent.send_to_client(player_id, err)
                return
            
            name = attr.get("name")
            pin = attr.get("pin")
            if not name or not pin:
                err = WebsocketPayload("HANDSHAKE", json.dumps({"success": False, "reason": "missing_fields"}))
                self.parent.send_to_client(player_id, err)
                return
            
            if pin != self.pin:
                err = WebsocketPayload("HANDSHAKE", json.dumps({"success": False, "reason": "invalid_pin"}))
                self.parent.send_to_client(player_id, err)
                return
            
            # Idempotent for same SID
            existing = self.players.get(player_id)
            if existing:
                if existing.display_name == name:
                    self.parent.send_to_client(player_id, WebsocketPayload("HANDSHAKE", json.dumps({"success": True})))
            
                # Rename if not taken by another SID
                for p in self.players.players:
                    if p.display_name == name and p.ID != player_id:
                        self.parent.send_to_client(player_id, WebsocketPayload("HANDSHAKE", json.dumps({"success": False, "reason": "name_taken"})))
                        return
                
                existing.display_name = name
                self.parent.send_to_client(player_id, WebsocketPayload("HANDSHAKE", json.dumps({"success": True})))
                self._broadcast_lobby()
                return

            # New connection path so enforce a unique name
            for p in self.players.players:
                if p.display_name == name:
                    self.parent.send_to_client(player_id, WebsocketPayload("HANDSHAKE", json.dumps({"success": False, "reason": "name_taken"})))
                    return
            
            # Accept and add the player if all checks pass
            new_player = Player(player_id, self, name)
            self.players.add(new_player)

            ok = WebsocketPayload("HANDSHAKE", json.dumps({"success": True}))
            self.parent.send_to_client(player_id, ok)

            # Broadcast lobby update to everyone with the new player list
            self._broadcast_lobby()
            return
        
        # For non-handshake msg, just route to the game loop if a player exists
        plr = self.players.get(player_id)
        if plr is None:
            # Ignore msgs from non-handshaken clients
            return
        
        self.inbound_data.put((plr, content))

    
    def send_msg(self, player:Player, content:WebsocketPayload):
        '''
            Buffers the given message so that the game thread may send it to the given player whenever its available to
        '''
        self.outbound_data.put((player, content))
    
    def recv_buffered(self):
        '''
            Empties the outbound_data queue and sends it to the websocket that corresponds to the player
            
            Only call this within _game_thread
        '''
        while not self.inbound_data.empty():
            recipient, content = self.inbound_data.get()            
            # Push data down to the Rounds
            self.handler.send_msg(recipient, content)
        
    
    def send_buffered(self):
        '''
            Empties the inbound_data queue and sends it to the respective players.
            
            Only call this within _game_thread
        '''
        while not self.outbound_data.empty():
            destination, content = self.outbound_data.get()
            # Send data to the player
            self.parent.send_to_client(destination.ID, content)
            
    def load_gamemode(self, to_load:GameMode):
        '''
            Initialises the given gamemode as the loaded gamemode.
            
            If this game instance already has a loaded gamemode then it will end the existing game mode
        '''
        pass
        
    def start_game(self):
        '''
            Starts up the game thread and calls on_start on the GameMode
        '''
        self._game_active = True
        self.game_thread.start()
    
    def _game_thread(self):
        while self._game_active:
            self.send_buffered()
            self.recv_buffered()
            
            self.handler.tick(GAME_LOOP_PERIOD) # Ideally this should be the time elapsed since last time this was called but I'm lazy so this'll do
            
            time.sleep(GAME_LOOP_PERIOD)

    def stop_session(self):
        # Clear active session so no new joins accepted
        self.players = PlayerList()
        self.pin = None          
