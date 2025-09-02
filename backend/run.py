from app import FlaskServer
import signal
import sys


# app = create_app()

def signal_handler(sig, frame):
    print('\nShutting down flask-socketio server...')
    sys.exit(0)

if __name__ == "__main__":
    signal.signal(signal.SIGINT, signal_handler)
    
    host = "0.0.0.0"
    port = 45231
    print(f"Starting Flask-SocketIO server on http://{host}:{port}")
    server = FlaskServer(host, port)

    try:
        # socketio.run(app, host=h, port=p, debug=True)
        server.run()
    except KeyboardInterrupt:
        print("Flask SocketIO server stopped.")