import abc

import Game

class GameMode(abc.ABC):
    
    Parent:Game.Game
    
    def __init__(self, Game:Game.Game):
        self.Parent = Game