-- Shared by the installed desktop app and local Node tools. seq orders commits
-- across documents even if the clock moves backwards or two timestamps tie.
PRAGMA trusted_schema=OFF;
PRAGMA synchronous=FULL;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS media_versions (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version > 0),
  title TEXT NOT NULL,
  updated INTEGER NOT NULL,
  doc TEXT NOT NULL,
  UNIQUE(id, version)
) STRICT;
CREATE INDEX IF NOT EXISTS media_heads ON media_versions (id);

-- Keep image references outside editable JSON. Only the storage writers
-- create these links, always within the same composition and transaction.
CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT NOT NULL,
  digest TEXT NOT NULL,
  src TEXT NOT NULL,
  PRIMARY KEY(id, digest)
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS media_images (
  id TEXT NOT NULL,
  version INTEGER NOT NULL,
  layer_index INTEGER NOT NULL CHECK(layer_index >= 0),
  digest TEXT NOT NULL,
  PRIMARY KEY(id, version, layer_index),
  FOREIGN KEY(id, version) REFERENCES media_versions(id, version),
  FOREIGN KEY(id, digest) REFERENCES media_assets(id, digest)
) STRICT, WITHOUT ROWID;
