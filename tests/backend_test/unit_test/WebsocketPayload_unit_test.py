import json

from app.WebsocketPayload import WebsocketPayload


def test_encode_outputs_expected_json_string():
    payload = WebsocketPayload("GAME_START", {"round": 2, "mode": "solo"})

    encoded = payload.encode()

    parsed = json.loads(encoded)
    assert parsed == {"type": "GAME_START", "body": {"round": 2, "mode": "solo"}}


def test_decode_returns_payload_instance():
    encoded = json.dumps({"type": "HANDSHAKE", "body": {"pin": "9999", "name": "Suki"}})

    payload = WebsocketPayload.decode(encoded)

    assert isinstance(payload, WebsocketPayload)
    assert payload.type == "HANDSHAKE"
    assert payload.body == {"pin": "9999", "name": "Suki"}


def test_encode_decode_roundtrip_preserves_content():
    original = WebsocketPayload("CUSTOM", ["alpha", "beta"])

    encoded = original.encode()
    decoded = WebsocketPayload.decode(encoded)

    assert decoded.type == original.type
    assert decoded.body == original.body
