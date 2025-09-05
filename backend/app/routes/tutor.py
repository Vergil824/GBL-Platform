import json
from flask import Blueprint, jsonify, request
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
        "session_pin": "123456", # just for testing in real app we must have a function to generate a random game pin
        "active_sessions": [],
        "connected_students": 0
    })

@bp.post("/session/start")
@require_tutor_auth
def start_session():
    """Starts a new session"""
    return jsonify({
        "message": "Session started",
        "session_id": 1,
        "pin": "123456" 
    })

@bp.post("/session/stop")
@require_tutor_auth
def stop_session():
    """Stops a session"""
    return jsonify({
        "message": "Session stopped"
    })

@bp.get("/students")
@require_tutor_auth
def get_connected_students():
    """Shows a list of connected students"""
    return jsonify({
        "students": [
            {"id": 1, "name": "Student 1", "connected_at": "2024-01-01T10:00:00Z"}
        ]
    })
