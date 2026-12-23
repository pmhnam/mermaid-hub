import { describe, expect, it } from 'vitest';
import { pinNodes } from './holdView';
import { emptyVisualLayout } from './layout';

const layout = { ...emptyVisualLayout('dagre'), mode: 'manual' as const };

describe('keeping hand-placed nodes in place', () => {
  it('cancels the movement of the automatic arrangement for every known node', () => {
    const result = pinNodes(
      { ...layout, offsets: { A: { x: 5, y: 5 } } },
      new Map([
        ['A', { x: 100, y: 100 }],
        ['B', { x: 0, y: 0 }]
      ]),
      new Map([
        ['A', { x: 60, y: 110 }],
        ['B', { x: 0, y: 0 }]
      ]),
      []
    );
    expect(result.offsets).toEqual({ A: { x: 45, y: -5 } });
  });

  it('moves a new node along with the node it is linked to, or the nearest one', () => {
    const before = new Map([
      ['A', { x: 0, y: 0 }],
      ['B', { x: 500, y: 0 }]
    ]);
    const after = new Map([
      ['A', { x: 10, y: 0 }],
      ['B', { x: 300, y: 0 }],
      ['C', { x: 290, y: 80 }]
    ]);
    expect(pinNodes(layout, before, after, [{ nodeIds: ['A', 'C'] }]).offsets.C).toEqual({
      x: -10,
      y: 0
    });
    expect(pinNodes(layout, before, after, []).offsets.C).toEqual({ x: 200, y: 0 });
  });

  it('leaves the layout as it is when nothing moved', () => {
    const at = new Map([['A', { x: 1, y: 2 }]]);
    expect(pinNodes(layout, at, at, [])).toBe(layout);
    expect(pinNodes(layout, new Map(), at, [])).toBe(layout);
  });
});
