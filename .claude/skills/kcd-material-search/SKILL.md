---
name: kcd-material-search
description: Find KCD2 materials and mesh variants with the local index in tools/meshindex. Use when the user asks for a material by look ("a stone wall material", "something like plaster"), for other materials a mesh can take, whether a material fits a mesh, what a material contains, or to log a material they tested in the editor.
---

# KCD2 material search

Always use the index before opening any `.pak` archive. It answers in about a second; reading the archives by hand costs far more.

```
python tools/meshindex/kcdindex.py search <word> [...]   # by look: path, slot names, textures; -word excludes; slot:/tex:/path: narrow
python tools/meshindex/kcdindex.py material <mtl path>   # slots, shader, tint, every texture map, meshes that use it
python tools/meshindex/kcdindex.py find <mesh path>      # mesh's slots with triangle counts, ranked candidates, past verdict
python tools/meshindex/kcdindex.py diff <mtl> <mtl>      # slot by slot
python tools/meshindex/vcol.py <mesh path>               # average vertex colour per slot
```

Paths may be typed without `objects/`, `.mtl` or `.cgf`, and with backslashes. If a command says the archives changed or the index is missing, run `build` (about 25 s) first. The index lives in `~/.kcd-mesh-index/index.db`; it handles the `.cgf`/`.cgfm` split (geometry and slot use are in the `.cgfm`).

## Finding a material by look

1. `search` with the texture words the game uses: `plaster`, `stone_wall`, `planks`, `brick`, `roof`, `thatch`, `cobble`, `mud`. Combine words to narrow (`tex:plaster -decal`). Results come most used first, which favours well-made materials.
2. `material` on the best few: check the Diffuse texture names and tints, and any `Custom` map (a blend layer, see below).
3. Texture file names carry their size in metres (`_2x2`, `_4x4`): mention it when the user will place it on a plane.

## Finding variants for a mesh

1. `find <mesh path>`. If it prints ALREADY SEARCHED, start from that verdict and do not repeat the work.
2. The ranking only counts matching slot names and diffuse textures. For each candidate, check what it puts on **every visible slot** (slots with triangles, not proxy or LOD): a Nodraw slot or a missing slot hides that part of the mesh.
3. **Detail UV flag.** Drop any candidate that `find` marks `UV!`: the mesh's slot reads its detail map from the first UV set (`USE_FIRST_UV_DETMAP`) and the candidate's does not. Game meshes carry one UV set, so the slot renders white or smeared. Same textures do not save it (`handrail_wooden_stairs` on stairs_platform_a, rejected 2026-12-21). `material` lists each slot's flags.
4. **Variants must look different.** A candidate with the same base textures and near equal tints is not worth offering; say so in one line instead. (The user turned down `stairs_wooden` on stairs_170_wide for this.)
5. Blend layers: a slot's `Custom` map is blended in by vertex alpha. `vcol.py` gives the average per slot: alpha 255 shows the blend layer at full strength, low alpha shows the base texture. A mesh without painted vertex colours (like `objects/special/2dplane.cgf`) shows the blend layer fully.

## Answering

- Give every material and mesh as a full path, each in its own fenced code block, with its description on the line above.
- Mesh paths in chat drop the leading `objects/` (`manmade/common_fixtures/stairs/stairs_360_stone_a.cgf`); material paths keep it (`objects/manmade/common_furniture/shelves/shelf_rustic_d`).
- Say whether each candidate is untested or editor-confirmed.

## Logging (every search)

After every variant search, add or update the mesh's entry in `tools/meshindex/searched.json` (keyed by full mesh path, `objects/...cgf`): date, what fits, near misses and why, and "Not editor-tested". When the user reports trying one in the editor, append `ACCEPTED <material>: user confirmed in editor <date>` or `REJECTED by user <date>: <reason>`. Commit the change with the next pull request; it is a shared record, so do not leave it uncommitted.

Materials the user confirms for `objects/special/2dplane.cgf` also go in the 2dplane memory list.

Known fixed points: the photo green background is `objects/intermediates/clipvolumes/clipvolumes`; the whitebox placeholder is `objects/intermediates/dimension_references/whiteboxing/whitebox`.
