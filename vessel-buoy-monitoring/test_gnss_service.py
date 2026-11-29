"""Run: cd vessel-buoy-monitoring && python3 -m unittest test_gnss_service"""
import unittest

import h3

from services.gnss_service import buoys_in_jam, galileo_counts, jam_cells

KALININGRAD = h3.latlng_to_cell(54.7, 20.5, 4)
GOTLAND = h3.latlng_to_cell(57.5, 18.5, 4)
LISBON = h3.latlng_to_cell(38.7, -9.1, 4)


class GalileoCountsTest(unittest.TestCase):
    def test_counts_fresh_e1_signals_by_health_and_osnma(self):
        svs = {
            "E02@1": {"gnssid": 2, "sigid": 1, "last-seen-s": 8, "health": "ok/ok/val/val", "osnma": True},
            "E05@1": {"gnssid": 2, "sigid": 1, "last-seen-s": 30, "health": "ok/ok/val/val", "osnma": False},
            "E14@1": {"gnssid": 2, "sigid": 1, "last-seen-s": 20, "health": "unhealthy", "osnma": False},
            "E07@1": {"gnssid": 2, "sigid": 1, "last-seen-s": 99999, "health": "ok", "osnma": True},  # not seen lately
            "E02@5": {"gnssid": 2, "sigid": 5, "last-seen-s": 8, "health": "ok", "osnma": True},  # same satellite, other signal
            "G01@0": {"gnssid": 0, "sigid": 0, "last-seen-s": 8, "health": "ok"},  # GPS
        }
        self.assertEqual(galileo_counts(svs), {"seen": 3, "healthy": 2, "osnma": 1})


class JamCellsTest(unittest.TestCase):
    CSV = (
        "hex,count_good_aircraft,count_bad_aircraft\n"
        f"{KALININGRAD},2,8\n"   # 80 % bad: high
        f"{GOTLAND},95,5\n"      # 5 % bad: medium
        f"{LISBON},1,9\n"        # jammed, but outside the Baltic
    )

    def test_keeps_baltic_cells_above_two_percent_with_level(self):
        cells = {c["hex"]: c for c in jam_cells(self.CSV)}
        self.assertEqual(set(cells), {KALININGRAD, GOTLAND})
        self.assertEqual(cells[KALININGRAD]["level"], 2)
        self.assertEqual(cells[GOTLAND]["level"], 1)
        self.assertEqual(len(cells[KALININGRAD]["poly"]), 6)  # hexagon outline as [lat, lon] pairs

    def test_counts_buoys_inside_high_interference_cells_only(self):
        cells = jam_cells(self.CSV)
        buoys = [[54.7, 20.5, 0], [57.5, 18.5, 0], [60.0, 25.0, 0]]
        self.assertEqual(buoys_in_jam(buoys, cells), 1)


if __name__ == "__main__":
    unittest.main()
