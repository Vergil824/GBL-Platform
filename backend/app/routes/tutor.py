from flask import Blueprint, jsonify, request, current_app
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
import os
import time
import uuid
import json as pyjson
from typing import Any, Dict, List
from deathbypm.GameMode import DeathByPM

try:
    from google import genai
    from google.genai import types as genai_types
except Exception:
    genai = None
    genai_types = None

bp = Blueprint("tutor", __name__, url_prefix="/api/tutor")

# Configuration
TUTOR_KEY = os.getenv("TUTOR_KEY", "test-key")
SECRET_KEY = os.getenv("SECRET_KEY") # flask secret key
GOOGLE_CLOUD_API_KEY = os.getenv("GOOGLE_CLOUD_API_KEY") # google cloud api key

_GENAI_CLIENT = None

# Client (initialized immediately at module load, not lazy)
if genai is not None and GOOGLE_CLOUD_API_KEY:
    try:
        _GENAI_CLIENT = genai.Client(vertexai=True, api_key=GOOGLE_CLOUD_API_KEY)
    except Exception as e:
        print(f"[TUTOR] WARNING: GenAI client immediate init failed: {type(e).__name__}: {e}")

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

@bp.post("/game/start")
@require_tutor_auth
def start_game():
    """Configures session payload and starts the first round."""
    data = request.get_json() or {}
    session_payload = data.get("sessionPayload") or {}
    answering_time = data.get("answering_time")

    if not isinstance(session_payload, dict):
        return jsonify({"error": "sessionPayload must be an object"}), 400

    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"error": "Server not initialised"}), 500

    game = server.game_obj

    try:
        game.stop_game(join=True)
    except Exception:
        pass

    game.configure_session(session_payload, answering_time=answering_time)
    gamemode = DeathByPM([], game)
    game.load_gamemode(gamemode)
    game.start_game()

    return jsonify({"started": True})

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

@bp.get("/game/state")
@require_tutor_auth
def get_game_state():
    """Returns the current round state for tutor dashboard."""
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"error": "Server not initialised"}), 500

    state = server.game_obj.get_round_state()
    if not state:
        return jsonify({"active": False})

    return jsonify({
        "active": True,
        **state,
    })

@bp.get("/game/review")
@require_tutor_auth
def get_review_state():
    """Return current review payload (all responses, current index)."""
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"error": "Server not initialised"}), 500
    state = server.game_obj.get_review_state()
    return jsonify(state)

@bp.post("/game/review/navigate")
@require_tutor_auth
def navigate_review():
    """Advance or set the current review pointer."""
    data = request.get_json() or {}
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"error": "Server not initialised"}), 500
    game = server.game_obj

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
            return jsonify({"error": "Invalid action"}), 400
    state = game.get_review_state()
    return jsonify({"success": moved, **state})

@bp.post("/game/leaderboard")
@require_tutor_auth
def show_leaderboard():
    """Broadcast the leaderboard state for the current round."""
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"error": "Server not initialised"}), 500
    game = server.game_obj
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
    payload = {
        "active": True,
        "questionMeta": meta,
        "entries": [],
        "summary": {},
        "remaining": questions_remaining,
    }
    game.set_leaderboard_state(payload)
    return jsonify({"success": True, **payload})

@bp.post("/game/next")
@require_tutor_auth
def advance_round():
    """Tutor continues to next question."""
    server = current_app.config.get("APP_SERVER")
    if not server:
        return jsonify({"error": "Server not initialised"}), 500
    game = server.game_obj
    success = game.advance_to_next_round()
    return jsonify({"success": success})

@bp.get("/students")
@require_tutor_auth
def get_connected_students():
    """Shows a list of connected students"""
    server = current_app.config.get("APP_SERVER")
    names = []
    if server:
        try:
            names = server.game_obj.get_player_names()
        except Exception:
            names = []
    
    return jsonify({
        "students": [
            {"id": i + 1, "name": n, "connected_at": "2024-01-01T10:00:00Z"}
            for i, n in enumerate(names)
        ]
    })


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


@bp.post('/ai/generate')
@require_tutor_auth
def ai_generate():
    """Generate a question via Google GenAI (Free Response or MCQ)."""
    req_id = uuid.uuid4().hex[:12]
    t0 = time.time()
    req = request.get_json() or {}

    qtype = str(req.get("type", "")).strip().lower()
    requirements = req.get("requirements")
    difficulty = req.get("difficulty")
    options_count = int(req.get("optionsCount", 4) or 4)

    if qtype not in ("plain", "mcq"):
        return jsonify({"error": "Invalid type; must be 'plain' or 'mcq'"}), 400
    if not requirements or not isinstance(requirements, str):
        return jsonify({"error": "'requirements' is required"}), 400
    if qtype == "mcq":
        if options_count < 2 or options_count > 6:
            return jsonify({"error": "'optionsCount' must be between 2 and 6"}), 400

    if not GOOGLE_CLOUD_API_KEY:
        current_app.logger.error("[ai.generate] config_error request_id=%s missing_api_key", req_id)
        return jsonify({"error": "config_error: GOOGLE_CLOUD_API_KEY missing"}), 500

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
        current_app.logger.info(
            "[ai.generate] ok request_id=%s type=%s latency_ms=%d prompt_ms=%d model_ms=%d parse_ms=%d raw_len=%d",
            req_id,
            qtype,
            latency_ms,
            prompt_ms,
            model_ms,
            parse_ms,
            len(raw or ""),
        )
        return jsonify(normalized)

    except pyjson.JSONDecodeError:
        latency_ms = int((time.time() - t0) * 1000)
        current_app.logger.warning(
            "[ai.generate] bad_json request_id=%s type=%s latency_ms=%d",
            req_id,
            qtype,
            latency_ms,
        )
        return jsonify({"error": "AI returned non-JSON output"}), 500
    except Exception as e:
        latency_ms = int((time.time() - t0) * 1000)
        current_app.logger.error(
            "[ai.generate] error request_id=%s type=%s latency_ms=%d err=%s",
            req_id,
            qtype,
            latency_ms,
            type(e).__name__,
            
            extra={"stack":True}
        )
        return jsonify({"error": "ai_error", "code": type(e).__name__}), 500
