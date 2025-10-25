import pytest
from app.models import AIResponse, MissionDebriefing


class TestMissionDebriefing:
    def test_from_dict_with_valid_data(self):
        """Test creating MissionDebriefing from valid dict"""
        data = {
            "Overall Analysis": "Good work",
            "Rubric Breakdown": ["Point 1", "Point 2"]
        }
        result = MissionDebriefing.from_dict(data)
        assert result.overall_analysis == "Good work"
        assert result.rubric_breakdown == ["Point 1", "Point 2"]
    
    def test_to_dict_preserves_keys(self):
        """Test that to_dict uses exact JSON keys"""
        debriefing = MissionDebriefing(
            overall_analysis="Analysis",
            rubric_breakdown=["Item 1"]
        )
        result = debriefing.to_dict()
        assert "Overall Analysis" in result
        assert "Rubric Breakdown" in result


class TestAIResponse:
    def test_from_dict_complete_response(self):
        """Test parsing complete AI response"""
        data = {
            "SESSION LOG": "Test Session",
            "THE PLAYER'S MOVE": "Player answered",
            "AI NARRATOR": "Narrator text",
            "OUTCOME": "SUCCESS",
            "SCORE": 85,
            "MISSION DEBRIEFING": {
                "Overall Analysis": "Well done",
                "Rubric Breakdown": ["Criterion 1", "Criterion 2"]
            },
            "SURVIVAL TIP": "Keep it up"
        }
        response = AIResponse.from_dict(data)
        assert response.score == 85
        assert response.outcome == "SUCCESS"
        assert response.mission_debriefing.overall_analysis == "Well done"
    
    def test_to_dict_format(self):
        """Test that to_dict returns correct format"""
        response = AIResponse(
            session_title="Test",
            score=100,
            outcome="PERFECT"
        )
        result = response.to_dict()
        assert result["SCORE"] == 100
        assert result["OUTCOME"] == "PERFECT"