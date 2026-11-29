"""Shrink data/buoys.geojson (19 MB, cable attributes copied onto every point) to graphics/data/buoys.json.

Output: {"cables": [name, ...], "b": [[lat, lon, cable_index], ...]}. The browser draws it and
services/live_service.py indexes it, so both read the same small file.
Run again whenever data/buoys.geojson changes:  python3 prepare_buoys.py
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "data" / "buoys.geojson"
OUT = HERE.parent / "graphics" / "data" / "buoys.json"


def main():
    cables, index, rows = [], {}, []
    for f in json.loads(SRC.read_text())["features"]:
        lon, lat = f["geometry"]["coordinates"][:2]
        p = f["properties"]
        name = p.get("name") or p.get("seamark:name") or p.get("operator") or "Unnamed cable"
        if name not in index:
            index[name] = len(cables)
            cables.append(name)
        rows.append([round(lat, 5), round(lon, 5), index[name]])
    OUT.write_text(json.dumps({"cables": cables, "b": rows}, separators=(",", ":")))
    print(f"{len(rows)} buoys, {len(cables)} cable names -> {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
