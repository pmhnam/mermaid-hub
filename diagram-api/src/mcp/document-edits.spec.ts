import {
  applyTextEdits,
  assertConfigObject,
  documentRevision,
} from './document-edits.js';

describe('document edits', () => {
  it('applies edits in order', () => {
    expect(
      applyTextEdits('graph TD\n  A --> B', [
        { oldText: 'B', newText: 'C' },
        { oldText: 'A --> C', newText: 'A --> C --> D' },
      ]),
    ).toBe('graph TD\n  A --> C --> D');
  });

  it('inserts replacement patterns literally', () => {
    expect(applyTextEdits('A', [{ oldText: 'A', newText: '$& $1' }])).toBe(
      '$& $1',
    );
  });

  it('rejects missing and ambiguous text, including overlapping matches', () => {
    expect(() =>
      applyTextEdits('A --> B', [{ oldText: 'C', newText: 'D' }]),
    ).toThrow('Edit 1: oldText was not found');
    expect(() =>
      applyTextEdits('A --> A', [{ oldText: 'A', newText: 'B' }]),
    ).toThrow('matches more than one place');
    expect(() =>
      applyTextEdits('aaa', [{ oldText: 'aa', newText: 'b' }]),
    ).toThrow('matches more than one place');
  });

  it('changes the revision with either the code or the config', () => {
    const base = documentRevision({ content: 'A', config: '{}' });
    expect(documentRevision({ content: 'A', config: '{}' })).toBe(base);
    expect(documentRevision({ content: 'B', config: '{}' })).not.toBe(base);
    expect(documentRevision({ content: 'A', config: '' })).not.toBe(base);
    expect(documentRevision({ content: 'A{}', config: '' })).not.toBe(base);
  });

  it('accepts only JSON objects as config', () => {
    expect(() => assertConfigObject('{"theme":"dark"}')).not.toThrow();
    for (const config of ['', '{', '[]', 'null', '"dark"']) {
      expect(() => assertConfigObject(config)).toThrow('config must be');
    }
  });
});
