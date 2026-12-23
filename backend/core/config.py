from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    database_url: str
    redis_url: str
    auth_api_url: str
    offload_api_url: str

    minio_api_url: str
    minio_root_user: str
    minio_root_password: str
    minio_secure: bool

    cookie_key: str
    cookie_secure: bool = True

    openai_api_key: str = ""
    openai_api_url: str = ""
    openai_default_model: str = "gpt-5.5"

    allowed_origins: list[str]
    max_upload_size_bytes: int = 50 * 1024 * 1024

    lite_llm_base_url: str = ""
    lite_llm_api_key: str = ""
    lite_llm_embedding_model: str = "qwen3-embedding-0.6b"
    lite_llm_chat_model: str = "qwen3.6-35b-a3b"
    lite_llm_chat_timeout_seconds: float = 180.0

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
