"""Build data/meshes.json from the game's archives.

Usage:
    python tools/build_catalog.py "E:/steamlibrary/steamapps/common/kingdomcomedeliverance2/Data"

Reads the file lists inside the .pak archives (they are zip files): every mesh (.cgf) in
*Objects*.pak, plus from *Characters*.pak the animated doors (.cdf), which the editor places like meshes,
the clothing meshes (.cgf: mostly the "_dropmodel" an item looks like lying on the ground, see `is_clothing`), and
the animal and horse gear meshes (.cgf, see `is_animal`).
Skips level-of-detail copies, shadow proxies and designer helper folders.

Also reads each mesh and every material (.mtl) in *Objects*.pak and *Characters*.pak, to list the other materials
a mesh can be given in the editor (see `other_materials`).
"""
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

from catalogue_files import MESHES_FILE, TAGS_FILE, read_json, write_json, write_tags

DOORS_FOLDER = "objects/characters/assets/doors/"
# The static clothing meshes in *Characters*.pak, men's, women's and children's, plus the folded clothes in drop_models.
# Worn clothing is skinned (.skin, .chr, .cdf) to a character's skeleton and cannot be placed as a mesh: left out.
CLOTHING = re.compile(r"objects/characters/(humans/[^/]+/clothing|drop_models)/.+\.cgf$")
# The static animal meshes in *Characters*.pak, with the horse gear (saddles, harnesses, head armour) that sits among
# them. The living animals are skinned and animated (.skin, .chr, .cdf): left out, as worn clothing is.
ANIMALS = re.compile(r"objects/characters/animals/.+\.cgf$")

SKIPPED_FOLDERS = (
    "objects/special/",
    "objects/intermediates/",
    "objects/custom_hlods/",
    "objects/ui/",
    "objects/particles/",
    "objects/panorama/",
    "objects/animation_props/",
    "objects/default/",
    "objects/helpers/",
    "objects/preproduction/",
    "objects/test_souradnice/",
    "objects/uberlods/",
)
SKIPPED_NAME_WORDS = ("proxy", "occluder", "collision", "dummy")
LOD_COPY = re.compile(r"_lod\d")

# The filter buttons on the site, first matching folder wins.
GROUPS = [
    (DOORS_FOLDER, "Doors"),
    ("objects/manmade/common_fixtures/doors/", "Doors"),
    ("objects/manmade/structures/", "Structures"),
    ("objects/manmade/common_furniture/", "Furniture"),
    ("objects/manmade/common_decorations/", "Decorations"),
    ("objects/manmade/common_fixtures/", "Fixtures"),
    ("objects/manmade/common_illumination/", "Lighting"),
    ("objects/manmade/common_tools/", "Tools"),
    ("objects/manmade/task_specific_props/", "Work props"),
    ("objects/manmade/food/", "Food"),
    ("objects/manmade/weapons/", "Weapons"),
    ("objects/manmade/vehicles/", "Vehicles"),
    ("objects/manmade/stashes/", "Stashes"),
    ("objects/manmade/", "Other manmade"),
    ("objects/natural/vegetation/", "Vegetation"),
    ("objects/natural/rocks/", "Rocks"),
    ("objects/natural/stones/", "Rocks"),
    ("objects/natural/", "Nature"),
    ("objects/quest_items/", "Quest items"),
]


def files_in_archives(data_dir, archive_pattern):
    """Lower-case, forward-slash paths of every file in the matching archives."""
    for archive in sorted(Path(data_dir).glob(archive_pattern)):
        with zipfile.ZipFile(archive) as zip_file:
            for name in zip_file.namelist():
                yield name.replace("\\", "/").lower()


def is_wanted(path, name):
    return not (path.startswith(SKIPPED_FOLDERS)
                or LOD_COPY.search(name)
                or any(word in name for word in SKIPPED_NAME_WORDS))


def is_clothing(path):
    return bool(CLOTHING.match(path))


def is_animal(path):
    return bool(ANIMALS.match(path))


def group_of(path):
    if is_clothing(path):
        return "Clothing"
    if is_animal(path):
        return "Animals"
    return next((group for folder, group in GROUPS if path.startswith(folder)), "Other")


