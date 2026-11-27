import type { Database } from './store/db';

// What moves between the screens on the Build tab (vault/Decisions/0037): the data items a
// project has, which items each screen needs and provides, and the wires from a screen that
// provides an item to one that needs it. Like links, these are only records, made by a person
// or the agent through the same API: how data moves can't be read the same way for every
// app, so the code is never read for it. Where the app keeps data is for the Workstation, not
// Build.

export type DataKind = 'link' | 'app' | 'server';
export type DataSide = 'needs' | 'provides';
/** An area on the map (vault/Decisions/0038): a gate's screens need its condition to hold; a scope's work inside one chosen thing. */
export type DataArea = 'gate' | 'scope';

export const DATA_KINDS: DataKind[] = ['link', 'app', 'server'];
export const DATA_AREAS: DataArea[] = ['gate', 'scope'];

/** A piece of information the app passes or keeps, described at a high level: Session, User profile. */
export interface DataItem {
  name: string;
  /** `link`: passed when one screen opens another. `app`: kept app-wide. `server`: loaded from the server. */
  kind: DataKind;
  description: string;
  /** The area it marks on the map, or null. The screens inside are the ones that need it. */
  area: DataArea | null;
  /** What must be true for its screens, in a few words: "signed in". Empty when it marks no area. */
  condition: string;
}

/** The screen `from` provides `item` to the screen `to`, which needs it. */
export interface DataWire {
  item: string;
  from: string;
  to: string;
}

/** Thrown with an HTTP status; the API turns it into an error reply. */
export type Fail = (status: number, message: string) => never;

interface UseRow {
  node: string;
  item: string;
  side: DataSide;
}

