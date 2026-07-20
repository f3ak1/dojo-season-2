from typing import Optional
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./app.db"
    EDINET_API_KEY: SecretStr = SecretStr("")
    APP_API_KEY: Optional[SecretStr] = None

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )


settings = Settings()

# Warn on missing EDINET_API_KEY (M-22)
if not settings.EDINET_API_KEY.get_secret_value().strip():
    import logging

    logging.getLogger(__name__).warning(
        "EDINET_API_KEY environment variable is not set or empty. EDINET reporting features will fail or behave unexpectedly."
    )
