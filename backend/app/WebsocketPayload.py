import json, typing

# Forward declaration so the interpreter can stop being pissy about the decode method
WebsocketPayload = typing.NewType("WebsocketPayload", object)

class WebsocketPayload:
    '''
        JSON-Encodable payload that represents the format of the messages passed between
        websocket client and server
    '''
    type:str
    '''
        type is the "header" of the websocket payload and informs how the round/gamemode should handle
        the content in the body.
        
        Additional type headers can be defined and consumed by other gamemodes but the following types are reserved for the header
        - "HANDSHAKE" used to pass the client's name and room ID when the client first establishes a connection
            - The body of this payload is a JSON object with the following keys
                - name: The nickname selected by the player
                - pin: The room PIN to use
            - If the HANDSHAKE payload is sent from server to client then the body may either contain
                - "success" which indicates that the player is in the game "lobby"
                - "fail" which indicates that the pin was incorrect
        - "LOBBY_UPDATE" packets are used by the server to notify clients that there is a change in the lobby state
        - "GAME_START" packets are used by the server to notify all clients to switch into the game start
        
        Any reserved type headers are consumed by the Game and not passed down into the GameMode and rounds while any headers the Game
        object doesn't recognise are passed into the GameMode and Round objects
    '''
    
    body:str
    
    def __init__(self, type, body):
        self.type = type
        self.body = body
    
    @staticmethod
    def decode(encoded_payload:str) -> WebsocketPayload:
        '''
            Static method to decode a JSON packet.
            
            Assumes the payload is well formed and valid
        '''
        raw = json.loads(encoded_payload)
        
        return WebsocketPayload(raw["type"], raw["body"])
    
    def encode(self) -> str:
        '''
            Encodes this instance to a JSON string for passing over a websocket
        '''
        to_encode = {
            "type":self.type,
            "body":self.body
        }
        
        return json.dumps(to_encode)
    
    