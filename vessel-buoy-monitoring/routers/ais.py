
import asyncio
import json
import logging
import os
from pathlib import Path

import websockets
from dotenv import load_dotenv
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from services.vessel_service import (
    update_vessel,
    get_all_vessels,
)

# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

router = APIRouter(tags=["AIS"])

AIS_WS = "wss://ais.openwaters.io/v1/stream"

OPENWATERS_TOKEN = os.getenv("OPENWATERS_TOKEN", "").strip()

USER_AGENT = "DECADE/0.1 (contact: your-email@example.com)"

BALTIC_BBOX = [[53, 9, 66, 31]]

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("AIS")

# Connected browser clients
browser_clients: set[WebSocket] = set()

# Only one upstream connection
listener_task = None


# --------------------------------------------------
# HEADERS
# --------------------------------------------------

def get_ais_headers():

    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    }

    if OPENWATERS_TOKEN:
        headers["Authorization"] = f"Bearer {OPENWATERS_TOKEN}"

    return headers


# --------------------------------------------------
# BROADCAST TO BROWSERS
# --------------------------------------------------

async def broadcast(data):

    disconnected = []

    for client in list(browser_clients):

        try:
            await client.send_json(data)

        except Exception:
            disconnected.append(client)

    for client in disconnected:
        browser_clients.discard(client)


# --------------------------------------------------
# OPEN WATERS CONNECTION
# --------------------------------------------------

async def openwaters_listener():

    retry_delay = 1

    while True:

        try:

            logger.info("Connecting to Open Waters...")

            async with websockets.connect(
                AIS_WS,
                additional_headers=get_ais_headers(),
                ping_interval=20,
                ping_timeout=20,
                close_timeout=5,
                max_size=2 * 1024 * 1024,
            ) as ais_ws:

                logger.info("Connected to Open Waters")

                await broadcast({
                    "type": "connection_status",
                    "status": "connected",
                })

                subscription = {
                    "type": "subscribe",
                    "bbox": BALTIC_BBOX,
                    "snapshot": True,
                }

                await ais_ws.send(json.dumps(subscription))

                logger.info("Subscription sent: %s", subscription)

                retry_delay = 1

                async for message in ais_ws:

                    try:
                        data = json.loads(message)

                    except json.JSONDecodeError:
                        logger.warning("Invalid JSON received")
                        continue

                    message_type = data.get("type")

                    # ----------------------------------
                    # WELCOME
                    # ----------------------------------

                    if message_type == "welcome":

                        logger.info(
                            "ACCESS ROLE: %s",
                            data.get("role"),
                        )

                        logger.info(
                            "ACCESS LIMITS: %s",
                            data.get("limits"),
                        )

                    # ----------------------------------
                    # ERRORS
                    # ----------------------------------

                    elif message_type == "error":

                        logger.error("AIS subscription error: %s", data)

                        await broadcast({
                            "type": "connection_status",
                            "status": "error",
                            "message": data.get(
                                "error",
                                "AIS subscription failed",
                            ),
                        })

                        await ais_ws.close()
                        break

                    # ----------------------------------
                    # VESSEL EVENTS
                    # ----------------------------------

                    elif message_type == "event":

                        vessel = update_vessel(data)

                        if vessel:

                            await broadcast({
                                "type": "event",
                                **vessel,
                            })

        except asyncio.CancelledError:
            raise

        except Exception as exc:

            await broadcast({
                "type": "connection_status",
                "status": "reconnecting",
                "message": str(exc),
            })

        await asyncio.sleep(retry_delay)

        retry_delay = min(retry_delay * 2, 30)


# --------------------------------------------------
# BROWSER WEBSOCKET
# --------------------------------------------------

@router.websocket("/ws/ais")
async def ais_websocket(websocket: WebSocket):

    global listener_task

    await websocket.accept()

    browser_clients.add(websocket)

    logger.info("Browser connected")

    try:

        await websocket.send_json({
            "type": "connection_status",
            "status": "connected",
        })

        # Start Open Waters listener only once.
        if listener_task is None or listener_task.done():

            listener_task = asyncio.create_task(
                openwaters_listener()
            )

        # Send vessels already received before this browser connected.
        for vessel in get_all_vessels():

            await websocket.send_json({
                "type": "event",
                **vessel,
            })

        # Keep browser connection alive.
        while True:
            await websocket.receive_text()

    finally:

        browser_clients.discard(websocket)
