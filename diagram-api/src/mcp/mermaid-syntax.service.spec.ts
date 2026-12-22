import { MermaidSyntaxService } from './mermaid-syntax.service.js';

describe('MermaidSyntaxService', () => {
  const syntax = new MermaidSyntaxService();
  afterAll(() => syntax.onModuleDestroy());

  it('accepts diagrams whose labels need a DOM to sanitize', async () => {
    const diagrams = [
      'graph TD\n  A[Hello <b>x</b>] --> B{ok?}',
      'classDiagram\n  class A { +int x }',
      'erDiagram\n  USER ||--o{ ORDER : has',
      'mindmap\n  root\n    a',
      '---\ntitle: x\nconfig:\n  theme: forest\n---\nflowchart LR\n  a --> b',
    ];
    for (const code of diagrams) {
      expect(await syntax.check(code)).toEqual({ status: 'valid' });
    }
  });

  it('reports parse errors and unknown diagram types', async () => {
    expect(await syntax.check('graph TD\n  A[ --> B')).toEqual({
      status: 'invalid',
      error: expect.stringContaining('Parse error on line'),
    });
    expect(await syntax.check('hello')).toEqual({
      status: 'invalid',
      error: expect.stringContaining('No diagram type detected'),
    });
  });

  it('does not reject ZenUML, which only the web app can parse', async () => {
    expect(await syntax.check('%% note\nzenuml\n  A.b()')).toEqual({
      status: 'unchecked',
    });
  });

  it('starts again after being stopped with a check in flight', async () => {
    const interrupted = syntax.check('graph TD\n  A --> B');
    syntax.onModuleDestroy();
    expect(await interrupted).toEqual({ status: 'unchecked' });
    expect(await syntax.check('graph TD\n  A --> B')).toEqual({
      status: 'valid',
    });
  });
});
