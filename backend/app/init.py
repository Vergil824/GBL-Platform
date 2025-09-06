import os
import json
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
            raise ValueError("SECRET_KEY is not set for Flask application - check .env.exmaple for how to generate key.")

        @self.app.get("/healthz")
        def healthz():
            return {"ok": True}

        @self.app.get("/readyz")
        def readyz():
            return {"ok": True}

        @self.app.get("/api/session")
        def get_session():
            pin = getattr(self.game_obj, "pin", None)
            if not pin:
                return {"pin": None}, 404
            return {"pin": pin}
        
        @self.app.get("/api/lobby")
        def get_lobby():
            try:
                names = [p.display_name for p in self.game_obj.players.players]
            except Exception:
                names = []
            return {"players": names}
        
        # The flask app can expose a RESTful API to query the game state such as the game pin, player list
        
        @self.socketio.on("connect")
        def on_connect():
            # Connection established, first client message should be the HANDSHAKE
            sid = request.sid
            print(f"[SOCKETIO] client connected: {sid}")

        # def echo_ws(message):
        #     if message is None:
        #         return
                
        #     t = request.sid
        #     # Decode packet
        #     decoded = WebsocketPayload.decode(message)
                    
        #     self.game_obj.accept_connection(t, decoded)
        
        @self.socketio.on("disconnect")
        def on_disconnect():
            sid = request.sid
            try:
                # Remove the client from the game lobby if present, then broadcast the updates to all other clients
                self.game_obj.players.remove_with_id(sid)
                # Its fine to call this helper, it will no-op if no players
                self.game_obj._broadcast_lobby()
            except Exception as e:
                print(f"[SOCKETIO] disconnect cleanup failed for {sid}: {e}")

        # DONE: Add websocket message receive
        @self.socketio.on("message")
        def on_message(message):
            sender_id = request.sid
            try:
                # if client sent a dict, adopt it
                if isinstance(message, dict):
                    typ = message.get("type")
                    body = message.get("body", "")
                    if not typ:
                        return

                    body_str = body if isinstance(body, str) else json.dumps(body)
                    self.game_obj.receive_msg(sender_id, WebsocketPayload(typ, body_str))
                    return
                # If bytes, try to decode, if not JSON string, drop it
                if isinstance(message, (bytes, bytearray)):
                    message = message.decode("utf-8", "ignore")
                
                msg_str = str(message or "")
                if not msg_str or msg_str[0] not in ("{", "["):
                    return # ignore non-json formats
                
                self.recv_from_client(sender_id, msg_str)
            except Exception as e:
                print(f"[SOCKETIO] drop bad message from {sender_id}: {e}")

        # Register routes as blueprints
        from app.routes.sessions import bp as sessions_bp
        from app.routes.tutor import bp as tutor_bp
        from app.routes.student import bp as student_bp

        self.app.register_blueprint(sessions_bp)
        self.app.register_blueprint(tutor_bp)
        self.app.register_blueprint(student_bp)

        self.socketio.init_app(self.app)
        
        self.game_obj = game.Game(self)
        self.app.config["APP_SERVER"] = self # expose server to blueprints
        
    def recv_from_client(self, sender_id:str, msg:str):
        decoded = WebsocketPayload.decode(msg)
        self.game_obj.receive_msg(sender_id, decoded)
        
    def send_to_client(self, client_id:str, msg:WebsocketPayload):
        encoded = msg.encode()
        # Using emit instead so that clients listening on 'message' receive it consistently
        self.socketio.emit('message', encoded, room=client_id)
    
    def send_to_all(self, msg:WebsocketPayload):
        encoded = msg.encode()
        self.socketio.emit('message', encoded)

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
