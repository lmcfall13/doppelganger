import type { DataArea, DataItem } from '../projects';

// Gates and scopes drawn on Build's map (vault/Decisions/0038). A data item that marks an area
// holds the screens that need it. The area is the box round those cards, drawn behind them, but
// only where that box tells the truth: it must not take in a card outside the area, and two areas
// must nest or keep apart. Anything that can't be drawn that way, and anything past the first two
// areas, shows as a chip on each of its cards instead.

export interface AreaScreen {
  name: string;
  status: string;
  needs: string[];
}

export type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type DrawnArea = Box & {
  item: string;
  area: DataArea;
  condition: string;
  /** How many drawn areas sit inside this one, which widens it so their edges don't touch. */
  level: number;
}

export type AreaChip = {
  item: string;
  area: DataArea;
  condition: string;
}

/** The most areas drawn at once; the rest are chips. */
export const MAX_AREAS = 2;
/**
 * Space round the cards. The top holds the label, inside the area and clear of the cards; the
 * sides stay inside the gap between columns (96). A tall top can reach a card stacked above
 * (28 away): then the area isn't drawn, and its screens carry chips.
 */
const SIDE = 24;
const TOP = 42;
const BOTTOM = 14;
/** What each area inside another adds to the outer one's margin, so the outer label clears the inner area. */
const NEST_SIDE = 14;
const NEST_TOP = 42;
const NEST_BOTTOM = 10;

export function planAreas(
  items: DataItem[],
  screens: AreaScreen[],
  positions: Record<string, { x: number; y: number }>,
  card: { w: number; h: number },
): { areas: DrawnArea[]; chips: Record<string, AreaChip[]> } {
  const placed = screens.filter(s => s.status !== 'gone' && positions[s.name]);
  const cardBox = (name: string): Box => ({ ...positions[name], w: card.w, h: card.h });
  const candidates = items
    .filter((item): item is DataItem & { area: DataArea } => !!item.area)
    .map(item => ({ item, members: new Set(placed.filter(s => s.needs.includes(item.name)).map(s => s.name)) }))
    .filter(c => c.members.size > 0)
    // Outermost first: more screens, then the order the items were made in.
    .sort((a, b) => b.members.size - a.members.size);

  const chosen: typeof candidates = [];
  const left: typeof candidates = [];
  for (const candidate of candidates) {
    const ok =
      chosen.length < MAX_AREAS &&
      chosen.every(other => isSubset(candidate.members, other.members) || disjoint(candidate.members, other.members));
    (ok ? chosen : left).push(candidate);
  }

  // Each area's margin grows with the areas drawn inside it, so nested edges stay apart.
  const levelOf = (c: (typeof chosen)[number]): number =>
    Math.max(0, ...chosen.filter(o => o !== c && o.members.size < c.members.size && isSubset(o.members, c.members)).map(o => levelOf(o) + 1));
  const drawn: DrawnArea[] = [];
  for (const c of chosen) {
    const level = levelOf(c);
    const box = grow(bounds([...c.members].map(cardBox)), SIDE + NEST_SIDE * level, TOP + NEST_TOP * level, BOTTOM + NEST_BOTTOM * level);
    const lies = placed.some(s => !c.members.has(s.name) && overlaps(box, cardBox(s.name)));
    const clashes = drawn.some(d => {
      const other = chosen.find(o => o.item.name === d.item)!;
      return disjoint(c.members, other.members) && overlaps(box, d);
    });
    if (lies || clashes) left.push(c);
    else drawn.push({ ...box, item: c.item.name, area: c.item.area, condition: c.item.condition, level });
  }

  const chips: Record<string, AreaChip[]> = {};
  for (const { item, members } of left) {
    for (const name of members) (chips[name] ??= []).push({ item: item.name, area: item.area, condition: item.condition });
  }
  // Outer areas first, so an inner one is drawn on top of the one that holds it.
  drawn.sort((a, b) => b.level - a.level);
  return { areas: drawn, chips };
}

function isSubset(a: Set<string>, b: Set<string>): boolean {
  return [...a].every(name => b.has(name));
}

function disjoint(a: Set<string>, b: Set<string>): boolean {
  return [...a].every(name => !b.has(name));
}

function bounds(boxes: Box[]): Box {
  const x = Math.min(...boxes.map(b => b.x));
  const y = Math.min(...boxes.map(b => b.y));
  return { x, y, w: Math.max(...boxes.map(b => b.x + b.w)) - x, h: Math.max(...boxes.map(b => b.y + b.h)) - y };
}

function grow(box: Box, side: number, top: number, bottom: number): Box {
  return { x: box.x - side, y: box.y - top, w: box.w + side * 2, h: box.h + top + bottom };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
