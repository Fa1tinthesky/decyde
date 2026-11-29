"""Galileo and GNSS-interference context for the Live tab.

- Galileo status: galmon.eu's public satellite feed. Counts Galileo E1 signals seen in the last
  10 minutes, how many are healthy, and how many are transmitting OSNMA (authenticated navigation
  data, which our buoys use so a spoofer cannot fake their position or time).
- GNSS interference: gpsjam.org's daily map, built from aircraft (ADS-B) reporting degraded GNSS
  in H3 cells. All constellations, not Galileo-only, and one day old: it shows where buoys must
  expect jamming, not what happens this minute.
"""
import csv
import gzip
import io
import time
from datetime import datetime, timedelta, timezone

import h3
import httpx

GALMON_URL = "https://galmon.eu/svs.json"
GPSJAM_URL = "https://gpsjam.org/data/{day}-h3_4.csv"
BALTIC = (53.5, 9.5, 66.0, 30.5)  # south, west, north, east
FRESH_S = 600
GALILEO_TTL_S = 60
HEADERS = {"User-Agent": "CableWatch-demo/0.1"}

_galileo = {"at": 0.0, "data": None}
_jam = {"day": None, "data": None, "tried": 0.0}


def galileo_counts(svs):
    """Galileo E1 signals (one per satellite) seen in the last FRESH_S seconds."""
    sig = [v for v in svs.values() if v.get("gnssid") == 2 and v.get("sigid") == 1 and v.get("last-seen-s", 1e12) < FRESH_S]
    return {
        "seen": len(sig),
        "healthy": sum(1 for v in sig if str(v.get("health", "")).startswith("ok")),
        "osnma": sum(1 for v in sig if v.get("osnma")),
    }


def jam_cells(csv_text, bbox=BALTIC):
    """Cells inside bbox with more than 2 % of aircraft reporting bad GNSS (gpsjam's scale: >10 % = high)."""
    s, w, n, e = bbox
    out = []
    for row in csv.DictReader(io.StringIO(csv_text)):
        good, bad = int(row["count_good_aircraft"]), int(row["count_bad_aircraft"])
        if good + bad == 0:
            continue
        ratio = bad / (good + bad)
        lat, lon = h3.cell_to_latlng(row["hex"])
        if ratio <= 0.02 or not (s <= lat <= n and w <= lon <= e):
            continue
        out.append({
            "hex": row["hex"], "level": 2 if ratio > 0.10 else 1, "ratio": round(ratio, 2),
            "poly": [[round(a, 3), round(b, 3)] for a, b in h3.cell_to_boundary(row["hex"])],
        })
    return out


def buoys_in_jam(buoys, cells):
    """How many buoys sit inside a high-interference cell."""
    high = {c["hex"] for c in cells if c["level"] == 2}
    if not high:
        return 0
    res = h3.get_resolution(next(iter(high)))
    return sum(1 for lat, lon, _ in buoys if h3.latlng_to_cell(lat, lon, res) in high)


async def galileo_status():
    """Cached for GALILEO_TTL_S; None while galmon is unreachable (the Live tab then says so)."""
    if time.time() - _galileo["at"] > GALILEO_TTL_S:
        _galileo["at"] = time.time()  # also throttles retries when galmon is down
        try:
            async with httpx.AsyncClient(timeout=10, headers=HEADERS) as client:
                r = await client.get(GALMON_URL)
                r.raise_for_status()
                _galileo["data"] = galileo_counts(r.json())
        except (httpx.HTTPError, ValueError):
            pass  # keep the last good counts
    return _galileo["data"]


async def jamming(buoys):
    """Yesterday's map (today's is incomplete), falling back one more day; fetched once per day."""
    today = datetime.now(timezone.utc).date()
    if _jam["day"] == today or time.time() - _jam["tried"] < 300:  # done today, or retry a failed fetch every 5 min
        return _jam["data"]
    _jam["tried"] = time.time()
    async with httpx.AsyncClient(timeout=20, headers=HEADERS) as client:
        for back in (1, 2):
            day = (today - timedelta(days=back)).isoformat()
            try:
                r = await client.get(GPSJAM_URL.format(day=day))
                if r.status_code != 200:
                    continue
                raw = r.content
                text = (gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw).decode()
                cells = jam_cells(text)
                _jam["day"] = today
                _jam["data"] = {"date": day, "cells": cells, "buoys": buoys_in_jam(buoys, cells),
                                "high": sum(1 for c in cells if c["level"] == 2)}
                break
            except (httpx.HTTPError, OSError, ValueError, KeyError):
                continue
    return _jam["data"]
