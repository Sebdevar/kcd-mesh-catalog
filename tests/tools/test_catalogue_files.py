import unittest

from catalogue_files import image_name

MESH = "objects/manmade/barrels/barrel_a.cgf"


class ImageNameTest(unittest.TestCase):
    def test_first_photo_keeps_the_plain_name(self):
        self.assertEqual(image_name(MESH, 1), "img/manmade__barrels__barrel_a.jpg")

    def test_later_photos_are_numbered(self):
        self.assertEqual(image_name(MESH, 2), "img/manmade__barrels__barrel_a__2.jpg")
        self.assertEqual(image_name(MESH, 12), "img/manmade__barrels__barrel_a__12.jpg")


if __name__ == "__main__":
    unittest.main()
