import os
from dotenv import load_dotenv
from flask import Flask, request
from flask_socketio import SocketIO

from .WebsocketPayload import WebsocketPayload

import game

load_dotenv()

class FlaskServer:
    '''
        Exposes methods to send data to specific clients
    '''
    app: Flask
    ws: SocketIO
    
    addr:str
    port:int
    
    game_obj:game.Game
    
    def __init__(self, host:str, port:int):
        self.addr = host
        self.port = port
        
        self.app = Flask(__name__)
        self.socketio = SocketIO(cors_allowed_origins="*")

        self.app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv("DATABASE_URL", "sqlite:///gbl.sqlite3")
        self.app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
        self.app.config["SECRET_KEY"] = os.getenv("SECRET_KEY")

        if not self.app.config["SECRET_KEY"]:
            raise ValueError("SECRET_KEY is not set for Flask application - Let Niklas know to get access to key.")

        @self.app.get("/healthz")
        def healthz():
            return {"ok": True}

        @self.app.get("/readyz")
        def readyz():
            return {"ok": True}
        
        # The flask app can expose a RESTful API to query the game state such as the game pin, player list
        
        @self.socketio.on("connect")
        def echo_ws(message):
            if message is None:
                return
                
            t = request.sid
            # Decode packet
            decoded = WebsocketPayload.decode(message)
                    
            self.game_obj.accept_connection(t, decoded)
            
        #TODO: Add websocket message receive

        # Register routes as blueprints
        from app.routes.sessions import bp as sessions_bp
        from app.routes.tutor import bp as tutor_bp
        from app.routes.student import bp as student_bp

        self.app.register_blueprint(sessions_bp)
        self.app.register_blueprint(tutor_bp)
        self.app.register_blueprint(student_bp)

        self.socketio.init_app(self.app)
        
        self.game_obj = game.Game(self)
        
    def recv_from_client(self, sender_id:str, msg:str):
        decoded = WebsocketPayload.decode(msg)
        self.game_obj.receive_msg(sender_id, decoded)
        
    def send_to_client(self, client_id:str, msg:WebsocketPayload):
        encoded = msg.encode()
        self.socketio.send(encoded, to = client_id)

    def run(self):
        self.socketio.run(self.app, host = self.addr, port = self.port, debug=True)

# def create_app():
#     app = Flask(__name__)
#     app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv("DATABASE_URL", "sqlite:///gbl.sqlite3")
#     app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
#     app.config["SECRET_KEY"] = os.getenv("SECRET_KEY")

#     if not app.config["SECRET_KEY"]:
#         raise ValueError("SECRET_KEY is not set for Flask application - Let Niklas know to get access to key.")

#     @app.get("/healthz")
#     def healthz():
#         return {"ok": True}

#     @app.get("/readyz")
#     def readyz():
#         return {"ok": True}
    
#     @socketio.on("connect")
#     def echo_ws(message):
#         t = request.sid
                
#         print(f"{t} joined ")

#     # Register routes as blueprints
#     from app.routes.sessions import bp as sessions_bp
#     from app.routes.tutor import bp as tutor_bp
#     from app.routes.student import bp as student_bp

#     app.register_blueprint(sessions_bp)
#     app.register_blueprint(tutor_bp)
#     app.register_blueprint(student_bp)

#     socketio.init_app(app)
#     return app
