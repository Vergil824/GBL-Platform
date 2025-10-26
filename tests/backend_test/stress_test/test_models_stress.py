import random
import string

from app.models import AIResponse, MissionDebriefing


def random_text(rng: random.Random, min_len: int = 0, max_len: int = 80) -> str:
  length = rng.randint(min_len, max_len)
  alphabet = string.ascii_letters + string.digits + " .,;:-_"
  return "".join(rng.choice(alphabet) for _ in range(length))


def random_rubric(rng: random.Random):
  items = []
  total_points = 0
  for _ in range(rng.randint(0, 5)):
    pts = rng.uniform(5, 40)
    total_points += pts
    items.append(
      {
        "points": pts,
        "criterion": random_text(rng, 5, 30),
        "details": random_text(rng, 0, 50),
      }
    )
  return items


def test_mission_debriefing_round_trip_stress():
  rng = random.Random(0xC0FFEE)

  for _ in range(120000):
    payload = {
      "Overall Analysis": random_text(rng, 0, 120),
      "Rubric Breakdown": random_rubric(rng),
    }
    model = MissionDebriefing.from_dict(payload)
    serialised = model.to_dict()

    assert "Overall Analysis" in serialised
    assert "Rubric Breakdown" in serialised
    assert isinstance(serialised["Rubric Breakdown"], list)
    # Ensure idempotent after another round-trip
    model2 = MissionDebriefing.from_dict(serialised)
    assert model2.to_dict() == serialised


def test_airesponse_round_trip_stress():
  rng = random.Random(0xFEEDFACE)

  for _ in range(90000):
    score = rng.randint(-1000, 1000)
    mission_payload = {
      "Overall Analysis": random_text(rng, 0, 180),
      "Rubric Breakdown": [
        random_text(rng, 0, 40) for _ in range(rng.randint(0, 5))
      ],
    }

    payload = {
      "SESSION LOG": random_text(rng, 0, 160),
      "THE PLAYER'S MOVE": random_text(rng, 0, 160),
      "AI NARRATOR": random_text(rng, 0, 80),
      "OUTCOME": rng.choice(["win", "lose", "draw", "", random_text(rng, 0, 12)]),
      "SCORE": str(score),
      "MISSION DEBRIEFING": mission_payload,
      "SURVIVAL TIP": random_text(rng, 0, 120),
    }

    model = AIResponse.from_dict(payload)
    assert isinstance(model.score, int)
    serialised = model.to_dict()

    # Validate essential keys and that numeric score survived as int
    assert set(serialised.keys()) == {
      "SESSION LOG",
      "THE PLAYER'S MOVE",
      "AI NARRATOR",
      "OUTCOME",
      "SCORE",
      "MISSION DEBRIEFING",
      "SURVIVAL TIP",
    }
    assert serialised["SCORE"] == model.score

    # Second round-trip should remain stable
    echoed = AIResponse.from_dict(serialised).to_dict()
    assert echoed == serialised
