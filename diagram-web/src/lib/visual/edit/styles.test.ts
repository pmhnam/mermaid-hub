import { describe, expect, it } from 'vitest';
import { findHeaderIndex, scanLines } from './common';
import {
  parseStyleProps,
  readDirection,
  readStyle,
  renumberLinkStyles,
  setDirectionStatement,
  setStyle,
  styleActions
} from './styles';
import { applyEdits } from './textEdits';
import type { StylePatch } from './types';

const style = (
  source: string,
  targets: string[],
  patch: StylePatch,
  keyword: 'linkStyle' | 'style' = 'style'
): string => {
  const lines = scanLines(source);
  return applyEdits(source, setStyle(lines, findHeaderIndex(lines), targets, patch, keyword));
};

describe('style statements', () => {
  it('offers only colors where the syntax takes nothing else', () => {
    const lines = scanLines('classDiagram\n  class A');
    const op = (patch: StylePatch) => ({ patch, type: 'style' });
    const panels = (onlyColors: boolean) =>
      styleActions(lines, 0, ['A'], op, { onlyColors }).map(
        ({ label, panel }) => [label, panel && 'onlyColors' in panel && panel.onlyColors] as const
      );
    expect(panels(true)).toContainEqual(['Text color', true]);
    expect(panels(true)).toContainEqual(['Border', true]);
    expect(panels(false)).toContainEqual(['Text style', false]);
  });

  it('splits properties without breaking colour functions', () => {
    expect(parseStyleProps('fill:rgb(1, 2, 3), stroke:#333,stroke-dasharray:5 5')).toStrictEqual({
      fill: 'rgb(1, 2, 3)',
      stroke: '#333',
      'stroke-dasharray': '5 5'
    });
  });

  it('adds a statement and then keeps updating the same one', () => {
    const once = style('flowchart TD\n    A --> B\n', ['A'], { fill: '#fff' });
    expect(once).toBe('flowchart TD\n    A --> B\n    style A fill:#fff\n');
    expect(style(once, ['A'], { fill: '#000', stroke: '#111' })).toBe(
      'flowchart TD\n    A --> B\n    style A fill:#000,stroke:#111\n'
    );
  });

  it('removes the statement with its last property', () => {
    expect(style('flowchart TD\n    A\n    style A fill:#fff\n', ['A'], { fill: null })).toBe(
      'flowchart TD\n    A\n'
    );
  });

  it('takes an element out of a shared statement and keeps the others', () => {
    const source = 'erDiagram\n    A\n    style A,B fill:#fff,color:#000\n';
    expect(style(source, ['A'], { fill: '#f00' })).toBe(
      'erDiagram\n    A\n    style B fill:#fff,color:#000\n    style A fill:#f00,color:#000\n'
    );
  });

  it('collapses duplicates left by earlier versions', () => {
    const source = 'flowchart TD\nA\nstyle A fill:#111\nstyle A fill:#222';
    expect(style(source, ['A'], { color: '#fff' })).toBe(
      'flowchart TD\nA\nstyle A fill:#222,color:#fff'
    );
  });

  it('styles several elements in one go', () => {
    expect(style('flowchart TD\n  A --> B', ['A', 'B'], { fill: '#fff' })).toBe(
      'flowchart TD\n  A --> B\n  style A fill:#fff\n  style B fill:#fff'
    );
    expect(style('erDiagram\n  A\n  style A,B fill:#000', ['A', 'B'], { fill: '#fff' })).toBe(
      'erDiagram\n  A\n  style A fill:#fff\n  style B fill:#fff'
    );
  });

  it('rejects values that would break out of the statement', () => {
    for (const fill of ['#fff;click A', '#fff,stroke:#000', 'red\nB --> C', 'url("x")'])
      expect(() => style('flowchart TD\n  A', ['A'], { fill })).toThrow();
  });

  it('reads the merged style of an element', () => {
    const lines = scanLines('flowchart TD\nA\nstyle A fill:#111,color:#fff\nstyle A fill:#222');
    expect(readStyle(lines, 0, 'A')).toStrictEqual({ color: '#fff', fill: '#222' });
  });

  it('styles and renumbers links', () => {
    const source = 'flowchart TD\n  A --> B\n  B --> C\n  linkStyle 0,1 stroke:#f00\n';
    expect(style(source, ['1'], { stroke: '#0f0' }, 'linkStyle')).toBe(
      'flowchart TD\n  A --> B\n  B --> C\n  linkStyle 0 stroke:#f00\n  linkStyle 1 stroke:#0f0\n'
    );
    const changes = renumberLinkStyles(scanLines(source), 0, (i) => (i === 0 ? undefined : i - 1));
    expect([...changes.replacements.values()]).toStrictEqual(['linkStyle 0 stroke:#f00']);
  });

  it('reads and writes the direction statement outside nested blocks', () => {
    const source = 'stateDiagram-v2\n  state X {\n    direction LR\n    a --> b\n  }\n';
    const lines = scanLines(source);
    expect(readDirection(lines, 0)).toBe('TB');
    const next = applyEdits(source, setDirectionStatement(lines, 0, 'RL'));
    expect(next).toBe(
      'stateDiagram-v2\n  direction RL\n  state X {\n    direction LR\n    a --> b\n  }\n'
    );
    expect(readDirection(scanLines(next), 0)).toBe('RL');
  });
});
