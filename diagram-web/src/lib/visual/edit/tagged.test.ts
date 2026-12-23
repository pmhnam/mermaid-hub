import { describe, expect, it, vi } from 'vitest';
import { mark } from './common';
import { taggedElements } from './tagged';

const drawing = (...tags: [kind: string, id: string][]): SVGSVGElement => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [kind, id] of tags) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    mark(element, kind, id);
    svg.append(element);
  }
  return svg;
};

describe('taggedElements', () => {
  it('finds every element of a target, in the order they are drawn', () => {
    const svg = drawing(['actor', 'a'], ['actor', 'b'], ['actor', 'a'], ['message', 'a']);
    expect(taggedElements(svg, { id: 'a', kind: 'actor' })).toEqual([
      svg.children[0],
      svg.children[2]
    ]);
    expect(taggedElements(svg, { id: 'c', kind: 'actor' })).toEqual([]);
  });

  it('searches each drawing once', () => {
    const [first, second] = [drawing(['node', 'x']), drawing(['node', 'x'])];
    const search = vi.spyOn(first, 'querySelectorAll');
    taggedElements(first, { id: 'x', kind: 'node' });
    taggedElements(first, { id: 'x', kind: 'node' });
    expect(search).toHaveBeenCalledTimes(1);
    expect(taggedElements(second, { id: 'x', kind: 'node' })).toEqual([second.children[0]]);
  });
});
