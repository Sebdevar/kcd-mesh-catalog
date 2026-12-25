import unittest

from catalogue_files import generated_name, image_name
from check_data import generated_problems, problems, tag_problems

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


class GeneratedProblemsTest(unittest.TestCase):
    PICTURE = "generated/manmade__barrels__barrel_a.webp"

    def test_listed_and_present(self):
        self.assertEqual(generated_name(MESH), self.PICTURE)
        self.assertEqual(generated_problems({MESH}, {MESH}, {self.PICTURE}), [])

    def test_each_kind_of_problem(self):
        self.assertEqual(generated_problems({MESH}, {MESH, "objects/gone.cgf"}, {"generated/gone.webp", "generated/stray.webp"}), [
            "objects/gone.cgf: has a generated picture but is not in data/meshes.json",
            f"{self.PICTURE}: is missing",
            "generated/stray.webp: not in data/generated.json",
        ])


class VariantProblemsTest(unittest.TestCase):
    VARIANT = MESH + "#barrel_b"
    V1 = image_name(VARIANT, 1)
    V2 = image_name(VARIANT, 2)
    V3 = image_name(VARIANT, 3)

    def test_variant_with_two_photos(self):
        self.assertEqual(problems({MESH, self.VARIANT}, {self.VARIANT: {"photos": [self.V1, self.V2]}}, {self.V1, self.V2}), [])

    def test_unknown_material(self):
        self.assertEqual(problems({MESH}, {self.VARIANT: {"photos": [self.V1]}}, {self.V1}),
                         [f"{self.VARIANT}: not a material of that mesh in data/meshes.json"])

    def test_at_most_two_photos(self):
        photos = [self.V1, self.V2, self.V3]
        self.assertEqual(problems({self.VARIANT}, {self.VARIANT: {"photos": photos}}, set(photos)),
                         [f"{self.VARIANT}: has 3 photos; a material takes at most 2"])

    def test_cannot_be_unusable(self):
        self.assertEqual(problems({self.VARIANT}, {self.VARIANT: {"photos": [self.V1], "unusable": True}}, {self.V1}),
                         [f"{self.VARIANT}: a material cannot be unusable"])


class TagProblemsTest(unittest.TestCase):
    def test_protected_tag_may_not_be_stored(self):
        self.assertEqual(tag_problems({MESH}, {MESH: ["Fence", "variant"]}),
                         [f"{MESH}: tag 'variant' is set by the catalogue itself and may not be stored"])

    def test_consistent_tags(self):
        self.assertEqual(tag_problems({MESH}, {MESH: ["Decal", "Fence"]}), [])

    def test_no_tags_at_all(self):
        self.assertEqual(tag_problems({MESH}, {}), [])

    def test_unknown_mesh(self):
        self.assertEqual(tag_problems({MESH}, {"objects/gone.cgf": ["Decal"]}), ["objects/gone.cgf: not in data/meshes.json"])

    def test_value_must_be_a_non_empty_list(self):
        self.assertEqual(tag_problems({MESH}, {MESH: "Decal"}), [f"{MESH}: tags must be a list"])
        self.assertEqual(tag_problems({MESH}, {MESH: []}), [f"{MESH}: has an empty tag list"])

    def test_bad_name(self):
        self.assertEqual(len(tag_problems({MESH}, {MESH: ["Fence,Decal"]})), 1)

    def test_same_tag_in_different_capitals(self):
        self.assertEqual(tag_problems({MESH}, {MESH: ["Fence", "fence"]}), [f"{MESH}: tag 'fence' appears twice"])

    def test_malformed_input_does_not_crash(self):
        self.assertEqual(tag_problems({MESH}, ["Decal"]), ["data/tags.json: must be an object"])
        self.assertEqual(len(tag_problems({MESH}, {MESH: [5]})), 1)


if __name__ == "__main__":
    unittest.main()
