from flask import Blueprint, request, jsonify


# The code here is a blueprint for the sessions route
# when a new quiz session is created (just a placeholder for now)
bp = Blueprint("sessions", __name__)

@bp.get("/sessions")
def list_sessions():
    return jsonify([])

@bp.post("/sessions")
def create_session():
    payload = request.get_json(force=True) or {}
    return {"id": 1, "name": payload.get("name", "Session")}, 201

@bp.get("/game/review")
def get_public_review_state():
    """Public endpoint for clients to read current review selection."""
    from flask import current_app
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"index": 0, "total": 0, "response": None})
    state = server.game_obj.get_review_state()
    total = state.get("total") or 0
    index = state.get("index") or 0
    current = state.get("current")
    return jsonify({
        "index": index if total else 0,
        "total": total,
        "response": current,
    })

@bp.get("/game/leaderboard")
def get_public_leaderboard_state():
    """Public endpoint for clients to read current leaderboard snapshot."""
    from flask import current_app
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"active": False})
    payload = server.game_obj.get_leaderboard_state()
    if not payload:
        return jsonify({"active": False})
    return jsonify(payload)