def catalogue_entry(path, material=None, others=(), elsewhere=None):
    """`material` is the path (no .mtl) of the mesh's own material and `others` the file names (no .mtl) of the
    ones it can take instead, which sit in the same folder as it. `elsewhere` maps the names of those in another folder
    to that folder (see `paired_folder_materials` and `confirmed_elsewhere`). All are left out when there are no others."""
    folder, _, file_name = path.rpartition("/")
    entry = {
        "path": path,
        "name": Path(file_name).stem,
        "folder": folder.removeprefix("objects/"),
        "group": group_of(path),
    }
    if others or elsewhere:
        entry["material"] = material
        entry["materials"] = [*others, *(elsewhere or ())]
    if elsewhere:
        entry["materialFolders"] = dict(elsewhere)
    return entry


# The mesh's material is stored in the mesh file, after the resource compiler's version string,
# as a path without .mtl, e.g. "objects/manmade/structures/.../smithery_nebakov", or (clothing, animals) as a bare name,
# e.g. "gloves02_m01", for a material in the mesh's own folder.
MATERIAL_IN_MESH = re.compile(rb"objects/[a-z0-9_/\-.]+", re.IGNORECASE)
NOT_A_MATERIAL = (b".max", b".cgf", b".tif", b".dds")
BARE_NAME = re.compile(rb"\0*([a-z0-9_\-]+)\0", re.IGNORECASE)


def material_of_mesh(data, folder=None):
    """The path (lower case, no .mtl) of the material a .cgf file is built with, or None.
    `folder` is the mesh's folder, where a material named without one sits."""
    version = data.find(b"RCVer")
    start = max(version, 0)
    for match in MATERIAL_IN_MESH.finditer(data, start):
        found = match.group().rstrip(b".")
        if not found.lower().endswith(NOT_A_MATERIAL):
            return found.decode("ascii").lower()
    version_end = data.find(b"\0", start)
    bare = BARE_NAME.match(data, version_end) if folder and version >= 0 and version_end >= 0 else None
    return f"{folder}/{bare.group(1).decode('ascii').lower()}" if bare else None


def material_slots(data):
    """The sub-material names of an .mtl file, in order and lower case (empty for a single material), or None if unreadable."""
    try:
        root = ET.fromstring(data)
    except ET.ParseError:
        return None
    subs = root.find("SubMaterials")
    return tuple((sub.get("Name") or "").lower() for sub in subs.findall("Material")) if subs is not None else ()


LOD_SLOT = "$lod"


def slot_pattern(slots):
    """The sub-material names that must match for one material to fit a mesh built with another. A low-detail slot
    is named after its own material ($lod2_shop_big_a, $lod2_shop_big_b), so its name is left out, its place kept."""
    return tuple(LOD_SLOT if name.startswith(LOD_SLOT) else name for name in slots)


# Materials whose sub-materials differ a little from those of another material (a renamed slot, an extra slot at the
# end) but that were tried in the editor and fit every mesh that material fits: the editor matches slots by position.
# Each maps to the material it stands in for.
CONFIRMED_FITS = {
    "objects/manmade/structures/logistical/fences/stone_fence_b_plastered":
        "objects/manmade/structures/logistical/fences/stone_fence_b_mossy",
    "objects/manmade/structures/logistical/fences/stone_fence_b_fancy":
        "objects/manmade/structures/logistical/fences/stone_fence_b_mossy",
    "objects/manmade/structures/municipal/trading/shop_fancy_a":
        "objects/manmade/structures/municipal/trading/shop_rustic_a",
    "objects/manmade/structures/municipal/trading/shop_fancy_yellow":
        "objects/manmade/structures/municipal/trading/shop_rustic_a",
    "objects/manmade/structures/municipal/trading/shop_rustic_b_yellow":
        "objects/manmade/structures/municipal/trading/shop_rustic_b",
    "objects/manmade/structures/municipal/trading/shop_rustic_yellow_fabric":
        "objects/manmade/structures/municipal/trading/shop_rustic_b",
    "objects/manmade/common_furniture/beds/high/bed_rustic_d_washed":
        "objects/manmade/common_furniture/beds/high/bed_rustic_d",
    "objects/manmade/common_furniture/beds/high/bed_rustic_f":
        "objects/manmade/common_furniture/beds/high/bed_rustic_d",
}


