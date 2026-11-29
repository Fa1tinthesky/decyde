from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DATA_DIR = BASE_DIR / "data"

STATIC_DIR = BASE_DIR / "static"

TEMPLATES_DIR = BASE_DIR / "templates"

BUOYS_FILE = DATA_DIR / "buoys.geojson"
CABLES_FILE = DATA_DIR / "cables.geojson"
COVERAGE_FILE = DATA_DIR / "coverage.geojson"

AIS_URL = "wss://stream.openwaters.io"