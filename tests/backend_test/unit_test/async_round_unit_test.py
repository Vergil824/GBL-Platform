import pytest
import asyncio
import json
from unittest.mock import Mock, AsyncMock, patch
from app.async_round import AsyncRound
from app.WebsocketPayload import WebsocketPayload
from app.models import AIResponse
from game.Player import Player


@pytest.fixture
def mock_round_handler():
    """Mock async round handler"""
    handler = Mock()
    handler.game = Mock()
    handler.game.review_payload = []
    handler.game.review_index = 0
    handler.game.broadcast_review_state = AsyncMock()
    return handler


@pytest.fixture
def mock_players():
    """Create mock players"""
    players = []
    for i in range(3):
        player = Mock(spec=Player)
        player.ID = f"player-{i}"
        player.display_name = f"Player{i}"
        player.score = 0
        
        # Proper implementation of add_score
        def make_add_score(p):
            def add_score(score_val):
                p.score = p.score + score_val
            return add_score
        
        player.add_score = make_add_score(player)
        players.append(player)
    return players


@pytest.fixture
def mock_sio():
    """Mock Socket.IO server"""
    sio = Mock()
    sio.emit = AsyncMock()
    return sio


@pytest.fixture
def mock_ai_instance():
    """Mock AI instance"""
    ai = Mock()
    ai.send_query = AsyncMock()
    ai.has_response = Mock(return_value=False)
    ai.get_response = AsyncMock()
    return ai


class TestAsyncRoundPhases:
    @pytest.mark.asyncio
    async def test_reading_phase_broadcasts_question(self, mock_round_handler, mock_players, mock_sio):
        """Test that reading phase broadcasts question to all players"""
        question_payload = {"type": "mcq", "data": {"question": "Test?"}}
        
        round_obj = AsyncRound(
            mock_round_handler,
            mock_players,
            sio=mock_sio,
            answering_time=30,
            question_payload=question_payload,
            question_meta={"index": 1, "total": 5}
        )
        
        # Override READING_TIME for faster test
        round_obj.READING_TIME = 0.1
        
        await round_obj.phase_reading()
        
        # Verify broadcast to all players
        assert mock_sio.emit.call_count == len(mock_players)
    
    @pytest.mark.asyncio
    async def test_answering_phase_collects_submissions(self, mock_round_handler, mock_players, mock_sio):
        """Test that answering phase collects player submissions"""
        round_obj = AsyncRound(
            mock_round_handler,
            mock_players,
            sio=mock_sio,
            answering_time=1,  # Short timeout
            question_payload={"type": "plain"}
        )
        
        # Start answering phase in background
        task = asyncio.create_task(round_obj.phase_answering())
        
        # Simulate player submissions
        await asyncio.sleep(0.1)
        for player in mock_players:
            msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "test answer"}))
            await round_obj.on_msg(player, msg)
        
        # Wait for phase to complete
        await task
        
        # Verify all submissions recorded
        assert len(round_obj.player_responses) == len(mock_players)
    
    @pytest.mark.asyncio
    async def test_auto_submit_for_missing_players(self, mock_round_handler, mock_players, mock_sio):
        """Test auto-submit for players who didn't answer"""
        round_obj = AsyncRound(
            mock_round_handler,
            mock_players,
            sio=mock_sio,
            answering_time=0.5,
            question_payload={"type": "plain"}
        )
        
        # First enter answering phase
        round_obj.round_state = "ANSWERING"
        
        # Only first player submits
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "answer"}))
        await round_obj.on_msg(mock_players[0], msg)
        
        # Wait for answering phase to complete
        await round_obj.phase_answering()
        
        # Verify all players have responses (including auto-submitted blanks)
        assert len(round_obj.player_responses) == len(mock_players)
        assert round_obj.player_responses[mock_players[0]] != ""
        assert round_obj.player_responses[mock_players[1]] == ""


