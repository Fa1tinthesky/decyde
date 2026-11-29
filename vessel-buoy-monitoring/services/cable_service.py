
import json
from functools import lru_cache

from config import GEOJSON_PATH


@lru_cache(maxsize=1)
def load_cables():
    if not GEOJSON_PATH.exists():
        raise FileNotFoundError(
            f"GeoJSON file not found: {GEOJSON_PATH}"
        )

    with open(GEOJSON_PATH, "r", encoding="utf-8") as file:
        data = json.load(file)

    if data.get("type") != "FeatureCollection":
        raise ValueError("Expected a GeoJSON FeatureCollection")

    for feature in data.get("features", []):
        properties = feature.setdefault("properties", {})
        properties["cable_type"] = classify_cable(properties)

    return data


def classify_cable(properties):
    values = " ".join(
        str(value).lower()
        for value in properties.values()
        if value is not None
    )

    telecom_terms = (
        "telecom", "telecommunication", "fiber",
        "fibre", "optical", "communication"
    )

    power_terms = (
        "power", "electric", "electricity",
        "energy", "hvdc"
    )

    if any(term in values for term in telecom_terms):
        return "telecom"

    if any(term in values for term in power_terms):
        return "power"

    return "unknown"


def get_cable_geojson(cable_type=None):
    data = load_cables()

    if cable_type:
        cable_type = cable_type.lower()

        if cable_type not in ("telecom", "power", "unknown"):
            raise ValueError("Invalid cable type")

        features = [
            feature
            for feature in data["features"]
            if feature["properties"]["cable_type"] == cable_type
        ]
    else:
        features = data["features"]

    return {
        "type": "FeatureCollection",
        "features": features
    }


def get_cable_summary():
    data = load_cables()

    counts = {
        "telecom": 0,
        "power": 0,
        "unknown": 0
    }

    for feature in data["features"]:
        cable_type = feature["properties"]["cable_type"]
        counts[cable_type] += 1

    return {
        "total_features": len(data["features"]),
        **counts
    }
