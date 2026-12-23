import { describe, expect, it } from 'vitest';
import { ALL_SHAPES } from './edit/shapes';
import { SHAPE_ICONS } from './shapeIcons';

describe('shape icons', () => {
  it('has a drawing for every shape in the picker and nothing else', () => {
    expect(Object.keys(SHAPE_ICONS).sort()).toEqual(ALL_SHAPES.map((shape) => shape.id).sort());
  });
});
