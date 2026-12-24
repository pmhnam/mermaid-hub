import type { State } from '$lib/types';
import mermaid from 'mermaid';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultState,
  inputState,
  isNewDrawingPending,
  loadState,
  replaceInputState,
  toggleDarkTheme,
  updateCode,
  updateCodeStore,
  updateConfig,
  updateViewport,
  validatedState,
  verifyState
} from './state.svelte';

// Runs `body` inside an effect and reports how often the effect (re-)runs.
const countEffectRuns = (body: () => void): { runs: () => number; stop: () => void } => {
  let runs = 0;
  const stop = $effect.root(() => {
    $effect(() => {
      runs++;
      body();
    });
  });
  flushSync();
  return { runs: () => runs, stop };
};

const readStoredState = (): State =>
  JSON.parse(window.localStorage.getItem('codeStore') ?? '{}') as State;

describe('update functions called from effects', () => {
  // Effects that call an update function must not subscribe to the input
  // state the function reads, or unrelated state changes re-fire the effect
  // (and self-reads loop, e.g. the dark-theme effect in +layout.svelte).
  const cases: [string, () => void][] = [
    ['updateCodeStore', () => updateCodeStore({})],
    ['updateCode', () => updateCode('graph TD\n inside-effect')],
    ['updateConfig', () => updateConfig('{"theme":"default"}')],
    ['updateViewport', () => updateViewport({ x: 3, y: 4 }, 2)],
    ['toggleDarkTheme', () => toggleDarkTheme(false)],
    ['replaceInputState', () => replaceInputState({ ...defaultState })],
    ['verifyState', () => verifyState()],
    ['loadState', () => loadState('')]
  ];

  it.each(cases)('%s does not make the calling effect track input state', (_name, call) => {
    const counter = countEffectRuns(call);
    try {
      expect(counter.runs()).toBe(1);
      updateCode('graph TD\n external-change');
      updateConfig('{"theme":"forest"}');
      updateCodeStore({ pan: { x: 1, y: 2 } });
      flushSync();
      expect(counter.runs()).toBe(1);
    } finally {
      counter.stop();
    }
  });
});

describe('update functions persist input state', () => {
  it('updateCode writes the new code to localStorage', () => {
    updateCode('graph TD\n persisted-by-test');
    expect(readStoredState().code).toBe('graph TD\n persisted-by-test');
  });

  it('updateCodeStore merges partial state and persists it', () => {
    updateCodeStore({ rough: true });
    expect(inputState.rough).toBe(true);
    expect(readStoredState().rough).toBe(true);
  });

  it('replaceInputState drops keys absent from the next state and persists', () => {
    updateCodeStore({ pan: { x: 1, y: 2 } });
    expect(inputState.pan).toEqual({ x: 1, y: 2 });
    replaceInputState({ ...defaultState });
    expect(inputState.pan).toBeUndefined();
    expect(readStoredState().pan).toBeUndefined();
    expect(readStoredState().code).toBe(defaultState.code);
  });

  it('verifyState forces panZoom back on', () => {
    updateCodeStore({ panZoom: false });
    verifyState();
    expect(inputState.panZoom).toBe(true);
    expect(readStoredState().panZoom).toBe(true);
  });
});

describe('isNewDrawingPending', () => {
  it('lasts until the latest change has been checked', async () => {
    updateCode('graph TD\n first-change');
    updateCode('graph TD\n last-change');
    expect(isNewDrawingPending()).toBe(true);
    expect(validatedState.current.code).not.toContain('last-change');

    await vi.waitFor(() => expect(isNewDrawingPending()).toBe(false));
    expect(validatedState.current.code).toContain('last-change');
  });

  it('ends for code with a mistake in it too', async () => {
    updateCode('graph TD\n A[never closed');
    expect(isNewDrawingPending()).toBe(true);
    await vi.waitFor(() => expect(isNewDrawingPending()).toBe(false));
    expect(validatedState.current.error).toBeDefined();
  });

  it('is not about the camera when the same diagram is opened again', async () => {
    const visualLayout = {
      engine: 'dagre',
      mode: 'manual',
      offsets: { a: { x: 1, y: 2 } }
    } as const;
    updateCodeStore({ code: 'graph TD\n a', visualLayout });
    await vi.waitFor(() => expect(validatedState.current.code).toBe('graph TD\n a'));

    updateCodeStore({
      code: 'graph TD\n a',
      pan: { x: 5, y: 5 },
      visualLayout: structuredClone(visualLayout),
      zoom: 2
    });
    expect(isNewDrawingPending()).toBe(false);
    updateCodeStore({ visualLayout: { ...visualLayout, offsets: { a: { x: 3, y: 2 } } } });
    expect(isNewDrawingPending()).toBe(true);
  });
});

describe('checking what was changed', () => {
  afterEach(() => vi.restoreAllMocks());

  it('starts once a change is painted, and checks quick typing only once', async () => {
    await vi.waitFor(() => expect(isNewDrawingPending()).toBe(false));
    vi.useFakeTimers({ now: 0 });
    try {
      const check = vi
        .spyOn(mermaid, 'parse')
        .mockResolvedValue({ config: {}, diagramType: 'flowchart-v2' });
      for (const typed of ['f', 'fi', 'fiv', 'five']) {
        updateCode(`graph TD\n ${typed}`);
        await vi.advanceTimersByTimeAsync(1);
      }
      expect(check).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(20);
      expect(check.mock.calls.map(([code]) => code)).toEqual(['graph TD\n five']);
      expect(validatedState.current.code).toBe('graph TD\n five');
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves out changes that were followed by another one in the meantime', async () => {
    await vi.waitFor(() => expect(isNewDrawingPending()).toBe(false));
    // A check only comes to an end when the drawing in front of it does.
    const waiting: (() => void)[] = [];
    const check = vi.spyOn(mermaid, 'parse').mockImplementation(
      () =>
        new Promise((resolve) => {
          waiting.push(() => resolve({ config: {}, diagramType: 'flowchart-v2' }));
        })
    );
    updateCode('graph TD\n one');
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    for (const typed of ['two', 'three', 'four']) updateCode(`graph TD\n ${typed}`);
    waiting[0]();
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    waiting[1]();

    await vi.waitFor(() => expect(validatedState.current.code).toBe('graph TD\n four'));
    expect(check.mock.calls.map(([code]) => code)).toEqual(['graph TD\n one', 'graph TD\n four']);
  });
});

describe('updateViewport', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    replaceInputState({ ...defaultState });
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('knows the position at once and stores it once the canvas rests', () => {
    updateViewport({ x: 1, y: 1 }, 1);
    vi.advanceTimersByTime(200);
    updateViewport({ x: 5, y: 6 }, 2);
    expect(inputState.pan).toEqual({ x: 5, y: 6 });
    vi.advanceTimersByTime(200);
    expect(readStoredState().pan).toBeUndefined();
    vi.advanceTimersByTime(50);
    expect(readStoredState()).toMatchObject({ pan: { x: 5, y: 6 }, zoom: 2 });
  });

  it('is stored along with any other change', () => {
    updateViewport({ x: 7, y: 8 }, 3);
    updateCode('graph TD\n with-position');
    expect(readStoredState()).toMatchObject({ pan: { x: 7, y: 8 }, zoom: 3 });
  });

  it('is stored when the page is closed right after moving', () => {
    updateViewport({ x: 9, y: 9 }, 1.5);
    window.dispatchEvent(new Event('pagehide'));
    expect(readStoredState()).toMatchObject({ pan: { x: 9, y: 9 }, zoom: 1.5 });
  });
});
