import json
from flask import Blueprint, jsonify, request, current_app
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
import os

bp = Blueprint("tutor", __name__, url_prefix="/api/tutor")

# Configuration
TUTOR_KEY = os.getenv("TUTOR_KEY", "test-key")
SECRET_KEY = os.getenv("SECRET_KEY") # flask secret key

if not SECRET_KEY:
    raise ValueError("SECRET_KEY must be set.")

serialiser = URLSafeTimedSerializer(SECRET_KEY)

def verify_tutor_token():
    """Verify the tutor auth token"""
    auth_header = request.headers.get('Authorization')
    if not auth_header or not auth_header.startswith('Bearer '):
        return False
    
    token = auth_header.split(' ')[1]
    try:
        # Token will expire after 8 hours for now
        serialiser.loads(token, max_age=28800) # 28800 seconds = 8 hours
        return True
    except (BadSignature, SignatureExpired):
        return False


def require_tutor_auth(f):
    """Decorator for requiring the tutor authentication."""
    def decorated(*args, **kwargs):
        if not verify_tutor_token():
            return jsonify({"error": "Unauthorized - Invalid or expired token"}), 401
        return f(*args, **kwargs)
    decorated.__name__ = f.__name__
    return decorated


@bp.post('/authenticate')
def authenticate():
    """Authenticate tutor with the key and return JWT token."""
    data = request.get_json() or {}
    tutor_key = data.get('tutor_key')

    if not tutor_key:
        return jsonify({"error": "Tutor key is required"}), 400
    
    if tutor_key == TUTOR_KEY:
        # Generate a JWT token for 8 hours
        token = serialiser.dumps({'role': 'tutor'})
        return jsonify({
            "token": token,
            "message": "Authenticated successfully",
            "expires_in": 28800
        })
    
    return jsonify({"error": "Invalid tutor key"}), 401


@bp.post('/verify')
def verify():
    """Verify tutor token validity"""
    if verify_tutor_token():
        return jsonify({"valid": True})
    return jsonify({"valid": False}), 401


"""
All these data right now are just placeholders for
testing the game connectivity and student view vs. tutor view.
"""

@bp.get('/')
@require_tutor_auth
def tutor_homepage():
    """Tutor dashboard data"""
    return jsonify({
        "role": "tutor",
        "session_pin": None,
        "active_sessions": [],
        "connected_students": 0
    })

@bp.post("/session/start")
@require_tutor_auth
def start_session():
    """Starts or resets a session with a provided pin"""
    data = request.get_json() or {}
    pin = data.get("pin")
    answering_time = data.get("answering_time")
    if not pin or not isinstance(pin, str) or len(pin) != 6:
        return jsonify({"error": "PIN must be a 6-character string"}), 400
    
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"error": "Server not initialised"}), 500
    
    server.game_obj.start_session(pin, answering_time=answering_time)

    return jsonify({
        "message": "Session started",
        "pin": pin
    })

@bp.post("/session/stop")
@require_tutor_auth
def stop_session():
    """Stops a session"""
    # Clear the PIN to disable joining
    server = current_app.config.get("APP_SERVER")
    if server:
        server.game_obj.stop_session()

    return jsonify({
        "message": "Session stopped"
    }) 

@bp.get("/students")
@require_tutor_auth
def get_connected_students():
    """Shows a list of connected students"""
    server = current_app.config.get("APP_SERVER")
    names = []
    if server:
        names = [p.display_name for p in server.game_obj.players.players]
    
    return jsonify({
        "students": [
            {"id": i + 1, "name": n, "connected_at": "2024-01-01T10:00:00Z"}
            for i, n in enumerate(names)
        ]
    })
