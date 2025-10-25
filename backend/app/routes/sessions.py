from fastapi import APIRouter, Request
from typing import Dict, Any


router = APIRouter(tags=["sessions"])


@router.get("/api/session")
async def get_session(request: Request):
    """
        Get active game PIN.
        Frontend uses this to check if a game session exists.
    """
    game = request.app.state.game_obj
    pin = game.pin if game else None

    if not pin:
        return {"pin": None}
    
    return { "pin": pin }


@router.get("/api/lobby")
async def get_lobby(request: Request):
    """
        Get the current lobby player list.
        Returns a list of player names who have joined.
    """
    game = request.app.state.game_obj

    if not game:
        return {"players": []}
    
    try:
        names = await game.player_list.list_names()
    except Exception:
        names = []
    
    return {"players": names}


@router.get("/api/game/review")
async def get_review_state(request: Request):
    """
        Get review state for clients.
        Returns the current response being reviewed.
    """
    game = request.app.state.game_obj

    if not game:
        return {"index": 0, "total": 0, "response": None}
    
    # get from game
    state = game.get_review_state() if hasattr(game, 'get_review_state') else {}
    total = state.get("total") or 0
    index = state.get("index") or 0
    current = state.get("current")

    return {
        "index": index if total else 0,
        "total": total,
        "response": current,
    }


@router.get("/api/game/leaderboard")
async def get_leaderboard_state(request: Request):
    """
        Get leaderboard state.
        Returns current leaderboard data.
    """
    game = request.app.state.game_obj

    if not game:
        return {"active": False}
    
    payload = game.get_leaderboard_state() if hasattr(game, 'get_leaderboard_state') else None

    if not payload:
        return {"active": False}
    
    return payload


@router.get("/api/round/snapshot")
async def get_round_snapshot(request: Request):
    """
    Get current round state snapshot.
    Used by students during reading/waiting phases.
    """
    game = request.app.state.game_obj
    
    if not game:
        return {"active": False, "phase": "lobby"}
    
    state = game.get_round_state()
    if not state:
        return {"active": False, "phase": "lobby"}
    
    return {
        "active": True,
        **state
    }