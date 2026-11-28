#!/usr/bin/env python3
"""Cable Watch -> Verhaert Connect (AllThingsTalk) bridge.

    python3 cablewatch_att.py setup   # create the assets on the device (safe to re-run)
    python3 cablewatch_att.py demo    # send a test escalation 0 -> 3 so a phone rule can fire
    python3 cablewatch_att.py clear   # reset to level 0

Reads ATT_DEVICE_ID and ATT_TOKEN from .env next to this file.
"""
import json, os, sys, time, urllib.request, urllib.error

API = "https://verhaert.allthingstalk.io"
HERE = os.path.dirname(os.path.abspath(__file__))
LEVELS = ["CLEAR", "WATCH", "WARNING", "ALERT"]

ASSETS = {
    "alert_level": {"title": "Alert level", "profile": {"type": "integer", "minimum": 0, "maximum": 3,
                    "threshold": [{"title": "watch", "value": 1}, {"title": "warning", "value": 2}, {"title": "alert", "value": 3}]}},
    "alert_message": {"title": "Alert message", "profile": {"type": "string"}},
    "ships_over_cable": {"title": "Ships over cable", "profile": {"type": "integer", "minimum": 0}},
    "nearest_ship": {"title": "Nearest ship", "profile": {"type": "object", "properties": {
        "name": {"type": "string"}, "mmsi": {"type": "integer"}, "dist_km": {"type": "number"},
        "sog_kn": {"type": "number"}, "minutes_over_cable": {"type": "integer"}}}},
    "ship_location": {"title": "Ship location", "profile": {"type": "object", "properties": {
        "latitude": {"type": "number"}, "longitude": {"type": "number"}}}},
}


def load_env():
    env = {}
    with open(os.path.join(HERE, ".env")) as f:
        for line in f:
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"')
    for k in ("ATT_DEVICE_ID", "ATT_TOKEN"):
        if not env.get(k) or env[k].startswith("paste"):
            sys.exit(f"Fill in {k} in {HERE}/.env first")
    return env["ATT_DEVICE_ID"], env["ATT_TOKEN"]


def call(method, path, body, token):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode(),
                                 headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} -> HTTP {e.code}: {e.read().decode()[:300]}")


def publish(dev, token, level, ships, ship=None, lat=None, lon=None, msg=None):
    """One request updates every asset; this is what the live detector will call."""
    state = {"alert_level": {"value": level}, "ships_over_cable": {"value": ships},
             "alert_message": {"value": msg or LEVELS[level]}}
    if ship:
        state["nearest_ship"] = {"value": ship}
    if lat is not None:
        state["ship_location"] = {"value": {"latitude": lat, "longitude": lon}}
    call("PUT", f"/device/{dev}/state", state, token)


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "setup"
    dev, token = load_env()
    if cmd == "setup":
        for name, a in ASSETS.items():
            call("PUT", f"/device/{dev}/asset/{name}", {"is": "sensor", **a}, token)
            print("asset ok:", name)
    elif cmd == "demo":
        # TEST values to wire up the rule, not real AIS data
        steps = [(0, 0, None), (1, 1, (12.0, 9.5, 0)), (2, 1, (0.8, 3.1, 25)), (3, 1, (0.1, 1.2, 70))]
        for level, ships, s in steps:
            ship = {"name": "DEMO SHIP", "mmsi": 0, "dist_km": s[0], "sog_kn": s[1], "minutes_over_cable": s[2]} if s else None
            msg = f"{LEVELS[level]}: DEMO SHIP {s[0]} km from C-Lion1, {s[1]} kn, {s[2]} min over cable" if s else "CLEAR"
            publish(dev, token, level, ships, ship, 59.9 if s else None, 21.5, msg)
            print("sent", msg)
            time.sleep(5)
    elif cmd == "clear":
        publish(dev, token, 0, 0)
        print("sent CLEAR")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
