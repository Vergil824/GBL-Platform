from hypothesis import given, strategies as st

from game.Player import Player


class DummyParent:
  def __init__(self):
    self.calls = []

  def send_msg(self, player, msg):
    self.calls.append((player, msg))


@given(points=st.integers(min_value=-1000, max_value=1000))
def test_player_add_score_accumulates(points):
  parent = DummyParent()
  player = Player("sid", parent, "Alice")
  baseline = player.score
  player.add_score(points)
  assert player.score == baseline + points


@given(msg=st.text())
def test_player_send_delegates_to_parent(msg):
  parent = DummyParent()
  player = Player("sid", parent, "Bob")
  player.send(msg)  # type: ignore[arg-type]
  assert parent.calls and parent.calls[0] == (player, msg)


@given(
  key=st.text(min_size=1, max_size=12),
  other=st.text(min_size=1, max_size=12),
)
def test_player_hash_depends_on_id(key, other):
  parent = DummyParent()
  a = Player(key, parent)
  b = Player(key, parent)
  c = Player(other, parent)
  assert hash(a) == hash(b)
  if key != other:
    assert hash(a) != hash(c)
