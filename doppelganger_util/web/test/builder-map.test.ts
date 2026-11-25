import { describe, expect, it } from 'vitest';
import type { MapScreen as Screen } from '../src/builder/mapLayout';
import { CARD_H, CARD_W, cardHeight, FLOW_Y, GAP_X, GAP_Y, layoutMap, pinY, RETURN_Y, returnY, ROW_H, type MapLayout } from '../src/builder/mapLayout';

const screen = (name: string, links: string[] = [], height?: number): Screen => ({ name, title: name, links, ...(height ? { height } : {}) });

// Counter as it is now: Home opens three screens, Friends opens Friend stats, and Done and
// Friend stats both go back to Home.
const counter = [
  screen('Home', ['Done', 'Friends', 'Profile']),
  screen('Done', ['Home']),
  screen('Friends', ['FriendStats']),
  screen('Profile'),
  screen('FriendStats', ['Home']),
];

// A bigger app: branches of different sizes, a link across branches, a link between
// siblings, returns from deep in the tree, and a screen nothing opens yet.
const shop = [
  screen('Home', ['List', 'Friends', 'Settings']),
  screen('List', ['Item', 'Add']),
  screen('Item', ['Home']),
  screen('Add', ['List']),
  screen('Friends', ['Invite', 'FriendStats']),
  screen('Invite'),
  screen('FriendStats', ['Home', 'Settings']),
  screen('Settings', ['Home', 'Friends', 'Invite']),
  screen('Loose'),
];

const mid = (p: { y: number }, height = CARD_H) => p.y + height / 2;

function expectNoCrossing({ positions, routes }: MapLayout, heights: Record<string, number> = {}) {
  for (const [id, points] of Object.entries(routes)) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      for (const [name, p] of Object.entries(positions)) {
        const height = heights[name] ?? CARD_H;
        const inside = (x: number, y: number) => x > p.x + 1 && x < p.x + CARD_W - 1 && y > p.y + 1 && y < p.y + height - 1;
        const steps = 20;
        for (let t = 0; t <= steps; t++) {
          const x = a.x + ((b.x - a.x) * t) / steps;
          const y = a.y + ((b.y - a.y) * t) / steps;
          expect(inside(x, y), `${id} crosses ${name}`).toBe(false);
        }
      }
    }
  }
}

describe('the Build map layout', () => {
  it('is a tree: a screen sits level with the middle of the screens it opens', async () => {
    const { positions: p } = await layoutMap(shop);
    expect(mid(p.Home)).toBe((mid(p.List) + mid(p.Settings)) / 2);
    expect(mid(p.List)).toBe((mid(p.Item) + mid(p.Add)) / 2);
    expect(mid(p.Friends)).toBe((mid(p.Invite) + mid(p.FriendStats)) / 2);
  });

  it('keeps each screen one gap from the screen that first opens it', async () => {
    const { positions: p } = await layoutMap(shop);
    for (const [from, to] of [['Home', 'List'], ['Home', 'Settings'], ['List', 'Item'], ['Friends', 'FriendStats']]) {
      expect(p[to].x - p[from].x, `${from}->${to}`).toBe(CARD_W + GAP_X);
    }
  });

  it('packs the screens in a column close, but never touching', async () => {
    const { positions } = await layoutMap(shop);
    const byColumn = new Map<number, number[]>();
    for (const p of Object.values(positions)) byColumn.set(p.x, [...(byColumn.get(p.x) ?? []), p.y]);
    const gaps = [...byColumn.values()].flatMap(ys => ys.sort((a, b) => a - b).slice(1).map((y, i) => y - ys[i] - CARD_H));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(GAP_Y);
    // Siblings with no branches between them sit exactly one gap apart.
    expect(positions.Add.y - positions.Item.y - CARD_H).toBe(GAP_Y);
  });

  it('puts a screen nothing opens below the tree, in the first column', async () => {
    const { positions: p } = await layoutMap(shop);
    expect(p.Loose.x).toBe(p.Home.x);
    expect(p.Loose.y).toBeGreaterThan(Math.max(...Object.entries(p).filter(([n]) => n !== 'Loose').map(([, q]) => q.y)));
  });

  it('routes no link through a card, in a bigger app too', async () => {
    expectNoCrossing(await layoutMap(shop));
  });


  it('reads left to right: every screen after the ones that open it', async () => {
    const { positions } = await layoutMap(counter);
    expect(positions.Done.x).toBeGreaterThan(positions.Home.x);
    expect(positions.Friends.x).toBeGreaterThan(positions.Home.x);
    expect(positions.FriendStats.x).toBeGreaterThan(positions.Friends.x);
  });

  it('routes no link through a card', async () => {
    expectNoCrossing(await layoutMap(counter));
  });

  it('draws a forward link from the right pin to the left pin', async () => {
    const { positions, routes, returns } = await layoutMap(counter);
    expect(returns.has('Home->Done')).toBe(false);
    const route = routes['Home->Done'];
    expect(route[0]).toEqual({ x: positions.Home.x + CARD_W, y: positions.Home.y + FLOW_Y });
    expect(route.at(-1)).toEqual({ x: positions.Done.x, y: positions.Done.y + FLOW_Y });
  });

  it('draws a return link from the left of its screen to the right of the one it returns to, on pins of its own', async () => {
    const { positions, routes, returns } = await layoutMap(counter);
    expect([...returns].sort()).toEqual(['Done->Home', 'FriendStats->Home']);
    const route = routes['Done->Home'];
    expect(route[0]).toEqual({ x: positions.Done.x, y: positions.Done.y + RETURN_Y });
    expect(route.at(-1)).toEqual({ x: positions.Home.x + CARD_W, y: positions.Home.y + RETURN_Y });
  });
});

