import type { PanZoomState } from '$/util/panZoom';
import { erEdgeUpdater } from './erEdges';
import { elementBounds } from './canvasGraph';
import { drawArrangeGroups } from './arrangeGroups';
import type { Box } from './edgeGeometry';
import { clusterId, clusterMembers, clustersOf, graphUpdater } from './graphEdges';
import {
  emptyVisualLayout,
  isVisualLayoutSupported,
  visualNodeElements,
  visualNodeKey,
  visualTransform,
  type LayoutEngine,
  type VisualLayout
} from './layout';

interface DragOptions {
  getLayout?: () => VisualLayout;
  /** Whether dropping a node on a group (or out of one) can change where it belongs. */
  canRegroup?: () => boolean;
  /**
   * Nodes were dropped in another group (`null`: outside every group). Returns whether that
   * was handled, in which case the nodes keep the position the new arrangement gives them.
   */
  onRegroup?: (keys: string[], group: string | null) => boolean;
  selection?: (key: string) => string[];
  snap?: () => boolean;
  onGuides?: (guides: { x?: number; y?: number }) => void;
  diagramType?: string;
  editable: boolean;
  engine: LayoutEngine;
  layout?: VisualLayout;
  onChange?: (layout: VisualLayout) => void;
  panZoomState: PanZoomState;
  rough: boolean;
  svg?: SVGSVGElement;
}

interface GroupFrame {
  box: Box;
  id: string;
  members: string[];
}

interface ActiveDrag {
  center: { x: number; y: number };
  /** Group frames as they were when the drag began; empty when nodes cannot change group. */
  frames: GroupFrame[];
  home?: GroupFrame;
  over?: GroupFrame;
  regrouping: boolean;
  size: { height: number; width: number };
  group: {
    key: string;
    element: SVGGElement;
    baseTransform: string;
    offset: { x: number; y: number };
  }[];
  delta: { x: number; y: number };
  baseTransform: string;
  element: SVGGElement;
  key: string;
  start: DOMPoint;
  startOffset: { x: number; y: number };
  pointerStart: { x: number; y: number };
  moved: boolean;
  pointerId: number;
  wasPanEnabled: boolean;
}

const pointFromEvent = (svg: SVGSVGElement, event: PointerEvent): DOMPoint | undefined => {
  const viewport =
    (svg.querySelector('.svg-pan-zoom_viewport') as SVGGraphicsElement | null) ?? svg;
  const matrix = viewport.getScreenCTM();
  if (!matrix) return undefined;
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  try {
    return point.matrixTransform(matrix.inverse());
  } catch {
    return undefined;
  }
};

const appliers = new WeakMap<SVGSVGElement, (layout: VisualLayout) => void>();

/** Moves the nodes of a drawing to the positions of `layout`, without running Mermaid again. */
export const applyVisualLayout = (svg: SVGSVGElement, layout: VisualLayout): boolean => {
  const apply = appliers.get(svg);
  apply?.(layout);
  return Boolean(apply);
};

const area = (box: Box): number => box.width * box.height;
const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The group a dragged node would belong to if it were dropped now. */
const groupUnder = (drag: ActiveDrag): GroupFrame | undefined => {
  const x = drag.center.x + drag.delta.x;
  const y = drag.center.y + drag.delta.y;
  const { frames, home, size } = drag;
  let over: GroupFrame | undefined;
  for (const frame of frames) {
    const { box } = frame;
    const inside = x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
    if (inside && (!over || area(box) < area(over.box))) over = frame;
  }
  // A node that still touches its own group stays in it: only a clear move changes the code.
  const touches =
    home && overlaps(home.box, { ...size, x: x - size.width / 2, y: y - size.height / 2 });
  const parent = over && home && home.members.every((key) => over.members.includes(key));
  return touches && (!over || parent) ? home : over;
};

