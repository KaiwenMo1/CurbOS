"""Synthetic image and provenance tests for the local Westwood experiment."""

from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

from PIL import Image


script = Path(__file__).resolve().parents[2] / "tools/westwood-image-review.py"
spec = importlib.util.spec_from_file_location("westwood_image_review", script)
pilot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pilot)


class WestwoodImagesTest(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        self.geometry = self.root / "segments.geojson"
        self.geometry.write_text(json.dumps({"type": "FeatureCollection", "features": [{
            "type": "Feature", "properties": {"curb_objectid": 1, "driveway_objectid": 2,
                "class": "DRIVEWAY_ADJACENT_SOURCE_CURB_BOUNDARY"},
            "geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]},
        }]}))
        self.images = self.root / "images"
        self.images.mkdir()
        self.image = self.images / "synthetic.png"
        Image.new("RGB", (32, 24), (185, 30, 20)).save(self.image)
        self.row = dict(zip(pilot.CAPTURE_FIELDS, (
            "synthetic", "1", "OWNER_PHOTO", "synthetic fixture", "Synthetic", "2026-12-09T10:00:00-08:00",
            "Fixture collector", self.image.name, "E", "0,0,16,16", "4,10,23,10", "NO PARKING 8 AM TO 6 PM →",
        )))
        self.review = dict(zip(pilot.REVIEW_FIELDS, (
            "synthetic", sha256(self.image.read_bytes()).hexdigest(), "Fixture reviewer", "E", "MATCH",
            "RED", "VISIBLE", "23,11,4,10", "NO_PARKING",
        )))

    def evaluate(self, review=None):
        return pilot.evaluate(self.geometry, {"synthetic": self.row}, self.images,
                              {"synthetic": review} if review is not None else {})

    def test_red_driveway_and_no_parking_with_independent_side_match(self):
        report = self.evaluate(self.review)
        result = report["rows"][0]
        self.assertEqual(result["comparison"]["checks"], {"paint": "MATCH", "driveway": "MATCH", "sign": "MATCH"})
        self.assertEqual(result["driveway_objectid"], 2)
        self.assertEqual(result["comparison"]["driveway_span_max_delta_px"], 1.0)
        self.assertEqual(result["driveway_span_px"], (4, 10, 23, 10))
        self.assertEqual(result["sign_text"], self.row["sign_text"])
        self.assertEqual(report["legal_status"], "UNKNOWN")
        self.assertEqual(report["label_comparisons"]["sign"], {"MATCH": 1})

    def test_white_crop_mapillary_label_and_other_colours(self):
        for colour, expected in [((247, 246, 247), "WHITE"), ((138, 139, 137), "UNKNOWN")]:
            with self.subTest(colour=colour):
                Image.new("RGB", (32, 24), colour).save(self.image)
                self.row.update(source="MAPILLARY", sign_text="passenger loading only")
                result = self.evaluate()["rows"][0]
                self.assertEqual(result["candidates"], {"paint": expected, "driveway": "VISIBLE", "sign": "LOADING"})
        self.assertEqual(pilot.sign_candidate("2 HOUR PARKING"), "PARKING_SIGN")
        self.assertEqual(pilot.sign_candidate("NO PARKING EXCEPT LOADING"), "UNKNOWN")

    def test_wrong_side_suppresses_comparisons_and_absence_abstains(self):
        report = self.evaluate(self.review | {"street_side": "W"})
        self.assertEqual(report["side_comparisons"], {"MISMATCH": 1})
        self.assertEqual(report["rows"][0]["comparison"]["checks"], {})
        self.row.update(street_side="UNKNOWN")
        self.assertEqual(self.evaluate(self.review)["side_comparisons"], {"UNKNOWN": 1})
        self.row.update(street_side="E", driveway_span="")
        wrong_geometry = self.evaluate(self.review | {"geometry_match": "MISMATCH"})
        self.assertEqual(wrong_geometry["geometry_reviews"], {"MISMATCH": 1})
        self.assertEqual(wrong_geometry["label_comparisons"]["driveway"], {})
        self.assertEqual(self.evaluate(self.review)["label_comparisons"]["driveway"], {"ABSTAINED": 1})

    def test_wrong_hash_same_reviewer_and_cross_target_are_rejected(self):
        for review in (self.review | {"image_sha256": "0" * 64},
                       self.review | {"reviewer": " Fixture Collector "}):
            with self.assertRaisesRegex(ValueError, "exact image bytes"):
                self.evaluate(review)
        self.row["curb_objectid"] = "3"
        with self.assertRaisesRegex(ValueError, "outside the retained pilot"):
            self.evaluate()

    def test_image_escape_and_missing_capture_offset_are_rejected(self):
        self.row.update(captured_at="2026-12-09T10:00:00")
        with self.assertRaisesRegex(ValueError, "explicit offset"):
            self.evaluate()
        escaped = self.root / "outside.png"
        escaped.write_bytes(self.image.read_bytes())
        self.row.update(captured_at="2026-12-09T10:00:00-08:00", image="../outside.png")
        with self.assertRaisesRegex(ValueError, "inside the image directory"):
            self.evaluate()

    def test_missing_photographs_preserve_geometry_only_status(self):
        report = pilot.evaluate(self.geometry, {}, self.images, {})
        self.assertEqual((report["source_targets"], report["targets_with_images"], report["captures"]), (1, 0, 0))
        self.assertEqual(report["legal_status"], "UNKNOWN")


if __name__ == "__main__":
    unittest.main()
