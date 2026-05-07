from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration for the BDTE backend."""

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # Database
    DATABASE_URL: str = "sqlite:///./bdte.db"

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # Entity-resolution thresholds
    AUTO_LINK_THRESHOLD: float = 0.90
    REVIEW_LOW: float = 0.65

    # Activity-classification windows
    ACTIVE_WINDOW_MONTHS: int = 18
    DORMANT_WINDOW_MONTHS: int = 24
    UTILITY_ACTIVE_THRESHOLD: float = 50.0  # kWh / ₹ whichever; synthetic
    UTILITY_RECENCY_MONTHS: int = 12

    # Timeline
    EVENT_TIMELINE_YEARS: int = 5

    # App
    APP_NAME: str = "Business Digital Twin Engine"
    APP_VERSION: str = "0.1.0"
    SEED_ON_STARTUP: bool = True
    ALLOW_ADMIN_RESEED: bool = True


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
