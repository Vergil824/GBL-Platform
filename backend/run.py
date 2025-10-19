import uvicorn
import os


host = "0.0.0.0"
port = int(os.getenv("PORT", 45231))


if __name__ == "__main__":
    print(f"Starting backend server on http://{host}:{port}")
    uvicorn.run(
        "app.main:socket_app",
        host=host,
        port=port,
        reload=True,
        log_level="info"
    )
