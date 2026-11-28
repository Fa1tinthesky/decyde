import json
import math
import os
import unittest

from scenario import build_scenario as bs

HERE = os.path.dirname(os.path.abspath(__file__))
GEO = os.path.join(HERE, "..", "graphics", "data", "tg_cables_baltic.geojson")


def hav(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


class BuildScenarioTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(GEO) as f:
            cls.geo = json.load(f)
        cls.scn = bs.build(cls.geo)

    def nearest_sample(self, t):
        return min(self.scn["track"], key=lambda s: abs(bs.parse(s["t"]) - bs.parse(t)))

    def test_cut_order_and_times(self):
        cuts = self.scn["cuts"]
        self.assertEqual(cuts["bcs"]["t"], "2024-11-17T08:00:00Z")
        self.assertEqual(cuts["clion"]["t"], "2024-11-18T02:00:00Z")
        times = [s["t"] for s in self.scn["track"]]
        self.assertLess(times.index(self.nearest_sample(cuts["bcs"]["t"])["t"]),
                        times.index(self.nearest_sample(cuts["clion"]["t"])["t"]))

    def test_cut_positions(self):
        b, c = self.scn["cuts"]["bcs"], self.scn["cuts"]["clion"]
        self.assertLess(abs(b["lat"] - 56.791), 0.01)
        self.assertLess(abs(b["lon"] - 19.849), 0.01)
        self.assertLess(abs(c["lat"] - 55.855), 0.01)
        self.assertLess(abs(c["lon"] - 17.358), 0.01)
        d = hav((b["lat"], b["lon"]), (c["lat"], c["lon"]))
        self.assertTrue(180 <= d <= 205, d)

    def test_ais_off_at_cuts(self):
        for k in ("bcs", "clion"):
            self.assertIs(self.nearest_sample(self.scn["cuts"][k]["t"])["ais"], False)

    def test_track_passes_through_cuts(self):
        for k in ("bcs", "clion"):
            cut = self.scn["cuts"][k]
            s = self.nearest_sample(cut["t"])
            self.assertLess(hav((s["lat"], s["lon"]), (cut["lat"], cut["lon"])), 2.0)

    def test_clusters(self):
        clusters, buoys = self.scn["clusters"], self.scn["buoys"]
        self.assertTrue(5 <= len(clusters) <= 7, len(clusters))
        for c in clusters:
            n = sum(1 for b in buoys if b["cluster"] == c["id"])
            self.assertTrue(3 <= n <= 6, (c["id"], n))
        for k in ("bcs", "clion"):
            cut = self.scn["cuts"][k]
            self.assertTrue(any(hav((c["lat"], c["lon"]), (cut["lat"], cut["lon"])) < 2 for c in clusters), k)

    def test_scenes_valid(self):
        for key, sc in self.scn["scenes"].items():
            ts = [bs.parse(e["t"]) for e in sc["events"]]
            self.assertEqual(ts, sorted(ts), key)
            self.assertTrue(all(bs.parse(sc["start"]) <= t <= bs.parse(sc["end"]) for t in ts), key)
            for e in sc["events"]:
                if e["kind"] == "alert":
                    self.assertIn(e["level"], (0, 1, 2, 3))

    def test_s2_claim(self):
        ev = self.scn["scenes"]["s2"]["events"]
        self.assertFalse(any(e["kind"] == "cut" and e.get("ref") == "clion" for e in ev))
        ghosts = [e for e in ev if e["kind"] == "ghost"]
        self.assertEqual(len(ghosts), 1)
        c = self.scn["cuts"]["clion"]
        self.assertLess(hav(ghosts[0]["at"], (c["lat"], c["lon"])), 0.5)
        self.assertTrue(any(e["kind"] == "cut" and e.get("ref") == "bcs" for e in ev))

    def test_labels(self):
        sc = self.scn["scenes"]
        self.assertEqual(sc["s1"]["label"], "RECONSTRUCTED FROM PUBLIC REPORTS")
        self.assertEqual(sc["s2"]["label"], "TRACK RECONSTRUCTED · RESPONSE SIMULATED")
        for k in ("j", "d", "s"):
            self.assertEqual(sc[k]["label"], "SIMULATED SCENARIO")

    def test_jam_scene_has_six_ships_in_zone(self):
        j = self.scn["scenes"]["j"]
        c, r = j["jam"]["center"], j["jam"]["radiusKm"]
        t = bs.parse("2026-11-30T03:14:00Z")
        inside = 0
        for sh in j["ships"]:
            p = min(sh["pts"], key=lambda q: abs(bs.parse(q["t"]) - t))
            inside += hav(c, (p["lat"], p["lon"])) < r
        self.assertEqual(len(j["ships"]), 6)
        self.assertGreaterEqual(inside, 5)

    def test_no_kintrust_fix_while_ais_is_silent(self):
        # Kin'Trust63 geolocates AIS transmissions; a silent transponder gives it nothing
        for e in self.scn["scenes"]["s2"]["events"]:
            if e.get("evidence"):
                self.assertNotIn("Kin'Trust", e["evidence"]["position"], e["title"])

    def test_osnma_never_claims_to_reject_gps(self):
        for sc in self.scn["scenes"].values():
            for e in sc["events"]:
                text = json.dumps(e)
                self.assertNotIn("reject", text.lower(), e["title"])

    def test_s2_pace_gives_the_alert_cluster_time(self):
        sc = self.scn["scenes"]["s2"]
        pace = sc["pace"]
        es = [p[0] for p in pace]
        ts = [bs.parse(p[1]) for p in pace]
        self.assertEqual(es, sorted(es))
        self.assertEqual(ts, sorted(ts))
        self.assertEqual((es[0], pace[0][1], es[-1], pace[-1][1]), (0, sc["start"], sc["durationS"], sc["end"]))

        def elapsed(t):
            t = bs.parse(t)
            for (e0, t0), (e1, t1) in zip(pace, pace[1:]):
                a, b = bs.parse(t0), bs.parse(t1)
                if a <= t <= b:
                    return e0 + (e1 - e0) * (t - a) / (b - a)
        self.assertGreaterEqual(elapsed("2024-11-17T08:05:00Z") - elapsed("2024-11-17T06:40:00Z"), 8)
        self.assertEqual(self.scn["scenes"]["s1"]["pace"], pace)

    def test_deterministic(self):
        self.assertEqual(json.dumps(bs.build(self.geo), sort_keys=True), json.dumps(self.scn, sort_keys=True))


if __name__ == "__main__":
    unittest.main()
