"""
Unit tests for additional tutor endpoints:
- /game/review/navigate
- /score/override
- /game/leaderboard
- _call_genai helper function
"""
import json
import pytest
from unittest.mock import Mock, patch

from tests.backend_test.fixtures.test_client import create_authenticated_client
from tests.backend_test.fixtures.mock_game import MockGame


# ==== /game/review/navigate endpoint tests ====

@pytest.mark.asyncio
async def test_navigate_review_by_index_success():
    """Test navigating review by setting a specific index."""
    mock_game = MockGame()
    # Set up review payload with some responses
    mock_game.review_payload = [
        {"student": "Alice", "answer": "Answer 1"},
        {"student": "Bob", "answer": "Answer 2"},
        {"student": "Charlie", "answer": "Answer 3"},
    ]
    mock_game.review_index = 0

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/review/navigate",
        headers=headers,
        json={"index": 2},
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["index"] == 2
    assert data["total"] == 3
    # Verify set_review_index was called with correct index
    mock_game.set_review_index.assert_called_once_with(2)


@pytest.mark.asyncio
async def test_navigate_review_action_next_success():
    """Test navigating review with 'next' action."""
    mock_game = MockGame()
    mock_game.review_payload = [
        {"student": "Alice", "answer": "Answer 1"},
        {"student": "Bob", "answer": "Answer 2"},
    ]
    mock_game.review_index = 0

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/review/navigate",
        headers=headers,
        json={"action": "next"},
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    # Verify move_review_index was called with +1
    mock_game.move_review_index.assert_called_once_with(1)


@pytest.mark.asyncio
async def test_navigate_review_action_previous_success():
    """Test navigating review with 'previous' action."""
    mock_game = MockGame()
    mock_game.review_payload = [
        {"student": "Alice", "answer": "Answer 1"},
        {"student": "Bob", "answer": "Answer 2"},
    ]
    mock_game.review_index = 1

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/review/navigate",
        headers=headers,
        json={"action": "prev"},
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    # Verify move_review_index was called with -1
    mock_game.move_review_index.assert_called_once_with(-1)


@pytest.mark.asyncio
async def test_navigate_review_action_reset_success():
    """Test navigating review with 'reset' action."""
    mock_game = MockGame()
    mock_game.review_payload = [
        {"student": "Alice", "answer": "Answer 1"},
        {"student": "Bob", "answer": "Answer 2"},
    ]
    mock_game.review_index = 1

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/review/navigate",
        headers=headers,
        json={"action": "reset"},
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    # Verify set_review_index was called with 0
    mock_game.set_review_index.assert_called_once_with(0)


@pytest.mark.asyncio
async def test_navigate_review_invalid_action_returns_400():
    """Test that invalid action returns 400 error."""
    mock_game = MockGame()
    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/review/navigate",
        headers=headers,
        json={"action": "invalid_action"},
    )

    assert resp.status_code == 400
    assert "Invalid action" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_navigate_review_empty_review_payload():
    """Test navigating review with empty review payload."""
    mock_game = MockGame()
    mock_game.review_payload = []  # Empty payload
    
    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/review/navigate",
        headers=headers,
        json={"index": 0},
    )

    # Should still return success but moved should be False
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is False  # Can't move when no payload


# ==== /score/override endpoint tests ====

@pytest.mark.asyncio
async def test_override_student_score_success():
    """Test successfully overriding a student's score."""
    mock_game = MockGame()
    
    # Create mock player with initial score of 50
    mock_player = Mock()
    mock_player.display_name = "Alice"
    mock_player.score = 50
    mock_player.score_overrides = {}
    
    mock_game.player_list.players = [mock_player]

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "studentName": "Alice",
            "newScore": 80,
            "reason": "Partial credit for detailed explanation",
            "questionIndex": 1,
        },
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["student_name"] == "Alice"
    assert data["old_total_score"] == 50
    # New total = 50 (old total) - 0 (old question score) + 80 (new question score) = 130
    assert data["new_total_score"] == 130
    assert data["question_score"] == 80
    assert data["reason"] == "Partial credit for detailed explanation"
    
    # Verify player score was updated
    assert mock_player.score == 130
    assert mock_player.score_overrides["question_1"] == 80


@pytest.mark.asyncio
async def test_override_student_score_with_existing_override():
    """Test overriding score when there's already an override for the same question."""
    mock_game = MockGame()
    
    mock_player = Mock()
    mock_player.display_name = "Bob"
    mock_player.score = 100
    mock_player.score_overrides = {"question_1": 60}  # Previous override
    
    mock_game.player_list.players = [mock_player]

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "studentName": "Bob",
            "newScore": 90,
            "reason": "Reconsidered answer quality",
            "questionIndex": 1,
        },
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    # Score should be: 100 - 60 (old override) + 90 (new override) = 130
    assert data["new_total_score"] == 130
    assert mock_player.score_overrides["question_1"] == 90


