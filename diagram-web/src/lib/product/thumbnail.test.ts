import { render } from '$/util/mermaid';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { diagramThumbnail } from './thumbnail';

vi.mock('$/util/mermaid', async (importOriginal) => ({
  ...(await importOriginal<typeof import('$/util/mermaid')>()),
  render: vi.fn()
}));

const drawn = (): string[] => vi.mocked(render).mock.calls.map(([, code]) => code);
// Failing is enough here: what counts is which diagrams get their turn.
const ask = (code: string, signal: AbortSignal): Promise<unknown> =>
  diagramThumbnail({ code, config: '{}' }, 'light', signal).catch(() => undefined);

describe('diagramThumbnail', () => {
  beforeEach(() => {
    vi.mocked(render).mockReset().mockRejectedValue(new Error('not drawn in a test'));
  });

  it('leaves out pictures that nobody waits for any more', async () => {
    const page = new AbortController();
    const nextPage = new AbortController();
    let finishFirst = (): void => undefined;
    vi.mocked(render).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          finishFirst = () => reject(new Error('not drawn in a test'));
        })
    );
    const pictures = ['a1', 'a2', 'a3'].map((code) => ask(code, page.signal));
    await vi.waitFor(() => expect(drawn()).toEqual(['a1']));
    // One of them is on the next page too.
    pictures.push(ask('a3', nextPage.signal), ask('a4', nextPage.signal));
    page.abort();
    finishFirst();
    await Promise.all(pictures);
    expect(drawn()).toEqual(['a1', 'a3', 'a4']);
  });

  it('draws such a picture when it is asked for again, and only once', async () => {
    const page = new AbortController();
    page.abort();
    await ask('b1', page.signal);
    expect(drawn()).toEqual([]);

    const nextPage = new AbortController();
    await Promise.all([ask('b1', nextPage.signal), ask('b1', nextPage.signal)]);
    await ask('b1', nextPage.signal);
    expect(drawn()).toEqual(['b1']);
  });
});
