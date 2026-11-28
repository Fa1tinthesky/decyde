#!/usr/bin/env python3
"""Write graphics/att-config.js (window.ATT) from att/.env for the replay's live push.
The output holds the device token: it is gitignored and must never be published."""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "graphics", "att-config.js")

env = {}
with open(os.path.join(HERE, ".env")) as f:
    for line in f:
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
dev, tok = env.get("ATT_DEVICE_ID", ""), env.get("ATT_TOKEN", "")
if not dev or not tok or dev.startswith("paste") or tok.startswith("paste"):
    sys.exit("att/.env is missing ATT_DEVICE_ID or ATT_TOKEN")
with open(OUT, "w") as f:
    f.write("window.ATT = " + json.dumps({"deviceId": dev, "token": tok}) + ";\n")
print(f"wrote {os.path.relpath(OUT)} (device …{dev[-4:]}, token hidden)")