/** The data records for one project. Writes run inside the caller's `changed`, so the Build map publishes once. */
export function createDataFlow(options: {
  db: Database;
  project: string;
  fail: Fail;
  /** True when a screen (proposed, built or gone) has this name. */
  screenNamed: (name: string) => boolean;
  /** Runs a write and publishes the map. */
  changed: <T>(work: () => T) => T;
}) {
  const { db, project, changed } = options;
  // Annotated, so TypeScript knows nothing runs after a failure.
  const fail: Fail = options.fail;
  const now = () => new Date().toISOString();

  const ITEM = 'SELECT name, kind, description, area, condition FROM data_item';
  const itemRow = (name: string) => db.prepare(`${ITEM} WHERE project_id = ? AND name = ?`).get(project, name) as unknown as DataItem | undefined;
  const useRow = (node: string, item: string, side: DataSide) =>
    db.prepare('SELECT node, item, side FROM data_use WHERE project_id = ? AND node = ? AND item = ? AND side = ?').get(project, node, item, side) as unknown as UseRow | undefined;
  const wireRow = (item: string, from: string, to: string) =>
    db.prepare('SELECT item FROM data_wire WHERE project_id = ? AND item = ? AND from_node = ? AND to_node = ?').get(project, item, from, to);

  function requireItem(name: string): DataItem {
    return itemRow(name) ?? fail(404, `No data item called ${name}`);
  }

  /** A screen that data can be recorded on. */
  function requireNode(name: string) {
    if (!options.screenNamed(name)) fail(404, `No screen called ${name}`);
  }

  function kindOf<T extends string>(value: string | undefined, kinds: T[], field: string): T | undefined {
    if (value === undefined) return undefined;
    if (!kinds.includes(value as T)) fail(400, `${field} must be one of ${kinds.join(', ')}`);
    return value as T;
  }

  /** `area` as given: undefined when not given, null for none. */
  function areaValue(value: string | undefined): DataArea | null | undefined {
    if (value === undefined) return undefined;
    if (value === '' || value === 'none') return null;
    return kindOf(value, DATA_AREAS, 'area')!;
  }

  /** Checks an area against the item's kind. With no area, the condition is cleared. */
  function areaOf(kind: DataKind, area: DataArea | null, condition: string): { area: DataArea | null; condition: string } {
    if (!area) return { area: null, condition: '' };
    if (kind === 'link') fail(400, 'An item passed when a screen opens can’t mark an area: make it app-wide or from the server first');
    if (!condition) fail(400, `Say what must be true for the ${area}'s screens, such as "signed in"`);
    return { area, condition };
  }

  function addUseRow(node: string, item: string, side: DataSide) {
    if (!useRow(node, item, side)) db.prepare('INSERT INTO data_use (project_id, node, item, side, created) VALUES (?, ?, ?, ?, ?)').run(project, node, item, side, now());
  }

  /** Every item, use and wire, for the Build map. */
  function view() {
    const items = db.prepare(`${ITEM} WHERE project_id = ? ORDER BY rowid`).all(project) as unknown as DataItem[];
    const uses = db.prepare('SELECT node, item, side FROM data_use WHERE project_id = ? ORDER BY rowid').all(project) as unknown as UseRow[];
    const wires = (db.prepare('SELECT item, from_node, to_node FROM data_wire WHERE project_id = ? ORDER BY rowid').all(project) as unknown as { item: string; from_node: string; to_node: string }[]).map(
      (wire): DataWire => ({ item: wire.item, from: wire.from_node, to: wire.to_node }),
    );
    const sides = (node: string) => ({
      needs: uses.filter((use) => use.node === node && use.side === 'needs').map((use) => use.item),
      provides: uses.filter((use) => use.node === node && use.side === 'provides').map((use) => use.item),
    });
    return { data: items, wires, sides };
  }

  return {
    view,

    /** Records a new data item. */
    proposeItem(input: { name: string; kind: string; description?: string; area?: string; condition?: string }): DataItem {
      const name = input.name.trim();
      if (!name) fail(400, 'Give the data item a name');
      if (itemRow(name)) fail(409, `There is already a data item called ${name}`);
      const kind = kindOf(input.kind, DATA_KINDS, 'kind')!;
      const { area, condition } = areaOf(kind, areaValue(input.area) ?? null, input.condition?.trim() ?? '');
      changed(() =>
        db
          .prepare('INSERT INTO data_item (project_id, name, kind, description, area, condition, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(project, name, kind, input.description?.trim() ?? '', area, condition, now()),
      );
      return requireItem(name);
    },

    /**
     * Changes an item's name, kind, description, or the area it marks. A new name carries its
     * uses and wires with it. `area: ''` (or 'none') makes it mark no area.
     */
    updateItem(name: string, patch: { name?: string; kind?: string; description?: string; area?: string; condition?: string }): DataItem {
      const found = requireItem(name);
      const next = patch.name?.trim() ?? found.name;
      if (!next) fail(400, 'Give the data item a name');
      if (next !== name && itemRow(next)) fail(409, `There is already a data item called ${next}`);
      const kind = kindOf(patch.kind, DATA_KINDS, 'kind') ?? found.kind;
      const description = patch.description?.trim() ?? found.description;
      const wanted = areaValue(patch.area);
      const { area, condition } = areaOf(kind, wanted === undefined ? found.area : wanted, patch.condition?.trim() ?? found.condition);
      changed(() => {
        // The schema cascades a new name to the item's uses and wires.
        db.prepare('UPDATE data_item SET name = ?, kind = ?, description = ?, area = ?, condition = ? WHERE project_id = ? AND name = ?').run(
          next,
          kind,
          description,
          area,
          condition,
          project,
          name,
        );
      });
      return requireItem(next);
    },

    /** Takes back an item, with every use and wire of it. */
    removeItem(name: string) {
      requireItem(name);
      changed(() => {
        db.prepare('DELETE FROM data_wire WHERE project_id = ? AND item = ?').run(project, name);
        db.prepare('DELETE FROM data_use WHERE project_id = ? AND item = ?').run(project, name);
        db.prepare('DELETE FROM data_item WHERE project_id = ? AND name = ?').run(project, name);
      });
    },

    /** Records that a screen needs or provides an item. */
    addUse(node: string, item: string, side: DataSide) {
      requireNode(node);
      requireItem(item);
      if (useRow(node, item, side)) fail(409, `${node} already ${side} ${item}`);
      changed(() => addUseRow(node, item, side));
      return { node, item, side };
    },

    /** Takes back a need or a provide, and the wires that ran to or from it. */
    removeUse(node: string, item: string, side: DataSide) {
      if (!useRow(node, item, side)) fail(404, `${node} doesn't ${side === 'needs' ? 'need' : 'provide'} ${item}`);
      changed(() => {
        db.prepare('DELETE FROM data_use WHERE project_id = ? AND node = ? AND item = ? AND side = ?').run(project, node, item, side);
        const end = side === 'provides' ? 'from_node' : 'to_node';
        db.prepare(`DELETE FROM data_wire WHERE project_id = ? AND item = ? AND ${end} = ?`).run(project, item, node);
      });
    },

    /**
     * Records that `from` provides `item` to `to`. `from` must already provide it. `to` is
     * given the need if it doesn't have it yet, as dropping a wire onto a screen does by hand.
     */
    wire(item: string, from: string, to: string): DataWire {
      requireItem(item);
      requireNode(from);
      requireNode(to);
      if (from === to) fail(400, 'A screen cannot provide data to itself');
      if (!useRow(from, item, 'provides')) fail(409, `${from} doesn't provide ${item}: record that first`);
      if (wireRow(item, from, to)) fail(409, `${from} already provides ${item} to ${to}`);
      changed(() => {
        addUseRow(to, item, 'needs');
        db.prepare('INSERT INTO data_wire (project_id, item, from_node, to_node, created) VALUES (?, ?, ?, ?, ?)').run(project, item, from, to, now());
      });
      return { item, from, to };
    },

    /** Removes a wire. What each end needs and provides stays recorded. */
    unwire(item: string, from: string, to: string) {
      if (!wireRow(item, from, to)) fail(404, `No wire for ${item} from ${from} to ${to}`);
      changed(() => db.prepare('DELETE FROM data_wire WHERE project_id = ? AND item = ? AND from_node = ? AND to_node = ?').run(project, item, from, to));
    },

    /** Drops a screen's uses and wires. Run inside the transaction that deletes the screen. */
    forgetNode: forgetRows,
  };

  function forgetRows(node: string) {
    db.prepare('DELETE FROM data_wire WHERE project_id = ? AND (from_node = ? OR to_node = ?)').run(project, node, node);
    db.prepare('DELETE FROM data_use WHERE project_id = ? AND node = ?').run(project, node);
  }
}

export type DataFlow = ReturnType<typeof createDataFlow>;