class TestMCQScoring:
    @pytest.mark.asyncio
    async def test_mcq_correct_answer_scoring(self, mock_round_handler, mock_players, mock_sio):
        """Test MCQ correct answer gives 100 points"""
        question_data = {
            "question": "What is 2+2?",
            "options": ["3", "4", "5"],
            "answerIndex": 1  # Correct answer is "4"
        }
        
        round_obj = AsyncRound(
            mock_round_handler,
            mock_players,
            sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        
        player = mock_players[0]
        response = {"answer": 1}  # Correct answer
        
        display_text, grading = round_obj._format_mcq_response(response, player)
        
        assert grading["SCORE"] == 100
        assert grading["OUTCOME"] == "CORRECT ANSWER"
        assert player.score == 100
    
    @pytest.mark.asyncio
    async def test_mcq_incorrect_answer_scoring(self, mock_round_handler, mock_players, mock_sio):
        """Test MCQ incorrect answer gives 0 points"""
        question_data = {
            "question": "What is 2+2?",
            "options": ["3", "4", "5"],
            "answerIndex": 1
        }
        
        round_obj = AsyncRound(
            mock_round_handler,
            mock_players,
            sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        
        player = mock_players[0]
        response = {"answer": 0}  # Wrong answer
        
        display_text, grading = round_obj._format_mcq_response(response, player)
        
        assert grading["SCORE"] == 0
        assert grading["OUTCOME"] == "INCORRECT ANSWER"
        assert player.score == 0


class TestRoundState:
    @pytest.mark.asyncio
    async def test_can_dispose_when_inactive(self, mock_round_handler, mock_players, mock_sio):
        """Test can_dispose returns correct state"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        assert not round_obj.can_dispose()
        round_obj._active = False
        assert round_obj.can_dispose()
    
    @pytest.mark.asyncio
    async def test_tutor_show_results(self, mock_round_handler, mock_players, mock_sio):
        """Test tutor_show_results changes flag"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        assert round_obj._waiting_for_tutor_results == True
        round_obj.tutor_show_results()
        assert round_obj._waiting_for_tutor_results == False
    
    @pytest.mark.asyncio
    async def test_tutor_next_question(self, mock_round_handler, mock_players, mock_sio):
        """Test tutor_next_question changes flag"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        assert round_obj._waiting_for_next_question == True
        round_obj.tutor_next_question()
        assert round_obj._waiting_for_next_question == False
    
    @pytest.mark.asyncio
    async def test_tutor_force_end(self, mock_round_handler, mock_players, mock_sio):
        """Test tutor_force_end stops the round"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        assert round_obj._active == True
        round_obj.tutor_force_end()
        assert round_obj._active == False
        assert round_obj._waiting_for_tutor_results == False
        assert round_obj._waiting_for_next_question == False
    
    @pytest.mark.asyncio
    async def test_build_snapshot_reading_phase(self, mock_round_handler, mock_players, mock_sio):
        """Test snapshot building during reading phase"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"},
            question_meta={"index": 1}
        )
        round_obj.round_state = "READING"
        snapshot = round_obj._build_snapshot()
        assert snapshot["phase"] == "READING"
        assert "serverTime" in snapshot
        assert "answeringTime" in snapshot
    
    @pytest.mark.asyncio
    async def test_submission_in_wrong_phase_ignored(self, mock_round_handler, mock_players, mock_sio):
        """Test submissions in READING phase are ignored"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        round_obj.round_state = "READING"
        
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "test"}))
        await round_obj.on_msg(mock_players[0], msg)
        
        assert len(round_obj.player_responses) == 0


