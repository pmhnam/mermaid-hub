/**
 * Keeps links, their labels and the frames of groups attached to nodes that were moved by
 * hand. Mermaid only computes them once, so without this a dragged node leaves its links
 * behind.
 */
import { elementBounds, relativeMatrix } from './canvasGraph';
import {
  connectBoxes,
  contains,
  centerOf,
  curveMiddle,
  curvePath,
  deformPath,
  distanceTo,
  fitAround,
  keepsShape,
  markerGap,
  trimEnds,
  type Box
} from './edgeGeometry';
import { roundedRelationshipPath, routeErRelationship } from './erRouting';
import {
  visualNodeElements,
  visualNodeKey,
  type LayoutEngine,
  type VisualLayout,
  type VisualLayoutOffset as Point
} from './layout';

export type GraphUpdater = (
  offsets: VisualLayout['offsets'],
  /** Nodes being dragged out of their group: the frame stops stretching after them. */
  leaving?: ReadonlySet<string>
) => void;

interface GraphNode {
  box: Box;
  key: string;
}

interface Cluster {
  /** Groups directly or indirectly inside this one. */
  children: Cluster[];
  box: Box;
  element: SVGGElement;
  id: string;
  label: Element | null;
  labelTransform: string;
  labelWidth: number;
  members: string[];
  padding: { bottom: number; left: number; right: number; top: number };
  rects: { element: SVGRectElement; height: number; width: number; x: number; y: number }[];
}

interface Attached {
  element: Element;
  position: Point;
}

interface GraphEdge {
  from: Cluster | GraphNode;
  label?: Attached;
  lane: number;
  /** Offset from root coordinates to those of the path, which may sit in a nested group. */
  origin: Point;
  original: string;
  path: SVGPathElement;
  startGap: number;
  endGap: number;
  /** Texts at the two ends, such as the cardinalities of a class relation. */
  terminals: (Attached & { end: 'from' | 'to' })[];
  to: Cluster | GraphNode;
}

const ZERO: Point = { x: 0, y: 0 };
const isCluster = (item: Cluster | GraphNode): item is Cluster => 'rects' in item;