def other_materials(material, slots_by_material, confirmed_fits=CONFIRMED_FITS):
    """The materials (file names, no .mtl) a mesh built with `material` can be given instead.

    A material fits when it is in the same folder and has the same sub-materials in the same order, so each part
    of the mesh finds its slot (a low-detail "$lod" slot need only be in the same place, see `slot_pattern`), or when
    `confirmed_fits` says it stands in for such a material. The ones named after the mesh's own material
    (smithery_nebakov_v2 for smithery_nebakov) come first: they were made for this mesh. Placeholder "whitebox"
    materials are left out.
    """
    slots = slots_by_material.get(material)
    if slots is None or "whitebox" in material:
        return []
    pattern = slot_pattern(slots)

    def fits_slots(other):
        other_slots = slots_by_material.get(other)
        return other_slots is not None and slot_pattern(other_slots) == pattern

    folder, _, own = material.rpartition("/")
    fits = {other.rpartition("/")[2] for other in slots_by_material
            if other != material and other.rpartition("/")[0] == folder and fits_slots(other)}
    fits |= {other.rpartition("/")[2] for other, stands_in_for in confirmed_fits.items()
             if other != material and other in slots_by_material and other.rpartition("/")[0] == folder
             and (stands_in_for == material or fits_slots(stands_in_for))}
    return sorted(fits, key=lambda name: (not name.startswith(own), name))


# Folders whose materials also fit meshes built with a material of another folder: tried in the editor with
# horseseller_sign on sign_blacksmith_e, 2026-12-15. Only listed folders are looked at, as unrelated materials often
# have the same sub-materials.
PAIRED_FOLDERS = {
    "objects/manmade/quest_specific_props/sign_wall_blacksmith": ("objects/manmade/common_decorations/streets_deco",),
}


def paired_folder_materials(material, slots_by_material, paired_folders=PAIRED_FOLDERS):
    """The materials of the folders paired with that of `material` that fit the same meshes, as {name: folder}, by name.
    Photos and uploads know a material by its name alone, so a name already used in the mesh's material folder is left out."""
    folder = material.rpartition("/")[0]
    slots = slots_by_material.get(material)
    if slots is None or "whitebox" in material:
        return {}
    found = {}
    for other in sorted(slots_by_material):
        other_folder, _, name = other.rpartition("/")
        other_slots = slots_by_material[other]
        if (other_folder in paired_folders.get(folder, ()) and other_slots is not None and "whitebox" not in name
                and slot_pattern(other_slots) == slot_pattern(slots) and f"{folder}/{name}" not in slots_by_material):
            found.setdefault(name, other_folder)
    return found


# Materials from other folders that were tried in the editor on one mesh and look right on it. They were made for
# something else, so they are listed per mesh: that they fit says nothing about other meshes with the same material.
CONFIRMED_ELSEWHERE = {
    "objects/manmade/common_decorations/rags/cloth_bed_rustic_f.cgf": (
        "objects/manmade/common_decorations/interior_deco/curtain_on_the_wall_black",
        "objects/manmade/common_decorations/interior_deco/curtain_on_the_wall_green",
        "objects/manmade/common_decorations/interior_deco/curtain_on_the_wall_red",
        "objects/manmade/common_furniture/carpets/carpet_ab",
    ),
    "objects/manmade/common_fixtures/stairs/stairs_170_wide.cgf": (
        "objects/manmade/common_furniture/shelves/shelf_rustic_d",
    ),
    "objects/manmade/common_fixtures/stairs/stairs_350_wide_wooden.cgf": (
        "objects/manmade/common_furniture/shelves/shelf_rustic_d",
    ),
    "objects/manmade/common_fixtures/stairs/stairs_350_wooden.cgf": (
        "objects/manmade/common_furniture/shelves/shelf_rustic_d",
    ),
    "objects/manmade/common_fixtures/stairs/stairs_plank_rough_long_a.cgf": (
        "objects/manmade/task_specific_props/construction/plank_rough_darker",
    ),
    "objects/manmade/common_fixtures/stairs/stairs_plank_rough_single_a.cgf": (
        "objects/manmade/task_specific_props/construction/plank_rough_darker",
    ),
    "objects/manmade/common_fixtures/stairs/stairs_plank_rough_single_b.cgf": (
        "objects/manmade/task_specific_props/construction/plank_rough_darker",
    ),
    # Same folder, but gate_d_trosky has six extra slots at the end (it was made for the gatehouse gate_d.cgf).
    "objects/manmade/structures/defensive/gatehouses/unique/trosky/gate_d_no_stairs.cgf": (
        "objects/manmade/structures/defensive/gatehouses/unique/trosky/gate_d_trosky",
    ),
}


