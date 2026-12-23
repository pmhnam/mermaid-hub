import { describe, expect, it } from 'vitest';
import { changedPart } from './changedPart';

const apply = (before: string, after: string): string => {
  const { end, start, text } = changedPart(before, after);
  return before.slice(0, start) + text + before.slice(end);
};

describe('changedPart', () => {
  it('replaces only what is different', () => {
    expect(changedPart('one\ntwo\nthree', 'one\n2\nthree')).toStrictEqual({
      end: 7,
      kept: 10,
      start: 4,
      text: '2'
    });
    expect(changedPart('same', 'same')).toMatchObject({ end: 4, start: 4, text: '' });
  });

  it.each([
    ['', 'new'],
    ['old', ''],
    ['aaa', 'aa'],
    ['aa', 'aaa'],
    ['a\nb\n', 'a\nc\n'],
    ['a\nb', 'a\n\nb'],
    ['a\n\nb', 'a\nb']
  ])('turns %j into %j', (before, after) => {
    expect(apply(before, after)).toBe(after);
  });
});
