-- The shared tag store (Cloudflare D1, SQLite). Apply with `npx wrangler d1 execute <db> --file schema.sql`.
-- A tag's key is its name lowercased in JS (full Unicode); name is the display spelling, the first one used.
CREATE TABLE IF NOT EXISTS tags (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mesh_tags (
  mesh TEXT NOT NULL,
  tag_key TEXT NOT NULL REFERENCES tags(key),
  added_at INTEGER NOT NULL,
  PRIMARY KEY (mesh, tag_key)
);

CREATE TABLE IF NOT EXISTS tag_counts (
  key TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);
