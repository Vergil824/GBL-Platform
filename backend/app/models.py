"""
    Pydantic models for AI responses and game data structures.
    Migrated from dataclass to pydantic for FastAPI compatibility.
"""
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Dict, Any


class MissionDebriefing(BaseModel):
    """Mission debriefing containing overall analysis and rubric breakdown."""
    overall_analysis: str = Field(default="", alias="Overall Analysis")
    rubric_breakdown: List[str] = Field(default_factory=list, alias="Rubric Breakdown")

    model_config = ConfigDict(populate_by_name=True)
        # Allow both field name and alias for input
        
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dict with exact JSON keys."""
        return {
            "Overall Analysis": self.overall_analysis,
            "Rubric Breakdown": self.rubric_breakdown,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "MissionDebriefing":
        """Create from dict with exact JSON keys."""
        return cls(
            overall_analysis=data.get("Overall Analysis", ""),
            rubric_breakdown=data.get("Rubric Breakdown", []) or [],
        )


class AIResponse(BaseModel):
    """
    AI response model following the structured JSON format:
    
    {
        "SESSION LOG": str,
        "THE PLAYER'S MOVE": str,
        "AI NARRATOR": str,
        "OUTCOME": str,
        "SCORE": int,
        "MISSION DEBRIEFING": {
            "Overall Analysis": str,
            "Rubric Breakdown": [str]
        },
        "SURVIVAL TIP": str
    }
    """
    session_title: str = Field(default="", alias="SESSION LOG")
    the_players_move: str = Field(default="", alias="THE PLAYER'S MOVE")
    ai_narrator: str = Field(default="", alias="AI NARRATOR")
    outcome: str = Field(default="", alias="OUTCOME")
    score: int = Field(default=0, alias="SCORE")
    mission_debriefing: MissionDebriefing = Field(default_factory=MissionDebriefing, alias="MISSION DEBRIEFING")
    survival_tip: str = Field(default="", alias="SURVIVAL TIP")

    model_config = ConfigDict(populate_by_name=True)

    def to_dict(self) -> Dict[str, Any]:
        """Convert to dict with exact JSON keys and casing."""
        return {
            "SESSION LOG": self.session_title,
            "THE PLAYER'S MOVE": self.the_players_move,
            "AI NARRATOR": self.ai_narrator,
            "OUTCOME": self.outcome,
            "SCORE": self.score,
            "MISSION DEBRIEFING": self.mission_debriefing.to_dict(),
            "SURVIVAL TIP": self.survival_tip,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "AIResponse":
        """Create from dict with exact JSON keys."""
        return cls(
            session_title=data.get("SESSION LOG", ""),
            the_players_move=data.get("THE PLAYER'S MOVE", ""),
            ai_narrator=data.get("AI NARRATOR", ""),
            outcome=data.get("OUTCOME", ""),
            score=int(data.get("SCORE", 0)),
            mission_debriefing=MissionDebriefing.from_dict(data.get("MISSION DEBRIEFING", {})),
            survival_tip=data.get("SURVIVAL TIP", ""),
        )

