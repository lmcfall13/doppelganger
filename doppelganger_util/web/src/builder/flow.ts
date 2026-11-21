import type { MapScreen as Screen } from './mapLayout';

// How the Build tab's screen map is laid out: the flow reads left to right, one column per
// tap from the first screen, and links back toward the start are told apart from the rest.

export const COLUMN = 300;
export const ROW = 170;

/** How many taps each screen is from the first one. Screens nothing reaches are left out. */
export function depths(screens: Screen[]): Map<string, number> {
  const depth = new Map<string, number>();
  if (!screens[0]) return depth;
  depth.set(screens[0].name, 0);
  const queue = [screens[0].name];
  while (queue.length) {
    const name = queue.shift()!;
    for (const to of screens.find(s => s.name === name)?.links ?? []) {
      if (!depth.has(to) && screens.some(s => s.name === to)) {
        depth.set(to, depth.get(name)! + 1);
        queue.push(to);
      }
    }
  }
  return depth;
}

/**
 * A link that goes back toward the start, such as a Back or Home button: to a screen no
 * further from the first one than where it starts. Every other link goes forward.
 */
export function isReturn(depth: Map<string, number>, from: string, to: string): boolean {
  const a = depth.get(from);
  const b = depth.get(to);
  if (b === undefined) return false;
  if (a === undefined) return true;
  return b <= a;
}

/**
 * Columns by how many taps a screen is from the first one, so the flow reads left to right;
 * screens nothing reaches go last. In each column a screen sits as near as it can to the
 * screens that open it, which keeps forward links short and uncrossed.
 */
export function place(screens: Screen[]): Record<string, { x: number; y: number }> {
  const depth = depths(screens);
  const deepest = Math.max(0, ...depth.values());
  const columnOf = (name: string) => depth.get(name) ?? deepest + 1;
  const out: Record<string, { x: number; y: number }> = {};
  const columns = new Map<number, Screen[]>();
  for (const screen of screens) columns.set(columnOf(screen.name), [...(columns.get(columnOf(screen.name)) ?? []), screen]);

  for (const column of [...columns.keys()].sort((a, b) => a - b)) {
    const inColumn = columns.get(column)!;
    // Where each screen would like to be: level with the forward links that reach it.
    const wish = (screen: Screen, index: number) => {
      const parents = screens.filter(p => p.links.includes(screen.name) && !isReturn(depth, p.name, screen.name) && out[p.name]);
      return parents.length ? parents.reduce((sum, p) => sum + out[p.name].y, 0) / parents.length : index * ROW;
    };
    const wanted = inColumn.map((screen, index) => ({ screen, y: wish(screen, index), index })).sort((a, b) => a.y - b.y || a.index - b.index);
    let last = -Infinity;
    for (const { screen, y } of wanted) {
      const at = Math.max(y, last + ROW);
      out[screen.name] = { x: column * COLUMN, y: at };
      last = at;
    }
  }
  return out;
}
