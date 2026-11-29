from fastapi import APIRouter

from routers import ais
from services.gnss_service import galileo_status, jamming
from services.live_service import load_index, snapshot
from services.vessel_service import get_all_vessels

router = APIRouter(prefix="/api", tags=["Live"])
index = load_index()


@router.get("/live")
async def live():
    """Compact live state for the replay page's Live tab (polled every few seconds)."""
    snap = snapshot(get_all_vessels(), index)
    snap["feed"] = ais.feed_status
    snap["galileo"] = await galileo_status()
    jam = await jamming(index.rows)
    snap["jam"] = jam and {"date": jam["date"], "buoys": jam["buoys"], "high": jam["high"]}
    return snap


@router.get("/jamming")
async def jamming_cells():
    """Yesterday's GNSS interference cells over the Baltic (gpsjam.org), for the map layer."""
    jam = await jamming(index.rows)
    return {"date": jam["date"], "cells": [{"level": c["level"], "poly": c["poly"]} for c in jam["cells"]]} if jam else {"date": None, "cells": []}