export const setupVisualDragging = ({
  canRegroup,
  diagramType,
  editable,
  engine,
  getLayout,
  layout: currentLayout,
  onChange,
  onRegroup,
  panZoomState,
  rough,
  svg,
  selection,
  snap,
  onGuides
}: DragOptions): (() => void) => {
  if (!svg || rough || !isVisualLayoutSupported(diagramType)) {
    return () => undefined;
  }
  let layout = currentLayout?.engine === engine ? currentLayout : emptyVisualLayout(engine);
  const isEr = diagramType?.startsWith('er') ?? false;
  const updateEr = isEr ? erEdgeUpdater(svg) : undefined;
  const updateGraph = isEr ? undefined : graphUpdater(svg, engine);
  const updateEdges = (
    offsets: VisualLayout['offsets'],
    routes?: VisualLayout['edgeRoutes'],
    leaving?: ReadonlySet<string>
  ): void => {
    updateEr?.(offsets, routes);
    updateGraph?.(offsets, leaving);
  };
  for (const node of visualNodeElements(svg)) {
    const baseTransform =
      node.getAttribute('data-visual-base-transform') ?? node.getAttribute('transform') ?? '';
    const key = visualNodeKey(node);
    node.setAttribute('data-visual-base-transform', baseTransform);
    if (key) {
      node.setAttribute('data-visual-node', key);
      if (editable && onChange) {
        node.style.cursor = 'grab';
        node.style.touchAction = 'none';
      }
    }
  }
  const apply = (next: VisualLayout): void => {
    layout = next.engine === engine ? next : emptyVisualLayout(engine);
    for (const node of visualNodeElements(svg)) {
      const key = visualNodeKey(node);
      if (key)
        node.setAttribute(
          'transform',
          visualTransform(
            node.getAttribute('data-visual-base-transform') ?? '',
            layout.offsets[key]
          )
        );
    }
    updateEdges(layout.offsets, layout.edgeRoutes);
    drawArrangeGroups(svg, layout);
  };
  apply(layout);
  appliers.set(svg, apply);
  if (!editable || !onChange) return () => undefined;
  for (const frame of svg.querySelectorAll<SVGGElement>('g.clusters > g')) {
    const id = clusterId(svg, frame);
    if (!clusterMembers(svg, id).length) continue;
    frame.setAttribute('data-visual-cluster', id);
    frame.style.cursor = 'grab';
    frame.style.touchAction = 'none';
  }

  let active: ActiveDrag | undefined;
  const handleDown = (event: PointerEvent): void => {
    // A second finger changes the gesture into pinch-to-zoom, cancelling a node move.
    if (event.pointerType === 'touch' && !event.isPrimary) {
      finish(undefined, false);
      return;
    }
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      event.shiftKey ||
      active ||
      panZoomState.isSpacePanning
    )
      return;
    const target = event.target as Element | null;
    const node = target?.closest<SVGGElement>('[data-visual-node]');
    // Dragging the frame of a group moves everything in it.
    const frame = node ? null : target?.closest<SVGGElement>('[data-visual-cluster]');
    const element = node ?? frame;
    const members = frame
      ? clusterMembers(svg, frame.getAttribute('data-visual-cluster') ?? '')
      : [];
    const key = node?.getAttribute('data-visual-node') ?? members[0];
    const start = pointFromEvent(svg, event);
    if (!element || !key || !start) return;
    layout = getLayout?.() ?? layout;
    event.stopPropagation();
    const keys = frame ? members : (selection?.(key) ?? [key]);
    const bounds = elementBounds(element, panZoomState.viewport() ?? svg);
    const frames = !frame && canRegroup?.() ? clustersOf(svg) : [];
    active = {
      baseTransform: element.getAttribute('data-visual-base-transform') ?? '',
      center: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      delta: { x: 0, y: 0 },
      element,
      frames,
      group: visualNodeElements(svg).flatMap((node) => {
        const id = visualNodeKey(node);
        return id && keys.includes(id)
          ? [
              {
                baseTransform: node.getAttribute('data-visual-base-transform') ?? '',
                element: node,
                key: id,
                offset: layout.offsets[id] ?? { x: 0, y: 0 }
              }
            ]
          : [];
      }),
      home: frames
        .filter((candidate) => candidate.members.includes(key))
        .sort((a, b) => area(a.box) - area(b.box))[0],
      key,
      moved: false,
      pointerId: event.pointerId,
      pointerStart: { x: event.clientX, y: event.clientY },
      regrouping: false,
      size: { height: bounds.height, width: bounds.width },
      start,
      startOffset: layout.offsets[key] ?? { x: 0, y: 0 },
      wasPanEnabled: panZoomState.isPanEnabled
    };
    panZoomState.setPanEnabled(false);
  };
  const handleMove = (event: PointerEvent): void => {
    if (!active || active.pointerId !== event.pointerId) return;
    if (!active.moved) {
      if (
        Math.hypot(event.clientX - active.pointerStart.x, event.clientY - active.pointerStart.y) < 5
      )
        return;
      active.moved = true;
      active.element.setPointerCapture(event.pointerId);
      active.element.style.cursor = 'grabbing';
    }
    event.preventDefault();
    const point = pointFromEvent(svg, event);
    if (!point) return;
    let x = point.x - active.start.x,
      y = point.y - active.start.y;
    if (snap?.()) {
      x = Math.round((active.center.x + x) / 20) * 20 - active.center.x;
      y = Math.round((active.center.y + y) / 20) * 20 - active.center.y;
      onGuides?.({ x: active.center.x + x, y: active.center.y + y });
    }
    active.delta = { x, y };
    const offsets = { ...layout.offsets };
    for (const node of active.group) {
      offsets[node.key] = { x: node.offset.x + x, y: node.offset.y + y };
      node.element.setAttribute(
        'transform',
        visualTransform(node.baseTransform, offsets[node.key])
      );
    }
    if (active.frames.length) {
      const over = groupUnder(active);
      active.over = over;
      active.regrouping = over !== active.home;
      highlight(active.regrouping ? over?.id : undefined);
    }
    updateEdges(
      offsets,
      layout.edgeRoutes,
      active.regrouping ? new Set(active.group.map((node) => node.key)) : undefined
    );
    drawArrangeGroups(svg, layout);
  };
  const highlight = (id?: string): void => {
    for (const frame of svg.querySelectorAll('[data-visual-cluster]'))
      frame.classList.toggle(
        'canvas-drop-target',
        id !== undefined && frame.getAttribute('data-visual-cluster') === id
      );
  };
  const finish = (event: PointerEvent | undefined, commit: boolean): void => {
    if (!active || (event && active.pointerId !== event.pointerId)) return;
    const drag = active;
    active = undefined;
    onGuides?.({});
    highlight();
    if (drag.element.hasPointerCapture(drag.pointerId))
      drag.element.releasePointerCapture(drag.pointerId);
    drag.element.style.cursor = 'grab';
    panZoomState.setPanEnabled(drag.wasPanEnabled);
    if (!drag.moved) return;
    const point = event ? pointFromEvent(svg, event) : undefined;
    if (!commit || !point) {
      for (const node of drag.group)
        node.element.setAttribute('transform', visualTransform(node.baseTransform, node.offset));
      updateEdges(layout.offsets, layout.edgeRoutes);
      drawArrangeGroups(svg, layout);
      return;
    }
    if (
      drag.regrouping &&
      onRegroup?.(
        drag.group.map((node) => node.key),
        drag.over?.id ?? null
      )
    )
      return;
    layout = {
      ...layout,
      mode: 'manual',
      offsets: {
        ...layout.offsets,
        ...Object.fromEntries(
          drag.group.map((node) => [
            node.key,
            { x: node.offset.x + drag.delta.x, y: node.offset.y + drag.delta.y }
          ])
        )
      }
    };
    onChange(layout);
  };
  const handleUp = (event: PointerEvent): void => finish(event, true);
  const handleCancel = (event: PointerEvent): void => finish(event, false);
  const handleBlur = (): void => finish(undefined, false);
  svg.addEventListener('pointerdown', handleDown, true);
  svg.addEventListener('pointermove', handleMove, true);
  window.addEventListener('pointerup', handleUp, true);
  window.addEventListener('pointercancel', handleCancel, true);
  window.addEventListener('blur', handleBlur);
  return () => {
    if (active) {
      for (const node of active.group)
        node.element.setAttribute('transform', visualTransform(node.baseTransform, node.offset));
      panZoomState.setPanEnabled(active.wasPanEnabled);
    }
    svg.removeEventListener('pointerdown', handleDown, true);
    svg.removeEventListener('pointermove', handleMove, true);
    window.removeEventListener('pointerup', handleUp, true);
    window.removeEventListener('pointercancel', handleCancel, true);
    window.removeEventListener('blur', handleBlur);
  };
};