def confirmed_elsewhere(mesh_path, slots_by_material, confirmed=CONFIRMED_ELSEWHERE):
    """The materials listed for the mesh in `confirmed` that are still in the game, as {name: folder}."""
    return {name: folder for folder, _, name in (material.rpartition("/") for material in confirmed.get(mesh_path, ())
                                                 if material in slots_by_material)}


def pruned_tags(tags, paths):
    """The tags of only those meshes still in the catalogue (a game update can remove some)."""
    return {path: names for path, names in tags.items() if path in paths}


def prune_tags_file(paths):
    """Drop tags of meshes no longer in `paths` from data/tags.json, rewriting it only when something was dropped."""
    tags = read_json(TAGS_FILE, {})
    if not isinstance(tags, dict):
        print(f"warning: {TAGS_FILE} is not an object, left alone")
        return
    kept = pruned_tags(tags, paths)
    if kept != tags:
        write_tags(TAGS_FILE, kept)
        print(f"{len(tags) - len(kept)} meshes no longer in the game dropped from {TAGS_FILE}")


def read_materials(data_dir, mesh_paths):
    """Reads the archives once: the material of each mesh in `mesh_paths`, and the sub-materials of every .mtl."""
    material_by_mesh, slots_by_material = {}, {}
    archives = sorted(Path(data_dir).glob("*Objects*.pak")) + sorted(Path(data_dir).glob("*Characters*.pak"))
    for archive in archives:
        with zipfile.ZipFile(archive) as zip_file:
            for name in zip_file.namelist():
                path = name.replace("\\", "/").lower()
                if path.endswith(".mtl"):
                    slots_by_material[path[:-4]] = material_slots(zip_file.read(name))
                elif path in mesh_paths:
                    # only clothing and animals for now: 88 other meshes also name their material bare, not checked yet
                    folder = path.rpartition("/")[0] if is_clothing(path) or is_animal(path) else None
                    material_by_mesh[path] = material_of_mesh(zip_file.read(name), folder)
    return material_by_mesh, slots_by_material


def main(data_dir):
    meshes = {path for path in files_in_archives(data_dir, "*Objects*.pak") if path.endswith(".cgf")}
    characters = set(files_in_archives(data_dir, "*Characters*.pak"))
    doors = {path for path in characters if path.startswith(DOORS_FOLDER) and path.endswith(".cdf")}
    clothing = {path for path in characters if is_clothing(path)}
    animals = {path for path in characters if is_animal(path)}
    wanted = sorted(path for path in meshes | doors | clothing | animals if is_wanted(path, Path(path).stem))
    material_by_mesh, slots_by_material = read_materials(data_dir, set(wanted))

    entries = []
    for path in wanted:
        material = material_by_mesh.get(path)
        others = other_materials(material, slots_by_material) if material else []
        elsewhere = ({**paired_folder_materials(material, slots_by_material), **confirmed_elsewhere(path, slots_by_material)}
                     if material else {})
        entries.append(catalogue_entry(path, material, others, elsewhere))

    write_json(MESHES_FILE, entries, compact=True)
    print(f"{len(entries)} meshes -> {MESHES_FILE}, {sum('materials' in entry for entry in entries)} with other materials")
    prune_tags_file({entry["path"] for entry in entries})


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
