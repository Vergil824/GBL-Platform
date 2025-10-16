"""
    SocketIO event handlers for custom WebsocketPayload system.
    Done to maintain compatibility with existing frontend.
"""
import socketio
import json
import time

from typing import Dict, Any
from app.WebsocketPayload import WebsocketPayload


def register_socket_handlers(sio: socketio.AsyncServer, game_obj):
    """
        Registers all socketio event handlers
        Uses existing WebsocketPayload system.
    """

    @sio.event
    async def connect(sid, environ):
        """Client connected"""
        print(f"[Socket] Client connected: {sid}")

    @sio.event
    async def disconnect(sid):
        """Client disconnected - remove player"""
        print(f"[Socket] Client disconnected: {sid}")
        try:
            # Remove a player from the game
            await game_obj.handle_disconnect(sid)
        except Exception as e:
            print(f"[Socket] Disconnect cleanup error: {e}")
    
    @sio.event
    async def message(sid, data):
        """
            Main message handler - receives a WebsocketPayload format.
            
            Frontend sends: {"type": "HANDSHAKE", "body": "{...}"}
        """
        try:
            # Decode WebsocketPayload
            if isinstance(data, dict):
                msg_type = data.get("type")
                body = data.get("body", "")
            elif isinstance(data, str):
                # Handle empty or whitespace-only strings
                if not data or not data.strip():
                    print(f"[Socket] Ignoring empty message from {sid}")
                    return
                
                # Try to parse as JSON
                try:
                    parsed = json.loads(data)
                    msg_type = parsed.get("type")
                    body = parsed.get("body", "")
                except json.JSONDecodeError:
                    # Not JSON - probably a connection test like "Hello!"
                    print(f"[Socket] Ignoring non-JSON string message: {data[:50]}")
                    return
            else:
                print(f"[Socket] Ignoring non-dict/string message from {sid}: type={type(data).__name__}")
                return
            
            if not msg_type:
                print(f"[Socket] Message missing 'type' field from {sid}")
                return

            # Create WebsocketPayload object
            payload = WebsocketPayload(msg_type, body if isinstance(body, str) else json.dumps(body))

            # Route to the game handler
            await game_obj.receive_msg(sid, payload)
        except Exception as e:
            print(f"[Socket] Error handling message from {sid}: {e}")
            import traceback
            traceback.print_exc()

    @sio.event
    async def PM_SUBM(sid, data):
        """
            Direct PM_SUBM event handler.
            Frontend sends this when submitting an answer to a question during a round.
            Frontend has the choice to use either:
            - socket.emit('message', {type: 'PM_SUBM', body: ...})
            - socket.emit('PM_SUBM', {...})
        """
        try:
            # Wrap the data into a WebsocketPayload
            body = data if isinstance(data, str) else json.dumps(data)
            payload = WebsocketPayload("PM_SUBM", body)

            await game_obj.receive_msg(sid, payload)

            # Return acknowledgment if frontend expects it
            return {"success": True, "received": True}
        except Exception as e:
            print(f"[Socket] PM_SUBM error: {e}")
            return {"success": False, "error": str(e)}

    @sio.event
    async def GET_STATE(sid, data=None):
        """
            Round state sync endpoint used by frontend's GameStateManager
            Returns the current game state for this player.
        """
        try:
            state = await game_obj.get_player_state(sid)
            return state
        except Exception as e:
            print(f"[Socket] GET_STATE error: {e}")
            return {
                "connected": False,
                "error": str(e),
                "timestamp": int(time.time() * 1000)
            }
    
    print("SocketIO event handlers registered!")