@pytest.mark.asyncio
async def test_override_student_score_missing_student_name_returns_400():
    """Test that missing student name returns 400."""
    mock_game = MockGame()
    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "newScore": 80,
            "reason": "Some reason",
        },
    )

    assert resp.status_code == 400
    assert "Student name is required" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_override_student_score_invalid_score_returns_400():
    """Test that invalid score returns 400."""
    mock_game = MockGame()
    client, token, headers = create_authenticated_client(mock_game)

    # Test with score > 100
    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "studentName": "Alice",
            "newScore": 150,
            "reason": "Some reason",
        },
    )

    assert resp.status_code == 400
    assert "Score must be between 0 and 100" in resp.json().get("detail", "")

    # Test with negative score
    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "studentName": "Alice",
            "newScore": -10,
            "reason": "Some reason",
        },
    )

    assert resp.status_code == 400
    assert "Score must be between 0 and 100" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_override_student_score_missing_reason_returns_400():
    """Test that missing reason returns 400."""
    mock_game = MockGame()
    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "studentName": "Alice",
            "newScore": 80,
            "reason": "",  # Empty reason
        },
    )

    assert resp.status_code == 400
    assert "Reason for override is required" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_override_student_score_student_not_found_returns_404():
    """Test that non-existent student returns 404."""
    mock_game = MockGame()
    
    mock_player = Mock()
    mock_player.display_name = "Alice"
    mock_player.score = 50
    
    mock_game.player_list.players = [mock_player]

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "studentName": "NonExistentStudent",
            "newScore": 80,
            "reason": "Some reason",
        },
    )

    assert resp.status_code == 404
    assert "not found" in resp.json().get("detail", "")


@pytest.mark.asyncio
async def test_override_student_score_no_player_list_returns_404():
    """Test that missing player_list returns 404 (student not found)."""
    mock_game = MockGame()
    # Remove player_list attribute to simulate missing game state
    delattr(mock_game, 'player_list')
    
    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/score/override",
        headers=headers,
        json={
            "studentName": "Alice",
            "newScore": 80,
            "reason": "Some reason",
        },
    )

    assert resp.status_code == 404
    assert "not found" in resp.json().get("detail", "")


# ==== /game/leaderboard endpoint tests ====

@pytest.mark.asyncio
async def test_show_leaderboard_success():
    """Test successfully generating and broadcasting leaderboard."""
    mock_game = MockGame()
    
    # Create mock players with scores
    player1 = Mock()
    player1.display_name = "Alice"
    player1.score = 100
    
    player2 = Mock()
    player2.display_name = "Bob"
    player2.score = 80
    
    player3 = Mock()
    player3.display_name = "Charlie"
    player3.score = 120
    
    mock_game.player_list.players = [player1, player2, player3]
    
    # Set up session questions
    mock_game.session_questions = [{"q": 1}, {"q": 2}, {"q": 3}]
    mock_game._question_pointer = 1
    
    # Set up round state
    mock_game.round_state_snapshot = {
        "questionMeta": {
            "index": 1,
            "total": 3,
        }
    }

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/leaderboard",
        headers=headers,
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["active"] is True
    
    # Verify entries are sorted by score (descending)
    entries = data["entries"]
    assert len(entries) == 3
    assert entries[0]["name"] == "Charlie"
    assert entries[0]["score"] == 120
    assert entries[1]["name"] == "Alice"
    assert entries[1]["score"] == 100
    assert entries[2]["name"] == "Bob"
    assert entries[2]["score"] == 80
    
    # Verify question meta
    assert data["questionMeta"]["index"] == 1
    assert data["questionMeta"]["total"] == 3
    assert data["remaining"] == 2  # 3 - 1
    
    # Verify set_leaderboard_state was called
    mock_game.set_leaderboard_state.assert_called_once()


@pytest.mark.asyncio
async def test_show_leaderboard_empty_players():
    """Test leaderboard with no players."""
    mock_game = MockGame()
    mock_game.player_list.players = []
    mock_game.session_questions = [{"q": 1}]
    mock_game._question_pointer = 0

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/leaderboard",
        headers=headers,
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["entries"] == []


@pytest.mark.asyncio
async def test_show_leaderboard_no_round_state():
    """Test leaderboard when round state is None."""
    mock_game = MockGame()
    
    player1 = Mock()
    player1.display_name = "Alice"
    player1.score = 50
    
    mock_game.player_list.players = [player1]
    mock_game.round_state_snapshot = None  # No round state
    mock_game.session_questions = [{"q": 1}, {"q": 2}]
    mock_game._question_pointer = 0

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/leaderboard",
        headers=headers,
    )

    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    # Should use fallback values when round state is None
    assert data["questionMeta"]["index"] == 0
    assert data["questionMeta"]["total"] == 2


@pytest.mark.asyncio
async def test_show_leaderboard_with_player_list_no_players():
    """Test leaderboard when player_list exists but has no 'players' attribute."""
    mock_game = MockGame()
    # Create player_list without 'players' attribute
    mock_game.player_list = Mock()
    # Don't set 'players' attribute to test the hasattr check
    if hasattr(mock_game.player_list, 'players'):
        delattr(mock_game.player_list, 'players')
    
    mock_game.session_questions = [{"q": 1}]
    mock_game._question_pointer = 0

    client, token, headers = create_authenticated_client(mock_game)

    resp = client.post(
        "/api/tutor/game/leaderboard",
        headers=headers,
    )

    # Should handle gracefully and return empty entries
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["entries"] == []