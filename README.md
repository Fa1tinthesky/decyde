# Cable Watch — CASSINI Hackathon 2026

Detecting ships that threaten Baltic seabed cables. This repo holds the pitch demo (an incident replay), research notes and the Verhaert Connect bridge.

[![Demo film: two Baltic cables are cut 18 hours apart, then the same night plays again with Cable Watch and the second cable survives](demo/cable-watch-demo.gif)](demo/cable-watch-demo.mp4)

[Watch the demo with sound](demo/cable-watch-demo.mp4) (28 s). The track is reconstructed from public reports and the response is simulated. Music: "Vanguard" by Scott Buckley, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [More about the film](demo/README.md).

## Run the demo (replay + live data)

One server serves the replay scenes and the **Live** tab (real AIS ships over the modelled buoy network):

```bash
cd vessel-buoy-monitoring
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # first time only
.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8000
```

Then open **http://localhost:8000/replay.html** and press `L` for Live.

- Live data needs an Open Waters token in `vessel-buoy-monitoring/.env` (`OPENWATERS_TOKEN=...`, gitignored; never commit it).
- Replay only, no install: `cd graphics && python3 -m http.server 8000 --bind 127.0.0.1`. The Live tab then says "Live data offline"; the scenes work as before.
- The original monitor UI is still at http://localhost:8000/legacy.
- Live also shows **Galileo** status (galmon.eu: healthy satellites, how many sign OSNMA) and **yesterday's GNSS jamming** over the Baltic (gpsjam.org, from aircraft), with the number of buoys inside jammed zones. After `git pull`, rerun the `pip install -r requirements.txt` line (new: `h3`).
- After changing `vessel-buoy-monitoring/data/buoys.geojson`, run `python3 vessel-buoy-monitoring/prepare_buoys.py` to rebuild the small `graphics/data/buoys.json` the page loads.

- Always use `localhost`, not `127.0.0.1` or a file path. Verhaert Connect only accepts browser requests from `http://localhost:8000`, so any other address shows "Push offline".
- Keep `--bind 127.0.0.1`. Without it, anyone on the same Wi-Fi can download the device token (see below).
- Stop the server with `Ctrl+C`.

### Keys

| Key | Action |
|---|---|
| `1` | As it happened: the real Yi Peng 3 night, two cables cut, no alert |
| `2` | With Cable Watch: the same night, second cut prevented |
| `J` | Jamming attack (simulated) |
| `D` / `S` | Dark ship / spoofed position (simulated, for Q&A) |
| `Space` | Play / pause (scenes open paused, so you start them when ready) |
| `←` `→` | Previous / next event |
| `R` | Restart the current scene (paused) |
| `L` | Live: real ships now, slow cargo ships and tankers inside buoy coverage flagged WATCH |

To open a scene paused at a given moment (useful for rehearsal), add `#scene=s2&at=20` to the address, where `at` is the number of seconds into the scene.

### Live phone alerts (optional)

Scenes 2, J, D and S send their alerts to the Verhaert Connect device, which pushes them to phones running the Glance app. Without this setup the replay still runs and shows "Push offline".

1. Create `att/.env` (it is gitignored, so never commit it):
   ```
   ATT_DEVICE_ID=<device id from Verhaert Connect>
   ATT_TOKEN=<device token>
   ```
2. Generate the browser config: `python3 att/make_browser_config.py`. This writes `graphics/att-config.js`, which is also gitignored because it contains the token.
3. Reload the page. The level card shows "Phones notified" when an alert goes out.

### Before the pitch

- Open the page once on the venue Wi-Fi so the map tiles get cached. Without tiles, the map is plain navy but still readable.
- Run `make_browser_config.py`, and log the phones into Glance.
- Rehearse pausing with `Space` right after WARNING in scene 2, while the phones buzz.

## Development

```bash
python3 -m unittest scenario.test_build_scenario   # scenario data
node --test graphics/tests/*.test.js               # playback core + push
(cd vessel-buoy-monitoring && .venv/bin/python -m unittest test_live_service test_gnss_service)   # live rules, Galileo, jamming
python3 scenario/build_scenario.py                 # regenerate graphics/scenario.js
```

| Path | What it is |
|---|---|
| `graphics/replay.html`, `replay.js` | The replay page |
| `graphics/replay-core.js`, `push.js` | Pure playback logic and phone push (tested) |
| `scenario/build_scenario.py` | Builds the Yi Peng 3 track, buoys and scenes from the cable GeoJSON |
| `att/` | Verhaert Connect bridge (`cablewatch_att.py setup / demo / clear`) |
| `docs/` | Replay design and implementation plan |
| `PRODUCT.md` | Product context |

Scenes 1 and 2 are reconstructed from public reports, with cut times from RIPE NCC and Cinia. The Cable Watch response in scene 2 and all of scenes J, D and S are simulated, and the page labels them that way.
