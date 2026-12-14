import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import build_catalog
from build_catalog import (DOORS_FOLDER, catalogue_entry, group_of, is_wanted, material_of_mesh, material_slots,
                           other_materials, prune_tags_file, pruned_tags)


class IsWantedTest(unittest.TestCase):
    def test_ordinary_mesh(self):
        self.assertTrue(is_wanted("objects/manmade/barrels/barrel_a.cgf", "barrel_a"))

    def test_skipped(self):
        for path in ("objects/helpers/arrow.cgf",              # editor-only folder
                     "objects/manmade/barrels/barrel_a_lod1.cgf",  # level-of-detail copy
                     "objects/manmade/barrels/barrel_proxy.cgf"):  # shadow proxy
            with self.subTest(path=path):
                self.assertFalse(is_wanted(path, path.rsplit("/", 1)[1][:-4]))


class GroupOfTest(unittest.TestCase):
    def test_first_matching_folder_wins(self):
        self.assertEqual(group_of("objects/manmade/common_fixtures/doors/door_a.cgf"), "Doors")
        self.assertEqual(group_of("objects/manmade/common_fixtures/lamp.cgf"), "Fixtures")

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
