// The database's tables, one migration per schema version. A migration is never
// edited once someone may have run it; a change is a new entry at the end.
// What each table holds: vault/Specs/Agent Tools and Storage Spec.md.
//
// Lists and maps are JSON text. IDs that people and the agent see (glossary terms,
// selections, proposals, scopes) come from `sequence`, so a deleted ID is never handed
// out again.
//
// Version 2 holds every project in the one database: each row belongs to a project
// (a folder in projects/), and its keys include the project. Rows from version 1 were
// all the to-do app's, so they become project 'todo-app'. Migrations run with foreign
// keys off, so a table can be rebuilt (SQLite can't change a primary key in place);
// db.ts checks every foreign key afterwards.
//
// Version 3: a Build link is a record that one screen leads to another, made by a person
// or the agent. Links are no longer read from the code, so they have no status. The ones
// that were read from the code (built, or gone from it) are dropped; drawn ones are kept.
//
// Version 4: what moves between Build's screens (vault/Decisions/0037). Data items, which
// items each screen needs and provides, and the wires from a screen that provides an item to
// one that needs it. All are records, with no status. A use or wire names its screen by name
// with no foreign key, as a gone screen keeps its name: the Build service deletes them with the
// screen. Renaming an item cascades.
//
// Version 5: annotations a person (or the agent) draws on a screen in Build's phone: a box, a
// comment pinned to a spot, or a sketch, each with what should change there
// (vault/Specs/Build Agent Spec.md). Positions are fractions of the phone's screen. Like a use,
// an annotation names its screen with no foreign key; the Build service deletes it with the screen.
//
// Version 6: a data item can mark an area on Build's map (vault/Decisions/0038). A gate holds the
// screens you can't be on unless its condition holds ("signed in"); a scope holds the screens that
// work inside one chosen thing ("a workspace is chosen"). The screens inside are the ones that need
// the item. Only app-wide and server items can be areas; the service checks that.
//
// Version 7: three agents, and the brief the Design agent hands the Build agent
// (vault/Decisions/0040). Which agent each conversation is (one from before has no row, and is the
// Build agent's), the files each agent changed, and design briefs. A brief's screens, routes and
// files are JSON lists. Its routes are the contract: the fake routes in mobile/src/api/fake.ts no
// server route answers yet, with what the Design agent said each one takes and returns.
//
// Version 8: a screen's design notes: how the person wants it to look and feel, for the Design
// agent. Kept apart from its description, which says what the screen is for.
//
// Version 9: a link the Design agent suggests, for the person to accept or dismiss, and how each
// link opens its screen ("a See details row on each habit"), kept in the link's label, which
// nothing used before. A person's link is never suggested.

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
  `
  CREATE TABLE project (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created     TEXT NOT NULL,
    opened      TEXT
  );

  INSERT INTO project (id, name, created)
    SELECT 'todo-app', 'To-do app', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    WHERE EXISTS (SELECT 1 FROM feature) OR EXISTS (SELECT 1 FROM glossary) OR EXISTS (SELECT 1 FROM sequence);

  ALTER TABLE feature RENAME TO feature_v1;
  ALTER TABLE glossary RENAME TO glossary_v1;
  ALTER TABLE annotation RENAME TO annotation_v1;
  ALTER TABLE selection RENAME TO selection_v1;
  ALTER TABLE proposal RENAME TO proposal_v1;
  ALTER TABLE sequence RENAME TO sequence_v1;

  CREATE TABLE feature (
    project_id   TEXT NOT NULL REFERENCES project(id),
    key          TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    tests        TEXT NOT NULL DEFAULT '[]',
    layout       TEXT NOT NULL DEFAULT '{}',
    stage_titles TEXT NOT NULL DEFAULT '{}',
    part_titles  TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (project_id, key)
  );

  CREATE TABLE glossary (
    project_id  TEXT NOT NULL REFERENCES project(id),
    id          TEXT NOT NULL,
    stages      TEXT NOT NULL DEFAULT '[]',
    name        TEXT NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (project_id, id)
  );

  CREATE TABLE annotation (
    project_id  TEXT NOT NULL,
    feature_key TEXT NOT NULL,
    node_id     TEXT NOT NULL,
    stage_id    TEXT NOT NULL,
    part_id     TEXT NOT NULL,
    is_key      INTEGER NOT NULL DEFAULT 0,
    note        TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'check', 'stale')),
    fingerprint TEXT,
    PRIMARY KEY (project_id, feature_key, node_id),
    FOREIGN KEY (project_id, feature_key) REFERENCES feature(project_id, key),
    FOREIGN KEY (project_id, stage_id) REFERENCES glossary(project_id, id),
    FOREIGN KEY (project_id, part_id) REFERENCES glossary(project_id, id)
  );

  CREATE TABLE selection (
    project_id  TEXT NOT NULL,
    id          TEXT NOT NULL,
    feature_key TEXT NOT NULL,
    name        TEXT NOT NULL,
    text        TEXT NOT NULL DEFAULT '',
    nodes       TEXT NOT NULL DEFAULT '[]',
    edges       TEXT NOT NULL DEFAULT '[]',
    status      TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'check')),
    PRIMARY KEY (project_id, id),
    FOREIGN KEY (project_id, feature_key) REFERENCES feature(project_id, key)
  );

  -- The part of the graph the agent chose to show when no feature covers the work,
  -- such as a screen that isn't built yet: a list of node IDs.
  CREATE TABLE scope (
    project_id TEXT NOT NULL REFERENCES project(id),
    id         TEXT NOT NULL,
    title      TEXT NOT NULL,
    nodes      TEXT NOT NULL DEFAULT '[]',
    screen     TEXT,
    created    TEXT NOT NULL,
    PRIMARY KEY (project_id, id)
  );

  -- A proposal is drawn over one feature or over one scope.
  CREATE TABLE proposal (
    project_id  TEXT NOT NULL,
    id          TEXT NOT NULL,
    feature_key TEXT,
    scope_id    TEXT,
    status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'done', 'cancelled')),
    nodes       TEXT NOT NULL DEFAULT '[]',
    edges       TEXT NOT NULL DEFAULT '[]',
    PRIMARY KEY (project_id, id),
    FOREIGN KEY (project_id, feature_key) REFERENCES feature(project_id, key),
    FOREIGN KEY (project_id, scope_id) REFERENCES scope(project_id, id),
    CHECK ((feature_key IS NULL) <> (scope_id IS NULL))
  );

  CREATE TABLE sequence (
    project_id TEXT NOT NULL,
    name       TEXT NOT NULL,
    next       INTEGER NOT NULL,
    PRIMARY KEY (project_id, name)
  );

  -- A screen on the Build tab. 'proposed': drawn, and kept here until the code has it.
  -- 'built': the app's navigator registers it. 'gone': it was built and has left the code.
  CREATE TABLE screen (
    project_id       TEXT NOT NULL REFERENCES project(id),
    name             TEXT NOT NULL,
    title            TEXT NOT NULL,
    description      TEXT NOT NULL DEFAULT '',
    description_from TEXT NOT NULL DEFAULT 'none' CHECK (description_from IN ('none', 'generated', 'person')),
    status           TEXT NOT NULL CHECK (status IN ('proposed', 'built', 'gone')),
    file             TEXT,
    created          TEXT NOT NULL,
    PRIMARY KEY (project_id, name)
  );

  -- A button on one screen that opens another, with the same three states.
  CREATE TABLE screen_link (
    project_id  TEXT NOT NULL,
    from_screen TEXT NOT NULL,
    to_screen   TEXT NOT NULL,
    label       TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL CHECK (status IN ('proposed', 'built', 'gone')),
    created     TEXT NOT NULL,
    PRIMARY KEY (project_id, from_screen, to_screen),
    FOREIGN KEY (project_id, from_screen) REFERENCES screen(project_id, name),
    FOREIGN KEY (project_id, to_screen) REFERENCES screen(project_id, name)
  );

  INSERT INTO feature SELECT 'todo-app', key, description, tests, layout, stage_titles, part_titles FROM feature_v1;
  INSERT INTO glossary SELECT 'todo-app', id, stages, name, explanation FROM glossary_v1;
  INSERT INTO annotation SELECT 'todo-app', feature_key, node_id, stage_id, part_id, is_key, note, status, fingerprint FROM annotation_v1;
  INSERT INTO selection SELECT 'todo-app', id, feature_key, name, text, nodes, edges, status FROM selection_v1;
  INSERT INTO proposal SELECT 'todo-app', id, feature_key, NULL, status, nodes, edges FROM proposal_v1;
  INSERT INTO sequence SELECT 'todo-app', name, next FROM sequence_v1;

  DROP TABLE annotation_v1;
  DROP TABLE selection_v1;
  DROP TABLE proposal_v1;
  DROP TABLE sequence_v1;
  DROP TABLE glossary_v1;
  DROP TABLE feature_v1;
  `,
  `
  ALTER TABLE screen_link RENAME TO screen_link_v2;

  -- A record that one screen leads to another, drawn on Build or added by the agent.
  CREATE TABLE screen_link (
    project_id  TEXT NOT NULL,
    from_screen TEXT NOT NULL,
    to_screen   TEXT NOT NULL,
    label       TEXT NOT NULL DEFAULT '',
    created     TEXT NOT NULL,
    PRIMARY KEY (project_id, from_screen, to_screen),
    FOREIGN KEY (project_id, from_screen) REFERENCES screen(project_id, name),
    FOREIGN KEY (project_id, to_screen) REFERENCES screen(project_id, name)
  );

  INSERT INTO screen_link SELECT project_id, from_screen, to_screen, label, created FROM screen_link_v2 WHERE status = 'proposed';
  DROP TABLE screen_link_v2;
  `,
  `
  -- A piece of information the app passes or keeps, at a high level: Session, User profile.
  -- 'link': passed when one screen opens another. 'app': kept app-wide. 'server': loaded from it.
  CREATE TABLE data_item (
    project_id  TEXT NOT NULL REFERENCES project(id),
    name        TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('link', 'app', 'server')),
    description TEXT NOT NULL DEFAULT '',
    created     TEXT NOT NULL,
    PRIMARY KEY (project_id, name)
  );

  -- A screen that needs an item (a pin on its left) or provides one (on its right).
  CREATE TABLE data_use (
    project_id TEXT NOT NULL,
    node       TEXT NOT NULL,
    item       TEXT NOT NULL,
    side       TEXT NOT NULL CHECK (side IN ('needs', 'provides')),
    created    TEXT NOT NULL,
    PRIMARY KEY (project_id, node, item, side),
    FOREIGN KEY (project_id, item) REFERENCES data_item(project_id, name) ON UPDATE CASCADE
  );

  -- \`from_node\` provides \`item\` to \`to_node\`, which needs it.
  CREATE TABLE data_wire (
    project_id TEXT NOT NULL,
    item       TEXT NOT NULL,
    from_node  TEXT NOT NULL,
    to_node    TEXT NOT NULL,
    created    TEXT NOT NULL,
    PRIMARY KEY (project_id, item, from_node, to_node),
    FOREIGN KEY (project_id, item) REFERENCES data_item(project_id, name) ON UPDATE CASCADE
  );
  `,
  `
  CREATE TABLE screen_annotation (
    project_id TEXT NOT NULL,
    id         TEXT NOT NULL,
    screen     TEXT NOT NULL,
    kind       TEXT NOT NULL CHECK (kind IN ('box', 'comment', 'sketch')),
    x          REAL NOT NULL,
    y          REAL NOT NULL,
    w          REAL NOT NULL DEFAULT 0,
    h          REAL NOT NULL DEFAULT 0,
    -- A sketch's stroke: a JSON list of {x, y}. Empty for a box or a comment.
    points     TEXT NOT NULL DEFAULT '[]',
    text       TEXT NOT NULL DEFAULT '',
    author     TEXT NOT NULL CHECK (author IN ('person', 'agent')),
    status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'addressed', 'resolved')),
    -- The agent's answer when it marks the annotation addressed.
    reply      TEXT NOT NULL DEFAULT '',
    created    TEXT NOT NULL,
    PRIMARY KEY (project_id, id)
  );
  `,
  `
  ALTER TABLE data_item ADD COLUMN area TEXT CHECK (area IN ('gate', 'scope'));
  ALTER TABLE data_item ADD COLUMN condition TEXT NOT NULL DEFAULT '';
  `,
  `
  CREATE TABLE agent_session (
    project_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    role       TEXT NOT NULL CHECK (role IN ('design', 'build', 'test')),
    created    TEXT NOT NULL,
    PRIMARY KEY (project_id, session_id)
  );

  CREATE TABLE agent_edit (
    project_id TEXT NOT NULL,
    role       TEXT NOT NULL CHECK (role IN ('design', 'build', 'test')),
    file       TEXT NOT NULL,
    at         TEXT NOT NULL
  );

  CREATE TABLE design_brief (
    project_id TEXT NOT NULL,
    id         TEXT NOT NULL,
    title      TEXT NOT NULL,
    summary    TEXT NOT NULL DEFAULT '',
    screens    TEXT NOT NULL DEFAULT '[]',
    routes     TEXT NOT NULL DEFAULT '[]',
    files      TEXT NOT NULL DEFAULT '[]',
    -- What the Design agent couldn't do on the frontend alone.
    limits     TEXT NOT NULL DEFAULT '',
    status     TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'building', 'needs_design', 'testing', 'done')),
    -- Why it last changed status, from the agent or person who changed it.
    note       TEXT NOT NULL DEFAULT '',
    created    TEXT NOT NULL,
    updated    TEXT NOT NULL,
    PRIMARY KEY (project_id, id)
  );
  `,
  `
  ALTER TABLE screen ADD COLUMN design_notes TEXT NOT NULL DEFAULT '';
  `,
  `
  ALTER TABLE screen_link ADD COLUMN suggested INTEGER NOT NULL DEFAULT 0 CHECK (suggested IN (0, 1));
  `,
  // A scope can belong to a feature: the question is still about that feature, seen through other nodes.
  `
  ALTER TABLE scope ADD COLUMN feature_key TEXT;
  `,
];
