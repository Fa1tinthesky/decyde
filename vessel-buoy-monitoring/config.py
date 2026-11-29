import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

AIS_API = "https://ais.openwaters.io/v1"
AIS_WS = "wss://ais.openwaters.io/v1/stream"

OPENWATERS_TOKEN = os.getenv("OPENWATERS_TOKEN", "").strip()

# Replace this with a real contact address.
USER_AGENT = "DECYDE/0.1 (contact: your-email@example.com)"

# Open Waters expects [[south, west, north, east]].
BALTIC_BBOX = [[53, 9, 66, 31]]

HTTP_TIMEOUT = 20


def get_ais_headers():
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    }

    if OPENWATERS_TOKEN:
        headers["Authorization"] = f"Bearer {OPENWATERS_TOKEN}"

    return headers
