# KCD2 map editor mesh catalogue

A static site listing every placeable mesh in the Kingdom Come: Deliverance II map editor, with photos taken in-game.

## Files

- `index.html`, `style.css`, `app.js`: the site. No build step.
- `data/meshes.json`: every mesh, generated from the game's archives.
- `data/shots.json`: the photos, keyed by mesh path:
  ```json
  { "objects/manmade/common_furniture/barrels/barrel_a.cgf": { "img": "img/barrel_a.jpg", "note": "" } }
  ```
  An optional `"back"` image shows the other side (doors), next to the front in the detail view.
  Add `"unusable": true` to hide a mesh that turns out to be a white or green designer placeholder.
- `img/`: the photos.
- `tools/build_catalog.py`: rebuilds `data/meshes.json` after a game update:
  ```
  python tools/build_catalog.py "E:/steamlibrary/steamapps/common/kingdomcomedeliverance2/Data"
  ```

## What is left out

Level-of-detail copies (`_lod1` and so on), shadow proxies, occluders, collision and dummy meshes, and the
editor-only folders (`special`, `intermediates`, `helpers`, `ui`, `particles`, `panorama` and a few test folders).

## Preview locally

```
python -m http.server 8765
```
then open http://localhost:8765.

## Publish on GitHub Pages

Push this folder to a repository, then in its Settings → Pages choose "Deploy from a branch", branch `main`, folder `/ (root)`.
