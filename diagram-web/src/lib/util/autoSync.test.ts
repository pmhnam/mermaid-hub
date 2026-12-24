import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordRenderTime, shouldRefreshView } from './autoSync';

describe('code that waits for the first drawing', () => {
  // A page has one first drawing, so each test needs a page of its own.
  const openPage = async () => {
    vi.resetModules();
    const page = await import('./autoSync');
    const loaded = vi.fn();
    void page.afterFirstRender().then(loaded);
    return { ...page, loaded };
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('is loaded once the drawing is painted', async () => {
    const { loaded, recordRenderTime } = await openPage();
    await vi.advanceTimersByTimeAsync(1000);
    expect(loaded).not.toHaveBeenCalled();
    recordRenderTime(1, vi.fn());
    await Promise.resolve();
    expect(loaded).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(50);
    expect(loaded).toHaveBeenCalled();
  });

  it('is loaded when there is an error to show instead', async () => {
    const { loaded, recordFirstRender } = await openPage();
    recordFirstRender();
    await vi.advanceTimersByTimeAsync(50);
    expect(loaded).toHaveBeenCalled();
  });

  it('is loaded after a while without any drawing', async () => {
    const { loaded } = await openPage();
    await vi.advanceTimersByTimeAsync(2999);
    expect(loaded).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(loaded).toHaveBeenCalled();
  });
});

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