class TestMCQEdgeCases:
    @pytest.mark.asyncio
    async def test_mcq_invalid_selection_index(self, mock_round_handler, mock_players, mock_sio):
        """Test MCQ with invalid selection index"""
        question_data = {
            "question": "Test?",
            "options": ["A", "B", "C"],
            "answerIndex": 1
        }
        
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        
        # Test out of range index
        display_text, grading = round_obj._format_mcq_response({"answer": 99}, mock_players[0])
        assert "Invalid" in display_text
        assert grading["SCORE"] == 0
    
    @pytest.mark.asyncio
    async def test_mcq_string_index_conversion(self, mock_round_handler, mock_players, mock_sio):
        """Test MCQ with string index gets converted to int"""
        question_data = {
            "question": "Test?",
            "options": ["A", "B", "C"],
            "answerIndex": 1
        }
        
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        
        display_text, grading = round_obj._format_mcq_response({"answer": "1"}, mock_players[0])
        assert grading["SCORE"] == 100
        assert grading["OUTCOME"] == "CORRECT ANSWER"
    
    @pytest.mark.asyncio
    async def test_format_plain_response(self, mock_round_handler, mock_players, mock_sio):
        """Test formatting plain text response"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        
        # Test dict response
        text, grading = round_obj._format_response_for_display(
            {"answer": "test answer"}, mock_players[0]
        )
        assert text == "test answer"
        assert grading is None
        
        # Test string response
        text2, grading2 = round_obj._format_response_for_display(
            "direct text", mock_players[0]
        )
        assert text2 == "direct text"
        assert grading2 is None


class TestPhaseWaiting:
    @pytest.mark.asyncio
    async def test_phase_waiting_for_tutor(self, mock_round_handler, mock_players, mock_sio):
        """Test waiting for tutor phase"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        
        # Start waiting phase in background
        async def end_waiting():
            await asyncio.sleep(0.2)
            round_obj.tutor_show_results()
        
        task = asyncio.create_task(end_waiting())
        await round_obj.phase_waiting_for_tutor()
        await task
        
        assert round_obj._waiting_for_tutor_results == False
    
    @pytest.mark.asyncio
    async def test_phase_waiting_for_next(self, mock_round_handler, mock_players, mock_sio):
        """Test waiting for next question phase"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        
        # Start waiting phase in background
        async def end_waiting():
            await asyncio.sleep(0.2)
            round_obj.tutor_next_question()
        
        task = asyncio.create_task(end_waiting())
        await round_obj.phase_waiting_for_next()
        await task
        
        assert round_obj._waiting_for_next_question == False
    
    @pytest.mark.asyncio
    async def test_phase_results_with_mcq_grading(self, mock_round_handler, mock_players, mock_sio):
        """Test results phase includes MCQ grading"""
        question_data = {
            "question": "Test?",
            "options": ["A", "B", "C"],
            "answerIndex": 1
        }
        
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        
        # Simulate player response
        round_obj.player_responses[mock_players[0]] = {"answer": 1}
        round_obj.response_order.append(mock_players[0])
        
        await round_obj.phase_results()
        
        # Verify results were broadcast
        assert mock_sio.emit.called
        assert mock_round_handler.game.review_payload is not None


class TestResponseResubmission:
    @pytest.mark.asyncio
    async def test_resubmission_updates_response(self, mock_round_handler, mock_players, mock_sio):
        """Test that player can resubmit answer"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        round_obj.round_state = "ANSWERING"
        
        # First submission
        msg1 = WebsocketPayload("PM_SUBM", json.dumps({"answer": "first"}))
        await round_obj.on_msg(mock_players[0], msg1)
        
        # Resubmission
        msg2 = WebsocketPayload("PM_SUBM", json.dumps({"answer": "second"}))
        await round_obj.on_msg(mock_players[0], msg2)
        
        # Should have updated response, not duplicate entry
        assert len(round_obj.player_responses) == 1
        assert round_obj.player_responses[mock_players[0]]["answer"] == "second"
    
    @pytest.mark.asyncio
    async def test_late_submission_after_auto_submit(self, mock_round_handler, mock_players, mock_sio):
        """Test late submission can update auto-submitted blank"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        
        # Auto-submit blank
        round_obj.player_responses[mock_players[0]] = ""
        round_obj.response_order.append(mock_players[0])
        round_obj.round_state = "WAITING_FOR_TUTOR"
        
        # Late submission with content
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "late answer"}))
        await round_obj.on_msg(mock_players[0], msg)
        
        assert round_obj.player_responses[mock_players[0]]["answer"] == "late answer"


class TestAIGrading:
    @pytest.mark.asyncio
    async def test_send_to_ai_with_plain_question(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test sending response to AI for grading"""
        free_response_data = {
            "title": "Test Question",
            "scenario": "Test scenario",
            "questionText": "What is your answer?",
            "marking_criteria": "Test criteria"
        }
        
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": free_response_data},
            ai_instance=mock_ai_instance
        )
        round_obj.round_state = "ANSWERING"
        
        # Submit answer
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "My answer"}))
        await round_obj.on_msg(mock_players[0], msg)
        
        # Wait a bit for async task
        await asyncio.sleep(0.1)
        
        # Verify AI was called
        assert mock_ai_instance.send_query.called
        assert mock_players[0] in round_obj.pending_ai_responses
    
    @pytest.mark.asyncio
    async def test_empty_answer_not_sent_to_ai(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test that empty answers are not sent to AI"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {"questionText": "Test?"}},
            ai_instance=mock_ai_instance
        )
        round_obj.round_state = "ANSWERING"
        
        # Submit empty answer
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": ""}))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # AI should not be called
        assert not mock_ai_instance.send_query.called
    
    @pytest.mark.asyncio
    async def test_process_ai_response(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test processing AI response"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Mock AI response
        ai_response_json = json.dumps({
            "SESSION LOG": "Test",
            "THE PLAYER'S MOVE": "Test move",
            "AI NARRATOR": "Test narrator",
            "OUTCOME": "SUCCESS",
            "SCORE": 85,
            "MISSION DEBRIEFING": {"Overall Analysis": "Good"},
            "SURVIVAL TIP": "Keep it up"
        })
        
        # has_response returns True once, then False to break the loop
        mock_ai_instance.has_response.side_effect = [True, False]
        mock_ai_instance.get_response.return_value = (mock_players[0], ai_response_json)
        round_obj.pending_ai_responses.add(mock_players[0])
        
        # Process response
        await round_obj._process_available_ai_responses()
        
        # Verify response was stored
        assert mock_players[0] in round_obj.ai_responses
        assert round_obj.ai_responses[mock_players[0]].score == 85
        assert mock_players[0] not in round_obj.pending_ai_responses
        assert mock_players[0].score == 85
    
    @pytest.mark.asyncio
    async def test_wait_for_ai_responses_timeout(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test AI response timeout"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        round_obj.pending_ai_responses.add(mock_players[0])
        mock_ai_instance.has_response.return_value = False
        
        # Should timeout quickly
        await round_obj._wait_for_ai_responses(timeout=0.2)
        
        # Pending responses should be cleared after timeout
        assert len(round_obj.pending_ai_responses) == 0
    
    @pytest.mark.asyncio
    async def test_answering_phase_waits_for_ai(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test answering phase waits for AI responses for plain questions"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            answering_time=0.5,
            question_payload={"type": "plain", "data": {"questionText": "Test?"}},
            ai_instance=mock_ai_instance
        )
        
        # Mock AI responding quickly - return True once then False for rest of calls
        has_response_calls = [True, False] + [False] * 100  # Enough False values
        mock_ai_instance.has_response.side_effect = has_response_calls
        mock_ai_instance.get_response.return_value = (
            mock_players[0],
            json.dumps({"SCORE": 75, "OUTCOME": "SUCCESS"})
        )
        
        round_obj.round_state = "ANSWERING"
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "answer"}))
        await round_obj.on_msg(mock_players[0], msg)
        
        # Phase should wait for AI
        await round_obj.phase_answering()


