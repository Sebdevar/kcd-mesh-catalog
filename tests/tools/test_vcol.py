import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools" / "meshindex"))
import vcol  # noqa: E402


def mesh_file(colours, subsets):
    """A minimal chunk file: one mesh chunk, one combined vertex stream, one subsets chunk.

    colours: one (b0, b1, b2, alpha) per vertex; subsets: (first vertex, vertex count, slot).
    """
    mesh_id, stream_id, subsets_id = 1, 2, 3
    fields = [0] * 24
    fields[vcol.MESH_SUBSETS_FIELD], fields[vcol.MESH_STREAM_FIELD] = subsets_id, stream_id
    mesh = struct.pack("<24i", *fields)
    stream = struct.pack("<4I", 0, vcol.STREAM_COMBINED, len(colours), vcol.ELEMENT_SIZE) + bytes(8)
    stream += b"".join(bytes(vcol.COLOUR_AT) + bytes(c) + bytes(4) for c in colours)
    subs = struct.pack("<II", 0, len(subsets)) + bytes(8)
    subs += b"".join(vcol.SUBSET.pack(0, 0, first, count, slot) + bytes(16) for first, count, slot in subsets)
    bodies = [(0x1000, mesh_id, mesh), (0x1016, stream_id, stream), (0x1017, subsets_id, subs)]
    table_at = 16
    offset = table_at + 16 * len(bodies)
    table, data = b"", b""
    for kind, cid, body in bodies:
        table += struct.pack("<HHIII", kind, 0, cid, len(body), offset + len(data))
        data += body
    return struct.pack("<4sIII", b"CrCh", 0x746, len(bodies), table_at) + table + data


class SlotColoursTest(unittest.TestCase):
    def test_averages_each_slot(self):
        b = mesh_file([(10, 20, 30, 255), (30, 40, 50, 255), (0, 0, 0, 100), (0, 0, 0, 200)],
                      [(0, 2, 0), (2, 2, 4)])
        self.assertEqual(vcol.slot_colours(b), {
            0: {"colour": [20, 30, 40, 255], "vertices": 2, "low_alpha": 0.0},
            4: {"colour": [0, 0, 0, 150], "vertices": 2, "low_alpha": 0.5},
        })

    def test_not_a_chunk_file(self):
        self.assertEqual(vcol.slot_colours(b"nope" + bytes(20)), {})


if __name__ == "__main__":
    unittest.main()
