import { describe, expect, it } from 'vitest';
import { documentConfig, setDocumentConfig } from './documentEdits';

describe('document settings', () => {
  it('writes settings to the config and leaves a frontmatter that does not set them alone', () => {
    const code = '---\ntitle: Mine\n---\nflowchart TD\nA';
    const result = setDocumentConfig({ code, config: '{"layout":"elk"}' }, [
      { path: ['look'], value: 'neo' },
      { path: ['themeVariables', 'fontFamily'], value: 'Georgia, serif' }
    ]);
    expect(result.code).toBe(code);
    expect(JSON.parse(result.config)).toEqual({
      layout: 'elk',
      look: 'neo',
      themeVariables: { fontFamily: 'Georgia, serif' }
    });
  });

  it('changes and removes a setting where the frontmatter overrides the config', () => {
    const document = {
      code: '---\nconfig:\n  look: neo # style\n  layout: elk\n---\nflowchart TD\nA',
      config: '{"look":"classic"}'
    };
    expect(documentConfig(document)).toMatchObject({ layout: 'elk', look: 'neo' });
    const changed = setDocumentConfig(document, [{ path: ['look'], value: 'handDrawn' }]);
    expect(documentConfig(changed).look).toBe('handDrawn');
    const removed = setDocumentConfig(changed, [{ path: ['look'], value: null }]);
    expect(documentConfig(removed).look).toBeUndefined();
    expect(removed.code).toContain('layout: elk');
  });

  it('does not create empty parents when removing a setting', () => {
    const result = setDocumentConfig({ code: 'flowchart TD\nA', config: '' }, [
      { path: ['themeVariables', 'fontFamily'], value: null }
    ]);
    expect(JSON.parse(result.config)).toEqual({});
  });
});
