import { describe, expect, it } from 'vitest';
import { placeAround } from '../../src/workstation/ActionPicker';

// A phone screen 390 by 800, and a picker 240 by 120.
const place = (left: number, top: number, width: number, height: number) =>
  placeAround({ left, top, width, height }, 240, 120, 390, 800);

const overlaps = (a: { left: number; top: number }, b: { left: number; top: number; width: number; height: number }) =>
  a.left < b.left + b.width && a.left + 240 > b.left && a.top < b.top + b.height && a.top + 120 > b.top;

describe('placeAround', () => {
  it('opens above the element when there is room', () => {
    const element = { left: 300, top: 400, width: 60, height: 24 };
    const spot = place(element.left, element.top, element.width, element.height);
    expect(spot.top + 120).toBeLessThanOrEqual(element.top);
    expect(overlaps(spot, element)).toBe(false);
  });

  it('opens beside the element when there is no room above', () => {
    const element = { left: 16, top: 40, width: 80, height: 30 };
    const spot = place(element.left, element.top, element.width, element.height);
    expect(spot.left).toBeGreaterThanOrEqual(element.left + element.width);
    expect(overlaps(spot, element)).toBe(false);
  });

  it('opens below a full-width element at the top', () => {
    const element = { left: 0, top: 20, width: 390, height: 50 };
    const spot = place(element.left, element.top, element.width, element.height);
    expect(spot.top).toBeGreaterThanOrEqual(element.top + element.height);
    expect(overlaps(spot, element)).toBe(false);
  });

  it('stays inside the screen', () => {
    const spot = place(370, 600, 20, 20);
    expect(spot.left).toBeGreaterThanOrEqual(8);
    expect(spot.left + 240).toBeLessThanOrEqual(390 - 8);
  });
});
