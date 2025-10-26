import json
import pytest

from tests.backend_test.fixtures.test_client import create_authenticated_client


@pytest.mark.asyncio
async def test_ai_generate_invalid_type_returns_400():
    client, token, headers = create_authenticated_client()

    resp = client.post(
        "/api/tutor/ai/generate",
        headers=headers,
        json={"type": "bad", "requirements": "x"},
    )
    assert resp.status_code == 400
    assert "Invalid type" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_ai_generate_missing_requirements_returns_400():
    client, token, headers = create_authenticated_client()

    resp = client.post(
        "/api/tutor/ai/generate",
        headers=headers,
        json={"type": "plain"},
    )
    assert resp.status_code == 400
    assert "requirements" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_ai_generate_mcq_invalid_options_count_returns_400():
    client, token, headers = create_authenticated_client()

    resp = client.post(
        "/api/tutor/ai/generate",
        headers=headers,
        json={"type": "mcq", "requirements": "x", "optionsCount": 1},
    )
    assert resp.status_code == 400
    assert "optionsCount" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_ai_generate_missing_api_key_returns_500():
    client, token, headers = create_authenticated_client()

    # Ensure module-level key is empty to trigger config_error path
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')
    tutor_mod.GOOGLE_CLOUD_API_KEY = ""

    resp = client.post(
        "/api/tutor/ai/generate",
        headers=headers,
        json={"type": "plain", "requirements": "Topic"},
    )
    assert resp.status_code == 500
    assert "config_error" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_ai_generate_plain_success_with_stubbed_model():
    client, token, headers = create_authenticated_client()
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    # Provide a fake API key and stub model call
    tutor_mod.GOOGLE_CLOUD_API_KEY = "test-key"

    def _stub_call_genai(prompt: str) -> str:
        payload = {
            "title": "PM Scenario",
            "scenario": "A project risk emerges",
            "questionText": "Describe mitigation actions.",
            "marking_criteria": [
                {"points": 40, "criterion": "Risk ID", "details": "Identify risk"},
                {"points": 30, "criterion": "Plan", "details": "Mitigation plan"},
                {"points": 30, "criterion": "Communication", "details": "Stakeholders"},
            ],
        }
        return json.dumps(payload)

    tutor_mod._call_genai = _stub_call_genai  # type: ignore

    resp = client.post(
        "/api/tutor/ai/generate",
        headers=headers,
        json={"type": "plain", "requirements": "risk", "difficulty": "medium"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert set(data.keys()) == {"title", "scenario", "questionText", "marking_criteria"}
    assert isinstance(data["marking_criteria"], list)
    # Ensure points sum to 100 (normalization keeps as-is here)
    assert sum(int(c.get("points", 0)) for c in data["marking_criteria"]) == 100


@pytest.mark.asyncio
async def test_ai_generate_mcq_success_with_stubbed_model_and_padding():
    client, token, headers = create_authenticated_client()
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    tutor_mod.GOOGLE_CLOUD_API_KEY = "test-key"

    def _stub_call_genai_mcq(prompt: str) -> str:
        payload = {
            "question": "What is critical path?",
            "options": ["The longest path", "The shortest path", "A random path"],
            "answerIndex": 5,  # out of range, should normalize to 0
        }
        return json.dumps(payload)

    tutor_mod._call_genai = _stub_call_genai_mcq  # type: ignore

    resp = client.post(
        "/api/tutor/ai/generate",
        headers=headers,
        json={
            "type": "mcq",
            "requirements": "critical path",
            "difficulty": "easy",
            "optionsCount": 4,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert set(data.keys()) == {"question", "options", "answerIndex"}
    assert isinstance(data["options"], list)
    assert len(data["options"]) == 4  # padded to requested count
    assert data["answerIndex"] == 0  # normalized to valid index


# ==== Helper function tests (module: app.routes.tutor) ====

def test_build_free_response_prompt_contains_core_sections():
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    prompt = tutor_mod._build_free_response_prompt("risk register", "Hard")
    # Core markers present
    assert "You are an expert in designing scenario-based, free-response questions" in prompt
    # Difficulty hint with normalized lower-case difficulty
    assert "Difficulty hint: hard" in prompt
    # Requirements string included
    assert "risk register" in prompt
    # Must include schema keys
    assert '"title": string' in prompt
    assert '"marking_criteria":' in prompt


def test_build_mcq_prompt_contains_core_sections_and_count():
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    prompt = tutor_mod._build_mcq_prompt("critical path", "Medium", 5)
    assert "expert Project Management exam question writer" in prompt
    assert "Difficulty hint: medium" in prompt
    assert "critical path" in prompt
    # Options count wording appears
    assert "options must be exactly 5" in prompt
    # Schema markers
    assert '"question": string' in prompt
    assert '"options": string[]' in prompt
    assert '"answerIndex": number' in prompt


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("{""a"":1}", "{""a"":1}"),  # already JSON
        ("xx {\"b\":2} yy", "{\"b\":2}"),  # extract middle object
        ("no json here", None),  # no braces
        ("[1,2,3]", "[1,2,3]"),  # array passes through
    ],
)
def test_extract_json_text_variants(raw, expected):
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    out = tutor_mod._extract_json_text(raw)
    assert out == expected


def test_normalize_plain_even_distribution_when_total_zero():
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    payload = {
        "title": "t",
        "scenario": "s",
        "questionText": "q",
        "marking_criteria": [
            {"points": 0, "criterion": "c1", "details": "d1"},
            {"points": 0, "criterion": "c2", "details": "d2"},
            {"points": 0, "criterion": "c3", "details": "d3"},
            {"points": 0, "criterion": "c4", "details": "d4"},
        ],
    }
    out = tutor_mod._normalize_plain(payload)
    pts = [c["points"] for c in out["marking_criteria"]]
    assert sum(pts) == 100
    # with 4 items, expect even split (25 each)
    assert all(p == 25 for p in pts)


def test_normalize_plain_scales_to_100_when_total_not_100():
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    payload = {
        "title": "t",
        "scenario": "s",
        "questionText": "q",
        "marking_criteria": [
            {"points": 10, "criterion": "a", "details": ""},
            {"points": 40, "criterion": "b", "details": ""},  # total 50
        ],
    }
    out = tutor_mod._normalize_plain(payload)
    pts = [c["points"] for c in out["marking_criteria"]]
    assert sum(pts) == 100
    # Proportional scaling 10:40 -> ~20:80
    assert pts == [20, 80]


def test_normalize_mcq_padding_truncating_and_answer_index():
    import importlib
    tutor_mod = importlib.import_module('app.routes.tutor')

    # Fewer options than requested -> pad with blanks
    out_pad = tutor_mod._normalize_mcq({
        "question": "q",
        "options": ["a"],
        "answerIndex": 10,
    }, options_count=3)
    assert len(out_pad["options"]) == 3
    assert out_pad["options"][0] == "a"
    assert out_pad["answerIndex"] == 0  # normalized since out of range

    # More options than requested -> truncate
    out_trunc = tutor_mod._normalize_mcq({
        "question": "q",
        "options": ["a", "b", "c", "d"],
        "answerIndex": 2,
    }, options_count=2)
    assert out_trunc["options"] == ["a", "b"]
    assert out_trunc["answerIndex"] == 0 or out_trunc["answerIndex"] == 1
