import importlib.util
from pathlib import Path
import unittest


source = Path(__file__).resolve().parents[2] / "tools/prepare-private-osm.py"
spec = importlib.util.spec_from_file_location("prepare_private_osm", source)
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)


class PrivateOSMTest(unittest.TestCase):
    def road(self, **tags):
        return list(prepare.candidate_rows({
            "properties": {"@type": "way", "@id": 1, "highway": "residential", **tags},
            "geometry": {"type": "LineString", "coordinates": [[1, 2], [3, 4]]},
        }))

    def test_explicit_side_can_override_both_across_schemas(self):
        rows = self.road(**{"parking:both": "lane", "parking:lane:right": "no_parking"})
        self.assertEqual([r["side"] for r in rows], ["LEFT"])
        self.assertEqual(rows[0]["geometry"]["coordinates"], [[1, 2], [3, 4]])

    def test_unknown_missing_and_offstreet_do_not_create_curb_candidates(self):
        for tag in ({}, {"parking:both": "separate"}, {"parking:left": "unexpected"}):
            self.assertEqual(self.road(**tag), [])

    def test_keeps_conditional_language_without_assuming_free(self):
        rows = self.road(**{"parking:lane:both": "parallel", "parking:condition:both": "free",
                            "parking:right:fee:conditional": "yes @ (Sa)"})
        self.assertEqual([row["fee"] for row in rows], ["no", ""])
        self.assertEqual(rows[1]["tags"]["parking:right:fee:conditional"], "yes @ (Sa)")

    def test_facilities_do_not_advertise_private_or_synthetic_capacity(self):
        feature = {"properties": {"@type": "node", "@id": 1, "amenity": "parking", "access": "private"},
                   "geometry": {"type": "Point", "coordinates": [1, 2]}}
        self.assertEqual(list(prepare.candidate_rows(feature)), [])
        feature["properties"]["access"] = "yes"
        feature["properties"].update({"official_name": "Synthetic Garage", "opening_hours": "Mo-Fr 08:00-18:00",
                                      "operator": "Synthetic Operator", "addr:street": "Demo Street", "charge": "3 USD/hour"})
        row, = prepare.candidate_rows(feature)
        self.assertEqual(row["point"], [1, 2])
        self.assertEqual(row["street"], "Synthetic Garage")
        self.assertEqual(row["tags"]["opening_hours"], "Mo-Fr 08:00-18:00")
        self.assertEqual(row["tags"]["operator"], "Synthetic Operator")
        self.assertNotIn("capacity", row)


if __name__ == "__main__":
    unittest.main()
