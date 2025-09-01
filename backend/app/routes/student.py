import json
from flask import Blueprint, jsonify, request

bp = Blueprint("student", __name__, url_prefix="/api/student")

@bp.get('/')
def student_homepage():
    """Student join page data"""
    return jsonify({
        "role": "student",
        "available_sessions": True, # check if a session exists
        "message": "Enter a PIN to join a session"
    })

@bp.post('/join')
def join_session():
    """Joins a session"""
    data = request.get_json() or {}
    pin = data.get("pin")
    name = data.get("name")
    
    if not pin or not name:
        return jsonify({"error": "PIN and name required."})
    
    # Simple validation - in real app we would check the database
    if pin != "123456":
        return jsonify({"error": "Invalid PIN."}), 404
    
    return jsonify({
        "success": True,
        "session_id": 1,
        "student_id": len([]) + 1,
        "message": f"Welcome {name}! Joined session successfully."
    })


@bp.get("/session/<int:session_id>")
def get_session_info(session_id):
    """Get session info for student"""
    return jsonify({
        "session_id": session_id,
        "status": "waiting", # waiting, active, ended
        "current_question": None,
        "leaderboard": []
    })

