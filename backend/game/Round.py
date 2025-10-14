import abc

from app import WebsocketPayload
from .Player import Player

class Round(abc.ABC):
    '''
        Rounds are instances that represent one specific round of the game.
        
        These are primarily used by the RoundHandler which will dispose of a Round after
        the round ends
    '''
    
    existing_players:list[Player]
    
    handler:any
    _active:bool
    
    def __init__(self, handler:any, participating_players:list[Player] = []):
        '''

        '''
        self.existing_players = participating_players
        self._active = True
        self.handler = handler
        
    def can_dispose(self):
        '''
            Determines if the round should be ended by the Handler.
            
            This can be written from within the Round itself or can be overridden by an external
            class to allow tutors to override the round
        '''
        return not self._active
        
    def dispose(self):
        '''
            Marks the Round object to be disposed. This should only be used WHEN the handler needs to destroy
            the round object.
            
            For instance, if a round has a period of waiting to show results after gathering input from
            all players, this should still count as a round being active.
        '''
        self._active = False
        
    @abc.abstractmethod
    def on_start(self):
        '''
            This is called by the handler whenever a new round is to begin. 
            This is intended to perform any pre-round setup such as establishing caches, adding player information
        '''
        
    @abc.abstractmethod
    def on_end(self):
        '''
            This is called by the handler whenever a round is to end and may handle
            cleanup functions like removing player info or freeing up resources
        '''
        
    @abc.abstractmethod
    def tick(self, time_elapsed:float):
        '''
            Called by the RoundHandler whenever the game loop needs to update systems.
            This is intended to allow a round object to update itself in time for things like timers.
        '''
    
    @abc.abstractmethod
    def on_msg(self, server:Player, content:WebsocketPayload):
        '''
            Handles when the server receives a message sent from a player. This
            is called by the Handler when it in turn receives a message sent from Game
        '''
        
    def send_msg(self, recipient:Player, content:WebsocketPayload):
        self.handler.send_msg(recipient, content)
