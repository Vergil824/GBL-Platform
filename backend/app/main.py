from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import socketio
import uvicorn
from dotenv import load_dotenv
import os

from app.WebsocketPayload import WebsocketPayload
import game


load_dotenv()


# FastAPI app
app = FastAPI(
    title="Death by PM - Game API",
    description="Real-time PM quiz game platform",
    version="2.0.0"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",  # Vite dev server
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Create the Socket.IO server
sio = socketio.AsyncServer(
    async_mode='asgi',
    cors_allowed_origins='*',
    ping_timeout=30,
    ping_interval=10,
    logger=True,
    engineio_logger=False
)

game_obj: game.Game = None

# Basic health check endpoints
@app.get("/readyz")
async def health_check():
    return {"ok": True}

@app.get("/healthz")
async def healthz():
    return {"ok": True}


# Combine FastAPI with SocketIO
socket_app = socketio.ASGIApp(sio, app)


# Register routes and socket handlers in startup event
@app.on_event("startup")
async def startup_event():
    global game_obj

    # Init the async game obj
    from app.fastapi_game import FastAPIGame
    game_obj = FastAPIGame(sio, app)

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
    print(f"Server ready on port {os.getenv('PORT', 45231)}")


if __name__ == "__main__":
    uvicorn.run(
        "main:socket_app",
        host="0.0.0.0",
        port=int(os.getenv("PORT", 45231)),
        reload=True
    )
