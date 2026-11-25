/** What the layout reads of a screen: its route name, its title, the screens it opens, and how tall its card is. */
export interface MapScreen {
  name: string;
  title: string;
  links: string[];
  /** The card's height: taller when it shows rows of data pins (cardHeight). CARD_H when left out. */
  height?: number;
}

/** A storage node, laid out in a row below the screens, under the screens it is wired to. */
export interface MapStorage {
  name: string;
  height?: number;
  /** The screens and storage it has data wires to or from. */
  wiredTo: string[];
}
type Screen = MapScreen;
import { depths, isReturn, startFirst } from './flow';

// The Build tab's screen map, laid out as a tree that reads left to right.
//
// The tree grows from where the flow starts: the screens that lead somewhere but that nothing
// leads to (flow.ts). Each screen hangs off the first screen that opens it (in the order a person would reach
// them from the start), one column to its right, so every such link is as short as the gap
// between columns. A screen sits level with the middle of the screens it opens, and sibling
// branches pack as close as they can with a fixed gap between them (a Reingold-Tilford tidy
// tree, packed by column). Screens nothing opens start trees of their own below.
//
// The links that are not part of the tree are routed around the cards:
// - a return link (Back, Home: flow.ts) leaves from a pin low on the left of its screen and
//   arrives at a pin low on the right of the screen it returns to, so it never lies on top
//   of the forward link it mirrors;
// - any other forward link leaves from the right and arrives on the left, like a tree link.
// Each runs down the empty gaps between columns, on a lane of its own, and crosses columns
// in a free row between cards.
//
// Cards are drawn like Blueprint nodes (vault/Decisions/0036): the flow pins, for links, sit
// in the header; below the title, each data item a node needs is a pin row on the left and
// each it provides is one on the right. So a card is as tall as its rows, and every height
// and pin position here comes from cardHeight and pinY. Data wires are curves drawn between
// the pins themselves (BuildView's DataEdge), not routed here. Storage nodes sit in a row
// below the tree, each under the screens it is wired to.

export const CARD_W = 220;
/** A card with no pin rows: its header, its title and file, and its footer line. */
export const CARD_H = 104;
/** The header, where the flow pins sit, and the title and file below it. */
const HEADER = 26;
const ROWS_TOP = 82;
/** Each row of data pins, and the space under the last one. */
export const ROW_H = 22;
const ROWS_PAD = 6;
/** The footer line, with the return pins in it. */
const FOOT = CARD_H - ROWS_TOP;
/** Forward links leave and arrive on the header's pins. */
export const FLOW_Y = HEADER / 2;
/** Return links use pins of their own in the footer: this far up from the card's bottom. */
const RETURN_INSET = FOOT;
/** Where the return pins sit on a card with no rows. */
export const RETURN_Y = CARD_H - RETURN_INSET;

/** How tall a card is with this many rows of data pins showing. */
export function cardHeight(rows: number): number {
  return rows > 0 ? ROWS_TOP + rows * ROW_H + ROWS_PAD + FOOT : CARD_H;
}

/** How far down a card its data pin row sits (counting from 0). */
export function pinY(row: number): number {
  return ROWS_TOP + row * ROW_H + ROW_H / 2;
}

/** How far down a card of this height its return pins sit. */
export function returnY(height: number): number {
  return height - RETURN_INSET;
}
/** The space between columns, and between cards stacked in a column. */
export const GAP_X = 96;
export const GAP_Y = 28;
/** Where the tree links fan out, from the parent's right edge; other lanes sit right of it. */
const TRUNK = 26;
const LANE = 12;
/** How far a link crossing a column keeps from the cards in it, and from other crossings. */
const CLEAR = 14;

type Point = { x: number; y: number };

export interface MapLayout {
  positions: Record<string, Point>;
  /** Each link's route, from where it starts to where it arrives, keyed `from->to`. */
  routes: Record<string, Point[]>;
  /** The links that go back toward the start. */
  returns: Set<string>;
}

export const linkId = (from: string, to: string) => `${from}->${to}`;

const columnX = (column: number) => column * (CARD_W + GAP_X);

