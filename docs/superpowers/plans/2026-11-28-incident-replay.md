# Incident Replay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A live-clickable operator-console replay (`graphics/replay.html`) of the Yi Peng 3 incident (Nov 2024) on the Baltic cable map. It covers what happened, what Cable Watch would have changed, a jamming attack, and two Q&A scenes, and it really buzzes phones via Verhaert Connect.

**Architecture:**
- **Data:** a Python builder (`scenario/build_scenario.py`) derives every geographic and time fact from our cable GeoJSON plus a reconstructed route, and writes `graphics/scenario.js` (`window.SCN`).
- **Logic:** pure playback logic lives in `graphics/replay-core.js` (works in the browser and under Node tests).
- **UI:** `graphics/replay.js` wires the Leaflet map, the right rail, the timeline and the keyboard.
- **Push:** `graphics/push.js` publishes alert states to the existing Verhaert device.

**Tech Stack:**
- Static HTML/CSS/JS.
- Leaflet 1.9.4 (unpkg) with Esri World Dark Gray tiles.
- Python 3 stdlib (`unittest`), Node 24 (`node --test`).
- Served by `python3 -m http.server 8000`.

**Spec:** `docs/2026-11-28-incident-replay-design.md` (approved). Product context: `PRODUCT.md`.

## Global Constraints

- **Serving:** from `graphics/` at `http://localhost:8000/replay.html`. Verhaert CORS only allows that origin.
- **Untouched:** `graphics/map.html`, `graphics/style.css` and the 4 PNGs. `replay.html` may link `style.css` but overrides its fixed `html,body{width:1600px;height:900px}`.
- **Projector sizing:**
  - target viewport 1920×1080; must not clip at 1280×720
  - body text ≥ 20 px, clock and alert levels ≥ 28 px
  - map lines ≥ 3 px
  - every alert level carries the text CLEAR / WATCH / WARNING / ALERT
- **Palette:** inherited from `style.css`:
  - bg `#0b1220`, panel `#111a2e`, line `#1e2a44`, text `#e6edf7`
  - cable `#38bdf8`, gas `#f59e0b`, wind `#34d399`, flag `#ef4444`, Kinéis `#a78bfa`, incident `#facc15`
  - muted text must be lighter than `#8da2c0`
- **Labels always visible:**
  - in scenes 1 and 2: `RECONSTRUCTED FROM PUBLIC REPORTS`
  - in scenes J, D and S: `SIMULATED SCENARIO`
  - background ships labelled synthetic in the legend
- **Real facts (from sources, verbatim values):**
  - Yi Peng 3 left Ust-Luga on 15 Nov 2024.
  - BCS East-West Interlink failed `2024-11-17T08:00:00Z`; C-Lion1 failed `2024-11-18T02:00:00Z`.
  - AIS was off around the cuts.
  - The ship was later shadowed by the Danish Navy in the Kattegat.
- **Scene 2 claim:** BCS is still cut; **C-Lion1 stays intact**, with a ghost mark "Without Cable Watch: cut here".
- **Secrets:** the Verhaert token never appears in any committed or published file. `graphics/att-config.js` is generated locally from `att/.env` and must not be published as an artifact.
- **No git repo** (`/home/fa1t/personal/oop` is not a repository). Skip every commit step; never run `git init` unasked.
- **Direction contract:** never copied into served files (HTML comments, data attributes, JS).

## Review Focus

1. **Presenter switches scene mid-playback, or presses the same key twice.** The new scene starts from a clean state: no leftover layers, no duplicate feed items, at most one push per alert event per run. Covered in Task 4 (manual check list) and Task 6 (dedupe test).
2. **Push fails** (offline, page opened as `file://`, wrong origin, 401). A "push offline" chip appears, and playback never stalls or throws. Covered in Task 6 (rejected-fetch test).
3. **Smaller projector resolution** (1280×720 / 1366×768). The rail, timeline and scene buttons stay fully visible and unclipped. Covered in Task 7 (capture at 1280×720).
4. **Map tiles fail to load** (venue Wi-Fi). Cables, buoys and the ship stay readable on a plain navy background. Covered in Task 3 (block the tile host and capture).
5. **Scene 2 run twice in a row.** The phone rule (`alert_level >= 2`) must fire again, so starting or resetting a scene publishes CLEAR first. Covered in Task 6 (reset publishes level 0).

---

### Task 1: Scenario data builder

