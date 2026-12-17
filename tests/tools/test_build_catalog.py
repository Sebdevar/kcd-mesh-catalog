import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import build_catalog
from build_catalog import (DOORS_FOLDER, catalogue_entry, confirmed_elsewhere, group_of, is_animal, is_clothing,
                           is_wanted, material_of_mesh, material_slots, other_materials,
                           paired_folder_materials, prune_tags_file, pruned_tags)


class IsWantedTest(unittest.TestCase):
    def test_ordinary_mesh(self):
        self.assertTrue(is_wanted("objects/manmade/barrels/barrel_a.cgf", "barrel_a"))

    def test_skipped(self):
        for path in ("objects/helpers/arrow.cgf",              # editor-only folder
                     "objects/manmade/barrels/barrel_a_lod1.cgf",  # level-of-detail copy
                     "objects/manmade/barrels/barrel_proxy.cgf"):  # shadow proxy
            with self.subTest(path=path):
                self.assertFalse(is_wanted(path, path.rsplit("/", 1)[1][:-4]))


class IsClothingTest(unittest.TestCase):
    def test_static_clothing_meshes(self):
        for path in ("objects/characters/humans/male/clothing/hands/gloves/gloves02/gloves02_dropmodel.cgf",
                     "objects/characters/humans/female/clothing/f_head/f_cap/f_cap01/f_cap01_dropmodel.cgf",
                     "objects/characters/humans/children/clothing/child_clothing.cgf",
                     "objects/characters/drop_models/torso/shirt_folded_01.cgf"):
            with self.subTest(path=path):
                self.assertTrue(is_clothing(path))

    def test_not_clothing(self):
        for path in ("objects/characters/humans/male/clothing/hands/gloves/gloves02/gloves02.skin",  # worn, skinned
                     "objects/characters/humans/male/clothing/head/cap/haircapbrabant/prop_brabant_hat.cdf",
                     "objects/characters/humans/male/body/body.cgf",               # not clothing
                     "objects/characters/animals/horse/cloth/caparison.cgf",       # horse gear
                     "objects/manmade/clothing/shirt.cgf"):                        # an ordinary mesh
            with self.subTest(path=path):
                self.assertFalse(is_clothing(path))


class IsAnimalTest(unittest.TestCase):
    def test_static_animal_and_horse_gear_meshes(self):
        for path in ("objects/characters/animals/horse/body/horse_body.cgf",
                     "objects/characters/animals/horse/horse_saddle_001.cgf",
                     "objects/characters/animals/cat/cat.cgf"):
            with self.subTest(path=path):
                self.assertTrue(is_animal(path))

    def test_not_a_static_animal_mesh(self):
        for path in ("objects/characters/animals/horse/horse_body.skin",    # skinned
                     "objects/characters/animals/horse/horse.cdf",          # animated
                     "objects/characters/humans/male/body/body.cgf",
                     "objects/manmade/animals/cat.cgf"):
            with self.subTest(path=path):
                self.assertFalse(is_animal(path))


class GroupOfTest(unittest.TestCase):
    def test_first_matching_folder_wins(self):
        self.assertEqual(group_of("objects/manmade/common_fixtures/doors/door_a.cgf"), "Doors")
        self.assertEqual(group_of("objects/manmade/common_fixtures/lamp.cgf"), "Fixtures")

    def test_clothing(self):
        self.assertEqual(group_of("objects/characters/humans/female/clothing/f_head/cap/cap_dropmodel.cgf"), "Clothing")
        self.assertEqual(group_of("objects/characters/drop_models/pants/pants_folded_01.cgf"), "Clothing")

    def test_animals(self):
        self.assertEqual(group_of("objects/characters/animals/horse/body/horse_body.cgf"), "Animals")

    def test_unknown_folder(self):
        self.assertEqual(group_of("objects/elsewhere/thing.cgf"), "Other")


class CatalogueEntryTest(unittest.TestCase):
    def test_door(self):
        self.assertEqual(catalogue_entry(DOORS_FOLDER + "gate_a.cdf"), {
            "path": DOORS_FOLDER + "gate_a.cdf",
            "name": "gate_a",
            "folder": "characters/assets/doors",
            "group": "Doors",
        })


    def test_with_other_materials(self):
        entry = catalogue_entry("objects/a/smithery.cgf", "objects/a/smithery_nebakov", ["smithery_nebakov_v2"])
        self.assertEqual(entry["material"], "objects/a/smithery_nebakov")
        self.assertEqual(entry["materials"], ["smithery_nebakov_v2"])

    def test_no_material_fields_without_others(self):
        entry = catalogue_entry("objects/a/smithery.cgf", "objects/a/smithery_nebakov", [])
        self.assertNotIn("material", entry)
        self.assertNotIn("materials", entry)


