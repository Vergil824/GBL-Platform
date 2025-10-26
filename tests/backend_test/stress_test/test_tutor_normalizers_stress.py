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
start = source.index("def _extract_json_text")
end = source.index("def _call_genai")
exec(textwrap.dedent(source[start:end]), namespace, namespace)

_normalize_plain = namespace["_normalize_plain"]  # type: ignore[assignment]
_normalize_mcq = namespace["_normalize_mcq"]  # type: ignore[assignment]


def random_string(rng: random.Random, min_len: int, max_len: int) -> str:
  length = rng.randint(min_len, max_len)
  alphabet = string.ascii_letters + string.digits + " .,;:-_"
  return "".join(rng.choice(alphabet) for _ in range(length))


def test_normalize_plain_stress_handles_varied_payloads():
  rng = random.Random(0xABCD)

  for _ in range(50000):
    payload = {
      "title": random_string(rng, 0, 40),
      "scenario": "\n".join(random_string(rng, 0, 60) for _ in range(rng.randint(0, 3))),
      "questionText": random_string(rng, 10, 80),
      "marking_criteria": [
        {
          "points": rng.uniform(-20, 140),
          "criterion": random_string(rng, 0, 40),
          "details": random_string(rng, 0, 80),
        }
        for _ in range(rng.randint(0, 5))
      ],
    }
    result = _normalize_plain(payload)

    assert set(result.keys()) >= {"title", "scenario", "questionText", "marking_criteria"}
    assert isinstance(result["marking_criteria"], list)
    if result["marking_criteria"]:
      total_points = sum(item["points"] for item in result["marking_criteria"])
      assert abs(total_points - 100) <= 1e-6


def test_normalize_mcq_stress_balances_options_and_index():
  rng = random.Random(0x13579)

  for _ in range(50000):
    options_count = rng.randint(2, 6)
    payload = {
      "question": random_string(rng, 0, 70),
      "options": [
        rng.choice(
          [
            random_string(rng, 0, 40),
            "",
            None,
          ]
        )
        for _ in range(rng.randint(0, 8))
      ],
      "answerIndex": rng.choice(
        [
          rng.randint(-5, 12),
          random_string(rng, 0, 3),
          None,
        ]
      ),
    }

    result = _normalize_mcq(payload, options_count)

    assert len(result["options"]) == options_count
    assert 0 <= result["answerIndex"] < options_count
