from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import socketio
import uvicorn
from dotenv import load_dotenv

from app.config import settings


load_dotenv()

# Build a concrete list of allowed origins for both CORS and Socket.IO
allowed_origins = [str(o) for o in settings.cors_origins]
if "http://localhost:5173" not in allowed_origins:
    allowed_origins.append("http://localhost:5173")
if "http://127.0.0.1:5173" not in allowed_origins:
    allowed_origins.append("http://127.0.0.1:5173")


# Create the Socket.IO server
sio = socketio.AsyncServer(
    async_mode='asgi',
    cors_allowed_origins=allowed_origins,
    ping_timeout=30,
    ping_interval=10,
    logger=True,
    engineio_logger=False
)


# Register routes and socket handlers in startup event
@asynccontextmanager
async def lifespan(app: FastAPI):

    # Init the async game obj
    from app.fastapi_game import FastAPIGame
    game_obj = FastAPIGame(sio, app)

    from app.ai_contract import VertexAI
    game_obj.ai_instance = VertexAI()

    # Register socket handlers
    from app.sockets import register_socket_handlers
    register_socket_handlers(sio, game_obj)

    # Make game_obj accessible to routes via app.state
    app.state.game_obj = game_obj

    # Register REST routes
    from app.routes import tutor, student, sessions
    app.include_router(tutor.router)
    app.include_router(student.router)
    app.include_router(sessions.router)

    print("FastAPI + SocketIO Initialized")
    print(f"Server ready on port {int(settings.port)}")

    yield
    # Shutdown (optional cleanup code)
    # await game_obj.stop_game()


# FastAPI app
app = FastAPI(
    title="Death by PM - Game API",
    description="Real-time PM quiz game platform",
    version="2.0.0",
    lifespan=lifespan,
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# expose settings for routes
app.state.settings = settings


# Basic health check endpoints
@app.get("/readyz")
async def health_check():
    return {"ok": True}

@app.get("/healthz")
async def healthz():
    return {"ok": True}


# Mount Socket.IO at its own path so
# lifespan remains on FastAPI app
socket_app = socketio.ASGIApp(sio)
app.mount("/socket.io", socket_app)


if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=int(settings.port),
        reload=True
    )