// Cards drawn like Blueprint nodes: rows of data pins make some cards taller than others.
describe('the Build map with data pins', () => {
  const tall = { Home: cardHeight(2), List: cardHeight(4), Item: cardHeight(1), Friends: cardHeight(3) };
  const sized = shop.map((each) => ({ ...each, height: tall[each.name as keyof typeof tall] }));

  it('sizes a card by its rows, and puts each pin row and the flow pins where the card draws them', () => {
    expect(cardHeight(0)).toBe(CARD_H);
    expect(cardHeight(3) - cardHeight(2)).toBe(ROW_H);
    expect(pinY(1) - pinY(0)).toBe(ROW_H);
    expect(pinY(0)).toBeGreaterThan(FLOW_Y);
    expect(returnY(CARD_H)).toBe(RETURN_Y);
    expect(returnY(cardHeight(4))).toBeGreaterThan(pinY(3));
  });

  it('still centres a screen on the screens it opens, middle to middle', async () => {
    const { positions: p } = await layoutMap(sized);
    const height = (name: string) => tall[name as keyof typeof tall] ?? CARD_H;
    const m = (name: string) => mid(p[name], height(name));
    expect(m('Home')).toBeCloseTo((m('List') + m('Settings')) / 2);
    expect(m('List')).toBeCloseTo((m('Item') + m('Add')) / 2);
  });

  it('never stacks cards on top of one another, at their real heights', async () => {
    const { positions } = await layoutMap(sized);
    const height = (name: string) => tall[name as keyof typeof tall] ?? CARD_H;
    const byColumn = new Map<number, [number, number][]>();
    for (const [name, p] of Object.entries(positions)) byColumn.set(p.x, [...(byColumn.get(p.x) ?? []), [p.y, p.y + height(name)]]);
    for (const spans of byColumn.values()) {
      spans.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i++) expect(spans[i][0] - spans[i - 1][1]).toBeGreaterThanOrEqual(GAP_Y);
    }
  });

  it('routes no link through a card at its real height, and keeps return pins in each footer', async () => {
    const layout = await layoutMap(sized);
    expectNoCrossing(layout, tall);
    const route = layout.routes['Item->Home'];
    expect(route[0].y).toBe(layout.positions.Item.y + returnY(tall.Item));
    expect(route.at(-1)!.y).toBe(layout.positions.Home.y + returnY(tall.Home));
  });

  it('puts storage in a row below the screens, under what it is wired to, never overlapping', async () => {
    const { positions: p } = await layoutMap(sized, [
      { name: 'DeviceStorage', wiredTo: ['Home', 'Friends'] },
      { name: 'Server', wiredTo: ['Item'] },
      { name: 'AppState', wiredTo: ['Home'] },
    ]);
    const bottom = Math.max(...shop.map((each) => p[each.name].y + (tall[each.name as keyof typeof tall] ?? CARD_H)));
    for (const name of ['DeviceStorage', 'Server', 'AppState']) expect(p[name].y).toBeGreaterThan(bottom);
    const row = ['DeviceStorage', 'Server', 'AppState'].map((name) => p[name].x).sort((a, b) => a - b);
    for (let i = 1; i < row.length; i++) expect(row[i] - row[i - 1]).toBeGreaterThanOrEqual(CARD_W + GAP_Y);
    expect(p.Server.x).toBeGreaterThan(p.AppState.x);
  });
});

describe('where the tree starts', () => {
  // The to-do app as its navigator lists it: My todos first, though the flow starts at Log in.
  const todo = [screen('Todos', ['Stats']), screen('Stats'), screen('Login', ['Todos'])];

  it('grows from the screen nothing leads to, not the first one listed', async () => {
    const { positions: p, returns } = await layoutMap(todo);
    expect(p.Login.x).toBe(0);
    expect(p.Todos.x).toBe(CARD_W + GAP_X);
    expect(p.Stats.x).toBe(2 * (CARD_W + GAP_X));
    expect(mid(p.Login)).toBe(mid(p.Todos));
    expect([...returns]).toEqual([]);
  });

  it('starts at the first screen when Back links lead to every screen, and a lone screen is not a start', async () => {
    const { positions: p } = await layoutMap(shop);
    expect(p.Home.x).toBe(0);
    expect(p.List.x).toBe(CARD_W + GAP_X);
  });
});
