import sys
import textwrap
from pathlib import Path
import types
from typing import Any, Dict, List, Optional

from hypothesis import given, settings, strategies as st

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


@given(
  requirements=st.text(min_size=1, max_size=200),
  difficulty=st.text(min_size=1, max_size=10),
)
@settings(deadline=None)
def test_free_prompt_contains_requirements_and_difficulty(requirements, difficulty):
  prompt = _build_free_response_prompt(requirements, difficulty)
  assert requirements in prompt
  expected_level = (difficulty or "").strip().lower() or "medium"
  assert expected_level in prompt.lower()


@given(
  requirements=st.text(min_size=1, max_size=200),
  difficulty=st.one_of(st.none(), st.text(min_size=1, max_size=8)),
  options=st.integers(min_value=2, max_value=6),
)
@settings(deadline=None)
def test_mcq_prompt_mentions_option_count(requirements, difficulty, options):
  prompt = _build_mcq_prompt(requirements, difficulty, options)
  assert requirements in prompt
  assert str(options) in prompt
  level_hint = (difficulty or "").strip().lower() or "medium"
  assert level_hint in prompt.lower()
  assert f"options must be exactly {options}" in prompt.lower()


@given(text=st.text(min_size=1, max_size=100))
def test_prompts_are_non_empty(text):
  free_prompt = _build_free_response_prompt(text, None)
  mcq_prompt = _build_mcq_prompt(text, None, 4)
  assert len(free_prompt.strip()) > 0
  assert len(mcq_prompt.strip()) > 0
