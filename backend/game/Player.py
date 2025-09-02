

class Player:
    display_name:str
    ID:str
    
    def __init__(self, websocket_id:str, display_name:str = None):
        self.display_name = display_name
        self.ID = websocket_id
        
    def send(msg:str):
        '''
            Marks the msg as data to be sent to the client when the game thread
            is next available to do so
        '''
        