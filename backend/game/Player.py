from app.WebsocketPayload import WebsocketPayload

class Player:
    display_name:str
    ID:str
    
    parent:any
    
    def __init__(self, websocket_id:str, parent:any, display_name:str = None):
        self.display_name = display_name
        self.ID = websocket_id
        self.parent = parent
        self.score = 0
        
    def send(self, msg:WebsocketPayload):
        '''
            Marks the msg as data to be sent to the client when the game thread
            is next available to do so
        '''
        self.parent.send_msg(self, msg)
        
    def __hash__(self):
        return hash(self.ID)
    
    def add_score(self, points: int):
        self.score += points