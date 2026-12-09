import importlib.util
from pathlib import Path
import unittest


source = Path(__file__).resolve().parents[2] / "tools/prepare-private-osm.py"
spec = importlib.util.spec_from_file_location("prepare_private_osm", source)
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)


class PrivateOSMTest(unittest.TestCase):
    def feature(self, **tags):
        return {
            "properties": {"@type": "way", "@id": 1, "highway": "residential", **tags},
            "geometry": {"type": "LineString", "coordinates": [[1, 2], [3, 4]]},
        }

    def road(self, **tags):
        return list(prepare.candidate_rows(self.feature(**tags)))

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

    def test_restriction_only_modern_and_legacy_loading_geometry(self):
        feature = self.feature(**{"parking:left:restriction": "no_standing", "parking:condition:right": "loading"})
        left, right = prepare.restriction_rows(feature)
        self.assertEqual((left["side"], left["categories"]), ("LEFT", ["NO_STANDING"]))
        self.assertEqual((right["side"], right["categories"]), ("RIGHT", ["LOADING"]))
        self.assertEqual(right["geometry"], feature["geometry"])
        self.assertEqual(list(prepare.candidate_rows(feature)), [])

    def test_conditional_and_unqualified_legacy_fire_lane(self):
        rule = "no_parking @ (Mo-Fr 08:00-10:00; PH off); no_stopping @ (Sa)"
        feature = self.feature(**{"parking:both": "lane", "parking:right:restriction:conditional": rule})
        row, = prepare.restriction_rows(feature)
        self.assertEqual(row["categories"], ["NO_PARKING", "NO_STOPPING"])
        self.assertTrue(row["conditional"])
        self.assertEqual(row["tags"]["parking:right:restriction:conditional"], rule)
        self.assertEqual([row["side"] for row in prepare.candidate_rows(feature)], ["LEFT"])
        unsigned = self.feature(**{"parking:condition": "no_parking", "parking:condition:reason": "fire_lane"})
        row, = prepare.restriction_rows(unsigned)
        self.assertEqual((row["side"], row["categories"]), ("UNSPECIFIED", ["FIRE_LANE", "NO_PARKING"]))

    def test_side_override_for_restriction_shared_by_both(self):
        feature = self.feature(**{"parking:both": "lane", "parking:both:restriction": "no_parking",
                                  "parking:left:restriction": "none"})
        right, = prepare.restriction_rows(feature)
        self.assertEqual(right["side"], "RIGHT")
        self.assertEqual([row["side"] for row in prepare.candidate_rows(feature)], ["LEFT"])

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
