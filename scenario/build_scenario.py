#!/usr/bin/env python3
"""Build graphics/scenario.js (window.SCN) for the incident replay.

Every geographic and time fact is derived here from the cable GeoJSON plus a
reconstructed route, so the page never hard-codes coordinates.
Run: python3 scenario/build_scenario.py
"""
import calendar
import json
import math
import os
import random
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GEO = os.path.join(HERE, "..", "graphics", "data", "tg_cables_baltic.geojson")
OUT = os.path.join(HERE, "..", "graphics", "scenario.js")

# Reconstructed Ust-Luga -> Danish straits lane (lat, lon); verified to cross BCS, then C-Lion1 SE of Öland.
ROUTE = [(59.68, 28.30), (59.85, 26.5), (59.70, 24.0), (59.35, 22.2), (58.3, 20.9),
         (57.3, 20.6), (56.35, 19.2), (55.9, 17.6), (55.6, 16.0), (55.3, 14.6)]
BCS, CLION = "BCS East-West Interlink", "C-Lion1"
T_BCS, T_CLION = "2024-11-17T08:00:00Z", "2024-11-18T02:00:00Z"   # RIPE NCC / Cinia failure times
KN = 1.852                                                          # km/h per knot
CRUISE_KN, DRAG_LEAD_KM = 10.0, 40.0
AIS_OFF = [("2024-11-17T06:30:00Z", "2024-11-17T09:00:00Z"), ("2024-11-18T01:00:00Z", "2024-11-18T03:30:00Z")]
TRACK_END = "2024-11-18T06:00:00Z"
RECON, SIM = "RECONSTRUCTED FROM PUBLIC REPORTS", "SIMULATED SCENARIO"
SOURCES = [
    "https://centrumbalticum.org/bsr-policy-briefing-8-2026",
    "https://maritime-executive.com/index.php/magazine/cutting-the-cord",
    "https://www.tovima.com/wsj/chinese-ships-crew-suspected-of-deliberately-dragging-anchor-for-100-miles-to-cut-baltic-cables/amp/",
    "https://foreignpolicy.com/2024/11/20/will-denmark-expose-chinese-russian-sabotage-in-the-baltic/",
    "https://en.wikipedia.org/wiki/BCS_East-West_Interlink",
]


def parse(s):
    return calendar.timegm(time.strptime(s, "%Y-%m-%dT%H:%M:%SZ"))


def iso(ts):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(round(ts))))


def hav(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def offset(p, km_north, km_east):
    return (p[0] + km_north / 111.2, p[1] + km_east / (111.2 * math.cos(math.radians(p[0]))))


def r5(p):
    return [round(p[0], 5), round(p[1], 5)]


def cable_lines(geo, name=None):
    out = []
    for f in geo["features"]:
        if name and f["properties"].get("name") != name:
            continue
        g = f["geometry"]
        parts = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        out += [(f["properties"].get("name"), [(p[1], p[0]) for p in part]) for part in parts]
    return out


def seg_intersect(a, b, c, d):
    """Intersection of segments ab and cd in lat/lon (fine at this scale); returns (t along ab, point) or None."""
    (y1, x1), (y2, x2), (y3, x3), (y4, x4) = a, b, c, d
    den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
    if den == 0:
        return None
    t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den
    u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den
    if 0 <= t <= 1 and 0 <= u <= 1:
        return t, (y1 + t * (y2 - y1), x1 + t * (x2 - x1))
    return None


class Path:
    """Polyline with distance-based lookup."""

    def __init__(self, pts):
        self.pts = pts
        self.cum = [0.0]
        for i in range(1, len(pts)):
            self.cum.append(self.cum[-1] + hav(pts[i - 1], pts[i]))
        self.length = self.cum[-1]

    def at(self, s):
        s = max(0.0, min(self.length, s))
        for i in range(1, len(self.pts)):
            if s <= self.cum[i]:
                seg = self.cum[i] - self.cum[i - 1] or 1
                f = (s - self.cum[i - 1]) / seg
                a, b = self.pts[i - 1], self.pts[i]
                return (a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]))
        return self.pts[-1]

    def crossings(self, lines):
        """All (distance along path, point, cable name, segment index) where the path crosses the lines."""
        out = []
        for name, line in lines:
            for i in range(len(line) - 1):
                for j in range(len(self.pts) - 1):
                    hit = seg_intersect(self.pts[j], self.pts[j + 1], line[i], line[i + 1])
                    if hit:
                        t, p = hit
                        out.append((self.cum[j] + t * (self.cum[j + 1] - self.cum[j]), p, name, j))
        return sorted(out)


