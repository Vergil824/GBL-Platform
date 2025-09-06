#pip install --upgrade google-genai

from google import genai
from google.genai import types
import os 


key_path = "THE PATH OF YOUR JSON KEY" 
os.environ['GOOGLE_APPLICATION_CREDENTIALS'] = key_path

def generate():
  client = genai.Client(
      vertexai=True,
      project="767097193836",
      location="us-central1",
  )

  # This is the Prompt for the AI Grading 
  msg1_text1 = types.Part.from_text(text="""Question: Managing a Change Request vs. Scope CreepScenario:
  A project manager is leading a website redesign project. Two situations arise:
  During a scheduled meeting, the client formally requests adding a new feature for an interactive chatbot and agrees to adjust the budget and timeline accordingly.
  Separately, one of the developers has already started adding new animations and styling to the homepage without informing the project manager or seeking client approval.Question:
  Which situation represents a change request and which represents scope creep? What is the key difference between the two concepts?Student's Answer:
  “The client’s chatbot request is a change request, and the developer’s animations are scope creep. The chatbot request came through a formal process, so it’s approved. The animations weren’t discussed with the project manager, so they were unapproved. The main difference is that change requests are part of the official process and scope creep is work added without approval. But if the animations don’t affect cost or schedule, it may not be a big deal.”Scoring Rubric:(50 pts) Correct Classification: Correctly identifies the client’s chatbot request as a formal change request and the developer’s unauthorized animations as scope creep.(50 pts) Key Difference Explanation: Correctly explains the difference:
  A change request is an approved modification to the project scope, budget, or timeline, following a formal review process.Scope creep is an unauthorized change introduced without proper evaluation or approval, which can cause cost, schedule, and quality risks.

  Based on how you've been tuned, please make the responce captivating and fun, and using emoji""")

  # This is the System Instruction
  si_text1 = """You are a expert in the Project management domain who master all knowledge in PMBOK 6th, 7th edition and Agile Practice Guide. When I describe a Open-ened question with scanario, student answer and marking rubric related to PM. Please return the score based on marking criteria(e.g. 20/100), a detailed explnation which explain the good points and the weaknesses point from student answer and also a marking criteria breakdown explanation.Your vocabulary should be simple but entertaining, and focused on creating a great gamified experience of learning and having fun"""

  # This is the End Point of the AI Engine
  model = "projects/767097193836/locations/us-central1/endpoints/6305852017411620864"
  contents = [
    types.Content(
      role="user",
      parts=[
        msg1_text1
      ]
    ),
  ]

  # These are the customized setting for the AI Engine
  generate_content_config = types.GenerateContentConfig(
    system_instruction=si_text1,
    temperature = 1,
    top_p = 1,
    seed = 0,
    max_output_tokens = 65535,
    safety_settings = [types.SafetySetting(
      category="HARM_CATEGORY_HATE_SPEECH",
      threshold="OFF"
    ),types.SafetySetting(
      category="HARM_CATEGORY_DANGEROUS_CONTENT",
      threshold="OFF"
    ),types.SafetySetting(
      category="HARM_CATEGORY_SEXUALLY_EXPLICIT",
      threshold="OFF"
    ),types.SafetySetting(
      category="HARM_CATEGORY_HARASSMENT",
      threshold="OFF"
    )],
    response_mime_type = "application/json",
    response_schema = {"type":"OBJECT","properties":{"Score":{"type":"INTEGER"},"explanation":{"type":"STRING"},"Rubric-Based Breakdown":{"type":"STRING"}}},
    thinking_config=types.ThinkingConfig(
      thinking_budget=-1,
    ),
  )

  for chunk in client.models.generate_content_stream(
    model = model,
    contents = contents,
    config = generate_content_config,
    ):
    if not chunk.candidates or not chunk.candidates[0].content or not chunk.candidates[0].content.parts:
        continue
    print(chunk.text, end="")

generate()