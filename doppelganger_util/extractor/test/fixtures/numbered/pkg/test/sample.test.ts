// Only ever parsed, never run: vitest.config.ts leaves test/fixtures out.
import { describe, it, test } from 'vitest';

describe('a group', () => {
  it('T002 is numbered', () => {});
  test('T001 is numbered too', () => {});
  it('has no number', () => {});
  it('T02 has a number in the wrong form', () => {});
  it('T003 appears twice', () => {});
  it('T003 appears twice again', () => {});
  it(`T004 uses a plain template`, () => {});
  it(computedName(), () => {});
});

function computedName() {
  return 'T999 cannot be read from the source';
}
