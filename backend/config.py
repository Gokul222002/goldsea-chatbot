import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

# Safely load local .env if python-dotenv is available
try:
    from dotenv import load_dotenv
    load_dotenv(BASE_DIR / ".env")
except ImportError:
    pass

def get_port() -> int:
    raw = os.environ.get("PORT", "").strip()
    if raw.isdigit():
        return int(raw)
    return 8080

PORT = get_port()
HOST = os.environ.get("HOST", "0.0.0.0").strip() or "0.0.0.0"
ENVIRONMENT = os.environ.get("ENVIRONMENT", "development").strip().lower() or "development"

# Base URL for public links (in production: live Render URL)
APP_BASE_URL = os.environ.get("APP_BASE_URL", "").strip().rstrip("/")
if not APP_BASE_URL:
    APP_BASE_URL = f"http://localhost:{PORT}"

# Secret Key (32+ bytes for signing session cookies and CSRF tokens)
SECRET_KEY = os.environ.get("SECRET_KEY", "").strip()
if not SECRET_KEY and ENVIRONMENT != "production":
    SECRET_KEY = "94b3a81eaa387e2e9da652e92b1b3e8bbf2de29f7a466e7841c13faefe9dc8d1"

# Database connection URL
# Render / Supabase / Neon provides postgres:// or postgresql://
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg2://", 1)
elif DATABASE_URL.startswith("postgresql://") and not DATABASE_URL.startswith("postgresql+"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)

DATABASE_PATH = os.environ.get("DATABASE_PATH", str(BASE_DIR / "data" / "goldsea.db")).strip()
if not DATABASE_URL:
    if ENVIRONMENT == "production":
        DATABASE_URL = ""  # Will trigger production validation error
    else:
        # Normalize local SQLite path
        db_p = Path(DATABASE_PATH)
        db_p.parent.mkdir(parents=True, exist_ok=True)
        # Use absolute path for sqlite url so tests and subdirectories resolve properly
        DATABASE_URL = f"sqlite:///{db_p.resolve().as_posix()}"

# Email Service Configuration
EMAIL_BACKEND = os.environ.get("EMAIL_BACKEND", "").strip().lower()
EMAIL_FROM = os.environ.get("EMAIL_FROM", "noreply@goldsea.ai").strip()

SMTP_HOST = os.environ.get("SMTP_HOST", "").strip()
SMTP_PORT = int(os.environ.get("SMTP_PORT", "587").strip() or 587)
SMTP_USER = os.environ.get("SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("SMTP_PASS", "").strip()
SMTP_TLS = os.environ.get("SMTP_TLS", "true").strip().lower() in ("true", "1", "yes")

RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "").strip()
BREVO_API_KEY = os.environ.get("BREVO_API_KEY", "").strip()

# If backend not explicitly set, determine from available credentials
if not EMAIL_BACKEND:
    if SMTP_HOST and SMTP_USER and SMTP_PASS:
        EMAIL_BACKEND = "smtp"
    elif RESEND_API_KEY:
        EMAIL_BACKEND = "resend"
    elif BREVO_API_KEY:
        EMAIL_BACKEND = "brevo"
    elif ENVIRONMENT != "production":
        EMAIL_BACKEND = "console"
    else:
        EMAIL_BACKEND = ""

# LLM Keys
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", os.environ.get("GOOGLE_API_KEY", "")).strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-flash-lite-latest").strip()

GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile").strip()

OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini").strip()

OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "").strip()
OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "google/gemini-3.1-flash-lite").strip()

# Default fallback timezone when a client does not send its IANA timezone
DEFAULT_TIMEZONE = os.environ.get("DEFAULT_TIMEZONE", "UTC").strip() or "UTC"

# Optional external search API keys (if set, used ahead of free DuckDuckGo ddgs engine)
TAVILY_API_KEY = os.environ.get("TAVILY_API_KEY", "").strip()
BRAVE_SEARCH_API_KEY = os.environ.get("BRAVE_SEARCH_API_KEY", "").strip()

