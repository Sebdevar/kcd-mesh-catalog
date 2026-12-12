import unittest

from catalogue_files import image_name
from upload_guard import guard_problems

MESH = "objects/manmade/barrels/barrel_a.cgf"
OTHER = "objects/manmade/barrels/barrel_b.cgf"
BRANCH = "upload/manmade__barrels__barrel_a"
P1, P2 = image_name(MESH, 1), image_name(MESH, 2)
BASE = {OTHER: {"photos": [image_name(OTHER, 1)], "v": 1}}
MESHES = {MESH, OTHER}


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

    def test_photos_of_another_material_wait_for_a_person(self):
        # uploads cannot add a mesh's photos with another material ("mesh#material") yet; the owner adds those
        variant = MESH + "#barrel_dark"
        photo = image_name(variant, 1)
        shots = {**BASE, variant: {"photos": [photo], "v": 2}}
        self.assertIn(f"{variant} is not in data/meshes.json",
                      check(files(photos=(photo,)), head_shots=shots, branch="upload/manmade__barrels__barrel_a@barrel_dark"))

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


if __name__ == "__main__":
    unittest.main()
