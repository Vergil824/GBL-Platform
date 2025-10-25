"""
    Tutor-related REST endpoints.
    Requires authentication via Bearer token.
"""
import asyncio
import os
import time
import uuid
import json as pyjson
from typing import Any, Dict, List, Optional
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from fastapi import APIRouter, Depends, HTTPException, Request, Header, Response


from app.config import settings

# Google AI generation dependencies
try:
    from google import genai
    from google.genai import types as genai_types
except Exception:
    genai = None
    genai_types = None


router = APIRouter(prefix="/api/tutor", tags=["tutor"])

# Configuration
TUTOR_KEY = settings.tutor_key
SECRET_KEY = settings.secret_key
GOOGLE_CLOUD_API_KEY = settings.google_cloud_api_key
GOOGLE_APPLICATION_CREDENTIALS = settings.google_application_credentials

if not SECRET_KEY:
    raise ValueError("SECRET_KEY must be set.")

serialiser = URLSafeTimedSerializer(SECRET_KEY)

_GENAI_CLIENT = None
# Client (initialized immediately at module load, not lazy)
if genai is not None and GOOGLE_CLOUD_API_KEY:
    try:
        _GENAI_CLIENT = genai.Client(vertexai=True, api_key=GOOGLE_CLOUD_API_KEY)
    except Exception as e:
        print(f"[TUTOR] WARNING: GenAI client immediate init failed: {type(e).__name__}: {e}")


# === Authentication ===

async def verify_tutor_token(
    request: Request,
    authorization: Optional[str] = Header(None),
):
    """
        FastAPI dependency to verify tutor auth token.
        Raises HTTPException if token is invalid.
    """
    # Prefer Authorization header if present; otherwise fall back to HttpOnly cookie
    token: Optional[str] = None
    if authorization and authorization.startswith('Bearer '):
        token = authorization.split(' ')[1]
    else:
        token = request.cookies.get('tutor_token')

    if not token:
        raise HTTPException(status_code=401, detail="Unauthorized - Invalid or expired token")
    try:
        serialiser.loads(token, max_age=28800) # 8 hours
        return True
    except (BadSignature, SignatureExpired):
        raise HTTPException(status_code=401, detail="Unauthorized - Invalid or expired token")


def get_game_from_request(request: Request):
    """Helper to get game object from the app state"""
    return request.app.state.game_obj


@router.post('/authenticate')
async def authenticate(data: Dict[str, Any], response: Response):
    """
        Authenticate tutor with the key and return JWT token.
        No auth required for this endpoint.
    """
    
    tutor_key = data.get('tutor_key')
    
    if not tutor_key:
        raise HTTPException(status_code=400, detail="Tutor key is required")
    
    if tutor_key == TUTOR_KEY:
        token = serialiser.dumps({'role': 'tutor'})
        # Set HttpOnly cookie for tutor auth (8 hours)
        # Note: secure should be True in production behind HTTPS. For local dev over HTTP it must be False.
        secure_flag = False
        try:
            from app.config import settings as _settings
            # Enable secure cookies automatically if port 443 or env provides HTTPS
            secure_flag = False
        except Exception:
            secure_flag = False

        response.set_cookie(
            key="tutor_token",
            value=token,
            max_age=28800,
            httponly=True,
            secure=secure_flag,
            samesite="lax",
            path="/",
        )
        return {
            "message": "Authenticated successfully",
            "expires_in": 28800
        }
    
    raise HTTPException(status_code=401, detail="Invalid tutor key")


@router.post('/verify')
async def verify(request: Request, authorization: Optional[str] = Header(None)):
    """Verify tutor token validity"""

    try:
        await verify_tutor_token(request, authorization)
        return {"valid": True}
    except HTTPException:
        raise HTTPException(status_code=401, detail={"valid": False})


@router.post('/logout')
async def logout(response: Response):
    """Clear the tutor auth cookie."""
    response.delete_cookie(key="tutor_token", path="/")
    return {"message": "Logged out"}


