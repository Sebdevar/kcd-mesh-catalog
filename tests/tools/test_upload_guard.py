import unittest

from catalogue_files import image_name, variant_key
from upload_guard import guard_problems, stem_branch

MESH = "objects/manmade/barrels/barrel_a.cgf"
OTHER = "objects/manmade/barrels/barrel_b.cgf"
BRANCH = "upload/manmade__barrels__barrel_a"
P1, P2 = image_name(MESH, 1), image_name(MESH, 2)
BASE = {OTHER: {"photos": [image_name(OTHER, 1)], "v": 1}}
MESHES = {MESH, OTHER}
VARIANT = variant_key(MESH, "barrel_dark")
VARIANTS = {VARIANT, variant_key(OTHER, "barrel_dark")}
VARIANT_BRANCH = "upload/manmade__barrels__barrel_a@barrel_dark"
V1, V2 = image_name(VARIANT, 1), image_name(VARIANT, 2)


def head(**entries):
    return {**BASE, MESH: {"photos": [P1, P2], "v": 2}, **entries}


def files(*extra, photos=(P1, P2)):
    return [{"filename": "data/shots.json", "status": "modified"}, *({"filename": p, "status": "added"} for p in photos), *extra]


def check(changed=None, head_shots=None, base_shots=BASE, branch=BRANCH):
    return guard_problems(files() if changed is None else changed, base_shots, head() if head_shots is None else head_shots, MESHES, branch)


class GuardTest(unittest.TestCase):
    def test_a_good_upload_passes(self):
        self.assertEqual(check(), [])

    def test_another_file_is_refused(self):
        self.assertIn("changes tools/check_data.py, which uploads may not touch",
                      check(files({"filename": "tools/check_data.py", "status": "modified"})))

    def test_an_existing_photo_cannot_be_replaced(self):
        changed = files({"filename": image_name(OTHER, 1), "status": "modified"})
        self.assertIn(f"changes {image_name(OTHER, 1)}, which uploads may not touch", check(changed))

    def test_existing_entries_must_stay_as_they_are(self):
        edited = head(**{OTHER: {"photos": [], "blocked": True}})
        self.assertIn(f"changes the entry for {OTHER}", check(head_shots=edited))
        removed = head()
        del removed[OTHER]
        self.assertIn(f"removes the entry for {OTHER}", check(head_shots=removed))

    def test_the_branch_is_named_after_photo_1(self):
        self.assertEqual(stem_branch(MESH), BRANCH)
        self.assertEqual(stem_branch(VARIANT), VARIANT_BRANCH)

    def test_mesh_that_already_has_an_entry_on_main(self):
        self.assertIn("adds no entry to data/shots.json", check(base_shots=head()))

    def test_one_mesh_per_upload_named_by_the_branch(self):
        two = head(**{"objects/manmade/barrels/barrel_c.cgf": {"photos": [image_name("objects/manmade/barrels/barrel_c.cgf", 1)], "v": 2}})
        self.assertIn("adds entries for 2 meshes; an upload adds one", check(head_shots=two))
        self.assertIn(f"branch should be {BRANCH}, not upload/other", check(branch="upload/other"))

    def test_unknown_mesh(self):
        ghost = "objects/ghost.cgf"
        shots = {**BASE, ghost: {"photos": [image_name(ghost, 1)], "v": 2}}
        problems = guard_problems(files(photos=[image_name(ghost, 1)]), BASE, shots, MESHES, "upload/ghost")
        self.assertIn(f"{ghost} is not in data/meshes.json", problems)

    def test_entry_must_be_exactly_photos_and_version(self):
        self.assertIn(f"the entry for {MESH} may hold only photos and v", check(head_shots=head(**{MESH: {"photos": [P1, P2], "v": 2, "unusable": True}})))
        self.assertIn(f"the entry for {MESH} must list 1 to 4 photos named {P1}, ...",
                      check(head_shots=head(**{MESH: {"photos": [P2, P1], "v": 2}})))
        five = [image_name(MESH, n) for n in range(1, 6)]
        self.assertIn(f"the entry for {MESH} must list 1 to 4 photos named {P1}, ...",
                      check(files(photos=five), head_shots=head(**{MESH: {"photos": five, "v": 2}})))

    def test_files_must_match_the_entry(self):
        self.assertIn(f"does not add {P2}", check(files(photos=[P1])))
        self.assertIn("does not change data/shots.json", check([{"filename": P1, "status": "added"}, {"filename": P2, "status": "added"}]))


def variant_head(key=VARIANT, photos=(V1, V2), base=BASE, **fields):
    return {**base, key: {"photos": list(photos), "v": 2, **fields}}


def check_variant(changed=None, head_shots=None, base_shots=BASE, branch=VARIANT_BRANCH, photos=(V1, V2)):
    """An upload of MESH with the barrel_dark material, changed as the arguments say."""
    return guard_problems(files(photos=photos) if changed is None else changed, base_shots,
                          variant_head(photos=photos, base=base_shots) if head_shots is None else head_shots,
                          MESHES, branch, VARIANTS)


