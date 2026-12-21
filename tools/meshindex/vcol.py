"""Average vertex colour per material slot of KCD2 meshes.

  python vcol.py <mesh path> [...]

The fourth colour byte (alpha) drives a material's blend layer (its Custom map): 255 shows the
blend layer at full strength, a low value shows the base texture. A mesh with no painted vertex
colours reads 255 everywhere, so its blend layer covers it completely.

The geometry is read from the mesh's .cgfm (the .cgf holds none) in the game archives.
"""
import json, sqlite3, struct, sys, zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kcdindex import DB, archives, clean  # noqa: E402

CHUNK_MESH, CHUNK_SUBSETS = 0x1000, 0x1017
STREAM_COMBINED = 15   # position, colour and texture coordinates in one 16-byte element
ELEMENT_SIZE = 16
COLOUR_AT = 8          # colour bytes sit after the 4 half-float position values
MESH_SUBSETS_FIELD, MESH_STREAM_FIELD = 5, 22  # chunk ids inside the mesh chunk's 24 ints
SUBSET = struct.Struct("<5I")  # first index, index count, first vertex, vertex count, slot


def read_mesh(path):
    """The bytes of a mesh's geometry file (.cgfm, else .cgf), or None if no archive has it."""
    wanted = {path + "m", path}
    found = {}
    for a in archives():
        with zipfile.ZipFile(a) as z:
            for n in z.namelist():
                p = n.replace("\\", "/").lower()
                if p in wanted:
                    found[p] = z.read(n)
        if path + "m" in found:
            break
    return found.get(path + "m") or found.get(path)


def chunks(b):
    """{chunk id: (type, offset)} from a CryEngine chunk file."""
    _, _, count, table = struct.unpack_from("<4sIII", b, 0)
    out = {}
    for i in range(count):
        kind, _, cid, _, offset = struct.unpack_from("<HHIII", b, table + i * 16)
        out[cid] = (kind, offset)
    return out


def slot_colours(b):
    """{slot: {"colour": [b0, b1, b2, alpha] averages, "vertices": n, "low_alpha": share with alpha < 128}}."""
    if b[:4] != b"CrCh":
        return {}
    table = chunks(b)
    sums = {}  # slot: [b0, b1, b2, alpha, vertices, low alpha vertices]
    for kind, offset in table.values():
        if kind != CHUNK_MESH:
            continue
        fields = struct.unpack_from("<24i", b, offset)
        subsets, stream = table.get(fields[MESH_SUBSETS_FIELD]), table.get(fields[MESH_STREAM_FIELD])
        if not subsets or not stream:
            continue
        _, stream_type, _, element_size = struct.unpack_from("<4I", b, stream[1])
        if stream_type != STREAM_COMBINED or element_size != ELEMENT_SIZE:
            continue
        data = stream[1] + 24
        count = struct.unpack_from("<I", b, subsets[1] + 4)[0]
        for j in range(count):
            _, _, first, vertices, slot = SUBSET.unpack_from(b, subsets[1] + 16 + j * 36)
            s = sums.setdefault(slot, [0] * 6)
            for v in range(first, first + vertices):
                colour = b[data + v * ELEMENT_SIZE + COLOUR_AT: data + v * ELEMENT_SIZE + COLOUR_AT + 4]
                for k in range(4):
                    s[k] += colour[k]
                s[5] += colour[3] < 128
            s[4] += vertices
    return {slot: {"colour": [round(x / s[4]) for x in s[:4]], "vertices": s[4], "low_alpha": round(s[5] / s[4], 2)}
            for slot, s in sorted(sums.items()) if s[4]}


def slot_names(path):
    """Slot names from the index, if it is built; {} otherwise."""
    if not DB.exists():
        return {}
    c = sqlite3.connect(DB)
    try:
        row = c.execute("select slots from material where path=(select material from mesh where path=?)", (path,)).fetchone()
    finally:
        c.close()
    return {i: s["name"] for i, s in enumerate(json.loads(row[0]))} if row else {}


def main(paths):
    for raw in paths:
        path = clean(raw, ".cgf")
        b = read_mesh(path)
        if b is None:
            print(path, "not in the game archives")
            continue
        names = slot_names(path)
        print(path)
        for slot, s in slot_colours(b).items():
            print(f"  {slot:2} {names.get(slot, ''):28} colour {s['colour']}  vertices {s['vertices']:6}"
                  f"  alpha < 128: {s['low_alpha']:.0%}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
