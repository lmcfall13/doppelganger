import type { Graph, GraphNode, Role } from '@doppelganger/extractor/schema';

// Collapse levels, outermost first: app → package → folder → owner → process
// (vault/Specs/Graph and Feature Spec.md). Groups are views over the node-level
// graph: collapsing one merges the edges in and out of it, and none are lost.

export type Level = 'app' | 'package' | 'folder' | 'owner';
export type RoleFamily = 'handler' | 'middleware' | 'api' | 'implements' | 'plain';
export type EdgeKind = 'calls' | 'next';

export const ROOT = 'app';

/** The detail lever's positions, least detail first. Each one opens every group above it. */
export const GEARS = ['app', 'package', 'folder', 'owner', 'process'] as const;
export type Gear = (typeof GEARS)[number];

export interface Group {
  id: string;
  level: Level;
  label: string;
  parent: string | null;
  /** Child groups, then processes directly inside, each sorted. */
  groups: string[];
  processes: string[];
  /** Every visible process inside, at any depth, counted by role. */
  total: number;
  roles: Record<RoleFamily, number>;
}

export interface ViewEdge {
  id: string;
  from: string;
  to: string;
  kind: EdgeKind;
  count: number;
}

export interface View {
  groups: Map<string, Group>;
  /** Expanded groups, parents before children. */
  frames: string[];
  /** Collapsed groups, each drawn as one box. */
  boxes: string[];
  /** Processes drawn as cards. */
  processes: string[];
  /** The frame each drawn frame, box and process sits in. */
  parentOf: Map<string, string>;
  edges: ViewEdge[];
  /** For each box: edges with both ends inside it. */
  inside: Map<string, number>;
}

export function roleFamily(role: Role): RoleFamily {
  return role.startsWith('implements') ? 'implements' : (role as RoleFamily);
}

/** The folder a process is written in, relative to its package: `src/routes`. */
export function folderOf(node: GraphNode): string {
  const prefix = `${node.package}/`;
  const inPackage = node.file.startsWith(prefix) ? node.file.slice(prefix.length) : node.file;
  const slash = inPackage.lastIndexOf('/');
  return slash < 0 ? '' : inPackage.slice(0, slash);
}

/** The groups a process sits in, outermost first, not counting the app. */
export function groupPath(node: GraphNode): string[] {
  const folder = `${node.package}/${folderOf(node)}`;
  const path = [`pkg:${node.package}`, `dir:${folder}`];
  if (node.owner) path.push(`own:${folder}#${node.owner}`);
  return path;
}

export function isShown(node: GraphNode, showSetup: boolean): boolean {
  return showSetup || node.phase !== 'setup';
}

export function buildTree(graph: Graph, showSetup: boolean): Map<string, Group> {
  const groups = new Map<string, Group>();
  const ensure = (id: string, level: Level, label: string, parent: string | null) => {
    if (groups.has(id)) return;
    groups.set(id, {
      id,
      level,
      label,
      parent,
      groups: [],
      processes: [],
      total: 0,
      roles: { handler: 0, middleware: 0, api: 0, implements: 0, plain: 0 },
    });
    if (parent) groups.get(parent)!.groups.push(id);
  };

  ensure(ROOT, 'app', graph.root, null);
  for (const id of Object.keys(graph.nodes).sort()) {
    const node = graph.nodes[id];
    if (!isShown(node, showSetup)) continue;
    let parent = ROOT;
    for (const groupId of groupPath(node)) {
      const [level, label] = groupId.startsWith('pkg:')
        ? (['package', node.package] as const)
        : groupId.startsWith('dir:')
          ? (['folder', folderOf(node) || '(package root)'] as const)
          : (['owner', node.owner!] as const);
      ensure(groupId, level, label, parent);
      parent = groupId;
    }
    groups.get(parent)!.processes.push(id);
    const family = roleFamily(node.role);
    for (let g: string | null = parent; g; g = groups.get(g)!.parent) {
      groups.get(g)!.total += 1;
      groups.get(g)!.roles[family] += 1;
    }
  }
  for (const group of groups.values()) group.groups.sort();
  return groups;
}

export function buildView(graph: Graph, options: { expanded: ReadonlySet<string>; showSetup: boolean }): View {
  const groups = buildTree(graph, options.showSetup);
  const frames: string[] = [];
  const boxes: string[] = [];
  const processes: string[] = [];
  const parentOf = new Map<string, string>();
  const unitOf = new Map<string, string>();

  const claim = (groupId: string, unit: string) => {
    const group = groups.get(groupId)!;
    for (const p of group.processes) unitOf.set(p, unit);
    for (const child of group.groups) claim(child, unit);
  };
  const visit = (groupId: string) => {
    frames.push(groupId);
    const group = groups.get(groupId)!;
    for (const child of group.groups) {
      parentOf.set(child, groupId);
      if (options.expanded.has(child)) {
        visit(child);
      } else {
        boxes.push(child);
        claim(child, child);
      }
    }
    for (const p of group.processes) {
      parentOf.set(p, groupId);
      processes.push(p);
      unitOf.set(p, p);
    }
  };
  if (options.expanded.has(ROOT)) {
    visit(ROOT);
  } else {
    boxes.push(ROOT);
    claim(ROOT, ROOT);
  }

  const merged = new Map<string, ViewEdge>();
  const inside = new Map<string, number>();
  for (const kind of ['calls', 'next'] as const) {
    for (const [from, targets] of Object.entries(graph[kind])) {
      for (const to of targets) {
        const a = unitOf.get(from);
        const b = unitOf.get(to);
        if (!a || !b) continue;
        if (a === b) {
          if (groups.has(a)) inside.set(a, (inside.get(a) ?? 0) + 1);
          continue;
        }
        const id = `${kind}:${a}->${b}`;
        const edge = merged.get(id) ?? { id, from: a, to: b, kind, count: 0 };
        edge.count += 1;
        merged.set(id, edge);
      }
    }
  }
  const edges = [...merged.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  return { groups, frames, boxes, processes, parentOf, edges, inside };
}

/** The groups open at a lever position: every group whose level is above it. */
export function expandedAt(graph: Graph, gear: Gear, showSetup: boolean): Set<string> {
  const depth = GEARS.indexOf(gear);
  const open = [...buildTree(graph, showSetup).values()].filter((g) => GEARS.indexOf(g.level as Gear) < depth);
  return new Set(open.map((g) => g.id));
}
