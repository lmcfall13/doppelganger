import { describe, expect, it } from 'vitest';
import type { Screen } from '../src/apps';
import { CARD_H, CARD_W, GAP_X, GAP_Y, layoutMap, PIN_Y, RETURN_Y, type MapLayout } from '../src/builder/mapLayout';

const screen = (name: string, links: string[] = []): Screen => ({ name, title: name, file: `src/screens/${name}Screen.tsx`, links });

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

const mid = (p: { y: number }) => p.y + CARD_H / 2;

function expectNoCrossing({ positions, routes }: MapLayout) {
  for (const [id, points] of Object.entries(routes)) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      for (const [name, p] of Object.entries(positions)) {
        const inside = (x: number, y: number) => x > p.x + 1 && x < p.x + CARD_W - 1 && y > p.y + 1 && y < p.y + CARD_H - 1;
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
    expect(route[0]).toEqual({ x: positions.Home.x + CARD_W, y: positions.Home.y + PIN_Y });
    expect(route.at(-1)).toEqual({ x: positions.Done.x, y: positions.Done.y + PIN_Y });
  });

  it('draws a return link from the left of its screen to the right of the one it returns to, on pins of its own', async () => {
    const { positions, routes, returns } = await layoutMap(counter);
    expect([...returns].sort()).toEqual(['Done->Home', 'FriendStats->Home']);
    const route = routes['Done->Home'];
    expect(route[0]).toEqual({ x: positions.Done.x, y: positions.Done.y + RETURN_Y });
    expect(route.at(-1)).toEqual({ x: positions.Home.x + CARD_W, y: positions.Home.y + RETURN_Y });
  });
});
