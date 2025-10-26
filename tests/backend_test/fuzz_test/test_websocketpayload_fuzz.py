import json

from hypothesis import HealthCheck, given, settings, strategies as st

from app.WebsocketPayload import WebsocketPayload


def json_safe_values():
  """
  Generate JSON-serialisable scalar + container values.
  """
  scalars = st.one_of(
    st.none(),
    st.booleans(),
    st.integers(min_value=-1_000_000, max_value=1_000_000),
    st.floats(
      allow_nan=False,
      allow_infinity=False,
      width=32,
      min_value=-1e6,
      max_value=1e6,
    ),
    st.text(max_size=64),
  )
  return st.recursive(
    scalars,
    lambda children: st.one_of(
      st.lists(children, max_size=5),
      st.dictionaries(st.text(max_size=32), children, max_size=5),
    ),
    max_leaves=20,
  )


@given(
  msg_type=st.text(min_size=1, max_size=32),
  body=json_safe_values(),
)
@settings(deadline=None, suppress_health_check=[HealthCheck.too_slow])
def test_encode_decode_round_trip_is_lossless(msg_type, body):
  payload = WebsocketPayload(msg_type, body)

  encoded = payload.encode()
  decoded = WebsocketPayload.decode(encoded)

  assert decoded.type == msg_type
  assert decoded.body == body
  # Ensure we always emit valid JSON
  parsed = json.loads(encoded)
  assert parsed["type"] == msg_type


invalid_payloads = st.binary(min_size=1) | st.text(min_size=1).filter(
  lambda value: not value.strip().startswith("{")
)


@given(encoded=invalid_payloads)
@settings(max_examples=50, deadline=None)
def test_decode_raises_on_invalid_payload(encoded):
  try:
    WebsocketPayload.decode(encoded)  # type: ignore[arg-type]
  except Exception:
    return
  raise AssertionError("decode() unexpectedly accepted invalid payload")


@given(
  msg_type=st.text(min_size=1, max_size=16),
  body=json_safe_values(),
)
def test_encode_returns_string(msg_type, body):
  payload = WebsocketPayload(msg_type, body)
  encoded = payload.encode()
  assert isinstance(encoded, str)
  assert encoded.count("{") >= 1


@given(
  msg_type=st.text(min_size=1, max_size=8),
  body=json_safe_values(),
)
def test_decode_handles_whitespace_wrapped_payload(msg_type, body):
  payload = WebsocketPayload(msg_type, body)
  wrapped = f" \n {payload.encode()} \n "
  decoded = WebsocketPayload.decode(wrapped)
  assert decoded.type == msg_type
