import { describe, expect, it } from 'vitest';
import { planAreas, type AreaScreen } from '../src/builder/areas';
import type { DataItem } from '../src/projects';

// Gates and scopes as areas on Build's map (vault/Decisions/0038).

const card = { w: 220, h: 104 };
const item = (name: string, area: DataItem['area'], condition = 'holds'): DataItem => ({ name, kind: 'app', description: '', area, condition });
const screen = (name: string, needs: string[] = []): AreaScreen => ({ name, status: 'built', needs });

// Log in on the left; Home, then Todos and Stats stacked to its right; Sign up stacked under Home.
const positions = {
  Login: { x: 0, y: 66 },
  Home: { x: 316, y: 0 },
  SignUp: { x: 316, y: 132 },
  Todos: { x: 632, y: 0 },
  Stats: { x: 632, y: 132 },
};

describe('planAreas', () => {
  it('draws a gate round the screens that need its item, leaving out the screen that provides it', () => {
    const screens = [screen('Login'), screen('Home', ['Session']), screen('Todos', ['Session'])];
    const { areas, chips } = planAreas([item('Session', 'gate', 'signed in')], screens, positions, card);
    expect(areas).toEqual([{ item: 'Session', area: 'gate', condition: 'signed in', level: 0, x: 316 - 24, y: -42, w: 536 + 48, h: 104 + 42 + 14 }]);
    expect(chips).toEqual({});
  });

  it("shows chips instead of an area whose box would take in a screen outside it", () => {
    // Home and Stats need it, but the box round them would hold Sign up and Todos.
    const screens = [screen('Login'), screen('Home', ['Session']), screen('SignUp'), screen('Todos'), screen('Stats', ['Session'])];
    const { areas, chips } = planAreas([item('Session', 'gate', 'signed in')], screens, positions, card);
    expect(areas).toEqual([]);
    expect(chips).toEqual({
      Home: [{ item: 'Session', area: 'gate', condition: 'signed in' }],
      Stats: [{ item: 'Session', area: 'gate', condition: 'signed in' }],
    });
  });

  it('nests a smaller area inside a larger one, widening the outer one', () => {
    const screens = [screen('Login'), screen('Home', ['Session']), screen('Todos', ['Session', 'Plan'])];
    const { areas } = planAreas([item('Session', 'gate', 'signed in'), item('Plan', 'gate', 'has Premium')], screens, positions, card);
    expect(areas.map(a => [a.item, a.level])).toEqual([
      ['Session', 1],
      ['Plan', 0],
    ]);
    const [outer, inner] = areas;
    expect(outer.x < inner.x && outer.x + outer.w > inner.x + inner.w && outer.y + outer.h > inner.y + inner.h).toBe(true);
    // The outer label's room sits above the inner area.
    expect(inner.y - outer.y).toBe(42);
  });

  it('turns an area whose screens partly overlap a drawn one into chips', () => {
    const screens = [screen('Home', ['X']), screen('Todos', ['X', 'Y']), screen('Stats', ['Y'])];
    const { areas, chips } = planAreas([item('X', 'gate'), item('Y', 'scope')], screens, positions, card);
    expect(areas.map(a => a.item)).toEqual(['X']);
    expect(chips).toEqual({ Todos: [{ item: 'Y', area: 'scope', condition: 'holds' }], Stats: [{ item: 'Y', area: 'scope', condition: 'holds' }] });
  });

  it('draws at most two areas, and shows the rest as chips', () => {
    const screens = [screen('Home', ['A', 'B']), screen('Todos', ['B', 'C']), screen('Stats', ['D'])];
    const { areas, chips } = planAreas([item('A', 'gate'), item('B', 'scope'), item('C', 'gate'), item('D', 'scope')], screens, positions, card);
    // B holds two screens, so it comes first; A nests inside it; C and D are past the limit.
    expect(areas.map(a => a.item)).toEqual(['B', 'A']);
    expect(chips).toEqual({ Todos: [{ item: 'C', area: 'gate', condition: 'holds' }], Stats: [{ item: 'D', area: 'scope', condition: 'holds' }] });
  });

  it('ignores items with no area, screens gone from the code, and areas nothing needs', () => {
    const screens = [{ ...screen('Home', ['Session']), status: 'gone' }, screen('Todos', ['Profile'])];
    expect(planAreas([item('Session', 'gate'), item('Profile', null)], screens, positions, card)).toEqual({ areas: [], chips: {} });
  });
});