export async function layoutMap(given: Screen[], storage: MapStorage[] = []): Promise<MapLayout> {
  // The tree grows from the screens the flow starts at, such as Log in (flow.ts).
  const screens = startFirst(given);
  const names = new Set(screens.map(s => s.name));
  const heights = new Map<string, number>([...screens, ...storage].map(node => [node.name, node.height ?? CARD_H]));
  const h = (name: string) => heights.get(name) ?? CARD_H;
  const linksOf = (name: string) => (screens.find(s => s.name === name)?.links ?? []).filter(to => names.has(to) && to !== name);

  // The tree: every screen's parent is the first screen to reach it, breadth first.
  const parent = new Map<string, string>();
  const column = new Map<string, number>();
  const children = new Map<string, string[]>();
  const roots: string[] = [];
  for (const start of screens.map(s => s.name)) {
    if (column.has(start)) continue;
    roots.push(start);
    column.set(start, 0);
    const queue = [start];
    while (queue.length) {
      const name = queue.shift()!;
      for (const to of linksOf(name)) {
        if (column.has(to)) continue;
        column.set(to, column.get(name)! + 1);
        parent.set(to, name);
        children.set(name, [...(children.get(name) ?? []), to]);
        queue.push(to);
      }
    }
  }

  const positions = placeTree(roots, children, column, h);

  // The links: tree links fan out from the parent; the rest are routed around the cards.
  const depth = depths(screens);
  const returns = new Set<string>();
  const routes: MapLayout['routes'] = {};
  const lanes = new Map<number, number>();
  const crossings: { y: number; from: number; to: number }[] = [];
  const lane = (gap: number) => {
    const n = (lanes.get(gap) ?? 0) + 1;
    lanes.set(gap, n);
    return columnX(gap) + CARD_W + Math.min(TRUNK + n * LANE, GAP_X - 8);
  };

  for (const screen of screens) {
    for (const to of linksOf(screen.name)) {
      const id = linkId(screen.name, to);
      const a = positions[screen.name];
      const b = positions[to];
      if (parent.get(to) === screen.name) {
        const trunk = a.x + CARD_W + TRUNK;
        routes[id] = tidy([
          { x: a.x + CARD_W, y: a.y + FLOW_Y },
          { x: trunk, y: a.y + FLOW_Y },
          { x: trunk, y: b.y + FLOW_Y },
          { x: b.x, y: b.y + FLOW_Y },
        ]);
        continue;
      }
      const back = isReturn(depth, screen.name, to);
      if (back) returns.add(id);
      const ca = column.get(screen.name)!;
      const cb = column.get(to)!;
      // Which gap each end runs down: a return leaves left and arrives right; a forward
      // link leaves right and arrives left.
      const start = back ? { x: a.x, y: a.y + returnY(h(screen.name)) } : { x: a.x + CARD_W, y: a.y + FLOW_Y };
      const end = back ? { x: b.x + CARD_W, y: b.y + returnY(h(to)) } : { x: b.x, y: b.y + FLOW_Y };
      const gapA = back ? ca - 1 : ca;
      const gapB = back ? cb : cb - 1;
      if (gapA === gapB) {
        const x = lane(gapA);
        routes[id] = tidy([start, { x, y: start.y }, { x, y: end.y }, end]);
        continue;
      }
      const xa = lane(gapA);
      const xb = lane(gapB);
      const y = freeRow(positions, h, crossings, Math.min(xa, xb), Math.max(xa, xb), start.y);
      crossings.push({ y, from: Math.min(xa, xb), to: Math.max(xa, xb) });
      routes[id] = tidy([start, { x: xa, y: start.y }, { x: xa, y }, { x: xb, y }, { x: xb, y: end.y }, end]);
    }
  }
  placeStorage(storage, positions, h);
  return { positions, routes, returns };
}

/**
 * Storage goes in a row below everything else. Each node wants to sit under the middle of
 * the screens it is wired to; in that order, each moves right just enough to clear the one
 * before it.
 */
function placeStorage(storage: MapStorage[], positions: Record<string, Point>, h: (name: string) => number) {
  if (!storage.length) return;
  const placed = Object.entries(positions);
  const below = placed.length ? Math.max(...placed.map(([name, p]) => p.y + h(name))) + GAP_Y * 2 : 0;
  const wanted = storage.map((node, index) => {
    const xs = node.wiredTo.map(name => positions[name]?.x).filter((x): x is number => x !== undefined);
    return { node, index, x: xs.length ? xs.reduce((sum, x) => sum + x, 0) / xs.length : 0 };
  });
  wanted.sort((a, b) => a.x - b.x || a.index - b.index);
  let next = -Infinity;
  for (const { node, x } of wanted) {
    const at = Math.max(x, next);
    positions[node.name] = { x: at, y: below };
    next = at + CARD_W + GAP_Y;
  }
}

/** Each column's top and bottom, for a subtree laid out with its root at 0. */
type Contour = Map<number, [number, number]>;

/**
 * A tidy tree: a screen is level with the middle of the screens it opens, and each branch
 * packs against the ones above it, column by column, with GAP_Y between their cards.
 */
