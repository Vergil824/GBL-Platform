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