def build_track(route, s_bcs, s_clion):
    v_c = CRUISE_KN * KN
    v_d = (s_clion - s_bcs) / ((parse(T_CLION) - parse(T_BCS)) / 3600)
    s_drag = s_bcs - DRAG_LEAD_KM
    t_drag = parse(T_BCS) - DRAG_LEAD_KM / v_d * 3600
    t_dep = t_drag - s_drag / v_c * 3600

    def dist_at(ts):
        if ts <= t_drag:
            return (ts - t_dep) / 3600 * v_c
        if ts <= parse(T_CLION):
            return s_drag + (ts - t_drag) / 3600 * v_d
        return s_clion + (ts - parse(T_CLION)) / 3600 * v_c

    off = [(parse(a), parse(b)) for a, b in AIS_OFF]
    track, ts = [], math.ceil(t_dep / 600) * 600
    while ts <= parse(TRACK_END):
        s = dist_at(ts)
        p = route.at(s)
        dragging = t_drag < ts <= parse(T_CLION)
        track.append({"t": iso(ts), "lat": round(p[0], 5), "lon": round(p[1], 5),
                      "sog": round((v_d if dragging else v_c) / KN, 1),
                      "ais": not any(a <= ts <= b for a, b in off)})
        ts += 600
    return track, t_dep, dist_at


def build_clusters(route, all_lines, cut_pts, rng):
    picks = [(cut_pts["bcs"], BCS), (cut_pts["clion"], CLION)]
    for s, p, name, j in route.crossings(all_lines):
        if j >= 4 and all(hav(p, q) > 15 for q, _ in picks):
            picks.append((p, name))
    picks = picks[:7]
    picks.sort(key=lambda x: -x[0][0])  # north to south, roughly the order the ship meets them
    clusters, buoys = [], []
    for i, (p, name) in enumerate(picks, 1):
        cid = f"C{i}"
        clusters.append({"id": cid, "name": name, "lat": round(p[0], 5), "lon": round(p[1], 5)})
        for k in range(rng.randint(3, 6)):
            ang, dist = rng.uniform(0, 2 * math.pi), rng.uniform(0.8, 4.0)
            q = offset(p, dist * math.cos(ang), dist * math.sin(ang))
            buoys.append({"id": f"{cid}-B{k + 1}", "cluster": cid, "lat": round(q[0], 5), "lon": round(q[1], 5)})
    return clusters, buoys


def build_bg(route, rng, windows):
    """15 synthetic ships: 9 parallel to the route, 6 on a Gdańsk-Stockholm cross lane."""
    cross = Path([(54.62, 18.85), (55.6, 18.9), (57.2, 19.4), (58.6, 19.6), (59.25, 19.3)])
    ships = []
    for n in range(15):
        if n < 9:
            side = rng.choice((-1, 1)) * rng.uniform(8, 25)
            base = Path([offset(p, side * 0.6, side * 0.8) for p in ROUTE[3:]])
        else:
            base = cross
        s0, v, sign = rng.uniform(0, base.length), rng.uniform(9, 13) * KN, rng.choice((-1, 1))
        pts = []
        for a, b in windows:
            t = parse(a)
            while t <= parse(b):
                s = (s0 + sign * v * (t - parse(windows[0][0])) / 3600) % (2 * base.length)
                s = s if s <= base.length else 2 * base.length - s  # bounce at the ends
                p = base.at(s)
                pts.append({"t": iso(t), "lat": round(p[0], 5), "lon": round(p[1], 5)})
                t += 1200
        ships.append({"id": f"bg{n + 1}", "pts": pts})
    return ships


