import queue, threading, enum

from Player import Player

class GameState(enum.Enum):
    NOT_STARTED = enum.auto()
    PLAYING = enum.auto()
    ENDED = enum.auto()

class Game:
    _game_active:bool
    
    outbound_data:queue.Queue[tuple[Player, bytes]]
    inbound_data:queue.Queue[tuple[Player, bytes]]
    
    open_rooms:dict[str, list[Player]]
    
    game_state:GameState
    game_thread:threading.Thread
    
    def __init__(self):
        self.game_thread = threading.Thread()
    
    
    def accept_connection(self, ws_id:str) -> Player:
        '''
            Constructs a Player instance given the client ID
        '''
        
    
    def recv_buffered(self):
        '''
            Empties the outbound_data queue and sends it to the websocket that corresponds to the player
            Only call this within _game_thread
        '''
        while not self.inbound_data.empty():
            recipient, content = self.inbound_data.get()
            # Push data down to the Rounds
        
    
    def send_buffered(self):
        '''
            Empties the inbound_data queue and sends it to the respective players.
            Only call this within _game_thread
        '''
        while not self.outbound_data.empty():
            destination, content = self.outbound_data.get()
            # Send data to the player
            
            
    
    def _game_thread(self):
        while self._game_active:
            self.send_buffered()
            self.recv_buffered()
            
            
            # RoundHandler.tick
            
            