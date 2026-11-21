import { findScreens, type ScreenMap, type UnlistedScreen } from '@doppelganger/extractor';
import { screenName } from './screenCode';
import { ensureProject, transaction, type Database } from './store/db';

// The Build tab's screens and links for one project (vault/Decisions/0033). A screen or
// link someone draws is *proposed*: a row here, and nothing in the code. Once the code has
// it (the navigator registers the screen, or a navigation.navigate call opens the other
// screen), it is *built*; one that was built and has left the code is *gone*. The code
// decides what is built, so after every change to the phone app, `reconcile` brings the
// rows in step with it. Only the agent writes code, once a person has approved the change.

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
  /** Relative to the project, when built. */
  file: string | null;
  /** The screens it opens or is proposed to open, in order. */
  links: string[];
}

export interface BuildLink {
  from: string;
  to: string;
  status: ScreenStatus;
}

export interface BuildMap {
  /** Built screens in the navigator's order, then proposed ones as they were drawn, then gone ones. */
  screens: BuildScreen[];
  /** Every link that isn't gone. */
  links: BuildLink[];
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
  status: ScreenStatus;
  file: string | null;
}

interface LinkRow {
  from_screen: string;
  to_screen: string;
  status: ScreenStatus;
}

export function createScreenService(options: { db: Database; project: string; projectDir: string; read?: (dir: string) => ScreenMap }) {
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

  /** Reads the code again and brings every row in step with it. */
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
      const codeLinks = new Set(code.screens.flatMap((screen) => screen.links.filter((to) => inCode.has(to) && to !== screen.name).map((to) => `${screen.name}\n${to}`)));
      for (const key of codeLinks) {
        const [from, to] = key.split('\n');
        if (linkRow(from, to)) db.prepare("UPDATE screen_link SET status = 'built' WHERE project_id = ? AND from_screen = ? AND to_screen = ?").run(project, from, to);
        else db.prepare("INSERT INTO screen_link (project_id, from_screen, to_screen, status, created) VALUES (?, ?, ?, 'built', ?)").run(project, from, to, now());
      }
      for (const link of linkRows()) {
        if (link.status === 'built' && !codeLinks.has(`${link.from_screen}\n${link.to_screen}`)) {
          db.prepare("UPDATE screen_link SET status = 'gone' WHERE project_id = ? AND from_screen = ? AND to_screen = ?").run(project, link.from_screen, link.to_screen);
        }
      }
    });
    publish();
  }

  function view(): BuildMap {
    const order = new Map(code.screens.map((screen, index) => [screen.name, index]));
    const rank = (screen: ScreenRow) => (screen.status === 'built' ? 0 : screen.status === 'proposed' ? 1 : 2);
    const all = rows().sort((a, b) => rank(a) - rank(b) || (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0));
    const links = linkRows()
      .filter((link) => link.status !== 'gone')
      .map((link) => ({ from: link.from_screen, to: link.to_screen, status: link.status }));
    return {
      screens: all.map((screen) => ({
        name: screen.name,
        title: screen.title,
        status: screen.status,
        description: screen.description,
        descriptionFrom: screen.description_from,
        file: screen.status === 'proposed' ? null : screen.file,
        links: links.filter((link) => link.from === screen.name).map((link) => link.to),
      })),
      links,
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

    /** Draws a new screen. It is proposed until the code has it. `from` also proposes a link to it. */
    propose(input: { title: string; description?: string; from?: string }): BuildScreen {
      const title = input.title.trim();
      const name = screenName(title);
      if (!name) throw new ScreenError(400, 'Give the screen a name that starts with a letter');
      const existing = row(name);
      if (existing && existing.status !== 'gone') throw new ScreenError(409, `There is already a screen called ${name}`);
      if (input.from) requireScreen(input.from, ['proposed', 'built']);
      changed(() => {
        const description = input.description?.trim() ?? '';
        const from = description ? 'person' : 'none';
        if (existing) {
          db.prepare("UPDATE screen SET title = ?, status = 'proposed', description = ?, description_from = ?, file = NULL WHERE project_id = ? AND name = ?").run(title, description, from, project, name);
        } else {
          db.prepare("INSERT INTO screen (project_id, name, title, description, description_from, status, created) VALUES (?, ?, ?, ?, ?, 'proposed', ?)").run(project, name, title, description, from, now());
        }
        if (input.from) proposeLinkRow(input.from, name);
      });
      return view().screens.find((screen) => screen.name === name)!;
    },

    /** Draws a link: a button on `from` that opens `to`. Proposed until the code has it. */
    proposeLink(from: string, to: string): BuildLink {
      requireScreen(from, ['proposed', 'built']);
      requireScreen(to, ['proposed', 'built']);
      if (from === to) throw new ScreenError(400, 'A screen cannot link to itself');
      changed(() => proposeLinkRow(from, to));
      return { from, to, status: 'proposed' };
    },

    /** Renames a proposed screen. A built screen's title is in its code, so the agent changes it there. */
    rename(name: string, title: string): BuildScreen {
      const found = requireScreen(name);
      if (found.status !== 'proposed') throw new ScreenError(409, `${found.title} is built, so its title is in its code: ask the agent to change it`);
      if (!title.trim()) throw new ScreenError(400, 'Give the screen a name');
      changed(() => db.prepare('UPDATE screen SET title = ? WHERE project_id = ? AND name = ?').run(title.trim(), project, name));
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

    /** Takes back a proposed screen, and the proposed links to and from it. */
    cancel(name: string) {
      requireScreen(name, ['proposed']);
      changed(() => {
        db.prepare('DELETE FROM screen_link WHERE project_id = ? AND (from_screen = ? OR to_screen = ?)').run(project, name, name);
        db.prepare('DELETE FROM screen WHERE project_id = ? AND name = ?').run(project, name);
      });
    },

    cancelLink(from: string, to: string) {
      const found = linkRow(from, to);
      if (!found) throw new ScreenError(404, `No link from ${from} to ${to}`);
      if (found.status !== 'proposed') throw new ScreenError(409, `The link from ${from} to ${to} is built, so it is in the code: ask the agent to remove it`);
      changed(() => db.prepare('DELETE FROM screen_link WHERE project_id = ? AND from_screen = ? AND to_screen = ?').run(project, from, to));
    },

    /** Lets go of a screen that has left the code, and its description. */
    forget(name: string) {
      requireScreen(name, ['gone']);
      changed(() => {
        db.prepare('DELETE FROM screen_link WHERE project_id = ? AND (from_screen = ? OR to_screen = ?)').run(project, name, name);
        db.prepare('DELETE FROM screen WHERE project_id = ? AND name = ?').run(project, name);
      });
    },

    screen(name: string): BuildScreen | undefined {
      return view().screens.find((screen) => screen.name === name);
    },
  };

  function proposeLinkRow(from: string, to: string) {
    const existing = linkRow(from, to);
    if (existing && existing.status !== 'gone') {
      throw new ScreenError(409, `${row(from)?.title ?? from} already ${existing.status === 'built' ? 'opens' : 'is proposed to open'} ${row(to)?.title ?? to}`);
    }
    if (existing) db.prepare("UPDATE screen_link SET status = 'proposed' WHERE project_id = ? AND from_screen = ? AND to_screen = ?").run(project, from, to);
    else db.prepare("INSERT INTO screen_link (project_id, from_screen, to_screen, status, created) VALUES (?, ?, ?, 'proposed', ?)").run(project, from, to, now());
  }
}

export type ScreenService = ReturnType<typeof createScreenService>;