def build_jam_ships(center, radius_km, rng, start, end):
    """6 ships crossing the jam zone during scene J: straight legs through random chords."""
    ships = []
    for n in range(6):
        ang = rng.uniform(0, math.pi)
        off = rng.uniform(-0.6, 0.6) * radius_km
        mid = offset(center, off * -math.sin(ang), off * math.cos(ang))
        v = rng.uniform(9, 12) * KN * (1 if rng.random() < 0.5 else -1)  # km/h, signed
        t_mid = parse(start) + 30 * 60  # every ship crosses its chord midpoint 30 min in, while the jamming peaks
        pts, t = [], parse(start)
        while t <= parse(end):
            d = v * (t - t_mid) / 3600
            p = offset(mid, d * math.cos(ang), d * math.sin(ang))
            pts.append({"t": iso(t), "lat": round(p[0], 5), "lon": round(p[1], 5)})
            t += 600
        ships.append({"id": f"j{n + 1}", "pts": pts})
    return ships


def ev(t, kind, title, detail, **kw):
    e = {"t": t, "kind": kind, "title": title, "detail": detail}
    e.update({k: v for k, v in kw.items() if v is not None})
    return e


def build(geo):
    rng = random.Random(2024)
    route = Path(ROUTE)
    bcs_x = [c for c in route.crossings(cable_lines(geo, BCS))]
    s_bcs, p_bcs = bcs_x[0][0], bcs_x[0][1]
    s_clion, p_clion = next((s, p) for s, p, _, _ in route.crossings(cable_lines(geo, CLION)) if s > s_bcs)
    track, t_dep, dist_at = build_track(route, s_bcs, s_clion)
    ship_at = lambda t: r5(route.at(dist_at(parse(t))))
    cuts = {"bcs": {"lat": round(p_bcs[0], 5), "lon": round(p_bcs[1], 5), "t": T_BCS},
            "clion": {"lat": round(p_clion[0], 5), "lon": round(p_clion[1], 5), "t": T_CLION}}
    clusters, buoys = build_clusters(route, cable_lines(geo), {"bcs": p_bcs, "clion": p_clion}, rng)
    near = lambda p: min(clusters, key=lambda c: hav(p, (c["lat"], c["lon"])))
    c_bcs, c_clion = near(p_bcs), near(p_clion)

    # --- scenes 1 & 2: the real night, reconstructed ---
    win = ("2024-11-17T05:00:00Z", "2024-11-18T04:00:00Z")
    cam = {"center": r5(((p_bcs[0] + p_clion[0]) / 2 + 0.35, (p_bcs[1] + p_clion[1]) / 2 + 0.3)), "zoom": 7.25}
    dep = time.strftime("%d %b %Y", time.gmtime(t_dep)).upper()
    s1 = [
        ev(win[0], "info", "Yi Peng 3 · Ust-Luga → Port Said",
           f"Bulk carrier left Ust-Luga {dep}. Track reconstructed from public reports.", at=ship_at(win[0])),
        ev("2024-11-17T06:30:00Z", "dark", "AIS signal lost", "Transponder goes silent near the cable corridor.",
           at=ship_at("2024-11-17T06:30:00Z")),
        ev(T_BCS, "cut", "BCS East-West Interlink cut", "Gotland–Lithuania link fails ~08:00 UTC.",
           at=r5(p_bcs), ref="bcs"),
        ev("2024-11-18T01:00:00Z", "dark", "AIS signal lost", "Transponder silent again.",
           at=ship_at("2024-11-18T01:00:00Z")),
        ev(T_CLION, "cut", "C-Lion1 cut", "Finland–Germany link fails ~02:00 UTC, east of Öland.",
           at=r5(p_clion), ref="clion"),
        ev("2024-11-18T03:00:00Z", "info", "No alert was raised · 18 h between cuts",
           "Anchor dragged ~190 km across two cables. Nobody intervened."),
    ]
    ev_alert = {"ais": "Lost 06:30 UTC in cable zone", "buoys": f"Drag sound · 3 of 4 buoys ({c_bcs['id']})",
                "position": "Acoustic cross-bearing ±2 km", "galileo": "Buoy positions authenticated (OSNMA)"}
    s2 = [
        ev(win[0], "info", "Yi Peng 3 · Ust-Luga → Port Said", "Same night, with Cable Watch watching.",
           at=ship_at(win[0])),
        ev("2024-11-17T06:30:00Z", "dark", "AIS signal lost", "Transponder goes silent near the cable corridor.",
           at=ship_at("2024-11-17T06:30:00Z")),
        ev("2024-11-17T06:40:00Z", "alert", "WATCH · AIS lost in cable zone",
           "Rule: AIS gap within 20 km of BCS and C-Lion1.", level=1, at=ship_at("2024-11-17T06:40:00Z"),
           evidence={"ais": "Lost 06:30 UTC in cable zone", "buoys": "—", "position": "Last AIS fix",
                     "galileo": "—"}),
        ev("2024-11-17T07:10:00Z", "info", "Buoys hear anchor-chain drag",
           f"Hydrophones in cluster {c_bcs['id']} pick up a grinding chain signature.", ref=c_bcs["id"],
           at=[c_bcs["lat"], c_bcs["lon"]]),
        ev("2024-11-17T07:35:00Z", "pass", "Kinéis satellite pass · buoy report received",
           "9-byte buoy reports relayed via ~400 MHz uplink.", ref=c_bcs["id"]),
        ev("2024-11-17T07:36:00Z", "alert", "WARNING · drag confirmed acoustically",
           "AIS suspicion + acoustic drag signature.", level=2, push=True, at=ship_at("2024-11-17T07:36:00Z"),
           evidence={"ais": "Lost 06:30 UTC in cable zone", "buoys": ev_alert["buoys"],
                     "position": "Acoustic bearing", "galileo": ev_alert["galileo"]}),
        ev(T_BCS, "cut", "BCS East-West Interlink cut", "The first cable is still hit; the ship is already tracked.",
           at=r5(p_bcs), ref="bcs"),
        ev("2024-11-17T08:05:00Z", "alert", "ALERT · coast guard dispatched",
           "Operator escalates to the Swedish Coast Guard.", level=3, push=True,
           at=ship_at("2024-11-17T08:05:00Z"), evidence=ev_alert),
        ev("2024-11-17T12:40:00Z", "intercept", "Coast guard alongside · anchor raised",
           "Ship stopped and escorted. Simulated outcome.", at=ship_at("2024-11-17T12:40:00Z")),
        ev(T_CLION, "ghost", "Without Cable Watch: C-Lion1 cut here", "In reality the second cut happened here.",
           at=r5(p_clion), ref="clion"),
        ev("2024-11-18T03:00:00Z", "info", "C-Lion1 intact",
           "First alert 19 h 20 min before the second cut.", ref="clion"),
    ]

    # --- scene J: jamming attack (simulated) ---
    jc = near((55.85, 17.0))
    jam = {"center": [jc["lat"], jc["lon"]], "radiusKm": 20}
    j = [
        ev("2026-11-30T03:10:00Z", "jam", "GNSS + 400 MHz jamming starts",
           "A vessel near the cable starts jamming GPS and the Kinéis uplink band.", at=jam["center"]),
        ev("2026-11-30T03:14:00Z", "alert", "WATCH · AIS positions jumping", "Nearby ships report impossible jumps.",
           level=1, push=True, at=jam["center"],
           evidence={"ais": "Position jumps · 6 ships", "buoys": "—", "position": "—", "galileo": "—"}),
        ev("2026-11-30T03:20:00Z", "info", "Buoys in zone silent", "No heartbeat from buoys inside the jammed area.",
           ref=jc["id"]),
        ev("2026-11-30T03:24:00Z", "relay", "Alert relayed over LoRa 868 MHz",
           "In-zone buoys hand reports to buoys outside the jammed band.", ref=jc["id"]),
        ev("2026-11-30T03:40:00Z", "pass", "Kinéis pass via buoys outside zone", "Reports reach the satellite.",
           ref=jc["id"]),
        ev("2026-11-30T03:41:00Z", "alert", "ALERT · jammer located ±3 km",
           "Silent zone + position jumps intersect on one vessel.", level=3, push=True, at=jam["center"],
           evidence={"ais": "Position jumps · 6 ships", "buoys": "Silent zone 20 km",
                     "position": "Jammer centre ±3 km", "galileo": "Out-of-zone buoys OSNMA-authenticated"}),
        ev("2026-11-30T03:50:00Z", "info", "Galileo OSNMA: buoy fixes still authentic",
           "Buoys outside the zone keep OSNMA-authenticated Galileo positions."),
    ]

    # --- scene D: dark vessel (simulated) ---
    c_prev = min((c for c in clusters if c["lat"] > c_bcs["lat"] + 0.2), key=lambda c: hav((c["lat"], c["lon"]), p_bcs),
                 default=c_bcs)
    d_start, d_end = "2026-11-30T04:00:00Z", "2026-11-30T09:00:00Z"
    dpath = Path([offset((c_prev["lat"], c_prev["lon"]), 15, 10), (c_prev["lat"], c_prev["lon"]),
                  (c_bcs["lat"], c_bcs["lon"]), offset((c_bcs["lat"], c_bcs["lon"]), -15, -15)])
    dark_track = [{"t": iso(parse(d_start) + i * 1800), "lat": round(dpath.at(dpath.length * i / 10)[0], 5),
                   "lon": round(dpath.at(dpath.length * i / 10)[1], 5)} for i in range(11)]
    d = [
        ev("2026-11-30T04:10:00Z", "info", "Unknown vessel · no AIS", "Nothing on AIS. The sea is not empty.",
           at=[dark_track[0]["lat"], dark_track[0]["lon"]]),
        ev("2026-11-30T05:00:00Z", "info", "Buoys hear engine", f"Cluster {c_prev['id']}: propeller signature.",
           ref=c_prev["id"], at=[c_prev["lat"], c_prev["lon"]]),
        ev("2026-11-30T06:20:00Z", "pass", "Kinéis pass", "Buoy reports received.", ref=c_prev["id"]),
        ev("2026-11-30T06:21:00Z", "alert", "WARNING · dark vessel over cable", "Engine heard, no AIS.",
           level=2, push=True, at=[c_prev["lat"], c_prev["lon"]],
           evidence={"ais": "No transponder", "buoys": f"Engine · {c_prev['id']}", "position": "Acoustic",
                     "galileo": "Buoy positions authenticated (OSNMA)"}),
        ev("2026-11-30T07:30:00Z", "info", "Buoys hear engine", f"Cluster {c_bcs['id']}: same signature, moving south.",
           ref=c_bcs["id"], at=[c_bcs["lat"], c_bcs["lon"]]),
        ev("2026-11-30T07:50:00Z", "info", "Sentinel-1 radar confirms vessel ~190 m",
           "Copernicus SAR detects a ship where AIS shows nothing.", at=[c_bcs["lat"], c_bcs["lon"]]),
        ev("2026-11-30T07:52:00Z", "alert", "ALERT · dark vessel tracked", "Two clusters + radar agree.",
           level=3, push=True, at=[c_bcs["lat"], c_bcs["lon"]],
           evidence={"ais": "No transponder", "buoys": f"Engine · {c_prev['id']} → {c_bcs['id']}",
                     "position": "Sentinel-1 SAR", "galileo": "Buoy positions authenticated (OSNMA)"}),
    ]

    # --- scene S: spoofed position (simulated) ---
    kin = r5(offset(p_clion, 1.5, 1.0))
    s = [
        ev("2026-11-30T02:05:00Z", "spoof", "AIS claims: at anchor off Klaipėda", "Reported position is 230 km away.",
           at=[55.72, 20.95]),
        ev("2026-11-30T02:20:00Z", "info", "Kin'Trust63: signal from cable zone (±5 km)",
           "Satellite geolocates the AIS radio signal itself.", at=kin),
        ev("2026-11-30T02:30:00Z", "info", "Buoys hear anchor drag", f"Cluster {c_clion['id']} at C-Lion1.",
           ref=c_clion["id"], at=[c_clion["lat"], c_clion["lon"]]),
        ev("2026-11-30T02:31:00Z", "alert", "ALERT · position spoofing", "AIS says Klaipėda; signal and sound say C-Lion1.",
           level=3, push=True, at=kin,
           evidence={"ais": "Claims Klaipėda anchorage", "buoys": f"Drag · {c_clion['id']}",
                     "position": "Kin'Trust63 ±5 km at C-Lion1", "galileo": "Buoy positions authenticated (OSNMA)"}),
    ]

    pace = [[0, win[0]], [3, "2024-11-17T06:30:00Z"], [15, "2024-11-17T08:10:00Z"], [20, "2024-11-17T12:45:00Z"],
            [26, "2024-11-18T01:30:00Z"], [31, "2024-11-18T02:15:00Z"], [36, win[1]]]  # (elapsed s, sim time)
    windows = [win, ("2026-11-30T02:00:00Z", "2026-11-30T09:00:00Z")]
    scenes = {
        "s1": {"key": "s1", "title": "As it happened", "label": RECON, "start": win[0], "end": win[1],
               "durationS": 36, "camera": cam, "pace": pace, "events": s1},
        "s2": {"key": "s2", "title": "With Cable Watch", "label": "TRACK RECONSTRUCTED · RESPONSE SIMULATED", "start": win[0], "end": win[1],
               "durationS": 36, "camera": cam, "pace": pace, "events": s2},
        "j": {"key": "j", "title": "Jamming attack", "label": SIM, "start": "2026-11-30T03:00:00Z",
              "end": "2026-11-30T04:30:00Z", "durationS": 30, "camera": {"center": jam["center"], "zoom": 9},
              "events": j, "jam": jam,
              "ships": build_jam_ships(jam["center"], jam["radiusKm"], rng, "2026-11-30T03:00:00Z", "2026-11-30T04:30:00Z")},
        "d": {"key": "d", "title": "Dark ship", "label": SIM, "start": d_start, "end": d_end, "durationS": 25,
              "camera": {"center": r5(((c_prev["lat"] + c_bcs["lat"]) / 2, (c_prev["lon"] + c_bcs["lon"]) / 2)),
                         "zoom": 8}, "events": d, "darkTrack": dark_track},
        "s": {"key": "s", "title": "Spoofed position", "label": SIM, "start": "2026-11-30T02:00:00Z",
              "end": "2026-11-30T03:00:00Z", "durationS": 25,
              "camera": {"center": r5(((55.72 + p_clion[0]) / 2, (20.95 + p_clion[1]) / 2)), "zoom": 7.5},
              "events": s, "spoofAis": [55.72, 20.95], "kintrust": {"center": kin, "radiusKm": 5}},
    }
    return {
        "meta": {"note": "Yi Peng 3 track reconstructed from public reports; cut times per RIPE NCC / Cinia. "
                         "Background traffic synthetic. Scenes J, D, S simulated.", "sources": SOURCES},
        "cables": {"bcs": [r5(p) for _, l in cable_lines(geo, BCS) for p in l],
                   "clion": [r5(p) for _, l in cable_lines(geo, CLION) for p in l]},
        "route": [list(p) for p in ROUTE],
        "cuts": cuts,
        "track": track,
        "clusters": clusters,
        "buoys": buoys,
        "bg": build_bg(route, rng, windows),
        "scenes": scenes,
    }


def main():
    with open(GEO) as f:
        scn = build(json.load(f))
    with open(OUT, "w") as f:
        f.write("window.SCN = " + json.dumps(scn, separators=(",", ":")) + ";\n")
    print(f"wrote {OUT} ({os.path.getsize(OUT) // 1024} KB, {len(scn['track'])} track pts, "
          f"{len(scn['clusters'])} clusters, {len(scn['buoys'])} buoys)")


if __name__ == "__main__":
    main()
