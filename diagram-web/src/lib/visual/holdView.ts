import type { PanZoomState } from '$/util/panZoom';
import { elementBounds, type CanvasGraph } from './canvasGraph';
import { applyVisualLayout } from './drag';
import type { VisualLayout } from './layout';

interface Point {
  x: number;
  y: number;
}

interface HeldCanvas {
  graph: CanvasGraph;
  layout: VisualLayout;
  nodeIds: string[];
  settle(layout: VisualLayout): void;
  svg?: SVGSVGElement;
}

/**
 * Positions that keep every node of `before` where it was in the new automatic arrangement
 * `after`. A new node moves along with the node it is linked to, or else the nearest one.
 */
export const pinNodes = (
  layout: VisualLayout,
  before: ReadonlyMap<string, Point>,
  after: ReadonlyMap<string, Point>,
  edges: readonly { nodeIds: string[] }[]
): VisualLayout => {
  const shifts = new Map<string, Point>();
  for (const [id, to] of after) {
    const from = before.get(id);
    if (from) shifts.set(id, { x: from.x - to.x, y: from.y - to.y });
  }
  if (!shifts.size) return layout;
  const kept = [...shifts.keys()];
  const shiftOf = (id: string, at: Point): Point => {
    const own = shifts.get(id);
    if (own) return own;
    const linked = edges
      .filter((edge) => edge.nodeIds.includes(id))
      .flatMap((edge) => edge.nodeIds)
      .find((other) => shifts.has(other));
    const distance = (other: string): number => {
      const point = after.get(other) ?? at;
      return Math.hypot(point.x - at.x, point.y - at.y);
    };
    const nearest =
      linked ?? kept.reduce((best, other) => (distance(other) < distance(best) ? other : best));
    return shifts.get(nearest) ?? { x: 0, y: 0 };
  };
  const offsets = { ...layout.offsets };
  let changed = false;
  for (const [id, at] of after) {
    const shift = shiftOf(id, at);
    if (Math.hypot(shift.x, shift.y) < 0.5) continue;
    const offset = offsets[id] ?? { x: 0, y: 0 };
    offsets[id] = { x: offset.x + shift.x, y: offset.y + shift.y };
    changed = true;
  }
  return changed ? { ...layout, mode: 'manual', offsets } : layout;
};

/**
 * Remembers what is on screen before a drawing is replaced. The returned function puts the
 * new drawing at the same scale with the node being worked on in the same place, so an edit
 * does not make the whole canvas jump. With `nodes`, nodes positioned by hand stay put too.
 */
export const holdView = (
  camera: PanZoomState,
  canvas: HeldCanvas,
  { nodes, renamed }: { nodes: boolean; renamed?: { from: string; to: string } }
): (() => void) | undefined => {
  const view = camera.snapshot();
  const viewport = camera.viewport();
  // Nothing was drawn yet: let the first shape be fitted as usual.
  if (!view || !viewport || (!canvas.graph.nodes.length && !view.content.width)) return;
  const centers = (parent: SVGGraphicsElement): Map<string, Point> =>
    new Map(
      canvas.graph.nodes.map((node) => {
        const box = elementBounds(node.elements[0], parent);
        return [node.id, { x: box.x + box.width / 2, y: box.y + box.height / 2 }];
      })
    );
  const before = centers(viewport);
  const old = renamed && before.get(renamed.from);
  if (renamed && old) before.set(renamed.to, old);
  const selected = canvas.nodeIds;
  const middle = {
    x: view.bounds.x + view.bounds.width / 2,
    y: view.bounds.y + view.bounds.height / 2
  };
  return () => {
    const next = camera.viewport();
    if (!next) return;
    if (nodes && canvas.svg) {
      const layout = pinNodes(canvas.layout, before, centers(next), canvas.graph.edges);
      if (layout !== canvas.layout) {
        applyVisualLayout(canvas.svg, layout);
        canvas.settle(layout);
      }
    }
    const after = centers(next);
    const kept = [...before.keys()].filter((id) => after.has(id));
    const distance = (id: string): number => {
      const point = before.get(id) ?? middle;
      return Math.hypot(point.x - middle.x, point.y - middle.y);
    };
    const anchor =
      selected.find((id) => kept.includes(id)) ?? kept.sort((a, b) => distance(a) - distance(b))[0];
    const from = before.get(anchor);
    const to = after.get(anchor);
    const shift = from && to ? { x: to.x - from.x, y: to.y - from.y } : { x: 0, y: 0 };
    camera.restoreViewport({
      percent: view.percent,
      bounds: { ...view.bounds, x: view.bounds.x + shift.x, y: view.bounds.y + shift.y }
    });
  };
};
