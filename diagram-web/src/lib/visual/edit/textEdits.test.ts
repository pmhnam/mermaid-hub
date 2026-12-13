import { describe, expect, it } from 'vitest';
import { applyEdits, diffRange } from './textEdits';

describe('textEdits', () => {
  it('applyEdits applies edits given in any order against the original offsets', () => {
    const edits = [
      { start: 6, end: 11, text: 'there' },
      { start: 0, end: 5, text: 'Hi' },
      { start: 11, end: 11, text: '!' }
    ];
    expect(applyEdits('Hello world', edits)).toBe('Hi there!');
  });

  it('applyEdits rejects overlapping edits', () => {
    expect(() =>
      applyEdits('abcdef', [
        { start: 0, end: 3, text: '' },
        { start: 2, end: 4, text: '' }
      ])
    ).toThrow(/Overlapping/);
  });

  it('diffRange finds the smallest replacement', () => {
    const before = 'Table a {\n  id int\n}\n';
    const after = 'Table a {\n  id bigint\n}\n';
    const range = diffRange(before, after);
    expect(range).toStrictEqual({ start: 15, end: 15, text: 'big' });
    expect(applyEdits(before, [range])).toBe(after);
    expect(diffRange('same', 'same')).toStrictEqual({ start: 4, end: 4, text: '' });
  });
});
