import json
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from catalogue_files import ROOT
from green import GREEN_THRESHOLD, green_score, image_green_score, is_green

CASES = json.loads((ROOT / "tests" / "fixtures" / "green_cases.json").read_text(encoding="utf-8"))


def case_pixel_at(case):
    """The case's image: `background`, with a `centre` rectangle `inset` pixels in from every edge."""
    width, height, inset = case["width"], case["height"], case["inset"]

    def pixel_at(x, y):
        inside = inset <= x < width - inset and inset <= y < height - inset
        return tuple(case["centre"] if inside else case["background"])
    return pixel_at


class IsGreenTest(unittest.TestCase):
    def test_shared_pixel_cases(self):
        for r, g, b, expected in CASES["pixels"]:
            with self.subTest(pixel=(r, g, b)):
                self.assertIs(is_green(r, g, b), expected)


class GreenScoreTest(unittest.TestCase):
    def test_threshold(self):
        self.assertEqual(GREEN_THRESHOLD, 0.80)

    def test_shared_image_cases(self):
        for case in CASES["images"]:
            with self.subTest(case["name"]):
                self.assertEqual(green_score(case["width"], case["height"], case_pixel_at(case)), case["expected"])

    def test_half_green_edges(self):
        # left half green, right half red: top and bottom are half green, left side green, right side red
        score = green_score(40, 30, lambda x, y: (0, 200, 0) if x < 20 else (200, 0, 0))
        self.assertAlmostEqual(score, 0.5, delta=0.02)


class ImageGreenScoreTest(unittest.TestCase):
    def test_jpeg_files(self):
        with tempfile.TemporaryDirectory() as folder:
            green, red = Path(folder) / "green.jpg", Path(folder) / "red.jpg"
            Image.new("RGB", (120, 90), (40, 180, 40)).save(green, quality=85)
            Image.new("RGB", (120, 90), (180, 40, 40)).save(red, quality=85)
            self.assertGreaterEqual(image_green_score(green), GREEN_THRESHOLD)
            self.assertLess(image_green_score(red), GREEN_THRESHOLD)


if __name__ == "__main__":
    unittest.main()
