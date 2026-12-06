import unittest

from catalogue_files import image_name

MESH = "objects/manmade/barrels/barrel_a.cgf"


class ImageNameTest(unittest.TestCase):
    def test_folder_is_part_of_the_name(self):
        self.assertEqual(image_name(MESH, back=False), "img/manmade__barrels__barrel_a.jpg")

    def test_back_photo(self):
        self.assertEqual(image_name(MESH, back=True), "img/manmade__barrels__barrel_a__back.jpg")


if __name__ == "__main__":
    unittest.main()
