import { findScreens, type ScreenMap, type UnlistedScreen } from '@doppelganger/extractor';
import { createAnnotations, type Annotation } from './annotations';
import { createBriefs, type DesignBrief } from './briefs';
import { createDataFlow, type DataItem, type DataWire } from './dataFlow';
import { screenName } from './screenCode';
import { ensureProject, transaction, type Database } from './store/db';

// The Build tab's screens and links for one project (vault/Decisions/0033). A screen someone
// draws is *proposed*: a row here, and nothing in the code. Once the navigator registers it,
// it is *built*; one that was built and has left the code is *gone*. The code decides which
// screens are built, so after every change to the phone app, `reconcile` brings the rows in
// step with it. A link is only a record here, made by a person or the agent: the code is
// never read for links, because how one screen leads to another can't be read the same way
// for every app. Only the agent writes code, once a person has approved the change.

export type ScreenStatus = 'proposed' | 'built' | 'gone';
/** `person`: someone wrote it, and it is the truth about what the screen is for. `generated`: the agent's guess. */
export type DescriptionFrom = 'none' | 'generated' | 'person';

export interface BuildScreen {
  /** The route name, an identifier: `navigate('Stats')`. */
  name: string;
  title: string;
  status: ScreenStatus;
  description: string;
  descriptionFrom: DescriptionFrom;
  /** How the person wants it to look and feel, for the Design agent (vault/Decisions/0040). */
  designNotes: string;
  /** Relative to the project, when built. */
  file: string | null;
  /** The screens it is recorded to lead to, in the order they were recorded. */
  links: string[];
  /** The data items it is recorded to need and provide, shown in its inspector. */
  needs: string[];
  provides: string[];
}

/** A record that `from` leads to `to`. */
export interface BuildLink {
  from: string;
  to: string;
  /** How `from` opens `to`: "a See details row on each habit". Empty when nobody said. */
  how: string;
  /** The Design agent suggested it, and the person hasn't accepted it yet. */
  suggested: boolean;
}

export interface BuildMap {
  /** Built screens in the navigator's order, then proposed ones as they were drawn, then gone ones. */
  screens: BuildScreen[];
  /** Every recorded link. */
  links: BuildLink[];
  /** The project's data items, and the wires between screens. */
  data: DataItem[];
  wires: DataWire[];
  /** Boxes, comments and sketches drawn on screens in Build's phone, oldest first. */
  annotations: Annotation[];
  /** Design briefs, oldest first (briefs.ts). */
  briefs: DesignBrief[];
  /** The fake routes no server route answers yet: what the design still needs (briefs.ts). */
  openRoutes: string[];
  /** Screen files the navigator doesn't use yet. */
  unlisted: UnlistedScreen[];
  /** What the code reader could not read. */
  problems: string[];
}

export class ScreenError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

interface ScreenRow {
  name: string;
  title: string;
  description: string;
  description_from: DescriptionFrom;
  design_notes: string;
  status: ScreenStatus;
  file: string | null;
}

interface LinkRow {
  from_screen: string;
  to_screen: string;
  label: string;
  suggested: number;
}