class MaterialOfMeshTest(unittest.TestCase):
    def test_finds_the_material_after_the_compiler_version(self):
        data = (b"CrChF\0W:\\KCD2\\Data\\objects\\a\\smithery.max\0 RCVer:1.8 \0"
                b"objects/manmade/A/smithery_nebakov\0corners\0timber_wall_a\0")
        self.assertEqual(material_of_mesh(data), "objects/manmade/a/smithery_nebakov")

    def test_skips_source_and_texture_paths(self):
        data = b"RCVer\0objects/a/model.max\0objects/a/wall_diff.tif\0objects/a/wall\0"
        self.assertEqual(material_of_mesh(data), "objects/a/wall")

    def test_none_without_a_material(self):
        self.assertIsNone(material_of_mesh(b"CrChF RCVer:1.8 corners"))

    def test_a_bare_name_is_in_the_mesh_folder(self):
        # clothing meshes name their material without a folder: it sits next to the mesh
        data = b"CrChF\0 RCVer:1.8 \0\0\0\0gloves02_m01\0gloves02_submat0\0gloves02_proxy\0"
        folder = "objects/characters/humans/male/clothing/hands/gloves/gloves02"
        self.assertEqual(material_of_mesh(data, folder), folder + "/gloves02_m01")

    def test_a_bare_name_needs_the_folder(self):
        self.assertIsNone(material_of_mesh(b"RCVer:1.8 \0gloves02_m01\0"))

    def test_a_full_path_wins_over_the_folder(self):
        data = b"RCVer:1.8 \0objects/manmade/a/smithery_nebakov\0corners\0"
        self.assertEqual(material_of_mesh(data, "objects/b"), "objects/manmade/a/smithery_nebakov")


def mtl(*names):
    subs = "".join(f'<Material Name="{name}" />' for name in names)
    return f'<?xml version="1.0"?><Material><SubMaterials>{subs}</SubMaterials></Material>'.encode()


class MaterialSlotsTest(unittest.TestCase):
    def test_sub_material_names_in_order(self):
        self.assertEqual(material_slots(mtl("Corners", "planks")), ("corners", "planks"))

    def test_single_material(self):
        self.assertEqual(material_slots(b'<Material Shader="Illum" />'), ())

    def test_unreadable(self):
        self.assertIsNone(material_slots(b"not xml"))


class OtherMaterialsTest(unittest.TestCase):
    SLOTS = {
        "objects/a/smithery_nebakov": ("corners", "planks"),
        "objects/a/smithery_nebakov_v2": ("corners", "planks"),
        "objects/a/barn": ("corners", "planks"),
        "objects/a/roof": ("corners",),                  # other sub-materials
        "objects/b/smithery_nebakov_v3": ("corners", "planks"),  # other folder
        "objects/a/broken": None,
    }

    def test_same_folder_and_sub_materials_own_variants_first(self):
        self.assertEqual(other_materials("objects/a/smithery_nebakov", self.SLOTS), ["smithery_nebakov_v2", "barn"])

    def test_unknown_or_unreadable_material(self):
        self.assertEqual(other_materials("objects/a/missing", self.SLOTS), [])
        self.assertEqual(other_materials("objects/a/broken", self.SLOTS), [])

    def test_confirmed_near_matches_are_added(self):
        slots = {
            "objects/f/mossy": ("stone", "stone_top"),
            "objects/f/bare": ("stone", "stone_top"),
            "objects/f/plastered": ("stone", "top_stone"),         # renamed slot
            "objects/f/fancy": ("stone", "stone_top", "shadow"),   # extra slot
            "objects/f/other": ("stone", "top_stone"),             # near match, not confirmed
        }
        confirmed = {"objects/f/plastered": "objects/f/mossy", "objects/f/fancy": "objects/f/mossy",
                     "objects/f/gone": "objects/f/mossy"}          # not in the game any more
        self.assertEqual(other_materials("objects/f/mossy", slots, confirmed), ["bare", "fancy", "plastered"])
        # a mesh built with a material that has the same slots gets them too
        self.assertEqual(other_materials("objects/f/bare", slots, confirmed), ["fancy", "mossy", "plastered"])
        # but a mesh built with a confirmed material gets only its own exact matches
        self.assertEqual(other_materials("objects/f/plastered", slots, confirmed), ["other"])

    def test_clothing_colour_variants(self):
        folder = "objects/characters/humans/male/clothing/hands/gloves/gloves02"
        slots = {folder + "/gloves02_m01": ("gloves02_submat0", "gloves02_proxy"),
                 folder + "/gloves02_m01_noclothing": ("gloves02_submat0", "gloves02_proxy"),
                 folder + "/gloves02_m02": ("gloves02_m02",)}           # the worn one's material, other slots
        self.assertEqual(other_materials(folder + "/gloves02_m01", slots), ["gloves02_m01_noclothing"])

    def test_low_detail_slot_names_need_not_match(self):
        slots = {
            "objects/s/shop_big_a": ("planks", "cloth", "$lod2_shop_big_a"),
            "objects/s/shop_big_b": ("planks", "cloth", "$lod2_shop_big_b"),
            "objects/s/shop_moved": ("planks", "$lod2_shop_moved", "cloth"),   # low-detail slot elsewhere
            "objects/s/shop_cloak": ("planks", "cloak", "$lod2_shop_cloak"),   # another slot renamed
        }
        self.assertEqual(other_materials("objects/s/shop_big_a", slots), ["shop_big_b"])

    def test_whitebox_placeholders_are_left_out(self):
        slots = {"objects/w/whitebox": (), "objects/w/whitebox_b": ()}
        self.assertEqual(other_materials("objects/w/whitebox", slots), [])


