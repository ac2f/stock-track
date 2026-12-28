import { limitOf } from './limit-of';

describe('limitOf', () => {
  it.each([
    [undefined, 50],
    ['', 50],
    ['NaN', 50],
    ['-3', 50],
    ['0', 50],
    [{ a: '1' }, 50],
    ['20', 20],
    ['20.9', 20],
    ['1e9', 300],
  ])('%p → %p', (raw, expected) => expect(limitOf(raw, 50, 300)).toBe(expected));
});
