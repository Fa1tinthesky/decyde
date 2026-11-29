from fastapi import APIRouter, HTTPException

from services.vessel_service import (
    get_vessel,
    get_all_vessels,
)

router = APIRouter(prefix="/api", tags=["Vessels"])


@router.get("/vessels")
async def vessels():

    return get_all_vessels()


@router.get("/vessel/{mmsi}")
async def vessel_details(mmsi: str):

    vessel = get_vessel(mmsi)

    if vessel is None:
        raise HTTPException(
            status_code=404,
            detail="Vessel not found"
        )

    return vessel