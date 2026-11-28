import { describe, expect, it } from 'vitest';
import type { MapScreen as Screen } from '../src/builder/mapLayout';
import { COLUMN, depths, isReturn, place, ROW } from '../src/builder/flow';

const screen = (name: string, links: string[] = []): Screen => ({ name, title: name, links });

// Home opens Done and Friends; Friends opens Profile; Done and Profile both go back Home.
// Back links lead to every screen, so the flow starts at the first one. Loose links nowhere.
// (Where the flow starts when a screen leads somewhere and nothing leads to it, such as Log in:
// builder-map.test.ts.)
const app = [screen('Home', ['Done', 'Friends']), screen('Done', ['Home']), screen('Friends', ['Profile']), screen('Profile', ['Home', 'Friends']), screen('Loose')];

describe('the screen map', () => {
  it('counts taps from the first screen, and leaves out what nothing reaches', () => {
    expect(Object.fromEntries(depths(app))).toEqual({ Home: 0, Done: 1, Friends: 1, Profile: 2 });
  });

  it('calls a link back toward the start a return, and the rest forward', () => {
    const depth = depths(app);
    expect(isReturn(depth, 'Home', 'Done')).toBe(false);
    expect(isReturn(depth, 'Friends', 'Profile')).toBe(false);
    expect(isReturn(depth, 'Done', 'Home')).toBe(true);
    expect(isReturn(depth, 'Profile', 'Friends')).toBe(true);
  });

  it('reads left to right by taps, puts a screen level with what opens it, and never stacks two', () => {
    const at = place(app);
    expect(at.Home).toEqual({ x: 0, y: 0 });
    expect([at.Done.x, at.Friends.x, at.Profile.x, at.Loose.x]).toEqual([COLUMN, COLUMN, 2 * COLUMN, 3 * COLUMN]);
    expect(at.Friends.y - at.Done.y).toBe(ROW);
    expect(at.Profile.y).toBe(at.Friends.y);
  });
});
