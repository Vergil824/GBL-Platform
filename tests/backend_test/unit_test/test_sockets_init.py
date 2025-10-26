import pytest
import json

from app.sockets import register_socket_handlers


class DummySio:
    """A minimal stand-in for socketio.AsyncServer that records decorated handlers."""
    def __init__(self):
        self.handlers = {}

    def event(self, func=None):
        # Support usage as both @sio.event and @sio.event()
        if func is None:
            def decorator(f):
                self.handlers[f.__name__] = f
                return f

            return decorator
        else:
            self.handlers[func.__name__] = func
            return func


class MockGame:
    """Mock game object that records calls from socket handlers."""
    def __init__(self):
        self.handle_disconnect_called = False
        self.last_sid = None
        self.last_payload = None
        self.raise_disconnect_error = False
        self.raise_message_error = False
        self.raise_get_state_error = False

    async def handle_disconnect(self, sid):
        if self.raise_disconnect_error:
            raise Exception("Disconnect error")
        self.handle_disconnect_called = True
        self.last_sid = sid

    async def receive_msg(self, sid, payload):
        if self.raise_message_error:
            raise Exception("Message error")
        self.last_sid = sid
        self.last_payload = payload

    async def get_player_state(self, sid):
        if self.raise_get_state_error:
            raise Exception("GET_STATE error")
        return {"connected": True, "sid": sid}


@pytest.mark.asyncio
async def test_register_socket_handlers_and_basic_flow():
    sio = DummySio()
    game = MockGame()

    # Register handlers into our dummy sio
    register_socket_handlers(sio, game)

    # Ensure expected handlers were registered
    for handler_name in ("connect", "disconnect", "message", "PM_SUBM", "GET_STATE"):
        assert handler_name in sio.handlers, f"Handler {handler_name} not registered"

    # Call connect (should not raise)
    await sio.handlers["connect"]("sid1", {})

    # Call disconnect -> should call game.handle_disconnect
    await sio.handlers["disconnect"]("sid1")
    assert game.handle_disconnect_called is True
    assert game.last_sid == "sid1"

    # Test disconnect error handling
    game.raise_disconnect_error = True
    await sio.handlers["disconnect"]("sid_error") # Should not raise out of handler
    game.raise_disconnect_error = False # Reset

    # Send a dict message
    await sio.handlers["message"]("sid1", {"type": "HELLO", "body": "world"})
    assert game.last_sid == "sid1"
    assert hasattr(game.last_payload, "type")
    assert game.last_payload.type == "HELLO"
    assert game.last_payload.body == "world"

    # Test empty string message
    initial_payload = game.last_payload # Store to ensure no change
    await sio.handlers["message"]("sid1", "")
    assert game.last_payload == initial_payload # No change should occur

    # Test whitespace-only string message
    await sio.handlers["message"]("sid1", "   \n\t ")
    assert game.last_payload == initial_payload # No change should occur

    # Test non-JSON string message (e.g., "Hello!")
    await sio.handlers["message"]("sid1", "Hello!")
    assert game.last_payload == initial_payload # No change should occur

    # Test non-dict/string message (e.g., int or list)
    await sio.handlers["message"]("sid1", 123)
    assert game.last_payload == initial_payload # No change should occur
    await sio.handlers["message"]("sid1", [1, 2, 3])
    assert game.last_payload == initial_payload # No change should occur

    # Test message missing 'type' field
    await sio.handlers["message"]("sid1", {"body": "no type"})
    assert game.last_payload == initial_payload # No change should occur

    # Test message error handling
    game.raise_message_error = True
    await sio.handlers["message"]("sid_error", {"type": "ERROR_TEST", "body": "oops"})
    game.raise_message_error = False # Reset

    # Send a JSON string message with nested body
    nested = {"type": "OBJ", "body": {"a": 1}}
    await sio.handlers["message"]("sid2", json.dumps(nested))
    assert game.last_sid == "sid2"
    assert game.last_payload.type == "OBJ"
    # payload.body is serialized JSON string for non-string bodies
    assert isinstance(game.last_payload.body, str)
    assert json.loads(game.last_payload.body) == {"a": 1}

    # PM_SUBM should return an acknowledgement dict
    ack = await sio.handlers["PM_SUBM"]("sidX", {"answer": 123})
    assert isinstance(ack, dict)
    assert ack.get("success") is True

    # Test PM_SUBM error handling
    game.raise_message_error = True # PM_SUBM uses receive_msg internally
    ack_error = await sio.handlers["PM_SUBM"]("sid_pm_error", {"answer": 456})
    assert ack_error.get("success") is False
    assert "error" in ack_error
    game.raise_message_error = False # Reset

    # GET_STATE should return the state from game.get_player_state
    state = await sio.handlers["GET_STATE"]("sidY")
    assert state["connected"] is True
    assert state["sid"] == "sidY"

    # Test GET_STATE error handling
    game.raise_get_state_error = True
    state_error = await sio.handlers["GET_STATE"]("sid_get_state_error")
    assert state_error["connected"] is False
    assert "error" in state_error
    assert "timestamp" in state_error
    game.raise_get_state_error = False # Reset