**Files:**
- Create: `scenario/build_scenario.py` (in `cassini/`)
- Create: `scenario/test_build_scenario.py`
- Generates: `graphics/scenario.js`

**Interfaces:**
- Consumes:
  - `graphics/data/tg_cables_baltic.geojson`: features named `BCS East-West Interlink` and `C-Lion1`, plus all other cables, which give the buoy hot spots
- Produces:
  - **`build(cables_geojson: dict) -> dict`**, the SCN object
  - **`main()`**, which writes `graphics/scenario.js` as `window.SCN = <json>;`
  - **SCN shape** (all coordinates are `[lat, lon]`, all times ISO UTC strings):
    ```
    meta: {note: str, sources: [str]}
    cables: {bcs: [[lat,lon]...], clion: [[lat,lon]...]}
    route: [[lat,lon]...]
    cuts: {bcs: {lat, lon, t}, clion: {lat, lon, t}}
    track: [{t, lat, lon, sog, ais: bool}]            # 10-minute steps
    clusters: [{id, name, lat, lon}]
    buoys: [{id, cluster, lat, lon}]
    bg: [{id, pts: [{t, lat, lon}]}]                   # synthetic traffic
    scenes: {s1, s2, j, d, s}, each:
      {key, title, label, start, end, durationS,
       camera: {center: [lat,lon], zoom}, events: [Event]}
    # scene extras:
    j.jam: {center, radiusKm}
    d.darkTrack: [{t, lat, lon}]
    s.spoofAis: [lat,lon]
    s.kintrust: {center, radiusKm: 5}
    ```
  - **Event:**
    ```
    {t, kind, level?, title, detail, at?: [lat,lon], ref?, evidence?: {ais, buoys, position, galileo}, push?: bool}
    kind ∈ cut | ghost | alert | pass | intercept | info | jam | relay | dark | spoof
    level ∈ 0..3 on alert events
    ref names the cable or cluster an event acts on
    ```

**Fixed values:**
- **Route:**
  `[(59.68,28.30),(59.85,26.5),(59.70,24.0),(59.35,22.2),(58.3,20.9),(57.3,20.6),(56.35,19.2),(55.9,17.6),(55.6,16.0),(55.3,14.6)]`
  - Verified 2026-11-28: it crosses BCS at ≈56.791, 19.849 and then C-Lion1 at ≈55.833, 17.241, 192.9 km apart.
  - The cut points are the **first BCS crossing** and the **first C-Lion1 crossing after it**, computed by segment intersection, not hard-coded.
- **Track timing:**
  - piecewise constant speed: 10 kn until 40 km before the BCS cut
  - dragging speed solved so that the BCS cut lands exactly at `2024-11-17T08:00:00Z` and the C-Lion1 cut at `2024-11-18T02:00:00Z`
  - 10 kn again after C-Lion1
  - `ais=false` during `2024-11-17T06:30Z–09:00Z` and `2024-11-18T01:00Z–03:30Z`
- **Clusters:**
  - one at each cut point
  - one at every other crossing of the route with any cable after index 4
  - deduplicated within 15 km, keeping 5–7
  - each has 3–6 buoys, placed deterministically (seeded) within 4 km
- **Background traffic:** 15 ships along the route offset by ±8–25 km and along a cross lane Gdańsk→Stockholm. Seed `2024`.
- **Scene windows:**

  | Scene | Window | Duration |
  |---|---|---|
  | s1, s2 | `2024-11-17T05:00Z` → `2024-11-18T04:00Z` | 36 s |
  | j | `2026-11-30T03:00Z` → `04:30Z` | 30 s |
  | d | `2026-11-30T04:00Z` → `05:30Z` | 25 s |
  | s | `2026-11-30T02:00Z` → `03:00Z` | 25 s |