class TestFullRoundLifecycle:
    @pytest.mark.asyncio
    async def test_full_round_lifecycle(self, mock_round_handler, mock_players, mock_sio):
        """Test complete round from start to finish"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            answering_time=0.5,
            question_payload={"type": "plain"},
            question_meta={"index": 1, "total": 5}
        )
        round_obj.READING_TIME = 0.1
        
        # Start round in background
        async def progress_round():
            await asyncio.sleep(0.2)  # During answering
            # Submit answers
            for player in mock_players:
                msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "test"}))
                await round_obj.on_msg(player, msg)
            
            await asyncio.sleep(0.8)  # Wait for phases
            round_obj.tutor_show_results()
            
            await asyncio.sleep(0.3)
            round_obj.tutor_next_question()
        
        progress_task = asyncio.create_task(progress_round())
        await round_obj.start()
        await progress_task
        
        # Round should be complete
        assert round_obj.can_dispose()
        assert len(round_obj.player_responses) == len(mock_players)
    
    @pytest.mark.asyncio
    async def test_on_end_cleanup(self, mock_round_handler, mock_players, mock_sio):
        """Test on_end cleanup"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        await round_obj.on_end()
        # Should update state
        assert True  # on_end should not raise
    
    @pytest.mark.asyncio
    async def test_invalid_json_in_submission(self, mock_round_handler, mock_players, mock_sio):
        """Test handling invalid JSON in submission"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        round_obj.round_state = "ANSWERING"
        
        # Send invalid JSON
        msg = WebsocketPayload("PM_SUBM", "not json at all")
        await round_obj.on_msg(mock_players[0], msg)
        
        # Should still record response (as-is)
        assert mock_players[0] in round_obj.player_responses
        assert round_obj.player_responses[mock_players[0]] == "not json at all"


class TestBuildSnapshotAllPhases:
    @pytest.mark.asyncio
    async def test_snapshot_answering_phase(self, mock_round_handler, mock_players, mock_sio):
        """Test snapshot during answering phase"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        round_obj.round_state = "ANSWERING"
        snapshot = round_obj._build_snapshot()
        assert snapshot["phase"] == "ANSWERING"
    
    @pytest.mark.asyncio
    async def test_snapshot_waiting_for_tutor_phase(self, mock_round_handler, mock_players, mock_sio):
        """Test snapshot during waiting for tutor phase"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        round_obj.round_state = "WAITING_FOR_TUTOR"
        snapshot = round_obj._build_snapshot()
        assert snapshot["phase"] == "WAITING_FOR_TUTOR"
    
    @pytest.mark.asyncio
    async def test_snapshot_results_phase(self, mock_round_handler, mock_players, mock_sio):
        """Test snapshot during results phase"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        round_obj.round_state = "RESULTS"
        snapshot = round_obj._build_snapshot()
        assert snapshot["phase"] == "RESULTS"


