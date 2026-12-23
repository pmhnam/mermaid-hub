import { describe, expect, it } from 'vitest';
import { diagramTypeName, diagramTypeNameOf } from './diagramTypeName';

describe('diagram type names', () => {
  it('names detected types', () => {
    expect(diagramTypeName('flowchart-v2')).toBe('Flowchart');
    expect(diagramTypeName('erDiagram')).toBe('Entity relationship');
    expect(diagramTypeName('somethingNew')).toBe('somethingNew');
    expect(diagramTypeName(undefined)).toBeUndefined();
  });

  it('reads the type from the source, past frontmatter and comments', () => {
    expect(diagramTypeNameOf('graph LR\n A-->B')).toBe('Flowchart');
    expect(diagramTypeNameOf('---\ntitle: x\n---\n%% note\n\nsequenceDiagram\n A->>B: hi')).toBe(
      'Sequence'
    );
    expect(diagramTypeNameOf('stateDiagram-v2')).toBe('State');
    expect(diagramTypeNameOf('')).toBeUndefined();
  });
});
