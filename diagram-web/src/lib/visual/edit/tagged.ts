import type { ElementRef } from './types';

const keyOf = (kind: string | null, id: string | null): string => `${kind} ${id}`;

// The tags of a drawing never change once it is on the canvas.
const drawings = new WeakMap<SVGSVGElement, Map<string, Element[]>>();

const indexOf = (svg: SVGSVGElement): Map<string, Element[]> => {
  const index = new Map<string, Element[]>();
  for (const element of svg.querySelectorAll('[data-ve-kind]')) {
    const key = keyOf(element.getAttribute('data-ve-kind'), element.getAttribute('data-ve-id'));
    const known = index.get(key);
    if (known) known.push(element);
    else index.set(key, [element]);
  }
  drawings.set(svg, index);
  return index;
};

/**
 * The elements of a finished drawing that stand for `target`. They are looked up in every
 * frame while something is selected, so the drawing is only searched once.
 */
export const taggedElements = (svg: SVGSVGElement, target: ElementRef): Element[] =>
  (drawings.get(svg) ?? indexOf(svg)).get(keyOf(target.kind, target.id)) ?? [];
