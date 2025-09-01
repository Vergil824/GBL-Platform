from flask import Blueprint, jsonify, request

bp = Blueprint("tutor", __name__, url_prefix="/api/tutor")

"""
All these data right now are just placeholders for
testing the game connectivity and student view vs. tutor view.
"""

@bp.get('/')
def tutor_homepage():
    """Tutor dashboard data"""
    return jsonify({
        "role": "tutor",
        "session_pin": "123456", # just for testing in real app we must have a function to generate a random game pin
        "active_sessions": [],
        "connected_students": 0
    })

@bp.post("/session/start")
def start_session():
    """Starts a new session"""
    return jsonify({
        "message": "Session started",
        "session_id": 1,
        "pin": "123456" 
    })

@bp.post("/session/stop")
def stop_session():
    """Stops a session"""
    return jsonify({
        "message": "Session stopped"
    })

@bp.get("/students")
def get_connected_students():
    """Shows a list of connected students"""
    return jsonify({
        "students": [
            {"id": 1, "name": "Student 1", "connected_at": "2024-01-01T10:00:00Z"}
        ]
    })
