"""
Student-related REST endpoints.
These are public endpoints (students don't need auth).
"""
from fastapi import APIRouter
from typing import Dict, Any


router = APIRouter(prefix="/api/student", tags=["student"])


@router.get('/')
async def student_homepage():
    """
    Student join page data (legacy not really used)
    Returns info about available sessions.
    """
    return {
        "role": "student",
        "available_sessions": True,
        "message": "Enter a PIN to join a session"
    }


