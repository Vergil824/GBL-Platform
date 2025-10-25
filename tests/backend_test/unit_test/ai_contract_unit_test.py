import pytest
import asyncio
from unittest.mock import Mock, AsyncMock, patch, MagicMock
from app.ai_contract import VertexAI
from game.Player import Player
import json


@pytest.fixture
def mock_genai_client():
    """Mock genai client"""
    with patch('app.ai_contract.genai') as mock_genai:
        mock_client = Mock()
        mock_genai.Client.return_value = mock_client
        yield mock_client


@pytest.fixture
def mock_player():
    """Create a mock player"""
    player = Mock(spec=Player)
    player.display_name = "TestPlayer"
    player.ID = "player-123"
    return player


class TestVertexAI:
    def test_initialization(self, mock_genai_client):
        """Test VertexAI initialization"""
        ai = VertexAI()
        assert ai.responses is not None
        assert len(ai.endpoints) == 2
        assert ai.current_endpoint == 0
    
    def test_parse_valid_json_response(self, mock_genai_client):
        """Test parsing valid JSON response"""
        ai = VertexAI()
        valid_json = '{"SCORE": 100, "OUTCOME": "SUCCESS"}'
        result = ai._parse_ai_response(valid_json)
        assert result["SCORE"] == 100
        assert result["OUTCOME"] == "SUCCESS"
    
    def test_parse_invalid_json_raises_error(self, mock_genai_client):
        """Test that invalid JSON raises ValueError"""
        ai = VertexAI()
        with pytest.raises(ValueError, match="Failed to parse AI response"):
            ai._parse_ai_response("not valid json")
    
    def test_parse_empty_response_raises_error(self, mock_genai_client):
        """Test that empty response raises ValueError"""
        ai = VertexAI()
        with pytest.raises(ValueError):
            ai._parse_ai_response("")
    
    @pytest.mark.asyncio
    async def test_send_query_creates_task(self, mock_genai_client, mock_player):
        """Test that send_query creates async task"""
        ai = VertexAI()
        
        # Mock the streaming response
        mock_chunk = Mock()
        mock_chunk.candidates = [Mock()]
        mock_chunk.candidates[0].content = Mock()
        mock_chunk.candidates[0].content.parts = [Mock()]
        mock_chunk.text = '{"SCORE": 50}'
        
        mock_genai_client.models.generate_content_stream.return_value = iter([mock_chunk])
        
        # Send query
        await ai.send_query(mock_player, "test prompt")
        
        # Wait a bit for async task to process
        await asyncio.sleep(0.5)
        
        # Check that response was queued
        assert ai.has_response()
    
    @pytest.mark.asyncio
    async def test_get_response_returns_player_and_json(self, mock_genai_client, mock_player):
        """Test getting response from queue"""
        ai = VertexAI()
        
        # Manually put a response in the queue
        test_response = '{"SCORE": 75}'
        await ai.responses.put((mock_player, test_response))
        
        # Get response
        player, response = await ai.get_response()
        assert player == mock_player
        assert response == test_response
    
    @pytest.mark.asyncio
    async def test_empty_streaming_response_creates_fallback(self, mock_genai_client, mock_player):
        """Test that empty streaming response creates fallback response"""
        ai = VertexAI()
        
        # Mock empty streaming response (no chunks)
        mock_genai_client.models.generate_content_stream.return_value = iter([])
        
        await ai.send_query(mock_player, "test prompt")
        await asyncio.sleep(0.5)
        
        # Should have fallback response
        assert ai.has_response()
        player, response_json = await ai.get_response()
        response = json.loads(response_json)
        assert response["SCORE"] == 0
        assert "error" in response
    
    def test_parse_non_dict_json_raises_error(self, mock_genai_client):
        """Test that valid JSON but non-dict raises ValueError"""
        ai = VertexAI()
        with pytest.raises(ValueError, match="AI response is not a dict"):
            ai._parse_ai_response('[1, 2, 3]')
    
    @pytest.mark.asyncio
    async def test_get_response_empty_queue_raises_error(self, mock_genai_client):
        """Test that get_response raises exception when queue is empty"""
        ai = VertexAI()
        with pytest.raises(Exception, match="No messages in queue"):
            await ai.get_response()
    
    @pytest.mark.asyncio
    async def test_message_handler_parsing_error_creates_fallback(self, mock_genai_client, mock_player):
        """Test that parsing errors create fallback response"""
        ai = VertexAI()
        
        # Mock streaming to return invalid JSON
        mock_chunk = Mock()
        mock_chunk.candidates = [Mock()]
        mock_chunk.candidates[0].content = Mock()
        mock_chunk.candidates[0].content.parts = [Mock()]
        mock_chunk.text = 'invalid json {'
        
        mock_genai_client.models.generate_content_stream.return_value = iter([mock_chunk])
        
        await ai.send_query(mock_player, "test prompt")
        await asyncio.sleep(0.5)
        
        assert ai.has_response()
        player, response_json = await ai.get_response()
        response = json.loads(response_json)
        assert response["SCORE"] == 0
        assert "error" in response
        assert "AI Processing Error" in response["SESSION LOG"]
    
    @pytest.mark.asyncio
    async def test_endpoint_rotation(self, mock_genai_client, mock_player):
        """Test that endpoints rotate between queries"""
        ai = VertexAI()
        
        mock_chunk = Mock()
        mock_chunk.candidates = [Mock()]
        mock_chunk.candidates[0].content = Mock()
        mock_chunk.candidates[0].content.parts = [Mock()]
        mock_chunk.text = '{"SCORE": 50}'
        
        mock_genai_client.models.generate_content_stream.return_value = iter([mock_chunk])
        
        initial_endpoint = ai.current_endpoint
        await ai.send_query(mock_player, "test prompt 1")
        await asyncio.sleep(0.5)
        
        first_endpoint = ai.current_endpoint
        assert first_endpoint == (initial_endpoint + 1) % len(ai.endpoints)
    
    @pytest.mark.asyncio
    async def test_multiple_chunks_accumulation(self, mock_genai_client, mock_player):
        """Test that multiple chunks are accumulated correctly"""
        ai = VertexAI()
        
        # Create multiple chunks that together form valid JSON
        chunk1 = Mock()
        chunk1.candidates = [Mock()]
        chunk1.candidates[0].content = Mock()
        chunk1.candidates[0].content.parts = [Mock()]
        chunk1.text = '{"SCORE": '
        
        chunk2 = Mock()
        chunk2.candidates = [Mock()]
        chunk2.candidates[0].content = Mock()
        chunk2.candidates[0].content.parts = [Mock()]
        chunk2.text = '85}'
        
        mock_genai_client.models.generate_content_stream.return_value = iter([chunk1, chunk2])
        
        await ai.send_query(mock_player, "test prompt")
        await asyncio.sleep(0.5)
        
        assert ai.has_response()
        player, response_json = await ai.get_response()
        response = json.loads(response_json)
        assert response["SCORE"] == 85
    
    def test_has_response_empty_queue(self, mock_genai_client):
        """Test has_response returns False for empty queue"""
        ai = VertexAI()
        assert not ai.has_response()
    
    @pytest.mark.asyncio
    async def test_has_response_with_items(self, mock_genai_client, mock_player):
        """Test has_response returns True when queue has items"""
        ai = VertexAI()
        await ai.responses.put((mock_player, '{"test": "data"}'))
        assert ai.has_response()
    
    def test_genai_none_raises_import_error(self):
        """Test that VertexAI raises ImportError when genai is None"""
        with patch('app.ai_contract.genai', None):
            with pytest.raises(ImportError, match="google.genai is not installed"):
                VertexAI()
    
    @pytest.mark.asyncio
    async def test_chunks_without_candidates_are_skipped(self, mock_genai_client, mock_player):
        """Test that chunks without candidates/content/parts are skipped"""
        ai = VertexAI()
        
        # Create chunks with different missing properties
        chunk_no_candidates = Mock()
        chunk_no_candidates.candidates = None
        
        chunk_no_content = Mock()
        chunk_no_content.candidates = [Mock()]
        chunk_no_content.candidates[0].content = None
        
        chunk_no_parts = Mock()
        chunk_no_parts.candidates = [Mock()]
        chunk_no_parts.candidates[0].content = Mock()
        chunk_no_parts.candidates[0].content.parts = None
        
        # Valid chunk
        valid_chunk = Mock()
        valid_chunk.candidates = [Mock()]
        valid_chunk.candidates[0].content = Mock()
        valid_chunk.candidates[0].content.parts = [Mock()]
        valid_chunk.text = '{"SCORE": 90}'
        
        mock_genai_client.models.generate_content_stream.return_value = iter([
            chunk_no_candidates,
            chunk_no_content,
            chunk_no_parts,
            valid_chunk
        ])
        
        await ai.send_query(mock_player, "test prompt")
        await asyncio.sleep(0.5)
        
        # Should have valid response
        assert ai.has_response()
        player, response_json = await ai.get_response()
        response = json.loads(response_json)
        assert response["SCORE"] == 90