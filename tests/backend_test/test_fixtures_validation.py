"""
Validation test for Phase 0 fixtures.

This test ensures all fixtures can be imported and instantiated.
Run with: pytest tests/backend_test/test_fixtures_validation.py -v
"""
import pytest
import json


def test_mock_game_imports():
    """Test that MockGame fixture imports correctly."""
    from tests.backend_test.fixtures.mock_game import MockGame, MockRound, MockRoundHandler

    # Test instantiation
    game = MockGame()
    assert game is not None
    assert game.pin is None
    assert hasattr(game, 'create_game_session')

    round_obj = MockRound()
    assert round_obj.round_state == "READING"

    handler = MockRoundHandler()
    assert handler.current_round is None


def test_mock_ai_imports():
    """Test that MockAI fixture imports correctly."""
    from tests.backend_test.fixtures.mock_ai import MockAI, MockPlayer

    # Test instantiation
    ai = MockAI()
    assert ai is not None
    assert ai.has_response() is False

    player = MockPlayer("test_id", "Test Player")
    assert player.ID == "test_id"
    assert player.display_name == "Test Player"


def test_test_client_utilities():
    """Test that test client utilities work correctly."""
    from tests.backend_test.fixtures.test_client import (
        create_test_token,
        create_auth_headers,
        get_secret_key
    )

    # Test secret key
    secret = get_secret_key()
    assert secret is not None
    assert len(secret) > 0

    # Test token creation
    token = create_test_token()
    assert token is not None
    assert isinstance(token, str)
    assert len(token) > 0

    # Test header creation
    headers = create_auth_headers()
    assert "Authorization" in headers
    assert headers["Authorization"].startswith("Bearer ")

    # Test header creation with custom token
    custom_headers = create_auth_headers(token)
    assert custom_headers["Authorization"] == f"Bearer {token}"


def test_mock_game_basic_functionality():
    """Test that MockGame basic methods work."""
    from tests.backend_test.fixtures.mock_game import MockGame

    game = MockGame()

    # Test create session
    game.create_game_session("ABC123", 60)
    assert game.pin == "ABC123"
    assert game.answering_time == 60
    assert game.create_game_session.called

    # Test stop session
    game.stop_game_session()
    assert game.pin is None
    assert game.stop_game_session.called


@pytest.mark.asyncio
async def test_mock_ai_basic_functionality():
    """Test that MockAI basic async methods work."""
    from tests.backend_test.fixtures.mock_ai import MockAI, MockPlayer

    ai = MockAI()
    player = MockPlayer("p1", "Player One")

    # Send a query
    await ai.send_query(player, "Test prompt")

    # Check query was tracked
    assert ai.get_query_count() == 1

    # Check response is available
    assert ai.has_response() is True

    # Get response
    response_player, response_json = await ai.get_response()
    assert response_player == player
    assert isinstance(response_json, str)
    assert json.loads(response_json) == ai.default_response

    # Queue should be empty now
    assert ai.has_response() is False


def test_phase_0_complete():
    """Meta-test to confirm Phase 0 is complete."""
    from tests.backend_test.fixtures.mock_game import MockGame
    from tests.backend_test.fixtures.mock_ai import MockAI
    from tests.backend_test.fixtures.test_client import create_test_token

    # If we can import and use all fixtures, Phase 0 is complete
    game = MockGame()
    ai = MockAI()
    token = create_test_token()

    assert all([game, ai, token])
    print("\n✅ Phase 0: Foundation Setup Complete!")
    print("   - MockGame: Ready")
    print("   - MockAI: Ready")
    print("   - TestClient utilities: Ready")
    print("   - All fixtures validated successfully")
