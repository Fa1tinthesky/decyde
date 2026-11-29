vessels = {}


def update_vessel(data):

    mmsi = data.get("mmsi")

    if mmsi is None:
        return

    lat = data.get("lat")
    lon = data.get("lon")

    if lat is None or lon is None:
        return

    try:
        lat = float(lat)
        lon = float(lon)
    except (ValueError, TypeError):
        return

    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return

    message = data.get("message") or {}

    vessel = {
        "mmsi": str(mmsi),
        "lat": lat,
        "lon": lon,
        "sog": message.get("Sog"),
        "cog": message.get("Cog"),
        "heading": message.get("TrueHeading"),
        "nav_status": message.get("NavigationalStatus"),
        "msg_type": data.get("msg_type"),
        "source": data.get("source"),
        "synthesized": data.get("synthesized", False),
    }

    vessels[str(mmsi)] = vessel

    return vessel


def get_vessel(mmsi):

    return vessels.get(str(mmsi))


def get_all_vessels():

    return list(vessels.values())