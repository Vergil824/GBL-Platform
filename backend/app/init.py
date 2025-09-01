import os
from dotenv import load_dotenv
from flask import Flask
from flask_socketio import SocketIO

load_dotenv()

socketio = SocketIO(cors_allowed_origins="*")

def create_app():
    app = Flask(__name__)
    app.config["SQLALCHEMY_DATABASE_URI"] = os.getenv("DATABASE_URL", "sqlite:///gbl.sqlite3")
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    app.config["SECRET_KEY"] = os.getenv("SECRET_KEY")

    if not app.config["SECRET_KEY"]:
        raise ValueError("SECRET_KEY is not set for Flask application - Let Niklas know to get access to key.")

    @app.get("/healthz")
    def healthz():
        return {"ok": True}

    @app.get("/readyz")
    def readyz():
        return {"ok": True}

    # Register routes as blueprints
    from app.routes.sessions import bp as sessions_bp
    from app.routes.tutor import bp as tutor_bp
    from app.routes.student import bp as student_bp

    app.register_blueprint(sessions_bp)
    app.register_blueprint(tutor_bp)
    app.register_blueprint(student_bp)

    socketio.init_app(app)
    return app
