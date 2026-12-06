import json
import unittest

from catalogue_files import ROOT, image_name

MESH = "objects/manmade/barrels/barrel_a.cgf"


class ImageNameTest(unittest.TestCase):
    def test_first_photo_keeps_the_plain_name(self):
        self.assertEqual(image_name(MESH, 1), "img/manmade__barrels__barrel_a.jpg")

    def test_later_photos_are_numbered(self):
        self.assertEqual(image_name(MESH, 2), "img/manmade__barrels__barrel_a__2.jpg")
        self.assertEqual(image_name(MESH, 12), "img/manmade__barrels__barrel_a__12.jpg")

    def test_shared_vectors(self):
        """The same cases js/naming.js is tested against."""
        for mesh, position, expected in json.loads((ROOT / "tests" / "fixtures" / "image_names.json").read_text(encoding="utf-8")):
            with self.subTest(mesh=mesh, position=position):
                self.assertEqual(image_name(mesh, position), expected)


if __name__ == "__main__":
    unittest.main()
