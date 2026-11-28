import { describe, expect, it } from 'vitest';
import { parseOrNull } from '../src/json';

describe('reading what a stream sent', () => {
  it('parses JSON', () => {
    expect(parseOrNull<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(parseOrNull<number[]>('[]')).toEqual([]);
  });
  it.each(['', '   ', '\n', '{', 'not json', '{"a":'])('is null for %j, instead of throwing', (text) => {
    expect(parseOrNull(text)).toBeNull();
  });
});