- **Event copy:** titles are fixed, and the builder may write the details. Times marked ~ are free within a scene, as long as the order holds. In j, d and s every alert event has `push: true`; in s2 only the alerts marked "push" have it.
  - **s1:** `info` "Yi Peng 3 · Ust-Luga → Port Said" · `dark` "AIS signal lost" (06:30) · `cut` "BCS East-West Interlink cut" (08:00, ref bcs) · `dark` "AIS signal lost" (18 Nov 01:00) · `cut` "C-Lion1 cut" (02:00, ref clion) · `info` "No alert was raised · 18 h between cuts".
  - **s2:**
    - `alert` level 1 "WATCH · AIS lost in cable zone" (06:40)
    - `info` "Buoys hear anchor-chain drag" (07:10, ref = the BCS cluster)
    - `pass` "Kinéis satellite pass · buoy report received" (07:35)
    - `alert` level 2 "WARNING · drag confirmed acoustically", push (07:36)
    - `cut` "BCS East-West Interlink cut" (08:00)
    - `alert` level 3 "ALERT · coast guard dispatched", push (08:05). Its `evidence` is AIS "lost 06:30", buoys "drag sound, 3 of 4 buoys", position "Kin'Trust63 fix ±5 km", Galileo "buoy positions authenticated (OSNMA)".
    - `intercept` "Coast guard alongside · anchor raised" (12:40)
    - `ghost` "Without Cable Watch: C-Lion1 cut here" (18 Nov 02:00, at clion cut)
    - `info` "C-Lion1 intact"
  - **j:** `jam` "GNSS + 400 MHz jamming starts" (03:10) · `alert` level 1 "WATCH · AIS positions jumping" (03:14) · `info` "Buoys in zone silent" (03:20) · `relay` "Alert relayed over LoRa 868 MHz" (03:24) · `pass` "Kinéis pass via buoys outside zone" (03:40) · `alert` level 3 "ALERT · jammer located ±3 km" (03:41, push) · `info` "Galileo OSNMA: buoy positions authentic".
  - **d:** `info` "Unknown vessel · no AIS" · two `info` "Buoys hear engine" at successive clusters · `pass` "Kinéis pass" · `alert` level 2 "WARNING · dark vessel over cable" (push) · `info` "Sentinel-1 radar confirms vessel ~190 m" · `alert` level 3 "ALERT · dark vessel tracked" (push).
  - **s:** `spoof` "AIS claims: at anchor off Klaipėda" · `info` "Kin'Trust63: signal from cable zone (±5 km)" · `info` "Buoys hear anchor drag" · `alert` level 3 "ALERT · position spoofing" (push).

- [ ] **Step 1: Write failing tests** in `scenario/test_build_scenario.py` (`unittest`, loads the real GeoJSON, calls `build`):
  - `test_cut_order_and_times`: `cuts.bcs.t == "2024-11-17T08:00:00Z"`, `cuts.clion.t == "2024-11-18T02:00:00Z"`, and the BCS cut's index along the track is before C-Lion1's.
  - `test_cut_positions`: `abs(cuts.bcs.lat-56.791)<0.01`, `abs(cuts.bcs.lon-19.849)<0.01`, `abs(cuts.clion.lat-55.833)<0.01`, `abs(cuts.clion.lon-17.241)<0.01`; haversine distance between the cuts is between 180 and 205 km.
  - `test_ais_off_at_cuts`: the track sample nearest each cut time has `ais is False`.
  - `test_clusters`: 5 ≤ len(clusters) ≤ 7, every cluster has 3–6 buoys, and some cluster lies within 2 km of each cut.
  - `test_scenes_valid`: in every scene, events are sorted by `t` and all lie in `[start, end]`. Alert levels are in 0..3.
  - `test_s2_claim`: s2 has no `cut` event with `ref == "clion"`, has exactly one `ghost` at the clion cut, and has a `cut` with `ref == "bcs"`.
  - `test_labels`: s1/s2 `label == "RECONSTRUCTED FROM PUBLIC REPORTS"`, and j/d/s `label == "SIMULATED SCENARIO"`.
  - `test_deterministic`: two `build` calls give identical JSON.
- [ ] **Step 2: Run** `cd /home/fa1t/personal/oop/cassini && python3 -m unittest scenario.test_build_scenario -v`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `build(cables_geojson) -> dict` and `main()`.** Segment intersection in lat/lon is fine at this scale. Use haversine for distances and `random.Random(2024)` for every random choice.
- [ ] **Step 4: Run the tests.** Expected: all PASS. Then run `python3 scenario/build_scenario.py` and check that `graphics/scenario.js` exists and starts with `window.SCN = {`.

### Task 2: Replay core (pure logic)

**Files:**
- Create: `graphics/replay-core.js`. Assign to `globalThis.RC` and, when `module` exists, to `module.exports`.
- Create: `graphics/tests/replay-core.test.js` (CommonJS, `node:test`, `node:assert`)

