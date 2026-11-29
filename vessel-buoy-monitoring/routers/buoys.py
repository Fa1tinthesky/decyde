from fastapi import APIRouter, HTTPException

from services.geojson_service import load_geojson
from config.settings import BUOYS_FILE

router = APIRouter(prefix="/api", tags=["Buoys"])


@router.get("/buoys")
async def get_buoys():

    try:
        return load_geojson(BUOYS_FILE)

    except (FileNotFoundError, ValueError) as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )