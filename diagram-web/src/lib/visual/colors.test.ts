import { describe, expect, it } from 'vitest';
import { BORDER_STYLES, borderPatch, currentBorder, fillPatch, readableOn, toHex } from './colors';

describe('canvas colors', () => {
  it('keeps text readable on a new fill without touching a text color the user picked', () => {
    expect(fillPatch('#000000', {})).toEqual({ color: '#ffffff', fill: '#000000' });
    expect(fillPatch('#ffd600', { color: '#ffffff' })).toEqual({
      color: '#000000',
      fill: '#ffd600'
    });
    expect(fillPatch('#000000', { color: '#d50000' })).toEqual({ fill: '#000000' });
    expect(fillPatch(null, { color: '#000', fill: '#fff' })).toEqual({ color: null, fill: null });
  });

  it('reads short and long hex colors only', () => {
    expect(toHex('#AbC')).toBe('#aabbcc');
    expect(toHex('red')).toBeUndefined();
    expect(readableOn('#2962ff')).toBe('#ffffff');
  });

  it('recognises every border it can write', () => {
    for (const option of BORDER_STYLES) {
      const style = Object.fromEntries(
        Object.entries(borderPatch(option)).filter(([, value]) => value !== null)
      ) as Record<string, string>;
      expect(currentBorder(style)).toBe(option.id);
    }
  });
});