export function createScreenService(options: {
  db: Database;
  project: string;
  projectDir: string;
  read?: (dir: string) => ScreenMap;
  /** The server's routes, from the graph's handlers, for a brief's contract. */
  handlers?: () => string[];
  /** The files the Design agent changed since a time, for a brief. */
  designEdits?: (since: string) => string[];
}) {
  const { db, project } = options;
  ensureProject(db, project);
  const readCode = options.read ?? findScreens;
  const now = () => new Date().toISOString();
  const listeners = new Set<(json: string) => void>();
  let code: ScreenMap = { screens: [], unlisted: [], problems: [] };
  let text = '';

  const rows = () => db.prepare('SELECT * FROM screen WHERE project_id = ? ORDER BY rowid').all(project) as unknown as ScreenRow[];
  const row = (name: string) => db.prepare('SELECT * FROM screen WHERE project_id = ? AND name = ?').get(project, name) as unknown as ScreenRow | undefined;
  const linkRows = () => db.prepare('SELECT * FROM screen_link WHERE project_id = ? ORDER BY rowid').all(project) as unknown as LinkRow[];
  const linkRow = (from: string, to: string) =>
    db.prepare('SELECT * FROM screen_link WHERE project_id = ? AND from_screen = ? AND to_screen = ?').get(project, from, to) as unknown as LinkRow | undefined;
  const data = createDataFlow({
    db,
    project,
    fail: (status, message) => {
      throw new ScreenError(status, message);
    },
    screenNamed: (name) => !!row(name),
    changed: (work) => changed(work),
  });
  const annotations = createAnnotations({
    db,
    project,
    fail: (status, message) => {
      throw new ScreenError(status, message);
    },
    titleOf: (name) => row(name)?.title,
    changed: (work) => changed(work),
  });

  const briefs = createBriefs({
    db,
    project,
    projectDir: options.projectDir,
    fail: (status, message) => {
      throw new ScreenError(status, message);
    },
    changed: (work) => changed(work),
    handlers: options.handlers ?? (() => []),
    editsSince: options.designEdits ?? (() => []),
    screenNamed: (name) => !!row(name),
  });

  /** Reads the code again and brings every screen's row in step with it. Links are left as recorded. */
  function reconcile() {
    code = readCode(options.projectDir);
    const inCode = new Map(code.screens.map((screen) => [screen.name, screen]));
    transaction(db, () => {
      for (const screen of code.screens) {
        const existing = row(screen.name);
        if (!existing) {
          db.prepare('INSERT INTO screen (project_id, name, title, status, file, created) VALUES (?, ?, ?, ?, ?, ?)').run(project, screen.name, screen.title, 'built', screen.file, now());
        } else {
          db.prepare('UPDATE screen SET title = ?, status = ?, file = ? WHERE project_id = ? AND name = ?').run(screen.title, 'built', screen.file, project, screen.name);
        }
      }
      for (const existing of rows()) {
        if (existing.status === 'built' && !inCode.has(existing.name)) db.prepare("UPDATE screen SET status = 'gone' WHERE project_id = ? AND name = ?").run(project, existing.name);
      }
    });
    publish();
  }

  function view(): BuildMap {
    const order = new Map(code.screens.map((screen, index) => [screen.name, index]));
    const rank = (screen: ScreenRow) => (screen.status === 'built' ? 0 : screen.status === 'proposed' ? 1 : 2);
    const all = rows().sort((a, b) => rank(a) - rank(b) || (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0));
    const links = linkRows().map((link): BuildLink => ({ from: link.from_screen, to: link.to_screen, how: link.label, suggested: link.suggested === 1 }));
    const flow = data.view();
    return {
      screens: all.map((screen) => ({
        name: screen.name,
        title: screen.title,
        status: screen.status,
        description: screen.description,
        descriptionFrom: screen.description_from,
        designNotes: screen.design_notes,
        file: screen.status === 'proposed' ? null : screen.file,
        links: links.filter((link) => link.from === screen.name).map((link) => link.to),
        ...flow.sides(screen.name),
      })),
      links,
      data: flow.data,
      wires: flow.wires,
      annotations: annotations.view(),
      briefs: briefs.list(),
      openRoutes: briefs.openRoutes(),
      unlisted: code.unlisted,
      problems: code.problems,
    };
  }

  function publish() {
    const next = JSON.stringify(view());
    if (next === text) return;
    text = next;
    for (const listener of listeners) listener(text);
  }

  function requireScreen(name: string, statuses?: ScreenStatus[]): ScreenRow {
    const found = row(name);
    if (!found) throw new ScreenError(404, `No screen called ${name}`);
    if (statuses && !statuses.includes(found.status)) {
      throw new ScreenError(409, `${found.title} is ${found.status}, so this can't be done to it`);
    }
    return found;
  }

  function changed<T>(work: () => T): T {
    const result = transaction(db, work);
    publish();
    return result;
  }

  reconcile();

  return {
    reconcile,
    view,
    current: () => text,
    subscribe(listener: (json: string) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Draws a new screen. It is proposed until the code has it. `from` also records a link to it. */
    propose(input: { title: string; description?: string; designNotes?: string; from?: string }): BuildScreen {
      const title = input.title.trim();
      const name = screenName(title);
      if (!name) throw new ScreenError(400, 'Give the screen a name that starts with a letter');
      const existing = row(name);
      if (existing && existing.status !== 'gone') throw new ScreenError(409, `There is already a screen called ${name}`);
      if (input.from) requireScreen(input.from, ['proposed', 'built']);
      changed(() => {
        const description = input.description?.trim() ?? '';
        const from = description ? 'person' : 'none';
        const notes = input.designNotes?.trim() ?? '';
        if (existing) {
          db.prepare("UPDATE screen SET title = ?, status = 'proposed', description = ?, description_from = ?, design_notes = ?, file = NULL WHERE project_id = ? AND name = ?").run(
            title,
            description,
            from,
            notes,
            project,
            name,
          );
        } else {
          db.prepare("INSERT INTO screen (project_id, name, title, description, description_from, design_notes, status, created) VALUES (?, ?, ?, ?, ?, ?, 'proposed', ?)").run(
            project,
            name,
            title,
            description,
            from,
            notes,
            now(),
          );
        }
        if (input.from) proposeLinkRow(input.from, name);
      });
      return view().screens.find((screen) => screen.name === name)!;
    },

    /**
     * Records that `from` leads to `to`, and how, if given. Nothing is written to the code. A link
     * the Design agent suggested between the same screens is accepted instead.
     */
    proposeLink(from: string, to: string, how?: string): BuildLink {
      requireScreen(from, ['proposed', 'built']);
      requireScreen(to, ['proposed', 'built']);
      if (from === to) throw new ScreenError(400, 'A screen cannot link to itself');
      const existing = linkRow(from, to);
      if (existing?.suggested) return acceptLink(from, to, how);
      changed(() => proposeLinkRow(from, to, how?.trim() ?? ''));
      return requireLink(from, to);
    },

    /**
     * The Design agent suggests that `from` opens `to`, and how. The person accepts or dismisses it.
     * Refused when the two are already linked: a recorded link is the person's.
     */
    suggestLink(from: string, to: string, how: string): BuildLink {
      requireScreen(from, ['proposed', 'built']);
      requireScreen(to, ['proposed', 'built']);
      if (from === to) throw new ScreenError(400, 'A screen cannot link to itself');
      if (!how.trim()) throw new ScreenError(400, 'Say how it opens the screen: a button, a row in a list, a tab');
      const existing = linkRow(from, to);
      if (existing && !existing.suggested) throw new ScreenError(409, `A link from ${row(from)?.title ?? from} to ${row(to)?.title ?? to} is already recorded`);
      changed(() => {
        if (existing) db.prepare('UPDATE screen_link SET label = ? WHERE project_id = ? AND from_screen = ? AND to_screen = ?').run(how.trim(), project, from, to);
        else db.prepare('INSERT INTO screen_link (project_id, from_screen, to_screen, label, suggested, created) VALUES (?, ?, ?, ?, 1, ?)').run(project, from, to, how.trim(), now());
      });
      return requireLink(from, to);
    },

    acceptLink: (from: string, to: string, how?: string) => acceptLink(from, to, how),

    /** Changes how a link opens its screen. On a suggested link, the agent can change its own suggestion. */
    describeLink(from: string, to: string, how: string): BuildLink {
      requireLink(from, to);
      changed(() => db.prepare('UPDATE screen_link SET label = ? WHERE project_id = ? AND from_screen = ? AND to_screen = ?').run(how.trim(), project, from, to));
      return requireLink(from, to);
    },

    /** Renames a proposed screen. A built screen's title is in its code, so the agent changes it there. */
    rename(name: string, title: string): BuildScreen {
      const found = requireScreen(name);
      if (found.status !== 'proposed') throw new ScreenError(409, `${found.title} is built, so its title is in its code: ask the agent to change it`);
      if (!title.trim()) throw new ScreenError(400, 'Give the screen a name');
      changed(() => db.prepare('UPDATE screen SET title = ? WHERE project_id = ? AND name = ?').run(title.trim(), project, name));
      return view().screens.find((screen) => screen.name === name)!;
    },

    /** Sets how the person wants a screen to look and feel, for the Design agent. Empty clears them. */
    setDesignNotes(name: string, notes: string): BuildScreen {
      const found = requireScreen(name);
      if (found.status === 'gone') throw new ScreenError(409, `${found.title} has left the code, so it can't be designed`);
      changed(() => db.prepare('UPDATE screen SET design_notes = ? WHERE project_id = ? AND name = ?').run(notes.trim(), project, name));
      return view().screens.find((screen) => screen.name === name)!;
    },

    /**
     * Says what the screen is for. A person's description is the truth: from then on, the
     * agent's (`generated`) is refused. An empty one from a person clears it.
     */
    describe(name: string, description: string, from: 'person' | 'generated'): BuildScreen {
      const found = requireScreen(name);
      const clean = description.trim();
      if (from === 'generated' && found.description_from === 'person') {
        throw new ScreenError(409, `A person wrote what ${found.title} is for, so it is kept: "${found.description}"`);
      }
      if (from === 'generated' && !clean) throw new ScreenError(400, 'The description is empty');
      changed(() =>
        db.prepare('UPDATE screen SET description = ?, description_from = ? WHERE project_id = ? AND name = ?').run(clean, clean ? from : 'none', project, name),
      );
      return view().screens.find((screen) => screen.name === name)!;
    },

    /** Takes back a proposed screen, the links to and from it, and its data records. */
    cancel(name: string) {
      requireScreen(name, ['proposed']);
      changed(() => {
        data.forgetNode(name);
        annotations.forgetScreen(name);
        db.prepare('DELETE FROM screen_link WHERE project_id = ? AND (from_screen = ? OR to_screen = ?)').run(project, name, name);
        db.prepare('DELETE FROM screen WHERE project_id = ? AND name = ?').run(project, name);
      });
    },

    /** Removes the record of a link. The code is not changed. */
    cancelLink(from: string, to: string) {
      if (!linkRow(from, to)) throw new ScreenError(404, `No link from ${from} to ${to}`);
      changed(() => db.prepare('DELETE FROM screen_link WHERE project_id = ? AND from_screen = ? AND to_screen = ?').run(project, from, to));
    },

    /** Lets go of a screen that has left the code, its description and its data records. */
    forget(name: string) {
      requireScreen(name, ['gone']);
      changed(() => {
        data.forgetNode(name);
        annotations.forgetScreen(name);
        db.prepare('DELETE FROM screen_link WHERE project_id = ? AND (from_screen = ? OR to_screen = ?)').run(project, name, name);
        db.prepare('DELETE FROM screen WHERE project_id = ? AND name = ?').run(project, name);
      });
    },

    screen(name: string): BuildScreen | undefined {
      return view().screens.find((screen) => screen.name === name);
    },

    // What moves between the screens (dataFlow.ts): the same records for the page and the agent.
    proposeItem: data.proposeItem,
    updateItem: data.updateItem,
    removeItem: data.removeItem,
    addUse: data.addUse,
    removeUse: data.removeUse,
    wire: data.wire,
    unwire: data.unwire,

    // Boxes, comments and sketches drawn on a screen in the phone (annotations.ts).
    annotate: annotations.add,
    updateAnnotation: annotations.update,
    removeAnnotation: annotations.remove,

    // Design briefs: the Design agent's hand-off to the Build agent (briefs.ts).
    brief: briefs.get,
    draftBrief: briefs.draft,
    updateBrief: briefs.update,
    handOffBrief: briefs.handOff,
    setBriefStatus: briefs.setStatus,
    removeBrief: briefs.remove,
    openRoutes: briefs.openRoutes,
    /** Republishes the map, when something it shows that isn't a record changes (the fakes, the graph's routes). */
    refresh: () => publish(),
  };

  function proposeLinkRow(from: string, to: string, how = '') {
    if (linkRow(from, to)) throw new ScreenError(409, `A link from ${row(from)?.title ?? from} to ${row(to)?.title ?? to} is already recorded`);
    db.prepare('INSERT INTO screen_link (project_id, from_screen, to_screen, label, created) VALUES (?, ?, ?, ?, ?)').run(project, from, to, how, now());
  }

  function requireLink(from: string, to: string): BuildLink {
    const found = view().links.find((link) => link.from === from && link.to === to);
    if (!found) throw new ScreenError(404, `No link from ${from} to ${to}`);
    return found;
  }

  /** The person accepts a suggested link, as it is or with how it opens changed. */
  function acceptLink(from: string, to: string, how?: string): BuildLink {
    const found = requireLink(from, to);
    if (!found.suggested) return found;
    changed(() =>
      db
        .prepare('UPDATE screen_link SET suggested = 0, label = ? WHERE project_id = ? AND from_screen = ? AND to_screen = ?')
        .run(how?.trim() || found.how, project, from, to),
    );
    return requireLink(from, to);
  }
}

export type ScreenService = ReturnType<typeof createScreenService>;
