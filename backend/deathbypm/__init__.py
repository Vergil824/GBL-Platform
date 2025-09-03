'''
    The base gamemode for the system. In it, users are given a prompt and respond to it. 
    This response is then sent to an agentic LLM to provide feedback on
'''
from .GameMode import DeathByPM, Question
from .Round import Round