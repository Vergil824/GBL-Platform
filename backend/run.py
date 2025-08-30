from app import create_app, socketio
import signal
import sys

app = create_app()

def signal_handler(sig, frame):
    print('\nShutting down flask-socketio server...')
    sys.exit(0)

if __name__ == "__main__":
    signal.signal(signal.SIGINT, signal_handler)
    try:
        print("Starting Flask-SocketIO server on http://localhost:5000")
        socketio.run(app, host="0.0.0.0", port=5000, debug=True)
    except KeyboardInterrupt:
        print("Flask SocketIO server stopped.")