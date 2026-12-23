import { describe, expect, it } from 'vitest';
import {
  connectBoxes,
  curveMiddle,
  curvePath,
  deformPath,
  distanceTo,
  fitAround,
  keepsShape,
  trimEnds
} from './edgeGeometry';

const box = (x: number, y: number, width = 100, height = 40) => ({ height, width, x, y });

describe('link geometry', () => {
  it('moves each end of a path with its own node', () => {
    expect(deformPath('M0,0L0,50L0,100', { x: 0, y: 0 }, { x: 20, y: 10 })).toBe(
      'M0,0L10,55L20,110'
    );
    expect(deformPath('M0,0C0,10 0,20 0,30', { x: 5, y: 5 }, { x: 5, y: 5 })).toBe(
      'M5,5C5,15 5,25 5,35'
    );
  });

  it('places the strokes of a hand-drawn link by how far along they are', () => {
    expect(deformPath('M0 0 L0 100 M0 2 L0 100', { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(
      'M0,0L100,100M2,2L100,100'
    );
  });

  it('refuses paths it cannot follow point by point', () => {
    expect(deformPath('M0,0A5,5 0 0 1 10,10', { x: 0, y: 0 }, { x: 1, y: 1 })).toBeUndefined();
    expect(deformPath('', { x: 0, y: 0 }, { x: 1, y: 1 })).toBeUndefined();
  });

  it('keeps the shape for small moves only', () => {
    const above = box(0, 0);
    const below = box(0, 140);
    expect(keepsShape(above, below, above, box(40, 160))).toBe(true);
    expect(keepsShape(above, below, above, box(300, 0))).toBe(false);
    // Nodes that touch leave no room for the original link.
    expect(keepsShape(above, below, above, box(0, 45))).toBe(false);
  });

  it('connects the sides that face each other', () => {
    expect(connectBoxes(box(0, 0), box(0, 200), { endGap: 4 })).toMatchObject({
      end: { x: 50, y: 196 },
      start: { x: 50, y: 40 }
    });
    expect(connectBoxes(box(300, 0), box(0, 0))).toMatchObject({
      end: { x: 100, y: 20 },
      start: { x: 300, y: 20 }
    });
    const curve = connectBoxes(box(0, 0), box(0, 200));
    expect(curveMiddle(curve)).toStrictEqual({ x: 50, y: 120 });
    expect(curvePath(curve)).toBe('M50,40C50,120 50,120 50,200');
  });

  it('separates links between the same two nodes', () => {
    expect(connectBoxes(box(0, 0), box(0, 200), { lane: 16 }).start.x).toBe(66);
    expect(connectBoxes(box(0, 0), box(0, 200), { lane: 400 }).start.x).toBe(75);
  });

  it('trims polylines, measures distances and fits boxes', () => {
    expect(
      trimEnds(
        [
          { x: 0, y: 0 },
          { x: 0, y: 100 }
        ],
        0,
        4
      )
    ).toStrictEqual([
      { x: 0, y: 0 },
      { x: 0, y: 96 }
    ]);
    expect(distanceTo(box(0, 0), { x: 50, y: 20 })).toBe(0);
    expect(distanceTo(box(0, 0), { x: 103, y: 44 })).toBe(5);
    expect(
      fitAround([box(0, 0), box(200, 100)], { bottom: 5, left: 10, right: 10, top: 30 })
    ).toStrictEqual({ height: 175, width: 320, x: -10, y: -30 });
  });
});
