-- The shared tag store (Cloudflare D1, SQLite). Apply with `npx wrangler d1 execute <db> --file schema.sql`.
-- Tag names compare case-insensitively; the stored spelling is the first one used.
CREATE TABLE IF NOT EXISTS tags (
  name TEXT PRIMARY KEY COLLATE NOCASE,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS mesh_tags (
  mesh TEXT NOT NULL,
  tag TEXT NOT NULL COLLATE NOCASE REFERENCES tags(name),
  added_at INTEGER NOT NULL,
  PRIMARY KEY (mesh, tag)
);

CREATE TABLE IF NOT EXISTS tag_counts (
  key TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);
