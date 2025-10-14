from game import Round, Player
from app import WebsocketPayload

import typing, enum, json, time

PMRound = typing.NewType("PMRound", object)

class RoundState(enum.Enum):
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
        self.answer_start = time.time()
        self.response_order = []
        payload = {
            "answeringTime": self.ANSWERING_TIME,
            "issuedAt": self.answer_start
        }
        pload = WebsocketPayload("PM_SUBM", json.dumps(payload))
        for p in self.existing_players:
            p.send(pload)
        self.elapsed_time = 0
    elif old_state == RoundState.SUBM and new_state == RoundState.RESULTS:
        self.results_start = time.time()
        results = []
        for player in self.response_order:
            response = self.player_responses.get(player)
            if response is None:
                continue
            body_text = response
            if isinstance(response, dict):
                body_text = response.get("answer") or response.get("body") or json.dumps(response)
            results.append({
                "name": player.display_name,
                "body": body_text
            })
        payload = WebsocketPayload("PM_RESP", json.dumps(results))
        for p in self.existing_players:
            p.send(payload)
        parent = getattr(self.handler, "parent", None)
        if parent:
            try:
                parent.update_review_payload(results)
            except Exception:
                pass
        self.elapsed_time = 0
    self.round_state = new_state
    if hasattr(self, "_notify_state"):
        self._notify_state()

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
    question_payload:any
    question_meta:dict
    start_timestamp:float
    answer_start:float
    results_start:float
    
    def __init__(self, handler, players:list[Player], **kwargs):
        '''
            Has the following kwargs:
            - reading_time: float;      defines the length of time in seconds that a question should be shown
            - answering_time: float;    defines the length of time in seconds that answers should be open for submission
            - results_time: float;      defines the length of time in seconds that results should be shown for before the round ends
        '''        
        self.READING_TIME = kwargs.get("reading_time", 15)
        self.ANSWERING_TIME = kwargs.get("answering_time", 60)
        self.RESULTS_TIME = kwargs.get("results_time", 5)
        self.question_payload = kwargs.get("question_payload", {})
        self.question_meta = kwargs.get("question_meta", {})
        self.player_responses = {}
        self.response_order = []
        self.ai_responses = {}
        self.round_state = RoundState.READING_TIME
        self.elapsed_time = 0.0
        self.start_timestamp = time.time()
        self.answer_start = self.start_timestamp
        self.results_start = self.start_timestamp
        
        super().__init__(handler, players)

    def _build_snapshot(self):
        answered_names = [p.display_name for p in self.player_responses.keys() if p.display_name]
        answered_ids = [getattr(p, "ID", None) for p in self.player_responses.keys() if getattr(p, "ID", None)]
        if self.round_state == RoundState.READING_TIME:
            issued_at = self.start_timestamp
        elif self.round_state == RoundState.SUBM:
            issued_at = getattr(self, "answer_start", self.start_timestamp)
        elif self.round_state == RoundState.RESULTS:
            issued_at = getattr(self, "results_start", getattr(self, "answer_start", self.start_timestamp))
        else:
            issued_at = time.time()
        snapshot = {
            "phase": self.round_state.name if isinstance(self.round_state, RoundState) else str(self.round_state),
            "question": self.question_payload,
            "questionMeta": self.question_meta,
            "issuedAt": issued_at,
            "serverTime": time.time(),
            "answeringTime": self.ANSWERING_TIME,
            "readingTime": self.READING_TIME,
            "resultsTime": self.RESULTS_TIME,
            "answeredNames": answered_names,
            "answeredIds": answered_ids,
        }
        return snapshot

    def _notify_state(self):
        snapshot = self._build_snapshot()
        parent = getattr(self.handler, "parent", None)
        if parent:
            try:
                parent.update_round_state(snapshot)
            except Exception:
                pass
        return snapshot

    def get_state_snapshot(self):
        return self._build_snapshot()
    
    @typing.override
    def on_start(self):
        self.round_state = RoundState.READING_TIME
        self.elapsed_time = 0.0
        self.start_timestamp = time.time()
        self.response_order = []
        parent = getattr(self.handler, "parent", None)
        if parent:
            try:
                parent.clear_review_state()
            except Exception:
                pass
            try:
                parent.clear_leaderboard_state(broadcast=False)
            except Exception:
                pass
        payload = {
            "time": self.READING_TIME,
            "answeringTime": self.ANSWERING_TIME,
            "resultsTime": self.RESULTS_TIME,
            "qn": self.question_payload,
            "questionMeta": self.question_meta,
            "issuedAt": self.start_timestamp
        }
        msg = WebsocketPayload("PM_QN", json.dumps(payload))
        for player in self.existing_players:
            player.send(msg)
        self._notify_state()
        if self.READING_TIME <= 0:
            RoundTransition(self, RoundState.SUBM)
    
    @typing.override
    def on_end(self):
        self._notify_state()
    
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
            pass
        self.elapsed_time += time_elapsed
    
    @typing.override
    def on_msg(self, sender:Player, content:WebsocketPayload):
        # Decode the content's type
        if content.type == "PM_SUBM":
            try:
                parsed = json.loads(content.body)
            except Exception:
                parsed = content.body
            first_entry = sender not in self.player_responses
            self.player_responses[sender] = parsed
            if first_entry:
                self.response_order.append(sender)
            self._notify_state()
        elif content.type == "PM_ADMIN":
            pass