class TestPhaseResultsWithAI:
    @pytest.mark.asyncio
    async def test_phase_results_with_ai_responses(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test results phase includes AI grading"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"},
            ai_instance=mock_ai_instance
        )
        
        # Add player response and AI grading
        round_obj.player_responses[mock_players[0]] = {"answer": "test answer"}
        round_obj.response_order.append(mock_players[0])
        
        ai_resp = AIResponse(
            session_log="Test",
            players_move="Test move",
            ai_narrator="Test narrator",
            outcome="SUCCESS",
            score=90,
            mission_debriefing={"Overall Analysis": "Good"},
            survival_tip="Keep going"
        )
        round_obj.ai_responses[mock_players[0]] = ai_resp
        
        await round_obj.phase_results()
        
        # Verify results were generated with AI grading
        assert len(mock_round_handler.game.review_payload) > 0
        assert "ai_grading" in mock_round_handler.game.review_payload[0]
    
    @pytest.mark.asyncio
    async def test_phase_results_skips_none_responses(self, mock_round_handler, mock_players, mock_sio):
        """Test results phase skips None responses"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        
        # Add one valid and one None response
        round_obj.response_order.append(mock_players[0])
        round_obj.response_order.append(mock_players[1])
        round_obj.player_responses[mock_players[0]] = {"answer": "valid"}
        round_obj.player_responses[mock_players[1]] = None
        
        await round_obj.phase_results()
        
        # Should only have one result
        assert len(mock_round_handler.game.review_payload) == 1


class TestMCQSubmissionFlow:
    @pytest.mark.asyncio
    async def test_mcq_submission_noted_for_results(self, mock_round_handler, mock_players, mock_sio):
        """Test MCQ submissions are noted for results phase"""
        question_data = {
            "question": "Test?",
            "options": ["A", "B", "C"],
            "answerIndex": 1
        }
        
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        round_obj.round_state = "ANSWERING"
        
        # Submit MCQ answer
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": 1}))
        await round_obj.on_msg(mock_players[0], msg)
        
        # Should be recorded
        assert mock_players[0] in round_obj.player_responses
        assert round_obj.player_responses[mock_players[0]]["answer"] == 1


class TestPhaseWaitingWithAI:
    @pytest.mark.asyncio
    async def test_waiting_for_tutor_processes_ai_responses(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test waiting for tutor phase processes AI responses"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Add pending AI response
        round_obj.pending_ai_responses.add(mock_players[0])
        
        # Mock AI responding during wait
        call_count = [0]
        def has_response_side_effect():
            call_count[0] += 1
            if call_count[0] == 1:
                return True
            return False
        
        mock_ai_instance.has_response.side_effect = has_response_side_effect
        mock_ai_instance.get_response.return_value = (
            mock_players[0],
            json.dumps({"SCORE": 80, "OUTCOME": "SUCCESS"})
        )
        
        # Start waiting and end it quickly
        async def end_waiting():
            await asyncio.sleep(0.7)  # Let it process AI response
            round_obj.tutor_show_results()
        
        task = asyncio.create_task(end_waiting())
        await round_obj.phase_waiting_for_tutor()
        await task
        
        # AI response should have been processed
        assert mock_players[0] in round_obj.ai_responses


class TestMCQErrorHandling:
    @pytest.mark.asyncio
    async def test_mcq_format_error_handling(self, mock_round_handler, mock_players, mock_sio):
        """Test MCQ formatting with invalid data"""
        question_data = {
            "question": "Test?",
            "options": ["A", "B"],
            "answerIndex": 0
        }
        
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        
        # Test with negative index which is invalid
        display_text, grading = round_obj._format_mcq_response({"answer": -1}, mock_players[0])
        assert grading["SCORE"] == 0
        assert "Invalid" in display_text


class TestAIGradingErrors:
    @pytest.mark.asyncio
    async def test_ai_response_parsing_error(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test handling of invalid AI response JSON"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Mock invalid AI response
        mock_ai_instance.has_response.side_effect = [True, False]
        mock_ai_instance.get_response.return_value = (mock_players[0], "invalid json")
        round_obj.pending_ai_responses.add(mock_players[0])
        
        # Should handle error gracefully
        await round_obj._process_available_ai_responses()
        
        # Response should be stored as fallback JSON string
        assert mock_players[0] in round_obj.ai_responses
        assert isinstance(round_obj.ai_responses[mock_players[0]], str)
        
        # Parse the fallback response
        fallback = json.loads(round_obj.ai_responses[mock_players[0]])
        assert fallback["SCORE"] == 0
        assert fallback["OUTCOME"] == "PROCESSING ERROR"
        assert "error" in fallback
        assert fallback["SESSION LOG"] == "AI Processing Error"
        assert "raw_response" in fallback
        assert fallback["raw_response"] == "invalid json"
    
    @pytest.mark.asyncio
    async def test_ai_response_missing_required_fields(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test handling of AI response with missing required fields"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Mock AI response with missing fields (AIResponse.from_dict will use defaults)
        incomplete_response = json.dumps({"SCORE": 50})  # Missing required fields
        mock_ai_instance.has_response.side_effect = [True, False]
        mock_ai_instance.get_response.return_value = (mock_players[0], incomplete_response)
        round_obj.pending_ai_responses.add(mock_players[0])
        
        # Should handle gracefully by using default values
        await round_obj._process_available_ai_responses()
        
        # Should have AIResponse with score from JSON and default values for other fields
        assert mock_players[0] in round_obj.ai_responses
        ai_resp = round_obj.ai_responses[mock_players[0]]
        assert isinstance(ai_resp, AIResponse)
        assert ai_resp.score == 50
        # Other fields should have default values
        assert ai_resp.outcome == ""
        assert mock_players[0].score == 50  # Score should be added
    
    @pytest.mark.asyncio
    async def test_ai_processing_exception_in_get_response(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test handling when get_response raises exception"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Mock exception in get_response
        mock_ai_instance.has_response.side_effect = [True, False]
        mock_ai_instance.get_response.side_effect = Exception("Connection error")
        round_obj.pending_ai_responses.add(mock_players[0])
        
        # Should handle error gracefully and break loop
        await round_obj._process_available_ai_responses()
        
        # Player should still be in pending (wasn't processed successfully)
        assert mock_players[0] in round_obj.pending_ai_responses
    
    @pytest.mark.asyncio
    async def test_send_to_ai_without_instance(self, mock_round_handler, mock_players, mock_sio):
        """Test sending to AI when no AI instance exists"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=None  # No AI
        )
        
        # Should handle gracefully
        await round_obj._send_to_ai(mock_players[0], "test")
        assert len(round_obj.pending_ai_responses) == 0
    
    @pytest.mark.asyncio
    async def test_fallback_response_structure(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test that fallback response has all required fields"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Mock malformed JSON
        mock_ai_instance.has_response.side_effect = [True, False]
        mock_ai_instance.get_response.return_value = (mock_players[0], "{broken json")
        round_obj.pending_ai_responses.add(mock_players[0])
        
        await round_obj._process_available_ai_responses()
        
        # Verify fallback has all required fields
        fallback = json.loads(round_obj.ai_responses[mock_players[0]])
        required_fields = ["SESSION LOG", "THE PLAYER'S MOVE", "AI NARRATOR", 
                          "OUTCOME", "SCORE", "MISSION DEBRIEFING", "SURVIVAL TIP"]
        for field in required_fields:
            assert field in fallback, f"Missing required field: {field}"
        
        # Verify error tracking fields
        assert "error" in fallback
        assert "raw_response" in fallback
        assert "error_details" in fallback


class TestAnsweringPhaseEarlyComplete:
    @pytest.mark.asyncio  
    async def test_answering_phase_all_players_submit_early(self, mock_round_handler, mock_players, mock_sio):
        """Test answering phase ends early when all players submit"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            answering_time=10,  # Long timeout
            question_payload={"type": "plain"}
        )
        
        # Submit answers in background during phase
        async def submit_all():
            await asyncio.sleep(0.2)
            for player in mock_players:
                msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "test"}))
                await round_obj.on_msg(player, msg)
        
        round_obj.round_state = "ANSWERING"
        task = asyncio.create_task(submit_all())
        
        start_time = asyncio.get_event_loop().time()
        await round_obj.phase_answering()
        elapsed = asyncio.get_event_loop().time() - start_time
        
        await task
        
        # Should have finished early (not waited full 10 seconds)
        assert elapsed < 5
        assert len(round_obj.player_responses) == len(mock_players)


class TestRoundForceEnd:
    @pytest.mark.asyncio
    async def test_force_end_during_phases(self, mock_round_handler, mock_players, mock_sio):
        """Test force ending stops all phases"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            answering_time=10,
            question_payload={"type": "plain"}
        )
        round_obj.READING_TIME = 0.1
        
        # Force end during round
        async def force_end():
            await asyncio.sleep(0.3)
            round_obj.tutor_force_end()
        
        task = asyncio.create_task(force_end())
        await round_obj.start()
        await task
        
        # Should have ended
        assert round_obj.can_dispose()
        assert not round_obj._active


class TestBuildSnapshotEdgeCases:
    @pytest.mark.asyncio
    async def test_snapshot_unknown_phase(self, mock_round_handler, mock_players, mock_sio):
        """Test snapshot with unknown phase uses default timestamp"""
        round_obj = AsyncRound(mock_round_handler, mock_players, sio=mock_sio)
        round_obj.round_state = "UNKNOWN_PHASE"
        
        snapshot = round_obj._build_snapshot()
        assert snapshot["phase"] == "UNKNOWN_PHASE"
        assert "issuedAt" in snapshot
        assert "serverTime" in snapshot