**Interfaces:**
- Consumes: the SCN shape from Task 1.
- Produces (times are ms since epoch):
  - `simTimeAt(scene, elapsedS) -> number`: linear from `start` to `end` over `durationS`, clamped to both ends.
  - `elapsedFor(scene, tMs) -> number`: the inverse, clamped.
  - `positionAt(pts, tMs) -> {lat, lon, sog, ais}`: linear interpolation between neighbouring samples. `ais` and `sog` come from the earlier sample. Clamped at the ends.
  - `eventsUntil(events, tMs) -> Event[]`: the events with `t <= tMs`, in order.
  - `levelAt(events, tMs) -> 0|1|2|3`: the level of the last alert event at or before `tMs`, else 0.
  - `LEVELS = ["CLEAR","WATCH","WARNING","ALERT"]`
  - `formatClock(tMs) -> string`
  - `nextEventT(events, tMs) / prevEventT(events, tMs) -> number|null`: strictly after / before.
  - `jitter(lat, lon, seed, km) -> [lat, lon]`: deterministic, distance ≤ km.
  - `alertState(event) -> object`: the Verhaert device-state body, `{alert_level:{value}, alert_message:{value}, ships_over_cable:{value:1}, ship_location:{value:{latitude, longitude}}}`. The message is `"<LEVEL>: <title>"`; `ship_location` is omitted when there's no `at`.
  - `clearState() -> {alert_level:{value:0}, alert_message:{value:"CLEAR"}, ships_over_cable:{value:0}}`

- [ ] **Step 1: Write failing tests:**
  - `simTimeAt({start:'2024-11-17T05:00:00Z', end:'2024-11-18T04:00:00Z', durationS:36}, 18)` equals `Date.parse('2024-11-17T16:30:00Z')`; `-5` clamps to start; `99` clamps to end.
  - `positionAt` halfway between `{t:'…T00:00Z',lat:0,lon:0}` and `{t:'…T01:00Z',lat:1,lon:2}` gives `lat 0.5, lon 1`.
  - `levelAt` with alerts at levels 1 then 3 returns 1 between them and 3 after the second; it returns 0 before the first.
  - `formatClock(Date.parse('2024-11-17T08:00:00Z')) === '17 NOV 2024 · 08:00 UTC'`
  - `nextEventT` and `prevEventT` return null at the ends.
  - `jitter` is identical for the same seed, and its haversine offset is ≤ km for 100 seeds.
  - `alertState({level:3,title:'ALERT · coast guard dispatched',at:[56.79,19.85]}).alert_message.value === 'ALERT: ALERT · coast guard dispatched'`.
- [ ] **Step 2: Run** `node --test graphics/tests/`. Expected: FAIL.
- [ ] **Step 3: Implement** the functions listed under Produces.
- [ ] **Step 4: Run** `node --test graphics/tests/`. Expected: PASS.

### Task 3: Page shell, layout and static map layers

**Files:**
- Create: `graphics/replay.html` (markup and page CSS)
- Create: `graphics/replay.js` (map setup and layer rendering; playback comes in Task 4)
- Surface brief via `impeccable surface-brief write graphics/replay.html <body-file>`

**Interfaces:**
- Consumes: `window.SCN` and `window.RC`.
- Produces in `replay.js`:
  - `const UI = {map, layers: {cables, buoys, ship, track, bg, overlay}, els: {...}}`
  - `renderStatic()`: base cables (all, cyan, 3 px) with BCS and C-Lion1 highlighted at 5 px. Pipelines amber at reduced opacity. Clusters and buoys as violet dots. The track is hidden until playback.
  - **DOM ids:** `#scenes` (buttons `data-scene="s1|s2|j|d|s"` with `<kbd>` hints), `#map`, `#rail` (`#feed`, `#evidence`, `#pushchip`), `#timeline` (`#clock`, `#speed`, `#bar`, `#ticks`, `#playhead`), `#label` (honesty label), `#legend`.

- [ ] **Step 1: Write the direction contract** into the surface brief, from the approved spec. The six blocks are THESIS, OWN-WORLD, STORY, FIRST VIEWPORT, FORM and FINISH (verbatim line). FORM records `seed: none (pinned)` with the quote "Operator console replaying history". Read the brief back and confirm all six blocks are present.
- [ ] **Step 2: Read** `impeccable/reference/craft-floor.md` before writing any UI.
- [ ] **Step 3: Build the layout:**
  - CSS grid with the map filling `1fr`, the right rail `clamp(360px, 24vw, 460px)`, and the timeline `120px` tall
  - the scene buttons overlay the map top-left; the honesty label sits bottom-left of the map
  - `html,body` fill 100vw / 100vh with no scroll
  - camera from `SCN.scenes.s1.camera` by default