class PairedFolderMaterialsTest(unittest.TestCase):
    SLOTS = {
        "objects/q/smith_e": ("hanger", "board"),
        "objects/q/smith_f": ("hanger", "board"),
        "objects/s/smith_f": ("hanger", "board"),       # the same name as one next to the mesh's own
        "objects/s/horseseller": ("hanger", "board"),
        "objects/s/baker": ("hanger", "board", "shadow"),  # other sub-materials
        "objects/s/whitebox": ("hanger", "board"),
        "objects/x/barn": ("hanger", "board"),          # a folder not paired
    }
    PAIRS = {"objects/q": ("objects/s",)}

    def test_matching_materials_of_the_paired_folder(self):
        self.assertEqual(paired_folder_materials("objects/q/smith_e", self.SLOTS, self.PAIRS), {"horseseller": "objects/s"})

    def test_none_for_an_unpaired_folder_or_an_unknown_material(self):
        self.assertEqual(paired_folder_materials("objects/s/horseseller", self.SLOTS, self.PAIRS), {})
        self.assertEqual(paired_folder_materials("objects/q/missing", self.SLOTS, self.PAIRS), {})

    def test_catalogue_entry_lists_them_last_with_their_folder(self):
        entry = catalogue_entry("objects/q/smith_e.cgf", "objects/q/smith_e", ["smith_f"], {"horseseller": "objects/s"})
        self.assertEqual(entry["materials"], ["smith_f", "horseseller"])
        self.assertEqual(entry["materialFolders"], {"horseseller": "objects/s"})

    def test_no_folders_when_all_sit_together(self):
        self.assertNotIn("materialFolders", catalogue_entry("objects/q/smith_e.cgf", "objects/q/smith_e", ["smith_f"]))


class ConfirmedElsewhereTest(unittest.TestCase):
    SLOTS = {"objects/c/curtain": ("a", "b")}
    CONFIRMED = {"objects/r/cloth_f.cgf": ("objects/c/curtain", "objects/c/gone")}

    def test_listed_materials_still_in_the_game(self):
        self.assertEqual(confirmed_elsewhere("objects/r/cloth_f.cgf", self.SLOTS, self.CONFIRMED), {"curtain": "objects/c"})

    def test_none_for_another_mesh(self):
        self.assertEqual(confirmed_elsewhere("objects/r/cloth_a.cgf", self.SLOTS, self.CONFIRMED), {})


class PrunedTagsTest(unittest.TestCase):
    def test_drops_meshes_the_game_no_longer_has(self):
        tags = {"objects/a.cgf": ["Fence"], "objects/gone.cgf": ["Decal"]}
        self.assertEqual(pruned_tags(tags, {"objects/a.cgf"}), {"objects/a.cgf": ["Fence"]})

    def test_leaves_the_input_alone(self):
        tags = {"objects/gone.cgf": ["Decal"]}
        pruned_tags(tags, set())
        self.assertEqual(tags, {"objects/gone.cgf": ["Decal"]})


class PruneTagsFileTest(unittest.TestCase):
    def prune(self, text, paths):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "tags.json"
            path.write_bytes(text.encode("utf-8"))
            with mock.patch.object(build_catalog, "TAGS_FILE", path), mock.patch("builtins.print") as self.printed:
                prune_tags_file(paths)
            return path.read_bytes().decode("utf-8")

    def test_rewrites_in_relay_format_when_pruned(self):
        out = self.prune('{"objects/a.cgf": ["K\u0159"], "objects/gone.cgf": ["Decal"]}', {"objects/a.cgf"})
        self.assertEqual(out, '{\n  "objects/a.cgf": [\n    "K\u0159"\n  ]\n}\n')

    def test_leaves_an_unchanged_file_alone(self):
        text = '{"objects/a.cgf":["Fence"]}'
        self.assertEqual(self.prune(text, {"objects/a.cgf"}), text)

    def test_leaves_a_malformed_file_alone_with_a_warning(self):
        self.assertEqual(self.prune('["Decal"]', set()), '["Decal"]')
        self.assertIn("not an object", self.printed.call_args[0][0])


if __name__ == "__main__":
    unittest.main()
