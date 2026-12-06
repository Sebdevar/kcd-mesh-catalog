import unittest

from catalogue_files import image_name
from check_data import problems

MESH = "objects/manmade/barrels/barrel_a.cgf"
P1 = image_name(MESH, 1)
P2 = image_name(MESH, 2)


class ProblemsTest(unittest.TestCase):
    def test_consistent_data(self):
        self.assertEqual(problems({MESH}, {MESH: {"photos": [P1, P2]}}, {P1, P2}), [])

    def test_unusable_needs_no_photo(self):
        self.assertEqual(problems({MESH}, {MESH: {"unusable": True, "photos": []}}, set()), [])

    def test_entry_without_photos_or_unusable(self):
        self.assertEqual(problems({MESH}, {MESH: {"photos": []}}, set()), [f"{MESH}: has no photos and is not unusable"])

    def test_photos_out_of_order(self):
        self.assertEqual(problems({MESH}, {MESH: {"photos": [P2, P1]}}, {P1, P2}), [
            f"{MESH}: photo 1 should be {P1}, not {P2}",
            f"{MESH}: photo 2 should be {P2}, not {P1}",
        ])

    def test_each_kind_of_problem(self):
        shots = {
            "objects/gone.cgf": {"photos": ["img/gone.jpg"]},  # unknown mesh, wrong name, image missing
            MESH: {"photos": [P1]},
        }
        found = problems({MESH}, shots, {"img/stray.jpg"})
        self.assertEqual(found, [
            "objects/gone.cgf: not in data/meshes.json",
            "objects/gone.cgf: img/gone.jpg is missing",
            f"{MESH}: {P1} is missing",
            "img/stray.jpg: not used by any shot",
        ])

    def test_blocked_needs_no_photo(self):
        self.assertEqual(problems({MESH}, {MESH: {"blocked": True, "photos": []}}, set()), [])

    def test_blocked_with_photos(self):
        self.assertEqual(problems({MESH}, {MESH: {"blocked": True, "photos": [P1]}}, {P1}), [f"{MESH}: is blocked but has photos"])

    def test_photo_without_a_green_background(self):
        found = problems({MESH}, {MESH: {"photos": [P1, P2]}}, {P1, P2}, green_scores={P1: 0.95, P2: 0.5})
        self.assertEqual(found, [f"{P2}: background is not green enough (0.50, needs 0.80)"])

    def test_old_fields_are_rejected(self):
        self.assertEqual(problems({MESH}, {MESH: {"img": P1, "photos": [P1]}}, {P1}), [f"{MESH}: uses the old img/back fields"])


if __name__ == "__main__":
    unittest.main()
