import mermaid from 'mermaid';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parse } from './mermaid';

describe('parse', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads the same code once', async () => {
    const read = vi.spyOn(mermaid, 'parse');
    const first = await parse('graph TD\n read --> once');
    expect(await parse('graph TD\n read --> once')).toEqual(first);
    expect(read).toHaveBeenCalledTimes(1);
    await parse('graph TD\n something --> else');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('reports the same mistake every time', async () => {
    await expect(parse('graph TD\n A -->')).rejects.toThrow();
    await expect(parse('graph TD\n A -->')).rejects.toThrow();
  });
});
