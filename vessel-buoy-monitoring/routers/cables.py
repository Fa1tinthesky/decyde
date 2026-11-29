from fastapi import APIRouter, HTTPException

from services.geojson_service import load_geojson
from config.settings import CABLES_FILE

router = APIRouter(prefix="/api", tags=["Cables"])


@router.get("/cables")
async def get_cables():

    try:
        return load_geojson(CABLES_FILE)

    except (FileNotFoundError, ValueError) as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )