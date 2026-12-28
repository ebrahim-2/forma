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

-- Index only small scalar values. Creating the index also covers existing
-- versions without rewriting their snapshots. Keep the view expressions
-- identical to the index so listing cards never loads layer or image data.
CREATE INDEX IF NOT EXISTS media_card_fields ON media_versions (
  id, seq, title, version, updated,
  CAST(CASE WHEN json_valid(doc) THEN json_extract(doc, '$.width') END AS INTEGER),
  CAST(CASE WHEN json_valid(doc) THEN json_extract(doc, '$.height') END AS INTEGER),
  CAST(CASE WHEN json_valid(doc) THEN json_extract(doc, '$.duration') END AS REAL)
);
CREATE VIEW IF NOT EXISTS media_cards AS
SELECT seq, id, title, version, updated,
  coalesce(CAST(CASE WHEN json_valid(doc) THEN json_extract(doc, '$.width') END AS INTEGER), 0) AS width,
  coalesce(CAST(CASE WHEN json_valid(doc) THEN json_extract(doc, '$.height') END AS INTEGER), 0) AS height,
  coalesce(CAST(CASE WHEN json_valid(doc) THEN json_extract(doc, '$.duration') END AS REAL), 0) AS duration
FROM media_versions INDEXED BY media_card_fields;
CREATE VIEW IF NOT EXISTS media_latest AS
SELECT * FROM media_cards
WHERE (id, seq) IN (SELECT id, max(seq) FROM media_versions GROUP BY id);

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
