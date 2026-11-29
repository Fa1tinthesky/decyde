from fastapi import APIRouter

from routers import ais
from services.live_service import load_index, snapshot
from services.vessel_service import get_all_vessels

router = APIRouter(prefix="/api", tags=["Live"])
index = load_index()


@router.get("/live")
async def live():
    """Compact live state for the replay page's Live tab (polled every few seconds)."""
    snap = snapshot(get_all_vessels(), index)
    snap["feed"] = ais.feed_status
    return snap