# ==== Authenticated Endpoints ===

@router.get('/')
async def tutor_homepage(_: bool = Depends(verify_tutor_token)):
    """Tutor dashboard data"""
    return {
        "role": "tutor",
        "session_pin": None,
        "active_sessions": [],
        "connected_students": 0
    }


@router.post("/session/create")
async def create_game_session(
    data: Dict[str, Any], 
    request: Request,
     _: bool = Depends(verify_tutor_token)
):
    """Starts or resets a session with a provided pin"""

    game = get_game_from_request(request)

    pin = data.get("pin")
    answering_time = data.get("answering_time")

    if not pin or not isinstance(pin, str) or len(pin) != 6:
        raise HTTPException(status_code=400, detail="PIN must be a 6-character string")
    
    game.create_game_session(pin, answering_time=answering_time)

    return {
        "message": "Game session created",
        "pin": pin
    }


@router.post("/session/stop")
async def stop_session(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Stops current game session"""
    game = get_game_from_request(request)

    if game:
        game.stop_game_session()

    return { "message": "Game session stopped" } 


@router.post("/game/start")
async def start_game(
    data: Dict[str, Any],
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Configures game session and starts the game with questions."""
    
    game = get_game_from_request(request)

    session_payload = data.get("sessionPayload") or {}
    answering_time = data.get("answering_time")

    if not isinstance(session_payload, dict):
        raise HTTPException(status_code=400, detail="sessionPayload must be an dictionary object")

    # Stop any existing game
    if game._game_active:
        await game.stop_game()
    
    # configure game session with questions

    game.configure_game_session(session_payload, answering_time=answering_time)

    game.init_handler()

    # start async game loop
    await game.start_game()

    return { "started": True }


@router.get("/game/state")
async def get_game_state(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Returns the current round state for tutor dashboard."""

    game = get_game_from_request(request)

    if not game:
        raise HTTPException(status_code=500, detail="Server not initialised")
    
    state = game.get_round_state()
    if not state:
        return { "active": False }

    return {
        "active": True,
        **state,
    }


@router.get("/students")
async def get_connected_students(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Shows a list of connected students (legacy endpoint)"""
    game = get_game_from_request(request)
    names = []

    if game:
        try:
            names = game.get_player_names()
        except Exception:
            names = []
    
    return {
        "students": [
            {"id": i + 1, "name": n, "connected_at": "2024-01-01T10:00:00Z"}
            for i, n in enumerate(names)
        ]
    }


@router.post("/round/show-results")
async def show_results(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """
        Tutor clicks 'Show Results' button.
        Advances round from WAITING_FOR_TUTOR to RESULTS phase.
    """
    game = get_game_from_request(request)

    if not game or not game.handler or not game.handler.current_round:
        raise HTTPException(status_code=400, detail="No active round")

    round_obj = game.handler.current_round

    if round_obj.round_state != "WAITING_FOR_TUTOR":
        raise HTTPException(
            status_code=400,
            detail=f"Cannot show results from phase: {round_obj.round_state}"
        )
    
    # Signal round to advance
    round_obj.tutor_show_results()

    # Wait briefly until RESULTS phase has started and review payload is ready
    # This reduces frontend race conditions when navigating to the review page
    ready = False
    attempts = 0
    max_attempts = 50  # ~5s at 0.1s per attempt
    while attempts < max_attempts:
        await asyncio.sleep(0.1)
        attempts += 1
        try:
            # same round object; check phase and payload readiness
            if getattr(round_obj, "round_state", None) == "RESULTS":
                payload = getattr(game, "review_payload", [])
                if isinstance(payload, list) and len(payload) > 0:
                    ready = True
                    break
        except Exception:
            # ignore transient errors while waiting
            pass

    return {
        "success": True,
        "phase": "RESULTS",
        "message": "Advancing to results phase",
        "ready": ready,
        "responses": len(getattr(game, "review_payload", []) or []),
        "waited_ms": attempts * 100,
    }


@router.post("/round/next")
async def next_question(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """
        Tutor clicks 'Next Question' button.
        Signals that the current round should complete and prepares for next.
    """
    game = get_game_from_request(request)

    if not game or not game.handler or not game.handler.current_round:
        raise HTTPException(status_code=400, detail="No active round")
    
    round_obj = game.handler.current_round

    if round_obj.round_state != "RESULTS":
        raise HTTPException(
            status_code=400,
            detail=f"Cannot advance from phase: {round_obj.round_state}"
        )
    
    # Signal round to complete (will be disposed)
    round_obj.tutor_next_question()

    return {
        "success": True,
        "message": "Round will end, waiting for tutor to start next question"
    }


@router.post("/round/start-next")
async def start_next_question(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """
        Tutor explicitly starts the next question.
        Called after tutor clicks 'Next Question' and is ready to show it.
    """
    game = get_game_from_request(request)

    if not game:
        raise HTTPException(status_code=500, detail="Game not initialized")
    
    if not game.handler:
        raise HTTPException(status_code=400, detail="No game handler")
    
    # Wait for previous round to be fully disposed
    # Give it a moment for the round to complete and game loop to clean up
    max_wait = 50  # 50 * 0.2s = 10 seconds
    wait_count = 0
    
    while game.handler.current_round and wait_count < max_wait:
        await asyncio.sleep(0.2)
        wait_count += 1
        
        # Check if round is stuck (not disposable after multiple attempts)
        if wait_count > 5 and game.handler.current_round and not game.handler.current_round.can_dispose():
            raise HTTPException(status_code=400, detail="Round is still active and cannot be disposed")
    
    if game.handler.current_round:
        # Timeout waiting for disposal - force cleanup
        print(f"[start-next] WARNING: Forcing round disposal after timeout")
        game.handler.current_round = None

    # Check if there are more questions
    if not game.peek_next_question():
        raise HTTPException(status_code=400, detail="No more questions available")
    
    # Start the next round
    await game.handler.try_start_round()
    
    # Get the actual question index from the round's metadata
    current_index = 0
    if game.handler.current_round and hasattr(game.handler.current_round, 'question_meta'):
        current_index = game.handler.current_round.question_meta.get('index', game._question_pointer)

    return {
        "success": True,
        "message": "Next question started",
        "question_index": current_index
    }


@router.post("/game/end")
async def end_game(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """
        Tutor clicks 'End Game' button.
        Immediately stops the game and cleans up session.
    """
    game = get_game_from_request(request)

    if not game:
        raise HTTPException(status_code=500, detail="Game not initialized")

    # Force end current round if exists
    if game.handler and game.handler.current_round:
        game.handler.current_round.tutor_force_end()
    
    # Stop game loop
    await game.stop_game()

    # Clean up session
    game.stop_game_session()

    # Broadcast to all players
    from app.WebsocketPayload import WebsocketPayload
    end_msg = WebsocketPayload("GAME_ENDED", pyjson.dumps({
        "reason": "tutor_ended",
        "message": "Tutor ended the game"
    }))
    await game.send_to_all(end_msg)
    
    return {
        "success": True,
        "message": "Game ended successfully"
    }


@router.get("/game/review")
async def get_review_state(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Return current review payload."""
    game = get_game_from_request(request)

    if not game:
        raise HTTPException(status_code=500, detail="Server not initialised")
    
    
    state = game.get_review_state()
    return state


@router.post("/game/review/navigate")
async def navigate_review(
    data: Dict[str, Any],
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Advance or set the current review pointer."""
    game = get_game_from_request(request)

    if not game:
        raise HTTPException(status_code=500, detail="Server not initialised")

    moved = False
    if isinstance(data.get("index"), int):
        moved = game.set_review_index(int(data["index"]))
    else:
        action = str(data.get("action") or "").lower()
        if action in ("next", "forward"):
            moved = game.move_review_index(1)
        elif action in ("previous", "prev", "back"):
            moved = game.move_review_index(-1)
        elif action == "reset":
            moved = game.set_review_index(0)
        else:
            raise HTTPException(status_code=400, detail="Invalid action")
    
    state = game.get_review_state()
    return { "success": moved, **state }


@router.post("/score/override")
async def override_student_score(
    data: Dict[str, Any],
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """
    Override a student's score manually.
    Used when tutor wants to adjust AI grading or provide manual grading.
    """
    game = get_game_from_request(request)
    
    if not game:
        raise HTTPException(status_code=500, detail="Game not initialized")
    
    # Extract request data
    student_name = data.get("studentName")
    new_score = data.get("newScore")
    reason = data.get("reason")
    question_index = data.get("questionIndex")
    
    # Validate input
    if not student_name:
        raise HTTPException(status_code=400, detail="Student name is required")
    
    if new_score is None or not isinstance(new_score, (int, float)):
        raise HTTPException(status_code=400, detail="Valid score is required")
    
    new_score = int(new_score)
    if new_score < 0 or new_score > 100:
        raise HTTPException(status_code=400, detail="Score must be between 0 and 100")
    
    if not reason or not reason.strip():
        raise HTTPException(status_code=400, detail="Reason for override is required")
    
    # Find the student
    student_player = None
    if hasattr(game, 'player_list') and hasattr(game.player_list, 'players'):
        for player in game.player_list.players:
            if player.display_name == student_name:
                student_player = player
                break
    
    if not student_player:
        raise HTTPException(status_code=404, detail=f"Student '{student_name}' not found")
    
    # Get current score for logging
    original_score = student_player.score
    
    # Calculate the score difference and apply it
    # We need to find what the student's score was for this specific question
    # and adjust their total accordingly
    
    # For now, we'll assume the override is for the most recent question
    # In a more sophisticated system, you might track per-question scores
    
    # If this is the first time grading this question, just add the score
    # If it's an override, we need to subtract the old score and add the new one
    
    # For simplicity, we'll track overrides in the player object
    if not hasattr(student_player, 'score_overrides'):
        student_player.score_overrides = {}
    
    # Store the override information
    override_key = f"question_{question_index}" if question_index is not None else "current_question"
    old_question_score = student_player.score_overrides.get(override_key, 0)
    
    # Adjust total score: remove old question score, add new score
    student_player.score = student_player.score - old_question_score + new_score
    student_player.score_overrides[override_key] = new_score
    
    # Log the override
    print(f"[ScoreOverride] Tutor overrode {student_name}'s score:")
    print(f"  Question: {override_key}")
    print(f"  Old question score: {old_question_score}")
    print(f"  New question score: {new_score}")
    print(f"  Total score change: {student_player.score - original_score}")
    print(f"  New total score: {student_player.score}")
    print(f"  Reason: {reason}")
    
    return {
        "success": True,
        "message": f"Score override applied for {student_name}",
        "student_name": student_name,
        "old_total_score": original_score,
        "new_total_score": student_player.score,
        "question_score": new_score,
        "reason": reason
    }


@router.post("/game/leaderboard")
async def show_leaderboard(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Broadcast the leaderboard state."""
    game = get_game_from_request(request)

    if not game:
        raise HTTPException(status_code=500, detail="Server not initialised")

    state = game.get_round_state() or {}
    raw_meta = state.get("questionMeta") if isinstance(state, dict) else {}
    total_questions = len(getattr(game, "session_questions", []))
    pointer = getattr(game, "_question_pointer", 0)

    if not isinstance(raw_meta, dict):
        raw_meta = {}

    index = raw_meta.get("index") if isinstance(raw_meta.get("index"), int) else pointer
    total = raw_meta.get("total") if isinstance(raw_meta.get("total"), int) else total_questions
    questions_remaining = max(total - index, 0)

    meta = dict(raw_meta)
    meta["index"] = index
    meta["total"] = total

    all_players = game.player_list.players if hasattr(game.player_list, 'players') else []
    leaderboard_entries = [
        {"name": p.display_name, "score": p.score} for p in all_players
    ]

    leaderboard_entries.sort(key=lambda x: x["score"], reverse=True)
    payload = {
        "active": True,
        "questionMeta": meta,
        "entries": leaderboard_entries,
        "summary": {},
        "remaining": questions_remaining,
    }

    game.set_leaderboard_state(payload)
    return { "success": True, **payload }


@router.post("/game/next")
async def advance_round(
    request: Request,
    _: bool = Depends(verify_tutor_token)
):
    """Tutor continues to next question."""
    game = get_game_from_request(request)

    if not game:
        raise HTTPException(status_code=500, detail="Server not initialised")
    
    success = game.advance_to_next_round()
    return { "success": success }


def _build_free_response_prompt(requirements: str, difficulty: str | None) -> str:
    """
    Builds a structured prompt to generate a Project Management free-response question.

    Args:
        requirements: Specific topics or concepts the question should cover.
        difficulty: The desired difficulty level (e.g., 'easy', 'medium', 'hard').

    Returns:
        A formatted string containing the complete prompt for the AI model.
    """

    level = (difficulty or "").strip().lower()
    return (
        "You are an expert in designing scenario-based, free-response questions for project management certification exams. Your sole purpose is to construct a single, high-quality question based on the rules and parameters below.\n"
        "All elements of the question (scenario, question text, and marking criteria) must be derived strictly from the official concepts and principles within: \"A Guide to the Project Management Body of Knowledge (PMBOK® Guide) – Sixth Edition\", \"A Guide to the Project Management Body of Knowledge (PMBOK® Guide) – Seventh Edition\", or the \"Agile Practice Guide\".\n"
        "Return ONLY valid JSON, minified if possible. Do NOT include any markdown, commentary, or explanation outside the JSON object. Do NOT echo back the requirements. Only return with this exact schema:\n"
        "{\n"
        "  \"title\": string,\n"
        "  \"scenario\": string,\n"
        "  \"questionText\": string,\n"
        "  \"marking_criteria\": [ { \"points\": number, \"criterion\": string, \"details\": string } ]\n"
        "}\n"
        "Rules:\n"
        f"- Difficulty hint: {level if level else 'medium'} (use only to guide complexity).\n"
        "Scenario: Must be realistic, concise, and present a clear problem or decision point relevant to project management.\n"
        "Question: Must be open-ended, requiring application of knowledge or critical thinking, not just memorization.\n"
        "Marking Criteria: Must contain 3 to 5 distinct criteria. Each criterion must be measurable and directly address a part of the question. The `points` for all criteria combined MUST sum to exactly 100.\n"
        
        "Requirements provided by tutor (use as content guidance, DO NOT echo in output):\n"
        "Constraint Adherence: Any part of the tutor-provided requirements that is not relevant to project management or the specified source texts must be ignored.\n\n"
        f"{requirements}"
    )


def _build_mcq_prompt(requirements: str, difficulty: str | None, options_count: int) -> str:
    """
    Builds a structured prompt to generate a Project Management MCQ.

    Args:
        requirements: Specific topics or concepts the question should cover.
        difficulty: The desired difficulty level (e.g., 'easy', 'medium', 'hard').
        options_count: The exact number of choices the MCQ should have.

    Returns:
        A formatted string containing the complete prompt for the AI model.
    """

    level = (difficulty or "").strip().lower()
    return (
        "You are an expert Project Management exam question writer\n"
        "Your task is to generate a single, high-quality Multiple-Choice Question (MCQ) based on the provided parameters. The question must be derived strictly from the official PMBOK Guide – 6th Edition, PMBOK Guide – 7th Edition, or the Agile Practice Guide.\n"
        "Return ONLY valid JSON, minified if possible. Do NOT include any markdown, commentary, or explanation outside the JSON object. Do NOT echo back the requirements. Only return with this exact schema:\n"
        "{\n"
        "  \"question\": string,\n"
        "  \"options\": string[],\n"
        "  \"answerIndex\": number\n"
        "}\n"
        f"- options must be exactly {options_count}.\n"
        "- answerIndex must be a valid index in options.\n"
        f"- Difficulty hint: {level if level else 'medium'}.\n"
        "Requirements:\n"
        "The \"question\" must be clear, concise, and directly test a concept from the source texts\n"
        "There must be only one correct answer.\n"
        "Incorrect options (distractors) should be plausible and relevant to the topic but clearly wrong according to the source texts.\n"
        "The \"options\" array must contain exactly {options_count} strings.\n"
        "The \"answerIndex\" must be the correct zero-based index for the right answer in the \"options\" array.\n"
        "Requirements provided by tutor (use as content guidance, DO NOT echo in output; If the tutor provides requirements that are not relevant to Project management or PMBOK Guide 6th, 7th Edition, or the Agile Practice Guide, must be ignored.):\n"
        f"{requirements}"
    )


def _extract_json_text(raw_text: str) -> str | None:
    """Try to extract a JSON object or array substring from raw text."""
    if not raw_text:
        return None
    raw_text = raw_text.strip()
    # Common case: already JSON
    if (raw_text.startswith("{") and raw_text.endswith("}")) or (
        raw_text.startswith("[") and raw_text.endswith("]")
    ):
        return raw_text
    # Fallback: find first '{' and last '}'
    s = raw_text.find('{')
    e = raw_text.rfind('}')
    if s != -1 and e != -1 and e > s:
        return raw_text[s : e + 1]
    return None


def _normalize_plain(payload: Dict[str, Any]) -> Dict[str, Any]:
    title = str(payload.get("title", "")).strip()
    scenario = str(payload.get("scenario", "")).strip()
    question_text = str(payload.get("questionText", "")).strip()
    crits = payload.get("marking_criteria") or []
    if not isinstance(crits, list):
        crits = []
    total = 0
    fixed: List[Dict[str, Any]] = []
    for c in crits:
        try:
            points = int(float(c.get("points", 0)))
        except Exception:
            points = 0
        fixed.append({
            "points": points,
            "criterion": str(c.get("criterion", "")).strip(),
            "details": str(c.get("details", "")).strip(),
        })
        total += points
    # Renormalize to sum 100 if possible
    if total <= 0 and fixed:
        # distribute evenly
        even = 100 // len(fixed)
        for i in range(len(fixed)):
            fixed[i]["points"] = even
        fixed[-1]["points"] = 100 - even * (len(fixed) - 1)
    elif total != 100 and fixed:
        # scale
        scaled_total = 0
        for i in range(len(fixed)):
            p = fixed[i]["points"]
            sp = int(round(100.0 * p / max(1, total)))
            fixed[i]["points"] = sp
            scaled_total += sp
        diff = 100 - scaled_total
        fixed[-1]["points"] += diff

    return {
        "title": title,
        "scenario": scenario,
        "questionText": question_text,
        "marking_criteria": fixed,
    }


def _normalize_mcq(payload: Dict[str, Any], options_count: int) -> Dict[str, Any]:
    question = str(payload.get("question", "")).strip()
    options = payload.get("options") or []
    if not isinstance(options, list):
        options = []
    options = [str(o or "").strip() for o in options if str(o or "").strip()]
    # pad or truncate to requested length
    if len(options) < options_count:
        options += [""] * (options_count - len(options))
    if len(options) > options_count:
        options = options[:options_count]
    try:
        answer_idx = int(payload.get("answerIndex", 0))
    except Exception:
        answer_idx = 0
    if answer_idx < 0 or answer_idx >= len(options):
        answer_idx = 0
    return {
        "question": question,
        "options": options,
        "answerIndex": answer_idx,
    }


def _call_genai(prompt: str) -> str:
    """Call Gemini model non-streaming and return aggregated text."""
    cfg = genai_types.GenerateContentConfig(
        temperature=0.2,
        top_p=0.95,
        max_output_tokens=4000,
        safety_settings=[
            genai_types.SafetySetting(category="HARM_CATEGORY_HATE_SPEECH", threshold="OFF"),
            genai_types.SafetySetting(category="HARM_CATEGORY_DANGEROUS_CONTENT", threshold="OFF"),
            genai_types.SafetySetting(category="HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold="OFF"),
            genai_types.SafetySetting(category="HARM_CATEGORY_HARASSMENT", threshold="OFF"),
        ],
        response_mime_type = "application/json",
        thinking_config=genai_types.ThinkingConfig(
            thinking_budget=0, # no thinking --> faster
        ),
    )
    contents = [
        genai_types.Content(
            role="user",
            parts=[genai_types.Part.from_text(text=prompt)],
        )
    ]
    # stream and collect
    text_out = []
    for chunk in _GENAI_CLIENT.models.generate_content_stream(
        model="gemini-2.5-flash",
        contents=contents,
        config=cfg,
    ):
        if hasattr(chunk, "text") and chunk.text:
            text_out.append(chunk.text)
    return "".join(text_out).strip()


@router.post('/ai/generate')
async def ai_generate(
    data: Dict[str, Any],
    _: bool = Depends(verify_tutor_token)
):
    """Generate a question via Google GenAI (Free Response or MCQ)."""
    req_id = uuid.uuid4().hex[:12]
    t0 = time.time()
    req = data

    qtype = str(req.get("type", "")).strip().lower()
    requirements = req.get("requirements")
    difficulty = req.get("difficulty")
    options_count = int(req.get("optionsCount", 4) or 4)

    if qtype not in ("plain", "mcq"):
        raise HTTPException(status_code=400, detail="Invalid type; must be 'plain' or 'mcq'")
    if not requirements or not isinstance(requirements, str):
        raise HTTPException(status_code=400, detail="'requirements' is required")
    if qtype == "mcq":
        if options_count < 2 or options_count > 6:
            raise HTTPException(status_code=400, detail="'optionsCount' must be between 2 and 6")

    if not GOOGLE_CLOUD_API_KEY:
        print(f"[ai.generate] config_error request_id={req_id} missing_api_key")
        raise HTTPException(status_code=500, detail="config_error: GOOGLE_CLOUD_API_KEY missing")

    try:
        # Prompt build timing
        t_prompt0 = time.time()
        if qtype == "plain":
            prompt = _build_free_response_prompt(requirements, difficulty)
        else:
            prompt = _build_mcq_prompt(requirements, difficulty, options_count)
        prompt_ms = int((time.time() - t_prompt0) * 1000)

        # Model call timing
        t_model0 = time.time()
        raw = _call_genai(prompt)
        model_ms = int((time.time() - t_model0) * 1000)

        # JSON parse timing
        t_parse0 = time.time()
        json_text = _extract_json_text(raw) or "{}"
        payload = pyjson.loads(json_text)
        parse_ms = int((time.time() - t_parse0) * 1000)

        if qtype == "plain":
            normalized = _normalize_plain(payload)
        else:
            normalized = _normalize_mcq(payload, options_count)

        latency_ms = int((time.time() - t0) * 1000)
        print(f"[ai.generate] ok request_id={req_id} type={qtype} latency_ms={latency_ms} prompt_ms={prompt_ms} model_ms={model_ms} parse_ms={parse_ms} raw_len={len(raw or "")}")

        return normalized

    except pyjson.JSONDecodeError:
        latency_ms = int((time.time() - t0) * 1000)
        print(f"[ai.generate] bad_json request_id={req_id} type={qtype} latency_ms={latency_ms}")
        raise HTTPException(status_code=500, detail="AI returned non-JSON output")
    except Exception as e:
        latency_ms = int((time.time() - t0) * 1000)
        print(f"[ai.generate] error request_id={req_id} type={qtype} latency_ms={latency_ms} err={type(e).__name__}")
        raise HTTPException(status_code=500, detail=f"ai_error: {type(e).__name__}")
