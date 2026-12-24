let shouldSync = true;
let updater: (() => void) | undefined;
let renderPromise: Promise<void> | undefined;
let resolveRenderPromise: (() => void) | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const slowRenderThreshold = 150;
const shortestDelay = 300;
const longestDelay = 1000;
let renderDelay = longestDelay;

/** Resolves once the page is painted, or a little later where it is not, as in a hidden tab. */
export const nextPaint = (longestWait = 100): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, longestWait);
    requestAnimationFrame(() => setTimeout(resolve));
  });

let settleFirstRender: () => void;
const firstRender = new Promise<void>((resolve) => {
  settleFirstRender = resolve;
});

/** The canvas shows something: a drawing, or what is wrong with the code. */
export const recordFirstRender = (): void => {
  // Only once it is painted. Code from the cache would otherwise run before that.
  void nextPaint().then(settleFirstRender);
};

/** For large code that the drawing can do without. It waits for the drawing, but not for ever. */
export const afterFirstRender = (longestWait = 3000): Promise<void> =>
  Promise.race([
    firstRender,
    new Promise<void>((resolve) => {
      setTimeout(resolve, longestWait);
    })
  ]);

const debouncedRender = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    shouldSync = true;
    updater?.();
  }, renderDelay);
};

/** After a slow drawing the next ones wait for a pause in typing, longer the slower it was. */
export const recordRenderTime = (renderTimeMs: number, updaterFunction: () => void): void => {
  resolveRenderPromise?.();
  recordFirstRender();
  updater = updaterFunction;
  const isSlow = renderTimeMs > slowRenderThreshold;
  renderDelay = Math.min(longestDelay, Math.max(shortestDelay, renderTimeMs * 1.5));
  if (!shouldSync) {
    debouncedRender();
  }
  shouldSync = !isSlow;
};

/** @param now - a single deliberate change, which nobody is still typing. */
export const shouldRefreshView = (now = false): boolean => {
  if (!renderPromise) {
    renderPromise = new Promise((resolve) => {
      resolveRenderPromise = () => {
        renderPromise = undefined;
        resolve();
      };
    });
  }

  if (now) return true;
  if (!shouldSync) {
    debouncedRender();
  }
  return shouldSync;
};

export const waitForRender = (): Promise<void> => {
  return renderPromise ?? Promise.resolve();
};
