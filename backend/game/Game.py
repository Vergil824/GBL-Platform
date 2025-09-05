import queue, threading, enum, time, json, string, random
from .Player import Player
from .Gamemode import GameMode
from .RoundHandler import RoundHandler

from app import WebsocketPayload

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
    pin:str
    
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
        # Generate a random pin by creating a 5-digit hexadecimal value
        pin = ""
        for i in range(5):
            index = random.randint(0, len(string.hexdigits) - 1)
            pin += string.hexdigits[index]
        self.pin = pin
        
    
    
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
        plr = self.players.get(player_id)
        # If plr is None and the pload has type HANDSHAKE then this is a fresh connection
        if plr == None and content.type == "HANDSHAKE":
            res = self.accept_connection(player_id, content)
            self.players.add(res)
            return
        
        self.inbound_data.put((plr, content))
    
    def send_msg(self, player:Player, content:WebsocketPayload):
        '''
            Buffers the given message so that the game thread may send it to the given player
            whenever its available to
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
            