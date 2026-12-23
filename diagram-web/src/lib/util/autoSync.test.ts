import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordRenderTime, shouldRefreshView } from './autoSync';

describe('drawing again after a slow drawing', () => {
  const update = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    update.mockClear();
  });
  afterEach(() => {
    // Back to a state in which nothing waits.
    recordRenderTime(1, update);
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('draws at once while drawing is quick', () => {
    recordRenderTime(20, update);
    expect(shouldRefreshView()).toBe(true);
  });

  it('waits for a pause in typing, in proportion to how slow it was', () => {
    recordRenderTime(400, update);
    expect(shouldRefreshView()).toBe(false);
    vi.advanceTimersByTime(500);
    expect(shouldRefreshView()).toBe(false);
    vi.advanceTimersByTime(599);
    expect(update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(update).toHaveBeenCalledOnce();
    expect(shouldRefreshView()).toBe(true);
  });

  it('never waits longer than a second', () => {
    recordRenderTime(5000, update);
    shouldRefreshView();
    vi.advanceTimersByTime(1000);
    expect(update).toHaveBeenCalledOnce();
  });

  it('does not hold back a change made on the canvas', () => {
    recordRenderTime(400, update);
    expect(shouldRefreshView(true)).toBe(true);
  });
});
