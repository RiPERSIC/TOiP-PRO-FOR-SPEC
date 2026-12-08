from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')
    database_url: str = 'postgresql://toir:toir-local@localhost:5432/toir'
    jwt_secret: str  # Required: create with python -c "import secrets; print(secrets.token_hex(32))"
    cors_origins: str = 'http://localhost:5173,http://localhost:3000'
    public_api_url: str = 'http://localhost:8000'
    rate_limit: int = 100
    login_rate_limit: int = 10
    pdf_font: str = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'


settings = Settings()
if len(settings.jwt_secret) < 32 or settings.jwt_secret.startswith('REPLACE_'):
    raise RuntimeError('JWT_SECRET must be at least 32 characters')
