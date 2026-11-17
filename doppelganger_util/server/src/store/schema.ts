// The database's tables, one migration per schema version. A migration is never
// edited once someone may have run it; a change is a new entry at the end.
// What each table holds: vault/Specs/Agent Tools and Storage Spec.md.
//
// Lists and maps are JSON text. IDs that people and the agent see (glossary terms,
// selections, proposals) come from `sequence`, so a deleted ID is never handed out again.

export const MIGRATIONS: string[] = [
  `
  CREATE TABLE feature (
    key          TEXT PRIMARY KEY,
    description  TEXT NOT NULL DEFAULT '',
    tests        TEXT NOT NULL DEFAULT '[]',
    layout       TEXT NOT NULL DEFAULT '{}',
    stage_titles TEXT NOT NULL DEFAULT '{}',
    part_titles  TEXT NOT NULL DEFAULT '{}'
  );

  CREATE TABLE glossary (
    id          TEXT PRIMARY KEY,
    stages      TEXT NOT NULL DEFAULT '[]',
    name        TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE annotation (
    feature_key TEXT NOT NULL REFERENCES feature(key),
    node_id     TEXT NOT NULL,
    stage_id    TEXT NOT NULL REFERENCES glossary(id),
    part_id     TEXT NOT NULL REFERENCES glossary(id),
    is_key      INTEGER NOT NULL DEFAULT 0,
    note        TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'check', 'stale')),
    fingerprint TEXT,
    PRIMARY KEY (feature_key, node_id)
  );

  CREATE TABLE selection (
    id          TEXT PRIMARY KEY,
    feature_key TEXT NOT NULL REFERENCES feature(key),
    name        TEXT NOT NULL,
    text        TEXT NOT NULL DEFAULT '',
    nodes       TEXT NOT NULL DEFAULT '[]',
    edges       TEXT NOT NULL DEFAULT '[]',
    status      TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'check'))
  );

  CREATE TABLE proposal (
    id          TEXT PRIMARY KEY,
    feature_key TEXT NOT NULL REFERENCES feature(key),
    status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'done', 'cancelled')),
    nodes       TEXT NOT NULL DEFAULT '[]',
    edges       TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE sequence (
    name TEXT PRIMARY KEY,
    next INTEGER NOT NULL
  );
  `,
];
