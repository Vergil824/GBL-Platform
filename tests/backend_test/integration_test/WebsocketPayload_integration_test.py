import io

from app.WebsocketPayload import WebsocketPayload


def test_stream_roundtrip_preserves_order_and_payloads():
    payloads = [
        WebsocketPayload("HANDSHAKE", {"pin": "1234", "name": "Kai"}),
        WebsocketPayload("LOBBY_UPDATE", {"players": ["Kai", "Mei"], "status": "waiting"}),
        WebsocketPayload("GAME_START", {"round": 1, "mode": "coop"}),
    ]

    stream = io.StringIO()
    for payload in payloads:
        stream.write(payload.encode())
        stream.write("\n")

    stream.seek(0)
    decoded = [
        WebsocketPayload.decode(line.strip())
        for line in stream
        if line.strip()
    ]

    assert len(decoded) == len(payloads)
    assert [(item.type, item.body) for item in decoded] == [
        (item.type, item.body) for item in payloads
    ]


def test_decode_accepts_utf8_bytes_from_websocket():
    server_payload = WebsocketPayload(
        "HANDSHAKE",
        {
            "success": True,
            "pin": "9876",
            "players": ["Rin", "Jo"],
            "lobby": {"capacity": 6, "current": 2},
        },
    )

    message_bytes = server_payload.encode().encode("utf-8")
    transmitted = message_bytes.decode("utf-8")

    decoded = WebsocketPayload.decode(transmitted)

    assert decoded.type == "HANDSHAKE"
    assert decoded.body["success"] is True
    assert decoded.body["players"] == ["Rin", "Jo"]
    assert decoded.body["lobby"] == {"capacity": 6, "current": 2}
