import mermaid from 'mermaid';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSampleDiagrams, parse } from './mermaid';

describe('getSampleDiagrams', () => {
  const samples = getSampleDiagrams();

  it('should return at least one example per diagram', () => {
    expect(Object.keys(samples).length).toBeGreaterThan(0);
    for (const [name, examples] of Object.entries(samples)) {
      expect(examples.length, `${name} should have at least one example`).toBeGreaterThan(0);
      for (const example of examples) {
        expect(example.title, `${name} has an example without a title`).toBeTruthy();
        expect(example.code, `${name} example "${example.title}" has no code`).toBeTruthy();
      }
    }
  });

  it('should list the default example first', () => {
    for (const [name, examples] of Object.entries(samples)) {
      expect(examples[0].isDefault, `${name} should have its default example first`).toBe(true);
    }
  });
});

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