# Realtime Voice (Gemini Live API + STT->LLM->TTS Fallback) Configuration
# VOICE_MINUTES_PER_DAY=0 means unlimited daily voice minutes (default).
GEMINI_LIVE_MODEL = os.environ.get("GEMINI_LIVE_MODEL", "gemini-3.1-flash-live-preview").strip()
VOICE_MINUTES_PER_DAY = int(os.environ.get("VOICE_MINUTES_PER_DAY", "0").strip() or 0)
VOICE_MAX_SESSION_SECONDS = int(os.environ.get("VOICE_MAX_SESSION_SECONDS", "3600").strip() or 3600)
VOICE_IDLE_TIMEOUT_SECONDS = int(os.environ.get("VOICE_IDLE_TIMEOUT_SECONDS", "60").strip() or 60)
VOICE_TICKET_TTL_SECONDS = int(os.environ.get("VOICE_TICKET_TTL_SECONDS", "60").strip() or 60)

VOICE_CATALOG = [
    {
        "id": "Kore",
        "name": "Maya",
        "gender": "female",
        "tone": "Warm",
        "description": "Warm, clear, and naturally expressive",
    },
    {
        "id": "Aoede",
        "name": "Aria",
        "gender": "female",
        "tone": "Calm",
        "description": "Calm, soothing, and relaxed delivery",
    },
    {
        "id": "Leda",
        "name": "Nila",
        "gender": "female",
        "tone": "Energetic",
        "description": "Bright, cheerful, and friendly tone",
    },
    {
        "id": "Orus",
        "name": "John",
        "gender": "male",
        "tone": "Deep",
        "description": "Deep, steady, and reassuring voice",
    },
    {
        "id": "Puck",
        "name": "Henry",
        "gender": "male",
        "tone": "Friendly",
        "description": "Upbeat, warm, and conversational",
    },
]

VOICE_LANGUAGES = [
    {"id": "auto", "label": "Auto-detect", "native": "Auto"},
    {"id": "en", "label": "English", "native": "English"},
    {"id": "ta", "label": "Tamil", "native": "தமிழ்"},
    {"id": "hi", "label": "Hindi", "native": "हिन्दी"},
]

APP_NAME = "GoldSea AI Chatbot"
APP_VERSION = "2.1.0"

def validate_production_config():
    """
    Validates required production environment variables.
    Fails fast with clear descriptive error messages naming any missing variable.
    Never silently falls back to SQLite or console email in production.
    """
    if ENVIRONMENT != "production":
        return

    missing = []

    if not SECRET_KEY or len(SECRET_KEY) < 32:
        missing.append("SECRET_KEY (must be a secure random string of at least 32 characters)")

    if not DATABASE_URL or not (DATABASE_URL.startswith("postgresql://") or DATABASE_URL.startswith("postgresql+psycopg2://")):
        missing.append("DATABASE_URL (must be a valid PostgreSQL connection string starting with postgresql://; SQLite is prohibited in production)")

    has_smtp = bool(SMTP_HOST and SMTP_USER and SMTP_PASS and EMAIL_FROM)
    has_resend = bool(RESEND_API_KEY and EMAIL_FROM)
    has_brevo = bool(BREVO_API_KEY and EMAIL_FROM)
    if not (has_smtp or has_resend or has_brevo):
        missing.append("Email Provider: Set SMTP (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM) OR Resend (RESEND_API_KEY, EMAIL_FROM) OR Brevo (BREVO_API_KEY, EMAIL_FROM)")

    if EMAIL_BACKEND == "console":
        missing.append("EMAIL_BACKEND cannot be 'console' in production; configure live SMTP, Resend, or Brevo")

    if not APP_BASE_URL or not APP_BASE_URL.startswith("http"):
        missing.append("APP_BASE_URL (must be set to your live Render application URL, e.g. https://goldsea-chatbot.onrender.com)")

    if missing:
        error_lines = ["\n[CRITICAL CONFIGURATION ERROR] Missing required production environment variables:"]
        for idx, item in enumerate(missing, 1):
            error_lines.append(f"  {idx}. {item}")
        error_lines.append("\nThe application has failed fast on startup to prevent data loss or insecure execution.\n")
        raise RuntimeError("\n".join(error_lines))
