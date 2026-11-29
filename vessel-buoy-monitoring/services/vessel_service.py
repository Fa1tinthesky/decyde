"""Latest known state per vessel, merged from Open Waters AIS events.

Position reports carry kinematics (speed, course, status); static data carries name and type.
They arrive as separate events, so each one only updates its own fields: a static-data event
must not wipe the speed the last position report gave.
"""
import re
from datetime import datetime, timezone

vessels = {}

POSITION_TYPES = {
    "PositionReport", "StandardClassBPositionReport", "ExtendedClassBPositionReport", "LongRangeAisBroadcastMessage",
}
STATIC_TYPES = {"ShipStaticData", "StaticDataReport", "ExtendedClassBPositionReport"}


def parse_time(value):
    """Open Waters times look like 2026-11-29T11:32:36.812324371Z; keep microseconds, drop the rest."""
    if not value:
        return None
    try:
        value = re.sub(r"(\.\d{6})\d+", r"\1", str(value)).replace("Z", "+00:00")
        t = datetime.fromisoformat(value)
        return t if t.tzinfo else t.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def update_vessel(data):
    msg_type = data.get("msg_type")
    if msg_type not in POSITION_TYPES and msg_type not in STATIC_TYPES:
        return None  # base stations, aids to navigation: not vessels

    mmsi = data.get("mmsi")
    if mmsi is None:
        return None
    try:
        lat, lon = float(data.get("lat")), float(data.get("lon"))
    except (TypeError, ValueError):
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None

    message = data.get("message") or {}
    v = vessels.setdefault(str(mmsi), {"mmsi": str(mmsi), "lat": lat, "lon": lon, "pos_time": None})  # epoch seconds, so the legacy websocket can still send it as JSON

    if msg_type in POSITION_TYPES:
        t = parse_time(data.get("time"))
        t = t.timestamp() if t else None
        if v["pos_time"] is None or t is None or t >= v["pos_time"]:  # snapshot and live events can arrive out of order
            v.update(lat=lat, lon=lon, pos_time=t, sog=message.get("Sog"), cog=message.get("Cog"),
                     heading=message.get("TrueHeading"), source=data.get("source"))
            if "NavigationalStatus" in message:
                v["nav_status"] = message.get("NavigationalStatus")
    if msg_type in STATIC_TYPES:
        if message.get("Name"):
            v["name"] = message["Name"].strip()
        if message.get("Type"):
            v["ship_type"] = message["Type"]
        if message.get("Destination"):
            v["destination"] = message["Destination"].strip()
    return v


def get_vessel(mmsi):
    return vessels.get(str(mmsi))


def get_all_vessels():
    return list(vessels.values())
