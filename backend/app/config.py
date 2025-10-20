from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import AnyHttpUrl
from typing import List, Optional

class Settings(BaseSettings):
    secret_key: str
    tutor_key: str = "test-key"
    google_cloud_api_key: Optional[str] = None
    cors_origins: List[AnyHttpUrl] = ["http://localhost:5173"]
    port: int = 45231
    google_application_credentials: Optional[str] = None
    
    model_config = SettingsConfigDict(env_file=".env", case_sensitive=False)


settings = Settings()
