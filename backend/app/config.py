from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = BACKEND_DIR.parent
PROMPTS_DIR = ROOT_DIR / "prompts"
KNOWLEDGE_DIR = ROOT_DIR / "knowledge"

# Название продукта ещё не выбрано — меняется только здесь
PRODUCT_NAME = "Тренер"
PRODUCT_SLUG = "pdlc-coach"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_timeout: float = 60

    database_url: str = f"sqlite:///{BACKEND_DIR / 'pdlc_coach.db'}"


settings = Settings()