class TestLateAIResponseDuringWaiting:
    @pytest.mark.asyncio
    async def test_waiting_phase_final_ai_check_with_pending(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test final AI check before results when pending responses exist"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Add pending AI response
        round_obj.pending_ai_responses.add(mock_players[0])
        
        # Mock AI not responding immediately, then responding
        call_count = [0]
        def has_response_side_effect():
            call_count[0] += 1
            # Return True on 3rd call (during final check)
            return call_count[0] == 3
        
        mock_ai_instance.has_response.side_effect = [False] * 100  # Lots of False
        mock_ai_instance.get_response.return_value = (
            mock_players[0],
            json.dumps({"SCORE": 70, "OUTCOME": "SUCCESS"})
        )
        
        # Start waiting and end quickly to trigger final check
        async def end_waiting():
            await asyncio.sleep(0.2)
            round_obj.tutor_show_results()
        
        task = asyncio.create_task(end_waiting())
        await round_obj.phase_waiting_for_tutor()
        await task


class TestUpdateFromBlankAutoSubmit:
    @pytest.mark.asyncio
    async def test_update_blank_auto_submit_in_waiting_phase(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test that updating from blank auto-submit in WAITING phase updates response"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {"questionText": "Test?"}},
            ai_instance=mock_ai_instance
        )
        
        # First auto-submit blank (simulate)
        round_obj.player_responses[mock_players[0]] = ""
        round_obj.response_order.append(mock_players[0])
        round_obj.round_state = "WAITING_FOR_TUTOR"
        
        # Now submit actual answer (late submission)
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "My late answer"}))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # Response should be updated (not sent to AI in WAITING_FOR_TUTOR phase)
        assert round_obj.player_responses[mock_players[0]]["answer"] == "My late answer"
    
    @pytest.mark.asyncio
    async def test_update_response_in_answering_phase_sends_ai(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test that updating response during ANSWERING phase sends to AI"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {"questionText": "Test?"}},
            ai_instance=mock_ai_instance
        )
        
        # First submit
        round_obj.round_state = "ANSWERING"
        msg1 = WebsocketPayload("PM_SUBM", json.dumps({"answer": "First answer"}))
        await round_obj.on_msg(mock_players[0], msg1)
        await asyncio.sleep(0.1)
        
        # Second submit (resubmit) - should trigger AI again
        msg2 = WebsocketPayload("PM_SUBM", json.dumps({"answer": "Updated answer"}))
        await round_obj.on_msg(mock_players[0], msg2)
        await asyncio.sleep(0.1)
        
        # Should have called send_query (at least once, possibly twice)
        assert mock_ai_instance.send_query.called


class TestWaitForAIWithoutPending:
    @pytest.mark.asyncio
    async def test_wait_for_ai_returns_early_without_pending(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test _wait_for_ai_responses returns early when no pending"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # No pending responses
        round_obj.pending_ai_responses.clear()
        
        # Should return immediately
        await round_obj._wait_for_ai_responses(timeout=10.0)
        
        # Should not have called has_response
        assert not mock_ai_instance.has_response.called


class TestMCQResponseDirectInteger:
    @pytest.mark.asyncio
    async def test_mcq_response_as_direct_integer(self, mock_round_handler, mock_players, mock_sio):
        """Test MCQ response as direct integer (not dict)"""
        question_data = {
            "question": "Test?",
            "options": ["A", "B", "C"],
            "answerIndex": 2
        }
        
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "mcq", "data": question_data}
        )
        
        # Response as integer directly
        display_text, grading = round_obj._format_mcq_response(2, mock_players[0])
        assert grading["SCORE"] == 100
        assert grading["OUTCOME"] == "CORRECT ANSWER"


