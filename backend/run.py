from app import FlaskServer
import signal


host = "0.0.0.0"
port = 45231

print(f"Starting Flask-SocketIO server on http://{host}:{port}")
server = FlaskServer(host, port)


def handle_signal(sig, frame):
    print('\nShutting down flask-socketio server...')
    server.socketio.stop() # let eventlet/gevent stop


if __name__ == "__main__":
    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)
    server.run()