const translation = (transform: string | null): Point | undefined => {
  const match = /translate\(\s*(-?[\d.e+-]+)(?:[\s,]+(-?[\d.e+-]+))?/i.exec(transform ?? '');
  return match ? { x: Number(match[1]), y: Number(match[2] ?? 0) } : undefined;
};

const moved = (box: Box, offset: Point): Box => ({
  ...box,
  x: box.x + offset.x,
  y: box.y + offset.y
});

/** Id of the group a frame belongs to, as written in the source. */
export const clusterId = (svg: SVGSVGElement, element: Element): string =>
  element.getAttribute('data-id') ??
  (element.id.startsWith(`${svg.id}-`) ? element.id.slice(svg.id.length + 1) : element.id);

const readClusters = (svg: SVGSVGElement, nodes: GraphNode[]): Cluster[] => {
  const clusters = [
    ...svg.querySelectorAll<SVGGElement>(
      'g.clusters > g.cluster, g.clusters > g.statediagram-cluster'
    )
  ].map((element): Cluster => {
    const box = elementBounds(element, svg);
    const label = element.querySelector<SVGGElement>('.cluster-label');
    const members = nodes.filter((node) => contains(box, centerOf(node.box)));
    const inner = members.length
      ? fitAround(
          members.map((node) => node.box),
          { bottom: 0, left: 0, right: 0, top: 0 }
        )
      : box;
    return {
      box,
      children: [],
      element,
      id: clusterId(svg, element),
      label,
      labelTransform: label?.getAttribute('transform') ?? '',
      labelWidth: label?.getBBox().width ?? 0,
      members: members.map((node) => node.key),
      padding: {
        bottom: box.y + box.height - inner.y - inner.height,
        left: inner.x - box.x,
        right: box.x + box.width - inner.x - inner.width,
        top: inner.y - box.y
      },
      rects: [...element.querySelectorAll<SVGRectElement>('rect')]
        .filter((rect) => !rect.closest('.cluster-label'))
        .map((rect) => ({
          element: rect,
          height: rect.height.baseVal.value,
          width: rect.width.baseVal.value,
          x: rect.x.baseVal.value,
          y: rect.y.baseVal.value
        }))
    };
  });
  for (const cluster of clusters) {
    cluster.children = clusters.filter(
      (other) =>
        other !== cluster &&
        other.box.width * other.box.height < cluster.box.width * cluster.box.height &&
        contains(cluster.box, centerOf(other.box))
    );
    if (!cluster.children.length) continue;
    // Measure the space around what is inside, including the frames of inner groups.
    const boxes = [
      ...cluster.children.map((child) => child.box),
      ...nodes.filter((node) => cluster.members.includes(node.key)).map((node) => node.box)
    ];
    const inner = fitAround(boxes, { bottom: 0, left: 0, right: 0, top: 0 });
    cluster.padding = {
      bottom: cluster.box.y + cluster.box.height - inner.y - inner.height,
      left: inner.x - cluster.box.x,
      right: cluster.box.x + cluster.box.width - inner.x - inner.width,
      top: inner.y - cluster.box.y
    };
  }
  // Inner frames first: outer ones are fitted around them.
  return clusters.sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
};

/** The two ends of a link: by its id when that is unambiguous, otherwise by where it touches. */
const readEnds = (
  svg: SVGSVGElement,
  path: SVGPathElement,
  items: (Cluster | GraphNode)[]
): [Cluster | GraphNode, Cluster | GraphNode] | undefined => {
  const id = path.getAttribute('data-id') ?? '';
  const prefix = /^(?:L|id)_/.exec(id)?.[0];
  const nameOf = (item: Cluster | GraphNode) => (isCluster(item) ? item.id : item.key);
  if (prefix) {
    const pairs = items.flatMap((from) => {
      const start = `${prefix}${nameOf(from)}_`;
      if (!id.startsWith(start)) return [];
      return items
        .filter((to) => {
          const rest = id.slice(start.length);
          return (
            rest.startsWith(`${nameOf(to)}_`) && /^\d+$/.test(rest.slice(nameOf(to).length + 1))
          );
        })
        .map((to): [Cluster | GraphNode, Cluster | GraphNode] => [from, to]);
    });
    if (pairs.length === 1) return pairs[0];
  }
  const length = path.getTotalLength();
  const matrix = relativeMatrix(path, svg);
  const nearest = (at: number): Cluster | GraphNode | undefined => {
    const local = path.getPointAtLength(at);
    const point = new DOMPoint(local.x, local.y).matrixTransform(matrix);
    let best: { distance: number; item: Cluster | GraphNode; size: number } | undefined;
    for (const item of items) {
      const { box } = item;
      // Inside a group is not at its border, so measure frames from their edge.
      const distance =
        isCluster(item) && contains(box, point)
          ? Math.min(
              point.x - box.x,
              box.x + box.width - point.x,
              point.y - box.y,
              box.y + box.height - point.y
            )
          : distanceTo(box, point);
      const size = box.width * box.height;
      if (
        !best ||
        distance < best.distance - 1 ||
        (Math.abs(distance - best.distance) <= 1 && size < best.size)
      )
        best = { distance, item, size };
    }
    return best && best.distance < 40 ? best.item : undefined;
  };
  const from = nearest(0);
  const to = nearest(length);
  return from && to ? [from, to] : undefined;
};

const groups = new WeakMap<SVGSVGElement, Cluster[]>();

/** Nodes inside a group frame, including those of groups within it. */
export const clusterMembers = (svg: SVGSVGElement, id: string): string[] =>
  groups.get(svg)?.find((cluster) => cluster.id === id)?.members ?? [];

/** Group frames as currently drawn, in the coordinates of the pan-zoom viewport. */
export const clustersOf = (svg: SVGSVGElement): { box: Box; id: string; members: string[] }[] =>
  (groups.get(svg) ?? []).map(({ element, id, members }) => ({
    box: elementBounds(element, svg.querySelector<SVGGElement>('.svg-pan-zoom_viewport') ?? svg),
    id,
    members
  }));

/** Reads the drawing before any offset is applied and returns a function that applies them. */
export const graphUpdater = (svg: SVGSVGElement, engine: LayoutEngine): GraphUpdater => {
  const nodes: GraphNode[] = visualNodeElements(svg).flatMap((element) => {
    const key = visualNodeKey(element);
    return key && !element.closest('g.clusters') ? [{ box: elementBounds(element, svg), key }] : [];
  });
  const clusters = readClusters(svg, nodes);
  groups.set(svg, clusters);
  const labels = new Map(
    [...svg.querySelectorAll<SVGGElement>('.edgeLabel .label[data-id]')].flatMap((label) => {
      const element = label.closest('g.edgeLabel');
      const position = translation(element?.getAttribute('transform') ?? null);
      return element && position
        ? [[label.getAttribute('data-id') ?? '', { element, position }] as const]
        : [];
    })
  );

  const edges: GraphEdge[] = [
    ...svg.querySelectorAll<SVGPathElement>('path[data-edge="true"]')
  ].flatMap((path) => {
    const ends = readEnds(svg, path, [...nodes, ...clusters]);
    if (!ends) return [];
    const matrix = relativeMatrix(path, svg);
    return [
      {
        endGap: markerGap(path.getAttribute('marker-end')),
        from: ends[0],
        label: labels.get(path.getAttribute('data-id') ?? ''),
        lane: 0,
        origin: { x: -matrix.e, y: -matrix.f },
        original: path.getAttribute('d') ?? '',
        path,
        startGap: markerGap(path.getAttribute('marker-start')),
        terminals: [],
        to: ends[1]
      }
    ];
  });
  for (const edge of edges) {
    const siblings = edges.filter(
      (other) =>
        (other.from === edge.from && other.to === edge.to) ||
        (other.from === edge.to && other.to === edge.from)
    );
    edge.lane = (siblings.indexOf(edge) - (siblings.length - 1) / 2) * 20;
  }
  for (const element of svg.querySelectorAll('g.edgeTerminals')) {
    const position = translation(element.getAttribute('transform'));
    if (!position) continue;
    let best: { distance: number; edge: GraphEdge; end: 'from' | 'to' } | undefined;
    for (const edge of edges) {
      if (edge.path.closest('g.root') !== element.closest('g.root')) continue;
      for (const end of ['from', 'to'] as const) {
        const at = edge.path.getPointAtLength(end === 'from' ? 0 : edge.path.getTotalLength());
        const distance = Math.hypot(at.x - position.x, at.y - position.y);
        if (!best || distance < best.distance) best = { distance, edge, end };
      }
    }
    best?.edge.terminals.push({ element, end: best.end, position });
  }

  const place = (attached: Attached, position: Point) =>
    attached.element.setAttribute('transform', `translate(${position.x}, ${position.y})`);

  const fitClusters = (
    offsets: VisualLayout['offsets'],
    leaving: ReadonlySet<string>
  ): Map<Cluster, Box> => {
    const boxes = new Map<Cluster, Box>();
    const byKey = new Map(nodes.map((node) => [node.key, node]));
    for (const cluster of clusters) {
      const staying = cluster.members.filter((key) => !leaving.has(key));
      const changed =
        staying.some((key) => offsets[key]?.x || offsets[key]?.y) ||
        cluster.children.some((child) => boxes.get(child) !== child.box);
      let box = cluster.box;
      if (changed) {
        const inside = [
          ...cluster.children.map((child) => boxes.get(child) ?? child.box),
          ...staying.flatMap((key) => {
            const node = byKey.get(key);
            return node ? [moved(node.box, offsets[key] ?? ZERO)] : [];
          })
        ];
        if (inside.length) box = fitAround(inside, cluster.padding);
        const missing = cluster.labelWidth + 16 - box.width;
        if (missing > 0) box = { ...box, width: box.width + missing, x: box.x - missing / 2 };
      }
      boxes.set(cluster, box);
      drawCluster(cluster, box);
    }
    return boxes;
  };

  const drawCluster = (cluster: Cluster, box: Box) => {
    const dx = box.x - cluster.box.x;
    const dy = box.y - cluster.box.y;
    const wider = box.width - cluster.box.width;
    const taller = box.height - cluster.box.height;
    if (!cluster.rects.length) {
      // Hand-drawn frames are sketches that cannot be resized, only moved.
      if (dx || dy || wider || taller)
        cluster.element.setAttribute(
          'transform',
          `translate(${dx + wider / 2} ${dy + taller / 2})`
        );
      else cluster.element.removeAttribute('transform');
      return;
    }
    for (const rect of cluster.rects) {
      rect.element.setAttribute('x', String(rect.x + dx));
      rect.element.setAttribute('y', String(rect.y + dy));
      rect.element.setAttribute('width', String(Math.max(0, rect.width + wider)));
      rect.element.setAttribute('height', String(Math.max(0, rect.height + taller)));
    }
    const label = translation(cluster.labelTransform);
    if (label)
      cluster.label?.setAttribute(
        'transform',
        `translate(${label.x + dx + wider / 2}, ${label.y + dy})`
      );
  };

  const drawn = new Map<GraphEdge, string>();
  const update: GraphUpdater = (offsets, leaving = new Set()) => {
    const frames = fitClusters(offsets, leaving);
    const boxOf = (item: Cluster | GraphNode): Box =>
      isCluster(item) ? (frames.get(item) ?? item.box) : moved(item.box, offsets[item.key] ?? ZERO);
    for (const edge of edges) {
      const from = boxOf(edge.from);
      const to = boxOf(edge.to);
      // While one node is dragged most links stay where they are.
      const state = [from, to].map((box) => [box.x, box.y, box.width, box.height].join()).join(' ');
      if (drawn.get(edge) === state) continue;
      drawn.set(edge, state);
      const shift = (item: Cluster | GraphNode, next: Box): Point => {
        const before = centerOf(item.box);
        const after = centerOf(next);
        return { x: after.x - before.x, y: after.y - before.y };
      };
      const fromShift = shift(edge.from, from);
      const toShift = shift(edge.to, to);
      const close = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 0.01;
      const still = close(fromShift, ZERO) && close(toShift, ZERO);
      const together = close(fromShift, toShift);
      const reshaped =
        edge.from === edge.to ||
        together ||
        (engine !== 'elk' && keepsShape(edge.from.box, edge.to.box, from, to));
      const kept = !still && reshaped ? deformPath(edge.original, fromShift, toShift) : undefined;

      let d: string;
      let middle: Point | undefined;
      if (still || kept) {
        d = kept ?? edge.original;
        middle = edge.label && {
          x: edge.label.position.x + (fromShift.x + toShift.x) / 2,
          y: edge.label.position.y + (fromShift.y + toShift.y) / 2
        };
        for (const terminal of edge.terminals) {
          const offset = terminal.end === 'from' ? fromShift : toShift;
          place(terminal, {
            x: terminal.position.x + offset.x,
            y: terminal.position.y + offset.y
          });
        }
      } else {
        const local = (box: Box): Box => moved(box, edge.origin);
        if (engine === 'elk')
          d = roundedRelationshipPath(
            trimEnds(
              routeErRelationship(local(from), local(to), edge.lane, edge.from === edge.to),
              edge.startGap,
              edge.endGap
            )
          );
        else {
          const curve = connectBoxes(local(from), local(to), {
            endGap: edge.endGap,
            lane: edge.lane,
            startGap: edge.startGap
          });
          d = curvePath(curve);
          middle = curveMiddle(curve);
        }
      }
      edge.path.setAttribute('d', d);
      // The wide invisible copy that makes links easy to click is added later on.
      const hit = edge.path.nextElementSibling;
      if (hit?.hasAttribute('data-ve-hit')) hit.setAttribute('d', d);
      if (still || kept) {
        if (edge.label && middle) place(edge.label, middle);
        continue;
      }
      const length = edge.path.getTotalLength();
      const at = (position: number) => edge.path.getPointAtLength(position);
      if (edge.label) place(edge.label, middle ?? at(length / 2));
      for (const terminal of edge.terminals) {
        const reach = Math.min(length / 3, 24);
        const near = at(terminal.end === 'from' ? 0 : length);
        const point = at(terminal.end === 'from' ? reach : length - reach);
        const run = Math.hypot(point.x - near.x, point.y - near.y) || 1;
        place(terminal, {
          x: point.x - ((point.y - near.y) / run) * 14,
          y: point.y + ((point.x - near.x) / run) * 14
        });
      }
    }
  };
  return update;
};
