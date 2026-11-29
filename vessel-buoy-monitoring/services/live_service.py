"""Live view for the replay page: which ships are inside buoy coverage, and which look suspicious.

Coverage: a ship is covered when it is within DETECT_M of a modelled buoy (data/README.txt: 1500 m).
Flag rule (WATCH): a cargo ship or tanker with a fresh position, slow (< SLOW_KN) or at anchor,
inside coverage. Moored ships are skipped. Still missing: an anchorage-zone rule, so ships waiting
in official anchorages near cable landings will be flagged too.
"""
import json
import math
import time
from pathlib import Path

BUOYS_FILE = Path(__file__).resolve().parent.parent.parent / "graphics" / "data" / "buoys.json"
DETECT_M = 1500
SLOW_KN = 3.0
FLAG_MAX_AGE_S = 30 * 60  # a slow ship seen an hour ago says nothing about now
SHOW_MAX_AGE_S = 6 * 3600  # older snapshot positions are not drawn at all
CELL = 0.02  # grid cell in degrees latitude (~2.2 km), wider than DETECT_M so neighbours suffice
NAV_STATUS = {0: "under way", 1: "at anchor", 2: "not under command", 3: "restricted", 5: "moored", 15: "status unknown"}


def type_label(t):
    if isinstance(t, int) and 70 <= t <= 79:
        return "Cargo ship"
    if isinstance(t, int) and 80 <= t <= 89:
        return "Tanker"
    return None


class BuoyIndex:
    """Grid lookup over the buoy network: nearest buoy within DETECT_M in O(1)."""

    def __init__(self, data):
        self.cables = data["cables"]
        self.count = len(data["b"])
        self.rows = data["b"]
        self.grid = {}
        for lat, lon, ci in data["b"]:
            self.grid.setdefault(self._cell(lat, lon), []).append((lat, lon, ci))

    @staticmethod
    def _cell(lat, lon):
        return int(math.floor(lat / CELL)), int(math.floor(lon / (CELL * 2)))  # lon cells twice as wide (cos 55-60 deg ~ 0.5)

    def nearest(self, lat, lon):
        """(distance_m, cable_name) of the nearest buoy within DETECT_M, else None."""
        ci, cj = self._cell(lat, lon)
        k = math.cos(math.radians(lat))
        best = None
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for blat, blon, cable in self.grid.get((ci + di, cj + dj), ()):
                    d = math.hypot((blat - lat) * 111_195, (blon - lon) * 111_195 * k)
                    if d <= DETECT_M and (best is None or d < best[0]):
                        best = (d, self.cables[cable])
        return best


def load_index(path=BUOYS_FILE):
    return BuoyIndex(json.loads(Path(path).read_text()))


def flag_reason(v, now):
    """Why this ship deserves a WATCH flag, judged on behaviour alone (coverage is checked by the caller)."""
    kind = type_label(v.get("ship_type"))
    t = v.get("pos_time")
    if kind is None or t is None or now - t > FLAG_MAX_AGE_S or v.get("nav_status") == 5:
        return None
    sog = v.get("sog")
    if v.get("nav_status") == 1:
        return f"{kind} at anchor"
    if sog is not None and sog < SLOW_KN:
        return f"{kind} at {sog:.1f} kn"
    return None


def snapshot(vessels, index, now=None):
    now = time.time() if now is None else now
    ships, flags, covered = [], [], 0
    for v in vessels:
        t = v.get("pos_time")
        if t is None or now - t > SHOW_MAX_AGE_S:
            continue
        near = index.nearest(v["lat"], v["lon"])
        state = 0
        if near:
            covered += 1
            state = 1
            reason = flag_reason(v, now)
            if reason:
                state = 2
                flags.append({
                    "mmsi": v["mmsi"], "name": v.get("name") or f"MMSI {v['mmsi']}", "reason": reason,
                    "status": NAV_STATUS.get(v.get("nav_status"), ""), "sog": v.get("sog"),
                    "distM": round(near[0]), "cable": near[1], "lat": v["lat"], "lon": v["lon"],
                    "ageMin": round((now - t) / 60), "time": time.strftime("%H:%M", time.gmtime(t)),
                })
        ships.append([round(v["lat"], 4), round(v["lon"], 4), state])
    flags.sort(key=lambda f: (f["ageMin"], f["distM"]))  # newest, closest first
    return {
        "time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)),
        "ships": ships,
        "flags": flags,
        "stats": {"tracked": len(vessels), "fresh": len(ships), "inCoverage": covered, "flagged": len(flags), "buoys": index.count},
    }