class VariantGuardTest(unittest.TestCase):
    """Photos of a mesh with one of its other materials, under "<mesh path>#<material>"."""

    def test_a_good_variant_upload_passes(self):
        self.assertEqual(check_variant(), [])
        self.assertEqual(check_variant(photos=(V1,)), [])

    def test_a_variant_of_a_mesh_that_has_photos_passes(self):
        base = {**BASE, MESH: {"photos": [P1], "v": 1}}
        self.assertEqual(check_variant(base_shots=base), [])

    def test_unknown_material(self):
        ghost = variant_key(MESH, "barrel_gold")
        photo = image_name(ghost, 1)
        problems = check_variant(files(photos=[photo]), head_shots=variant_head(ghost, [photo]),
                                 branch="upload/manmade__barrels__barrel_a@barrel_gold")
        self.assertEqual(problems, [f"{ghost} is not a material of that mesh in data/meshes.json"])

    def test_a_material_of_another_mesh_is_unknown(self):
        stray = variant_key(MESH, "barrel_b_dark")
        photo = image_name(stray, 1)
        problems = guard_problems(files(photos=[photo]), BASE, variant_head(stray, [photo]), MESHES,
                                  stem_branch(stray), {variant_key(OTHER, "barrel_b_dark")})
        self.assertIn(f"{stray} is not a material of that mesh in data/meshes.json", problems)

    def test_variants_are_refused_when_none_are_known(self):
        problems = guard_problems(files(photos=(V1, V2)), BASE, variant_head(), MESHES, VARIANT_BRANCH)
        self.assertIn(f"{VARIANT} is not a material of that mesh in data/meshes.json", problems)

    def test_three_photos_are_refused(self):
        three = (V1, V2, image_name(VARIANT, 3))
        self.assertIn(f"the entry for {VARIANT} must list 1 to 2 photos named {V1}, ...", check_variant(photos=three))

    def test_photos_must_have_the_variants_names(self):
        self.assertIn(f"the entry for {VARIANT} must list 1 to 2 photos named {V1}, ...", check_variant(photos=(P1, P2)))
        self.assertIn(f"the entry for {VARIANT} must list 1 to 2 photos named {V1}, ...", check_variant(photos=(V2, V1)))
        other_variant = image_name(variant_key(MESH, "barrel_red"), 1)
        self.assertIn(f"the entry for {VARIANT} must list 1 to 2 photos named {V1}, ...", check_variant(photos=(other_variant,)))

    def test_wrong_branch(self):
        self.assertIn(f"branch should be {VARIANT_BRANCH}, not {BRANCH}", check_variant(branch=BRANCH))
        self.assertIn(f"branch should be {VARIANT_BRANCH}, not upload/manmade__barrels__barrel_a@barrel_red",
                      check_variant(branch="upload/manmade__barrels__barrel_a@barrel_red"))

    def test_extra_fields(self):
        for extra in ({"note": "hello"}, {"unusable": True}, {"blocked": True}):
            self.assertIn(f"the entry for {VARIANT} may hold only photos and v", check_variant(head_shots=variant_head(**extra)))

    def test_extra_files(self):
        self.assertIn("changes tools/upload_guard.py, which uploads may not touch",
                      check_variant(files({"filename": "tools/upload_guard.py", "status": "modified"}, photos=(V1, V2))))
        self.assertIn(f"changes {P1}, which uploads may not touch",
                      check_variant(files({"filename": P1, "status": "added"}, photos=(V1, V2))))
        self.assertIn(f"does not add {V2}", check_variant(files(photos=(V1,))))

    def test_existing_entry_changed(self):
        changed = variant_head(**{"v": 2})
        changed[OTHER] = {"photos": [], "blocked": True}
        self.assertIn(f"changes the entry for {OTHER}", check_variant(head_shots=changed))

    def test_a_variant_that_already_has_an_entry(self):
        base = variant_head(photos=(V1,))
        self.assertIn("adds no entry to data/shots.json", check_variant(base_shots=base, head_shots=variant_head(photos=(V1, V2), base=base)))

    def test_a_variant_and_its_mesh_in_one_upload(self):
        both = {**variant_head(), MESH: {"photos": [P1], "v": 2}}
        self.assertIn("adds entries for 2 meshes; an upload adds one", check_variant(head_shots=both))

    def test_a_blocked_or_unusable_mesh_takes_no_variant_photos(self):
        for closed in ({"photos": [], "blocked": True}, {"photos": [], "unusable": True}):
            base = {**BASE, MESH: closed}
            self.assertIn(f"{MESH} is closed to uploads, so are its other materials", check_variant(base_shots=base))

    def test_an_entry_that_is_not_an_object(self):
        self.assertIn(f"the entry for {VARIANT} is not an object", check_variant(head_shots={**BASE, VARIANT: [V1]}))


if __name__ == "__main__":
    unittest.main()