- [ ] **Step 4: Serve and capture:**
  - `cd graphics && python3 -m http.server 8000`
  - `impeccable shot http://localhost:8000/replay.html` at 1920×1080
  - **Expected:** cables visible, rail and timeline empty but laid out, label visible, nothing clipped.
- [ ] **Step 5: Tile-failure check (Review Focus 4).** Capture again with the tile host blocked: temporarily point the tile URL at an invalid host. Expected: cables, buoys and label still readable on `#0b1220`. Restore the URL.

### Task 4: Playback, scene switching, timeline, alert feed, evidence card, keyboard

**Files:**
- Modify: `graphics/replay.js`

**Interfaces:**
- Consumes: `RC.simTimeAt`, `RC.positionAt`, `RC.eventsUntil`, `RC.levelAt`, `RC.LEVELS`, `RC.formatClock`, `RC.nextEventT`, `RC.prevEventT`.
- Produces:
  - `loadScene(key)`: full teardown (clears the overlay layers, the feed and the evidence card, and resets the playhead), then sets the camera and label and starts playback at elapsed 0.
  - `play() / pause() / seek(tMs)`
  - `onTick(tMs)`: moves the ship and background ships, extends the track (dashed while `ais=false`), renders the feed from `RC.eventsUntil` (newest first, at most 6), and updates the clock and level.
  - `onEvent(event)`: fires once per event per run (keyed by scene, run id and index). Task 5 visuals and Task 6 push hook in here.
  - **Keys:** `1→s1`, `2→s2`, `j→j`, `d→d`, `s→s`, `Space` toggles play, `ArrowLeft/Right` seek to the previous/next event, `r` restarts the current scene.
  - **Clicking a feed item** shows its `evidence` in `#evidence`. The latest alert's evidence is shown by default.
  - **Timeline:** ticks for `cut`, `ghost`, `alert` and `pass` events, labelled when the label fits. `#speed` shows `×N`, the rounded compression factor.
- [ ] **Step 1: Implement** the functions listed under Produces.
- [ ] **Step 2: Manual check (Review Focus 1):**
  - press `2`, wait 10 s, press `2` again: the feed restarts empty, and there's a single ship marker and a single track
  - press `1` during s2: no s2 overlays remain
  - `Space` pauses the clock
  - `→` jumps to the next event time
- [ ] **Step 3: Capture** s1 at elapsed 36 s (both cuts red) and s2 at elapsed 20 s (ALERT shown). Read both screenshots and confirm the clock reads `18 NOV 2024 · 04:00 UTC` in the first and the level text `ALERT` in the second.

### Task 5: Scene visuals

**Files:**
- Modify: `graphics/replay.js` and `graphics/replay.html` (CSS)

**Interfaces:**
- Consumes: `onEvent(event)` from Task 4; SCN extras `j.jam`, `d.darkTrack`, `s.spoofAis`, `s.kintrust`; `RC.jitter`.
- Produces, as visuals keyed by `event.kind`:
  - **`cut`:** the cable segment within 10 km of the cut turns flag red with a pulsing ring and a label (cable name, time).
  - **`ghost`:** a hollow dashed red ring at the cut point labelled "Without Cable Watch: cut here". The cable stays cyan, with an "intact" tag after the final info event.
  - **`alert`:** the ship marker pulses in the level colour (WATCH yellow, WARNING orange `#fb923c`, ALERT red). The level is also shown as text in the feed.
  - **`pass`:** a violet satellite glyph crosses the top of the map in 2 s, with a dotted line to the reporting cluster.
  - **`intercept`:** a coast guard marker moves to the ship, and the ship's track stops growing.
  - **`jam`:** a red translucent circle `j.jam` (radiusKm). Background ships inside it are drawn at `RC.jitter` positions that change each tick. Buoys inside turn grey with "no heartbeat".
  - **`relay`:** violet dashed links from the in-zone buoys to the nearest out-of-zone buoys.
  - **`dark`:** the ship marker turns hollow while `ais=false`. In scene d, the inferred `darkTrack` is drawn dotted.
  - **`spoof`:** a ghost ship at `s.spoofAis` labelled "AIS claims here", plus a violet 5 km circle at `s.kintrust.center` labelled "Kin'Trust63 fix".
  - **Outcome card at scene end:** s1 "2 cables cut · 18 h · no alert". s2 "C-Lion1 saved · first alert 19 h 20 min before the second cut" (WATCH 06:40 → cut time 02:00). j/d/s use their final alert title.
