# Incident replay: design brief (approved 2026-11-28)

## Approaches considered
- **A. Extend our Leaflet `map.html`** with scene buttons and a JS animation. Chosen: fastest, no new tools, and enables the live phone buzz.
- **B. MapLibre story template + deck.gl trails.** Rejected: new tools, the data needs converting, and the template advances by scrolling.
- **C. Kepler.gl.** Rejected: it can't run scripted scenes, alerts or jamming.

## 1. Job and audience
- **Who:** the presenter clicks live; the judges watch on a projector in a lit hall, from several metres away.
- **What it is:** the screen IS the operator console (a cable operator's control room) replaying a past night.
- **How it persuades:** through the replayed events, not marketing chrome. An operate-mode screen used to persuade: precise and restrained.

## 2. Outcome and proof (2 minutes)
- **Scene 1, as it happened:** Yi Peng 3 drags its anchor across BCS East-West Interlink, then across C-Lion1 about 18 h later. Nobody acts.
- **Scene 2, with Cable Watch:**
  - AIS suspicion (WATCH).
  - A buoy cluster hears the drag; the confirmation arrives at the next Kinéis satellite pass (WARNING → ALERT).
  - The real Verhaert push makes the phones in the room buzz.
  - The coast guard is dispatched.
  - **C-Lion1 stays intact** (BCS may still be hit: the conservative claim).
- **Jamming (bonus):** GPS jamming plus ~400 MHz jamming. AIS positions jitter, the buoys in the zone go silent, alerts relay over LoRa to buoys outside the zone and then go up via Kinéis, and the silent zone plus the position jumps locate the jammer.
- **Q&A extras:** D (dark ship: AIS off, buoys hear the engine) and S (spoofed position: AIS ghost far away vs a Kin'Trust63 ~5 km circle plus buoy detection).
- **Honesty:** real cable routes and incident dates, real push. The track is permanently labelled "Reconstructed from public reports", and the background ships are labelled synthetic.

## 3. Direction
- **Look:** inherit the incumbent pitch-graphics world from `graphics/style.css`:
  - dark navy background
  - cyan cables, amber pipelines, green wind farms
  - yellow incidents, red flags, violet Kinéis
- **Layout:**
  - **Main pane:** a full-bleed map.
  - **Right rail:** an alert feed (newest first) and an evidence card listing the layers with ticks: AIS, buoys, Kin'Trust / radar, Galileo, plus phone-push status.
  - **Bottom:** a timeline with event ticks and a big UTC clock.
  - **Top left:** the scene switcher.
- **Focal moment:** in scene 2, a faint ghost of scene 1's C-Lion1 cut ("Without Cable Watch: cut here") sits next to the cable, which stays cyan and tagged "intact".
- **Timing honesty:** the AIS suspicion is instant; the buoy confirmation arrives at the next satellite pass, shown as an event under compressed time.

```
┌──────────────────────────────────────────────┬────────────────────┐
│ [1 As it happened] [2 With Cable Watch] [J]  │ ALERTS             │
│                         Q&A: [D] [S]         │ ■ ALERT    09:41   │
│                                              │   YI PENG 3 · drag │
│   Baltic map · cables · buoy clusters ◦◦◦    │ ■ WARNING  09:20   │
│        ship ▶ with fading track              │ ────────────────── │
│                                              │ EVIDENCE           │
│                                              │ AIS      1.2 kn  ✓ │
│                                              │ Buoys    drag    ✓ │
│ RECONSTRUCTED FROM PUBLIC REPORTS            │ Kin'Trust pos    ✓ │
│                                              │ 📱 Phones notified │
├──────────────────────────────────────────────┴────────────────────┤
│ 17 NOV 2024  09:41 UTC   ▶ ━━━━●━━━━━━━━━━━━━━|━━━━━━   ×600      │
│                          BCS ▲              C-Lion1 ▲            │
└────────────────────────────────────────────────────────────────────┘
```

## 4. Scope
- **New page:** `graphics/replay.html`. It reuses `style.css` and `map_data.js` (cables), and adds one scenario data file: the track, buoys and events per scene.
- **Untouched:** `map.html` and the 4 PNG graphics.
- **Anti-goals:**
  - silent failure on stage
  - fake precision
  - logos, taglines or a hero
  - small text
  - colour-only meaning

## 5. States and ranges
- **States:** ready → playing → paused → finished (an outcome card) → reset.
- **Push status:** a "📱 Phones notified" chip on success; a small "push offline" chip on failure, and the demo continues.
- **Ranges:**
  - 5–7 buoy clusters × 3–6 buoys, placed at hot spots (lane crossings, anchorages)
  - about 15 background ships
  - 6–8 events per scene
  - at most about 6 items in the alert feed

## 6. Interaction and layout
- **Keys:** `1` `2` `J` `D` `S` scenes, `Space` pause, `←` / `→` previous / next event, `R` reset.
- **Playback:** each scene auto-plays in about 30–40 s with a fixed camera per scene. Clicking an alert opens its evidence card.
- **Projector sizing:** body text ≥ 20 px, clock and levels ≥ 28 px, line weights ≥ 3 px, and every alert level carries a text label.
- **Contrast:** raise it above the current muted grey, because projectors wash out dark screens.

## 7. Constraints and open decisions
- **Serving:** must be served from `http://localhost:8000`, the origin Verhaert Connect's CORS allows.
- **Token:** the device token lives in a local config file; it is never published or committed.
- **To research:** Yi Peng 3's waypoints and the cut times, from sources.
- **Map tiles:** Esri tiles need the internet. Open the page once on the venue Wi-Fi beforehand to cache them; there's no offline fallback yet.