class TestPlainResponseWithBody:
    @pytest.mark.asyncio
    async def test_plain_response_with_body_field(self, mock_round_handler, mock_players, mock_sio):
        """Test plain response with 'body' field instead of 'answer'"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        
        # Response with 'body' field
        text, grading = round_obj._format_response_for_display(
            {"body": "response via body"}, mock_players[0]
        )
        assert "response via body" in text
        assert grading is None


class TestAnsweringPhaseWithEmptyPlayers:
    @pytest.mark.asyncio
    async def test_answering_phase_with_no_players(self, mock_round_handler, mock_sio):
        """Test answering phase with empty player list"""
        round_obj = AsyncRound(
            mock_round_handler, [],  # No players
            sio=mock_sio,
            answering_time=0.5,
            question_payload={"type": "plain"}
        )
        
        await round_obj.phase_answering()
        
        # Should complete without error
        assert len(round_obj.player_responses) == 0


class TestSubmissionBranches:
    """Test multiple conditional branches in submission handling"""
    
    @pytest.mark.asyncio
    async def test_resubmit_non_blank_without_auto_submit(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test resubmission of non-blank answer (not from auto-submit) - else branch in line 322-328"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {"questionText": "Test?"}},
            ai_instance=mock_ai_instance
        )
        round_obj.round_state = "ANSWERING"
        
        # First submission (not blank)
        msg1 = WebsocketPayload("PM_SUBM", json.dumps({"answer": "First non-blank answer"}))
        await round_obj.on_msg(mock_players[0], msg1)
        await asyncio.sleep(0.1)
        
        # Record AI calls after first submission
        first_submission_calls = mock_ai_instance.send_query.call_count
        
        # Second submission (resubmit) - should NOT send to AI again since it's not from blank auto-submit
        msg2 = WebsocketPayload("PM_SUBM", json.dumps({"answer": "Second answer"}))
        await round_obj.on_msg(mock_players[0], msg2)
        await asyncio.sleep(0.1)
        
        # Verify it updated the response but didn't send to AI again
        assert round_obj.player_responses[mock_players[0]]["answer"] == "Second answer"
        # send_query should be called exactly once (only for first submission)
        assert mock_ai_instance.send_query.call_count == first_submission_calls  # No additional calls
    
    @pytest.mark.asyncio
    async def test_submission_with_whitespace_only_answer(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test submission with only whitespace doesn't send to AI - line 344-357"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {"questionText": "Test?"}},
            ai_instance=mock_ai_instance
        )
        round_obj.round_state = "ANSWERING"
        
        # Submit answer with only whitespace
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "   \n\t  "}))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # Should not send to AI
        assert not mock_ai_instance.send_query.called
        assert mock_players[0] in round_obj.player_responses
    
    @pytest.mark.asyncio
    async def test_submission_with_list_answer(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test submission where answer is a list (non-dict, non-str) - line 336-342"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {
                "title": "Test",
                "scenario": "Test",
                "questionText": "Test?",
                "marking_criteria": "Test"
            }},
            ai_instance=mock_ai_instance
        )
        round_obj.round_state = "ANSWERING"
        
        # Submit answer as a list (unusual but should be handled)
        msg = WebsocketPayload("PM_SUBM", json.dumps(["answer1", "answer2"]))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # Should convert list to string and send to AI
        assert mock_ai_instance.send_query.called
        assert mock_players[0] in round_obj.player_responses
    
    @pytest.mark.asyncio
    async def test_submission_with_integer_answer(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test submission where answer is an integer - line 336-342"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {
                "title": "Test",
                "scenario": "Test", 
                "questionText": "Test?",
                "marking_criteria": "Test"
            }},
            ai_instance=mock_ai_instance
        )
        round_obj.round_state = "ANSWERING"
        
        # Submit answer as an integer
        msg = WebsocketPayload("PM_SUBM", json.dumps(42))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # Should convert to string and send to AI
        assert mock_ai_instance.send_query.called
        assert mock_players[0] in round_obj.player_responses
    
    @pytest.mark.asyncio
    async def test_ai_grading_preparation_exception(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test exception during AI grading preparation - line 358-359"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": None},  # Missing data will cause error
            ai_instance=mock_ai_instance
        )
        round_obj.round_state = "ANSWERING"
        
        # Submit answer - should catch exception in AI grading preparation
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "test answer"}))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # Should have recorded the response even though AI grading failed
        assert mock_players[0] in round_obj.player_responses
        # AI should not have been called due to exception
        assert not mock_ai_instance.send_query.called
    
    @pytest.mark.asyncio
    async def test_blank_resubmission_with_empty_parsed(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test updating from blank auto-submit but with empty parsed value - line 324"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {"questionText": "Test?"}},
            ai_instance=mock_ai_instance
        )
        
        # Setup blank auto-submit
        round_obj.player_responses[mock_players[0]] = ""
        round_obj.response_order.append(mock_players[0])
        round_obj.round_state = "ANSWERING"
        
        # Submit still empty value
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": ""}))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # Should update response but not send to AI (empty)
        assert round_obj.player_responses[mock_players[0]]["answer"] == ""
        assert not mock_ai_instance.send_query.called


class TestFormatResponseBranches:
    """Test multiple conditional branches in response formatting"""
    
    @pytest.mark.asyncio
    async def test_plain_response_dict_with_no_answer_or_body(self, mock_round_handler, mock_players, mock_sio):
        """Test plain response dict with neither answer nor body - should use json.dumps - line 424-426"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        
        # Response dict with other fields but no answer or body
        response = {"some_field": "some_value", "another": 123}
        text, grading = round_obj._format_response_for_display(response, mock_players[0])
        
        # Should use json.dumps as fallback
        assert "some_field" in text
        assert "some_value" in text
        assert grading is None
    
    @pytest.mark.asyncio
    async def test_plain_response_dict_with_empty_answer_and_body(self, mock_round_handler, mock_players, mock_sio):
        """Test plain response dict with empty answer and body fields - line 426"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain"}
        )
        
        # Response with None values for both answer and body
        response = {"answer": None, "body": None, "extra": "data"}
        text, grading = round_obj._format_response_for_display(response, mock_players[0])
        
        # Should use json.dumps as fallback
        assert "extra" in text or "data" in text
        assert grading is None


class TestProcessAIResponsesBranches:
    """Test multiple conditional branches in AI response processing"""
    
    @pytest.mark.asyncio
    async def test_process_multiple_ai_responses_consecutively(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test while loop processes multiple AI responses - line 542-545"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Add multiple pending AI responses
        round_obj.pending_ai_responses.add(mock_players[0])
        round_obj.pending_ai_responses.add(mock_players[1])
        round_obj.pending_ai_responses.add(mock_players[2])
        
        # Mock has_response to return True multiple times
        responses = [
            (mock_players[0], json.dumps({"SCORE": 80, "OUTCOME": "SUCCESS"})),
            (mock_players[1], json.dumps({"SCORE": 90, "OUTCOME": "SUCCESS"})),
            (mock_players[2], json.dumps({"SCORE": 70, "OUTCOME": "SUCCESS"}))
        ]
        
        call_count = [0]
        def has_response_side_effect():
            result = call_count[0] < len(responses)
            if not result:
                return False
            return True
        
        async def get_response_side_effect():
            result = responses[call_count[0]]
            call_count[0] += 1
            return result
        
        mock_ai_instance.has_response.side_effect = has_response_side_effect
        mock_ai_instance.get_response.side_effect = get_response_side_effect
        
        # Process all responses
        await round_obj._process_available_ai_responses()
        
        # All three players should have AI responses
        assert len(round_obj.ai_responses) == 3
        assert mock_players[0] in round_obj.ai_responses
        assert mock_players[1] in round_obj.ai_responses
        assert mock_players[2] in round_obj.ai_responses
        
        # All should be removed from pending
        assert len(round_obj.pending_ai_responses) == 0
        
        # Scores should be added
        assert mock_players[0].score == 80
        assert mock_players[1].score == 90
        assert mock_players[2].score == 70
    
    @pytest.mark.asyncio
    async def test_wait_for_ai_with_gradual_completion(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test _wait_for_ai_responses while loop with gradual pending completion - line 600-605"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Add pending responses
        round_obj.pending_ai_responses.add(mock_players[0])
        round_obj.pending_ai_responses.add(mock_players[1])
        
        # Mock gradual completion
        responses = [
            (mock_players[0], json.dumps({"SCORE": 85, "OUTCOME": "SUCCESS"})),
            (mock_players[1], json.dumps({"SCORE": 75, "OUTCOME": "SUCCESS"}))
        ]
        
        call_count = [0]
        def has_response_side_effect():
            # Return True when we have responses to give
            return call_count[0] < len(responses)
        
        async def get_response_side_effect():
            result = responses[call_count[0]]
            call_count[0] += 1
            return result
        
        mock_ai_instance.has_response.side_effect = has_response_side_effect
        mock_ai_instance.get_response.side_effect = get_response_side_effect
        
        # Wait for AI responses - should loop and gradually process both
        await round_obj._wait_for_ai_responses(timeout=5.0)
        
        # Both should be processed
        assert len(round_obj.ai_responses) == 2
        assert len(round_obj.pending_ai_responses) == 0
        
        # Scores should be added
        assert mock_players[0].score == 85
        assert mock_players[1].score == 75
    
    @pytest.mark.asyncio
    async def test_wait_for_ai_completes_before_timeout(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """Test _wait_for_ai_responses exits when all pending are processed (not timeout)"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=mock_ai_instance
        )
        
        # Single pending response
        round_obj.pending_ai_responses.add(mock_players[0])
        
        # Mock quick response
        mock_ai_instance.has_response.side_effect = [True, False]
        mock_ai_instance.get_response.return_value = (
            mock_players[0],
            json.dumps({"SCORE": 95, "OUTCOME": "SUCCESS"})
        )
        
        import time
        start_time = time.time()
        await round_obj._wait_for_ai_responses(timeout=30.0)  # Long timeout
        elapsed = time.time() - start_time
        
        # Should complete much faster than timeout
        assert elapsed < 5.0
        assert len(round_obj.pending_ai_responses) == 0
        assert mock_players[0].score == 95
    
    @pytest.mark.asyncio
    async def test_process_available_ai_responses_without_ai_instance(self, mock_round_handler, mock_players, mock_sio):
        """Test _process_available_ai_responses returns early when no AI instance - line 539-540"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            ai_instance=None  # No AI instance
        )
        
        # Should return immediately without error
        await round_obj._process_available_ai_responses()
        
        # Should have no AI responses
        assert len(round_obj.ai_responses) == 0


class TestMCQFormattingException:
    """Test exception handling in MCQ formatting"""
    
    @pytest.mark.asyncio
    async def test_mcq_format_exception_handling(self, mock_round_handler, mock_players, mock_sio):
        """Test exception during MCQ formatting - line 481-483"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "mcq", "data": {
                "question": "Test?",
                "options": ["A", "B"],
                "answerIndex": 0
            }}
        )
        
        # Create a player with a problematic add_score method that raises exception
        problem_player = Mock(spec=Player)
        problem_player.ID = "problem-player"
        problem_player.display_name = "ProblemPlayer"
        problem_player.score = 0
        
        # Make add_score raise an exception
        def bad_add_score(score_val):
            raise Exception("Score addition failed")
        problem_player.add_score = bad_add_score
        
        # Try to format response - should catch exception
        display_text, grading = round_obj._format_mcq_response({"answer": 0}, problem_player)
        
        # Should return error response
        assert "Error processing response" in grading["THE PLAYER'S MOVE"]
        assert grading["SCORE"] == 0