- [ ] **Step 1: Implement** these visuals.
- [ ] **Step 2: Capture** one frame per scene: s1 end, s2 end, j at 03:41, d end, s end. Read each, and confirm every visual named above for that scene appears and every label is legible at 1920×1080.

### Task 6: Live phone push via Verhaert Connect

**Files:**
- Create: `att/make_browser_config.py`. It reads `att/.env` and writes `graphics/att-config.js` as `window.ATT={deviceId:"…",token:"…"};`.
- Create: `graphics/push.js`
- Create: `graphics/tests/push.test.js`
- Modify: `graphics/replay.js` (call the push from `onEvent` and `loadScene`)

**Interfaces:**
- Consumes: `RC.alertState`, `RC.clearState`, `window.ATT` (it may be absent).
- Produces:
  - **`createPusher({fetchImpl, cfg, base = "https://verhaert.allthingstalk.io"}) -> {push(event, runKey) -> Promise<"sent"|"skipped"|"offline">, clear() -> Promise<"sent"|"offline">}`**
  - `push` sends `PUT {base}/device/{cfg.deviceId}/state` with `Authorization: Bearer {cfg.token}` and a JSON `RC.alertState(event)` body. It only does so for `event.push === true`, and at most once per `runKey`.
  - A missing `cfg`, a rejected fetch or a non-2xx response gives `"offline"`. It never throws.
  - **Chip `#pushchip`:** "📱 Phones notified" (sent), "push offline" (offline), hidden when idle.
  - `loadScene` and `r` call `clear()` first (Review Focus 5).

- [ ] **Step 1: Write failing tests** in `graphics/tests/push.test.js` with a fake `fetchImpl`:
  - `push` with `push:false` returns "skipped" and makes no call.
  - The same `runKey` twice gives one call and returns "skipped" the second time (Review Focus 1).
  - A fetch that rejects returns "offline" and doesn't throw (Review Focus 2).
  - A 401 response returns "offline".
  - With no `cfg`, the result is "offline".
  - `clear()` sends a body with `alert_level.value === 0` (Review Focus 5).
  - The URL is `https://verhaert.allthingstalk.io/device/D1/state` and the header is `Bearer T1` for `cfg {deviceId:'D1', token:'T1'}`.
- [ ] **Step 2: Run** `node --test graphics/tests/`. Expected: the push tests FAIL.
- [ ] **Step 3: Implement** `createPusher`, `make_browser_config.py` and the hook into `replay.js`. `replay.html` loads `att-config.js` with no error if the file is missing (an `onerror` no-op).
- [ ] **Step 4: Run** `node --test graphics/tests/`. Expected: all PASS.
- [ ] **Step 5: Live check:**
  - run `python3 att/make_browser_config.py`
  - in Chrome at `http://localhost:8000/replay.html`, run s2 to the end
  - read back `GET /device/{id}/asset/alert_level/state` using the token from `att/.env` (never print the token)
  - **Expected:** value 3. The chip showed "Phones notified". Ask the user whether their phone buzzed.

### Task 7: Verify and finish

**Files:** `.impeccable/review/` captures (working material only).

- [ ] **Step 1: Run all tests:**
  - `python3 -m unittest scenario.test_build_scenario -v`
  - `node --test graphics/tests/`
  - Expected: all PASS.
- [ ] **Step 2: Capture:**
  - `impeccable first-viewport http://localhost:8000/replay.html --thesis '#map' --action '#scenes' --capture .impeccable/review`
  - plus an extra capture at 1280×720 as `user-1280.png` (Review Focus 3)
  - Expected: no clipping of `#rail`, `#timeline` or `#scenes`.
- [ ] **Step 3: Run the detector:** `impeccable detect --json graphics/replay.html`. Fix the mechanical findings.
- [ ] **Step 4: Finish review.** Spawn `impeccable-finish-reviewer` with:
  - the request, the spec and the direction contract
  - the screenshot paths (desktop, mobile, user-1280, the Task 5 scene frames)
  - the craft-floor path
  - the detector output
  - the line "code-led; image generation not used"
  - Act on its disposition (ship / fix / rebuild / recapture).
- [ ] **Step 5: Handoff to the user:** how to run it (`cd graphics && python3 -m http.server 8000`, open `http://localhost:8000/replay.html`), the keys, the pre-pitch checklist (open once on venue Wi-Fi to cache tiles, run `make_browser_config.py`, phones logged into Glance), and what is reconstructed or simulated.
