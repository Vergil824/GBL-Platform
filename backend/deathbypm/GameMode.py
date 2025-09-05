import typing, enum, random

from game import GameMode
from .Round import PMRound

# Config constants
READING_TIME:float = 15
ANSWERING_TIME:float = 150
RESULTS_TIME:float = 20

class QuestionType(enum):
    LONG_ANSWER = enum.auto()
    MCQ = enum.auto()
    RANKING = enum.auto()

class Question:
    '''
        Class that holds onto one specific question
    '''
    question_type:QuestionType
    prompt:str
    
    def __init__(self, q_type: QuestionType, prompt:str):
        self.question_type = q_type
        self.prompt = prompt

class DeathByPM(GameMode):
    '''

    '''
    question_bank:list[Question]
    '''
        The bank of questions that the gamemode has loaded in
    '''
    
    question_pool:list[Question]
    '''
        The pool of questions that the game will pull from to ask. This is a copy of
        question_bank so that questions can be removed to avoid pulling the same
        question twice
    '''
    
    def get_random_question(self) -> Question:
        '''
            Randomly selects a question from the question_pool and removes it from the pool, 
            returns None if there are no questions left in the pool
        '''
        if len(self.question_pool) == 0:
            return None
        
        index = random.randint(0, len(self.question_pool) - 1) # -1 since randInt uses the upper bound as the maximum value
        return self.question_pool.pop(index)
        
    def get_first_question(self) -> Question:
        '''
            Selects the first question from the question_pool and removes it from the pool.
            Returns None if there are no questions in the pool
        '''
        if len(self.question_pool) == 0:
            return None
        
        return self.question_pool.pop(0)
        
    def __init__(self, question_bank:list[Question], parent:any):
        self.question_bank = question_bank
        # shallow copy the question bank into the pool
        self.question_pool = []
        for q in self.question_bank:
            self.question_pool.append(q)
        
        super().__init__(parent)
    
    @typing.override
    def create_round(self) -> PMRound:
        ret_val = PMRound(self.parent, [], reading_time = READING_TIME, answering_time = ANSWERING_TIME, results_time = RESULTS_TIME)
        
    @typing.override
    def on_start(self):
        '''
            Performs any game-mode startup behaviour such as instantiating resources
            or performing one-off messages
        '''
        
    @typing.override
    def on_end(self):
        '''
            Performs any shutdown behaviour such as freeing up any resources created in
            on_start
        '''