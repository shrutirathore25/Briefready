import os
from dotenv import load_dotenv

load_dotenv()

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "").strip().rstrip("/")
LLM_API_KEY = os.getenv("LLM_API_KEY", "").strip()
LLM_MODEL = os.getenv("LLM_MODEL", "").strip()
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "40"))
LLM_ENABLED = bool(LLM_BASE_URL and LLM_API_KEY and LLM_MODEL
                   and "paste_your_key" not in LLM_API_KEY)
