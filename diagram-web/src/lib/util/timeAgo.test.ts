import { describe, expect, it } from 'vitest';
import { timeAgo } from './timeAgo';

describe('timeAgo', () => {
  const now = Date.parse('2026-01-15T12:00:00Z');
  it.each([
    ['2026-01-15T11:59:40Z', 'just now'],
    ['2026-01-15T11:57:00Z', '3 minutes ago'],
    ['2026-01-15T10:00:00Z', '2 hours ago'],
    ['2026-01-14T10:00:00Z', 'yesterday'],
    ['2025-11-10T10:00:00Z', '2 months ago'],
    ['2026-01-15T12:00:05Z', 'just now'],
    ['nonsense', '']
  ])('%s is %s', (date, expected) => {
    expect(timeAgo(date, now)).toBe(expected);
  });
});