function placeTree(roots: string[], children: Map<string, string[]>, column: Map<string, number>, h: (name: string) => number): Record<string, Point> {
  const offsets = new Map<string, number>();

  // Lays out a subtree with its root at 0, and returns its outline by column.
  const layout = (name: string): { names: string[]; contour: Contour } => {
    const kids = children.get(name) ?? [];
    if (!kids.length) {
      offsets.set(name, 0);
      return { names: [name], contour: new Map([[0, [0, h(name)]]]) };
    }
    const packed = pack(kids.map(layout), GAP_Y);
    // Level with the middle of the screens it opens: centre to centre, as cards differ in height.
    const firstMid = packed.at[0] + h(kids[0]) / 2;
    const lastMid = packed.at[packed.at.length - 1] + h(kids[kids.length - 1]) / 2;
    const middle = (firstMid + lastMid) / 2 - h(name) / 2;
    for (const n of packed.names) offsets.set(n, offsets.get(n)! - middle);
    offsets.set(name, 0);
    const contour: Contour = new Map([[0, [0, h(name)]]]);
    for (const [d, [top, bottom]] of packed.contour) contour.set(d + 1, [top - middle, bottom - middle]);
    return { names: [name, ...packed.names], contour };
  };

  // Stacks subtrees top to bottom, each as close to the ones above as the gap allows.
  // Moves their screens' offsets, and says where each subtree's root ended up.
  // Separate trees (`whole`) go wholly below one another, so none reads as part of another.
  const pack = (trees: { names: string[]; contour: Contour }[], gap: number, whole = false) => {
    const contour: Contour = new Map();
    const names: string[] = [];
    const at: number[] = [];
    for (const tree of trees) {
      let shift = at.length ? -Infinity : 0;
      if (whole && at.length) {
        const bottom = Math.max(...[...contour.values()].map(([, b]) => b));
        const top = Math.min(...[...tree.contour.values()].map(([t]) => t));
        shift = bottom + gap - top;
      }
      for (const [d, [top]] of whole ? [] : tree.contour) {
        const above = contour.get(d);
        if (above) shift = Math.max(shift, above[1] + gap - top);
      }
      if (shift === -Infinity) shift = at.length ? at[at.length - 1] : 0;
      for (const n of tree.names) offsets.set(n, offsets.get(n)! + shift);
      for (const [d, [top, bottom]] of tree.contour) {
        const above = contour.get(d);
        contour.set(d, above ? [Math.min(above[0], top + shift), Math.max(above[1], bottom + shift)] : [top + shift, bottom + shift]);
      }
      names.push(...tree.names);
      at.push(shift);
    }
    return { names, at, contour };
  };

  pack(roots.map(layout), GAP_Y * 2, true);
  const top = Math.min(0, ...offsets.values());
  const positions: Record<string, Point> = {};
  for (const [name, y] of offsets) positions[name] = { x: columnX(column.get(name)!), y: y - top };
  return positions;
}

/** The row nearest `wanted` where a link can cross from x1 to x2 without touching a card. */
function freeRow(
  positions: Record<string, Point>,
  h: (name: string) => number,
  crossings: { y: number; from: number; to: number }[],
  x1: number,
  x2: number,
  wanted: number,
): number {
  const blocked: [number, number][] = [];
  for (const [name, p] of Object.entries(positions)) {
    if (p.x < x2 && p.x + CARD_W > x1) blocked.push([p.y - CLEAR, p.y + h(name) + CLEAR]);
  }
  for (const c of crossings) if (c.from < x2 && c.to > x1) blocked.push([c.y - CLEAR / 2, c.y + CLEAR / 2]);
  const free = (y: number) => blocked.every(([lo, hi]) => y <= lo || y >= hi);
  if (free(wanted)) return wanted;
  // The nearest edge of a blocked band, just outside it, that is free of all the others.
  const candidates = blocked.flatMap(([lo, hi]) => [lo, hi]).filter(free);
  return candidates.reduce((best, y) => (Math.abs(y - wanted) < Math.abs(best - wanted) ? y : best), candidates[0] ?? wanted);
}

/** Drops repeated points and points in the middle of a straight run. */
function tidy(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    const before = out[out.length - 2];
    if (before && last && ((before.x === last.x && last.x === p.x) || (before.y === last.y && last.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
}

/** A route as an SVG path, with its corners rounded so turns read as one line. */
export function roundedPath(points: Point[], radius = 10): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const r = Math.min(radius, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const into = towards(b, a, r);
    const out = towards(b, c, r);
    d += ` L ${into.x},${into.y} Q ${b.x},${b.y} ${out.x},${out.y}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x},${last.y}`;
}

function towards(from: Point, to: Point, distance: number) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) / length) * distance, y: from.y + ((to.y - from.y) / length) * distance };
}
