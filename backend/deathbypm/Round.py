from game import Round, Player
from app import WebsocketPayload

import typing, enum, json

PMRound = typing.NewType("PMRound", object)

class RoundState(enum):
    READING_TIME = enum.auto()
    '''
        The round presents all the players with the question and waits for some time to elapse
        
        The round transitions out of this state after some time has passed
    '''
    SUBM = enum.auto()
    '''
        The players submit responses to the question
        
        The round transitions out of this state either after some time has passed or all players submitted a question
    '''
    RESULTS = enum.auto()
    '''
        The system 
    '''

def RoundTransition(self:PMRound, new_state:RoundState):
    '''
        Extension method for controlling the state transitions for the given PMRound object
    '''
    old_state = self.round_state
    
    # ITS A LITTLE HARD-CODEY
    if old_state == RoundState.READING_TIME and new_state == RoundState.SUBM:
        
        pload = WebsocketPayload("PM_SUBM", str(self.ANSWERING_TIME))
        
        for p in self.existing_players:
            p.send(pload)
        # Reset the elapsed time
        self.elapsed_time = 0
    elif old_state == RoundState.SUBM and new_state == RoundState.RESULTS:
        # Compile the results of the AI
        v = []
        for player in self.ai_responses.keys():
            container = {
                "name": player.display_name, 
                "body": self.ai_responses[player]
            }
            v.append(container)

        payload = WebsocketPayload("PM_RESP", json.dumps(v))
        
        for p in self.existing_players:
            p.send(payload)
        
        # Reset the elapsed time
        self.elapsed_time = 0

class PMRound(Round):
    '''
        The Death by Project Management (DBPM) rounds use the following payload types
        - "PM_SUBM" : The player's response to a given question
            - Can be sent from the server to clients to prompt each client to
            open the answering UI. The body of this request must contain the time to
            answer the question (ie, self.ANSWERING_TIME)
            - Can be sent from client to server. The body of this request must contain
            the response to that question
        - "PM_QN"   : The server's question sent out to all players
            - The body of this field must be in the JSON format:
                - time: the amount of time to display this question (ie, self.READING_TIME)
                - qn: the question selected for players to answer
        - "PM_RESP" : The server's agentic AI response to the player's response
            - The body of this field is a JSON array of the following elements
                - name: The name of the player that the AI is responding to
                - body: The contents of the AI-generated response
        - "PM_ADMIN": Special directive packet that the admin can use to manually control the round 
    '''
    READING_TIME:float
    ANSWERING_TIME:float
    RESULTS_TIME:float
    
    round_state:RoundState
    elapsed_time:float
    player_responses:dict[Player, str]
    ai_responses:dict[Player, str]
    
    def __init__(self, handler, players:list[Player], **kwargs):
        '''
            Has the following kwargs:
            - reading_time: float;      defines the length of time in seconds that a question should be shown
            - answering_time: float;    defines the length of time in seconds that answers should be open for submission
            - results_time: float;      defines the length of time in seconds that results should be shown for before the round ends
        '''        
        self.READING_TIME = kwargs.get("reading_time", 15)
        self.ANSWERING_TIME = kwargs.get("answering_time", 150)
        self.RESULTS_TIME = kwargs.get("results_time", 20)
        
        super.__init__(handler, players)
    
    @typing.override
    def on_start(self):
        pass
        
    @typing.override
    def on_end(self):
        pass
        
    @typing.override
    def tick(self, time_elapsed:float):
        # Based on the round state, handle this differently
        if self.round_state == RoundState.READING_TIME:
            
            if self.elapsed_time >= self.READING_TIME:
                RoundTransition(self, RoundState.SUBM)
                
        elif self.round_state == RoundState.SUBM:
            
            all_in = True
            for p in self.existing_players:
                if not p in self.player_responses:
                    all_in = False
                    break
            
            if all_in or self.elapsed_time >= self.ANSWERING_TIME:
                RoundTransition(self, RoundState.RESULTS)
        
        elif self.round_state == RoundState.RESULTS:
            
            if self.elapsed_time >= self.RESULTS_TIME:
                self.dispose()
            
        self.elapsed_time += time_elapsed
    
    @typing.override
    def on_msg(self, sender:Player, content:WebsocketPayload):
        # Decode the content's type
        if content.type == "PM_SUBM":
            self.player_responses[sender] = content.body
            # Send it to the AI and await its response
        elif content.type == "PM_ADMIN":
            pass