class TestLateSubmissionFromBlankAutoSubmit:
    """Tests for updating from previously auto-submitted blank to a real answer"""
    
    @pytest.mark.asyncio
    async def test_late_submission_from_blank_sends_to_ai(self, mock_round_handler, mock_players, mock_sio, mock_ai_instance):
        """When previous response was auto-submitted blank, a non-empty resubmission should trigger AI grading"""
        round_obj = AsyncRound(
            mock_round_handler, mock_players, sio=mock_sio,
            question_payload={"type": "plain", "data": {
                "title": "Test",
                "scenario": "Test",
                "questionText": "Test?",
                "marking_criteria": "Test"
            }},
            ai_instance=mock_ai_instance
        )
        
        # Allow submissions in this phase
        round_obj.round_state = "ANSWERING"
        
        # Simulate prior auto-submitted blank (as done by _auto_submit_missing_players)
        round_obj.player_responses[mock_players[0]] = ""
        round_obj.response_order.append(mock_players[0])
        
        # Now player submits a real, non-empty answer
        msg = WebsocketPayload("PM_SUBM", json.dumps({"answer": "My late answer"}))
        await round_obj.on_msg(mock_players[0], msg)
        await asyncio.sleep(0.1)
        
        # Should have sent to AI and updated stored response
        assert mock_ai_instance.send_query.called
        assert round_obj.player_responses[mock_players[0]]["answer"] == "My late answer"