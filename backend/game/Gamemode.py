import abc

from .Round import Round

class GameMode(abc.ABC):
    
    Parent:any
    
    def __init__(self, Game = None):
        self.Parent = Game
        
    @abc.abstractmethod
    def create_round(self) -> Round:
        '''
            Abstract method for creating Round objects
        '''
        
    @abc.abstractmethod
    def on_start(self):
        '''
            Performs any game-mode startup behaviour such as instantiating resources
            or performing one-off messages
        '''
        
    @abc.abstractmethod
    def on_end(self):
        '''
            Performs any shutdown behaviour such as freeing up any resources created in
            on_start
        '''