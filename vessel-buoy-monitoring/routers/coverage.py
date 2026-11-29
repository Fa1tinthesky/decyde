from fastapi import APIRouter, HTTPException

from services.geojson_service import load_geojson
from config.settings import COVERAGE_FILE

router = APIRouter(prefix="/api", tags=["Coverage"])


@router.get("/coverage")
async def get_coverage():

    try:
        return load_geojson(COVERAGE_FILE)

    except (FileNotFoundError, ValueError) as error:
        raise HTTPException(
            status_code=500,
            detail=str(error)
        )