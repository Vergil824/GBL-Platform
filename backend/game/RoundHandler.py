from .Gamemode import GameMode
from .Round import Round
from .Player import Player

from app.WebsocketPayload import WebsocketPayload

class RoundHandler:
    '''
        Handles creating, updating and disposing of rounds.
        
        This serves to segregate concerns away from the Game which doesn't necessarily need to have knowledge of Round objects
    '''
    parent:any  # Dependency injected at runtime to provide an interface for passing messages up. 
                # We can't use the Game class here to avoid circular imports
                
    loaded_gamemode: GameMode
    current_round: Round
    
    def __init__(self, parent):
        self.parent = parent # parent is the Game Object
    
    def _load_gamemode(self, to_load:GameMode):
        '''
            Used to provide the handler with a round factory object.
            Does not do any setup of its own whatsoever
        '''
        self.loaded_gamemode = to_load
        self.current_round = None
        
    def send_msg(self, recipient:Player, msg:WebsocketPayload):
        '''
            Passes the given message as a string to the given Player. 
            
            Functions as a convenience method for calling Game.send_msg
        '''
        self.parent.send_msg(recipient, msg)
        

    def receive_msg(self, sender:Player, msg:WebsocketPayload):
        '''
            Called by the Game object when it receives a message sent from a specific player. 
            If no round is active, this method will do absolutely nothing.
            
            Functions as a convenience method for calling current_round.on_msg.
            
            Messages are always received before the round ticks.
        '''
        if self.current_round == None:
            return
        
        self.current_round.on_msg(sender, msg)
        
    def tick(self, time_elapsed:float):
        '''
            Performs one cycle of the round system. Will error if there is no loaded GameMode
            
            - If current_round is None, creates a new round from the provided GameMode and calls on_start on the round.
            
            - If current_round has can_dispose set to True then this calls on_end on the Round then sets current_round to None
            
            - Otherwise, calls tick(float) on the round
            
            These states are mutually exclusive so one tick can only do one of these actions.
        '''
        if self.loaded_gamemode == None:
            raise Exception("Must provide a GameMode to the RoundHandler")

        if self.current_round == None:
            new_round = self.loaded_gamemode.create_round()
            if new_round is None:
                # No round ready yet or no more questions
                total_questions = len(getattr(self.parent, 'session_questions', []))
                pointer = getattr(self.parent, '_question_pointer', 0)
                if pointer >= total_questions and total_questions > 0:
                    self.parent.update_round_state(None)
                    self.parent.stop_game(join=False)
                else:
                    self.parent.update_round_state(None)
                return
            self.current_round = new_round
            self.current_round.on_start()
        elif self.current_round.can_dispose():
            self.current_round.on_end()
            self.current_round = None
        else:
            self.current_round.tick(time_elapsed)
            snapshot_builder = getattr(self.current_round, "get_state_snapshot", None)
            if callable(snapshot_builder):
                try:
                    snapshot = snapshot_builder()
                    if snapshot is not None:
                        self.parent.update_round_state(snapshot)
                except Exception:
                    pass
        
