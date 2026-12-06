import unittest

from check_data import problems

MESH = "objects/manmade/barrels/barrel_a.cgf"
FRONT = "img/manmade__barrels__barrel_a.jpg"
BACK = "img/manmade__barrels__barrel_a__back.jpg"


class ProblemsTest(unittest.TestCase):
    def test_consistent_data(self):
        self.assertEqual(problems({MESH}, {MESH: {"img": FRONT, "back": BACK}}, {FRONT, BACK}), [])

    def test_unusable_needs_no_photo(self):
        self.assertEqual(problems({MESH}, {MESH: {"unusable": True}}, set()), [])

    def test_each_kind_of_problem(self):
        shots = {
            "objects/gone.cgf": {"img": "img/gone.jpg"},  # unknown mesh, image missing
            MESH: {"img": "img/wrong_name.jpg", "note": "x"},
        }
        found = problems({MESH}, shots, {"img/wrong_name.jpg", "img/stray.jpg"})
        self.assertEqual(found, [
            "objects/gone.cgf: not in data/meshes.json",
            "objects/gone.cgf: img/gone.jpg is missing",
            f"{MESH}: img should be {FRONT}, not img/wrong_name.jpg",
            "img/stray.jpg: not used by any shot",
        ])

    def test_entry_without_photo_or_unusable(self):
        self.assertEqual(problems({MESH}, {MESH: {"note": "x"}}, set()), [f"{MESH}: has neither a photo nor unusable"])


if __name__ == "__main__":
    unittest.main()
