import os
import sys
import types
from types import SimpleNamespace

from hypothesis import HealthCheck, given, settings, strategies as st


try:  # pragma: no cover - dependency shim
  import itsdangerous  # type: ignore
except ModuleNotFoundError:
  itsdangerous = types.ModuleType("itsdangerous")

  class _StubSerializer:
    def __init__(self, secret_key: str, *args, **kwargs):
      self.secret_key = secret_key

    def dumps(self, data, *args, **kwargs):
      return "token"

    def loads(self, token, max_age=None):
      return {"token": token, "max_age": max_age}

  itsdangerous.URLSafeTimedSerializer = _StubSerializer  # type: ignore[attr-defined]
  itsdangerous.BadSignature = Exception  # type: ignore[attr-defined]
  itsdangerous.SignatureExpired = Exception  # type: ignore[attr-defined]
  sys.modules["itsdangerous"] = itsdangerous


try:  # pragma: no cover - dependency shim
  import fastapi  # type: ignore
except ModuleNotFoundError:
  fastapi = types.ModuleType("fastapi")

  class _StubAPIRouter:
    def __init__(self, *args, **kwargs):
      pass

    def _decorator(self, *args, **kwargs):
      def wrapper(func):
        return func
      return wrapper

    get = post = put = patch = delete = options = head = websocket = _decorator

  class _StubHTTPException(Exception):
    def __init__(self, status_code: int = 500, detail=None):
      super().__init__(detail)
      self.status_code = status_code
      self.detail = detail

  class _StubRequest:
    def __init__(self, *args, **kwargs):
      self.app = SimpleNamespace(state=SimpleNamespace(game_obj=None))
      self.cookies = {}

  def _stub_depends(dependency=None):
    return dependency

  def _stub_header(default=None):
    return default

  class _StubResponse:
    def __init__(self, *args, **kwargs):
      pass

    def set_cookie(self, *args, **kwargs):
      pass

  fastapi.APIRouter = _StubAPIRouter  # type: ignore[attr-defined]
  fastapi.Depends = _stub_depends  # type: ignore[attr-defined]
  fastapi.HTTPException = _StubHTTPException  # type: ignore[attr-defined]
  fastapi.Request = _StubRequest  # type: ignore[attr-defined]
  fastapi.Header = _stub_header  # type: ignore[attr-defined]
  fastapi.Response = _StubResponse  # type: ignore[attr-defined]
  sys.modules["fastapi"] = fastapi


try:  # pragma: no cover - dependency shim
  import pydantic_settings  # type: ignore
except ModuleNotFoundError:
  pydantic_settings = types.ModuleType("pydantic_settings")

  class _StubBaseSettings:
    def __init__(self, **kwargs):
      annotations = getattr(self.__class__, "__annotations__", {})
      for key in annotations:
        if key in kwargs:
          value = kwargs[key]
        else:
          value = getattr(self.__class__, key, None)
          env_value = os.environ.get(key.upper())
          if env_value is not None:
            value = env_value
        setattr(self, key, value)
      for key, value in kwargs.items():
        setattr(self, key, value)
      for key, value in getattr(self.__class__, "__dict__", {}).items():
        if key.startswith("__") or callable(value) or key in annotations:
          continue
        setattr(self, key, value)

  def _stub_settings_config_dict(**kwargs):
    return dict(**kwargs)

  pydantic_settings.BaseSettings = _StubBaseSettings  # type: ignore[attr-defined]
  pydantic_settings.SettingsConfigDict = _stub_settings_config_dict  # type: ignore[attr-defined]
  sys.modules["pydantic_settings"] = pydantic_settings


try:  # pragma: no cover - dependency shim
  import pydantic  # type: ignore
except ModuleNotFoundError:
  pydantic = types.ModuleType("pydantic")

  class _StubAnyHttpUrl(str):
    pass

  pydantic.AnyHttpUrl = _StubAnyHttpUrl  # type: ignore[attr-defined]
  sys.modules["pydantic"] = pydantic
else:
  if not hasattr(pydantic, "AnyHttpUrl"):
    class _FallbackAnyHttpUrl(str):
      pass
    pydantic.AnyHttpUrl = _FallbackAnyHttpUrl  # type: ignore[attr-defined]


os.environ.setdefault("SECRET_KEY", "test-secret")
os.environ.setdefault("TUTOR_KEY", "test-key")


from app.routes.tutor import _extract_json_text, _normalize_mcq, _normalize_plain


def marking_entries():
  entry = st.fixed_dictionaries(
    {
      "points": st.one_of(
        st.integers(min_value=-50, max_value=150),
        st.floats(min_value=-50, max_value=150, allow_nan=False, allow_infinity=False),
        st.text(max_size=4),
      ),
      "criterion": st.text(max_size=40),
      "details": st.text(max_size=80),
    }
  )
  return st.lists(entry, max_size=5)


@given(
  title=st.text(max_size=30),
  scenario=st.text(max_size=60),
  question=st.text(max_size=80),
  entries=marking_entries(),
)
@settings(deadline=None, suppress_health_check=[HealthCheck.too_slow])
def test_normalize_plain_point_totals(title, scenario, question, entries):
  payload = {
    "title": f" {title} ",
    "scenario": f"\n{scenario}\n",
    "questionText": question,
    "marking_criteria": entries,
  }
  result = _normalize_plain(payload)
  for key in ("title", "scenario", "questionText"):
    assert key in result
  crits = result["marking_criteria"]
  if crits:
    assert sum(c["points"] for c in crits) == 100
    for c in crits:
      assert {"points", "criterion", "details"} <= c.keys()


@given(payload=st.dictionaries(st.text(max_size=10), st.text(max_size=20)))
def test_normalize_plain_handles_missing_fields(payload):
  result = _normalize_plain(payload)
  assert isinstance(result["marking_criteria"], list)


@given(
  question=st.text(max_size=60),
  options=st.lists(st.one_of(st.text(max_size=20), st.none()), max_size=8),
  options_count=st.integers(min_value=2, max_value=6),
  answer_index=st.one_of(st.integers(min_value=-5, max_value=10), st.text(max_size=3)),
)
def test_normalize_mcq_option_length(question, options, options_count, answer_index):
  payload = {
    "question": question,
    "options": options,
    "answerIndex": answer_index,
  }
  result = _normalize_mcq(payload, options_count)
  assert len(result["options"]) == options_count
  assert 0 <= result["answerIndex"] < options_count


@given(payload=st.dictionaries(st.text(max_size=20), st.text(max_size=30)))
def test_normalize_mcq_defaults(payload):
  result = _normalize_mcq(payload, 3)
  assert len(result["options"]) == 3
  assert result["answerIndex"] == 0


@given(
  json_text=st.text(min_size=2, max_size=200).map(lambda s: f"prefix {{\"key\":\"{s}\"}} suffix"),
)
def test_extract_json_text_embedded(json_text):
  extracted = _extract_json_text(json_text)
  assert extracted is not None
  assert extracted.startswith("{") and extracted.endswith("}")


@given(st.text(max_size=40))
def test_extract_json_text_none_when_missing_braces(text):
  assert _extract_json_text(text.replace("{", "").replace("}", "")) is None
