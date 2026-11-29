"""Run: cd vessel-buoy-monitoring && python3 -m unittest test_live_service"""
import time
import unittest

from services.live_service import BuoyIndex, flag_reason, snapshot

BUOYS = {"cables": ["NordBalt", "Unnamed cable"], "b": [[55.5, 18.0, 0], [56.0, 19.0, 1]]}
NOW = time.time()


def ship(**kw):
    v = {"mmsi": "1", "lat": 55.5, "lon": 18.0, "pos_time": NOW - 60, "sog": 1.2, "nav_status": 0, "ship_type": 80, "name": "TANKER A"}
    v.update(kw)
    return v


class BuoyIndexTest(unittest.TestCase):
    def test_finds_buoy_within_radius_and_not_beyond(self):
        idx = BuoyIndex(BUOYS)
        d, cable = idx.nearest(55.5 + 1.0 / 111.2, 18.0)  # 1 km north
        self.assertAlmostEqual(d, 1000, delta=15)
        self.assertEqual(cable, "NordBalt")
        self.assertIsNone(idx.nearest(55.5 + 2.0 / 111.2, 18.0))  # 2 km: outside the 1.5 km detection radius


class FlagRuleTest(unittest.TestCase):
    def test_slow_tanker_in_coverage_is_flagged(self):
        self.assertIsNotNone(flag_reason(ship(), NOW))

    def test_fast_ship_is_not_flagged(self):
        self.assertIsNone(flag_reason(ship(sog=11.0), NOW))

    def test_passenger_ship_is_not_flagged(self):
        self.assertIsNone(flag_reason(ship(ship_type=60), NOW))

    def test_stale_position_is_not_flagged(self):
        self.assertIsNone(flag_reason(ship(pos_time=NOW - 2 * 3600), NOW))

    def test_moored_ship_is_not_flagged(self):
        self.assertIsNone(flag_reason(ship(nav_status=5), NOW))

    def test_anchored_ship_without_speed_is_flagged(self):
        self.assertIn("anchor", flag_reason(ship(sog=None, nav_status=1), NOW))


class SnapshotTest(unittest.TestCase):
    def test_snapshot_marks_coverage_and_flags(self):
        idx = BuoyIndex(BUOYS)
        vessels = [ship(mmsi="1"), ship(mmsi="2", lat=60.0, lon=25.0), ship(mmsi="3", sog=12.0)]
        snap = snapshot(vessels, idx, NOW)
        self.assertEqual(snap["stats"], {"tracked": 3, "fresh": 3, "inCoverage": 2, "flagged": 1, "buoys": 2})
        self.assertEqual([f["mmsi"] for f in snap["flags"]], ["1"])
        self.assertEqual(snap["flags"][0]["cable"], "NordBalt")
        self.assertEqual(sorted(s[2] for s in snap["ships"]), [0, 1, 2])  # open sea, in coverage, flagged


if __name__ == "__main__":
    unittest.main()
