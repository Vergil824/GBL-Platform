from hypothesis import HealthCheck, given, settings, strategies as st

from app.models import AIResponse, MissionDebriefing

RESERVED_KEYS = {
  "SESSION LOG",
  "THE PLAYER'S MOVE",
  "AI NARRATOR",
  "OUTCOME",
  "SCORE",
  "MISSION DEBRIEFING",
  "SURVIVAL TIP",
}


def mission_dicts():
  return st.fixed_dictionaries(
    {
      "Overall Analysis": st.text(max_size=120),
      "Rubric Breakdown": st.lists(st.text(max_size=80), max_size=6),
    }
  )


def ai_payloads():
  textish = st.text(max_size=150)
  score_values = st.one_of(
    st.integers(min_value=-10_000, max_value=10_000),
    st.integers(min_value=-10_000, max_value=10_000).map(str),
  )
  mission_inputs = st.one_of(
    mission_dicts(),
    st.dictionaries(st.text(max_size=16), st.text(max_size=32), max_size=2),
    st.just({}),
  )

  extras = st.dictionaries(
    st.text(min_size=1, max_size=12).filter(lambda key: key not in RESERVED_KEYS),
    st.text(max_size=32),
    max_size=3,
  )

  def build_payload(values, drop_mask, extras_dict):
    payload = {}
    for key, value, should_drop in zip(
      [
        "SESSION LOG",
        "THE PLAYER'S MOVE",
        "AI NARRATOR",
        "OUTCOME",
        "SCORE",
        "MISSION DEBRIEFING",
        "SURVIVAL TIP",
      ],
      values,
      drop_mask,
    ):
      if not should_drop:
        payload[key] = value
    payload.update(extras_dict)
    return payload

  return st.builds(
    build_payload,
    st.tuples(
      textish,
      textish,
      textish,
      textish,
      score_values,
      mission_inputs,
      textish,
    ),
    st.lists(st.booleans(), min_size=7, max_size=7),
    extras,
  )


@given(payload=ai_payloads())
@settings(deadline=None, suppress_health_check=[HealthCheck.too_slow])
def test_airesponse_round_trip(payload):
  model = AIResponse.from_dict(payload)

  serialised = model.to_dict()
  assert set(serialised.keys()) == RESERVED_KEYS
  assert isinstance(serialised["SCORE"], int)

  mission = serialised["MISSION DEBRIEFING"]
  assert isinstance(mission["Overall Analysis"], str)
  assert isinstance(mission["Rubric Breakdown"], list)
  assert all(isinstance(item, str) for item in mission["Rubric Breakdown"])


@given(
  overall=st.text(max_size=200),
  breakdown=st.one_of(
    st.lists(st.text(max_size=40), max_size=4),
    st.none(),
  ),
)
def test_mission_debriefing_handles_partial_data(overall, breakdown):
  input_payload = {
    "Overall Analysis": overall,
    "Rubric Breakdown": breakdown,
  }
  mission = MissionDebriefing.from_dict(input_payload)

  as_dict = mission.to_dict()
  assert "Overall Analysis" in as_dict
  assert "Rubric Breakdown" in as_dict
  assert isinstance(as_dict["Rubric Breakdown"], list)


score_values = st.integers(min_value=-999, max_value=999)


@given(score=st.one_of(score_values, score_values.map(str)))
def test_airesponse_score_always_int(score):
  payload = {
    "SESSION LOG": "log",
    "THE PLAYER'S MOVE": "move",
    "AI NARRATOR": "narrator",
    "OUTCOME": "win",
    "SCORE": score,
    "MISSION DEBRIEFING": {"Overall Analysis": "", "Rubric Breakdown": []},
    "SURVIVAL TIP": "tip",
  }
  model = AIResponse.from_dict(payload)
  assert isinstance(model.score, int)
  assert model.to_dict()["SCORE"] == model.score


@given(
  overall=st.text(max_size=60),
  breakdown=st.lists(st.text(max_size=20), max_size=5),
)
def test_mission_debriefing_round_trip(overall, breakdown):
  payload = {
    "Overall Analysis": overall,
    "Rubric Breakdown": breakdown,
  }
  mission = MissionDebriefing.from_dict(payload)
  serialised = mission.to_dict()
  assert serialised["Rubric Breakdown"] == mission.rubric_breakdown
  assert MissionDebriefing.from_dict(serialised).to_dict() == serialised
