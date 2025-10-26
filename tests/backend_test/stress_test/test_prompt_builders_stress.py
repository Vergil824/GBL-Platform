import random
import string
import textwrap
from pathlib import Path
from typing import Any, Dict, List, Optional

PROJECT_ROOT = Path(__file__).resolve().parents[3]
tutor_path = PROJECT_ROOT / "backend" / "app" / "routes" / "tutor.py"

namespace: dict[str, object] = {
  "Any": Any,
  "Dict": Dict,
  "List": List,
  "Optional": Optional,
}
source = tutor_path.read_text(encoding="utf-8")
start = source.index("def _build_free_response_prompt")
end = source.index("def _call_genai")
exec(textwrap.dedent(source[start:end]), namespace, namespace)

_build_free_response_prompt = namespace["_build_free_response_prompt"]  # type: ignore[assignment]
_build_mcq_prompt = namespace["_build_mcq_prompt"]  # type: ignore[assignment]


def random_requirement(rng: random.Random) -> str:
  length = rng.randint(10, 200)
  alphabet = string.ascii_letters + string.digits + " .,;:-/_"
  return "".join(rng.choice(alphabet) for _ in range(length))


def test_free_prompt_stress_contains_core_clauses():
  rng = random.Random(1234)

  for _ in range(40000):
    requirements = random_requirement(rng)
    difficulty = rng.choice(["easy", "medium", "hard", random_requirement(rng)[:8]])

    prompt = _build_free_response_prompt(requirements, difficulty)
    prompt_lower = prompt.lower()

    assert "marking criteria" in prompt_lower
    assert requirements in prompt
    expected_level = (difficulty or "").strip().lower() or "medium"
    assert expected_level in prompt_lower
    assert "project management" in prompt_lower


def test_mcq_prompt_stress_mentions_counts_and_type():
  rng = random.Random(9876)

  for _ in range(32000):
    requirements = random_requirement(rng)
    difficulty = rng.choice([None, "expert", "intro", random_requirement(rng)[:6]])
    options_count = rng.randint(2, 6)

    prompt = _build_mcq_prompt(requirements, difficulty, options_count)
    prompt_lower = prompt.lower()

    assert requirements in prompt
    assert f"options must be exactly {options_count}" in prompt_lower
    expected_level = (difficulty or "").strip().lower() or "medium"
    assert expected_level in prompt_lower
    assert "multiple-choice question" in prompt_lower
