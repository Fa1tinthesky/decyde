import json

from pathlib import Path


def load_geojson(file_path: Path):

    if not file_path.exists():
        raise FileNotFoundError(
            f"Dataset not found: {file_path}"
        )

    with open(file_path, "r", encoding="utf-8") as file:
        data = json.load(file)

    if data.get("type") != "FeatureCollection":
        raise ValueError(
            f"Invalid GeoJSON FeatureCollection: {file_path}"
        )

    return data