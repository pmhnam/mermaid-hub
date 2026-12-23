import type { VisualLayoutOffset as Point } from './layout';

export interface EntityBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const portOffset = (lane: number, size: number): number =>
  Math.max(-size / 3, Math.min(size / 3, lane));

/** Reconnect moved rectangles with orthogonal segments and ports on their borders. */
export const routeErRelationship = (
  from: EntityBounds,
  to: EntityBounds,
  lane = 0,
  self = false,
  waypoints: Point[] = []
): Point[] => {
  if (waypoints.length) return routeThroughWaypoints(from, to, waypoints, self);
  const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  const gapX = Math.abs(a.x - b.x) - (from.width + to.width) / 2;
  const gapY = Math.abs(a.y - b.y) - (from.height + to.height) / 2;
  let points: Point[];
  if (self) {
    const x = from.x + from.width;
    const outside = x + 35 + Math.abs(lane);
    points = [
      { x, y: a.y - from.height / 4 },
      { x: outside, y: a.y - from.height / 4 },
      { x: outside, y: a.y + from.height / 4 },
      { x, y: a.y + from.height / 4 }
    ];
  } else if (gapX >= 24 && (gapY < 24 || Math.abs(a.x - b.x) >= Math.abs(a.y - b.y))) {
    const sign = b.x >= a.x ? 1 : -1;
    const start = { x: a.x + (sign * from.width) / 2, y: a.y + portOffset(lane, from.height) };
    const end = { x: b.x - (sign * to.width) / 2, y: b.y + portOffset(lane, to.height) };
    const x = (start.x + end.x) / 2;
    points = [start, { x, y: start.y }, { x, y: end.y }, end];
  } else if (gapY >= 24) {
    const sign = b.y >= a.y ? 1 : -1;
    const start = { x: a.x + portOffset(lane, from.width), y: a.y + (sign * from.height) / 2 };
    const end = { x: b.x + portOffset(lane, to.width), y: b.y - (sign * to.height) / 2 };
    const y = (start.y + end.y) / 2;
    points = [start, { x: start.x, y }, { x: end.x, y }, end];
  } else {
    // Close/overlapping entities: route outside both instead of through either box.
    const start = { x: from.x + from.width, y: a.y + portOffset(lane, from.height) };
    const end = { x: to.x + to.width, y: b.y + portOffset(lane, to.height) };
    const x = Math.max(start.x, end.x) + 35 + Math.abs(lane);
    points = [start, { x, y: start.y }, { x, y: end.y }, end];
  }
  return simplifyRoute(points);
};

// Remove repeated and collinear vertices before rounding corners.
const simplifyRoute = (points: Point[]): Point[] => {
  const result: Point[] = [];
  for (const point of points) {
    const previous = result.at(-1);
    if (previous?.x === point.x && previous.y === point.y) continue;
    const before = result.at(-2);
    if (
      before &&
      previous &&
      ((before.x === previous.x &&
        previous.x === point.x &&
        (previous.y - before.y) * (point.y - previous.y) >= 0) ||
        (before.y === previous.y &&
          previous.y === point.y &&
          (previous.x - before.x) * (point.x - previous.x) >= 0))
    )
      result.pop();
    result.push(point);
  }
  return result;
};

interface Port {
  direction: Point;
  point: Point;
}

const portTowards = (box: EntityBounds, target: Point, flipped = false): Port => {
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const dx = target.x - center.x,
    dy = target.y - center.y;
  const clamp = (value: number, start: number, size: number): number => {
    const padding = Math.min(12, size / 4);
    return Math.max(start + padding, Math.min(start + size - padding, value));
  };
  const beside = Math.abs(dx) > box.width / 2;
  const beyond = Math.abs(dy) > box.height / 2;
  const sideways = Math.abs(dx) / Math.max(box.width, 1) >= Math.abs(dy) / Math.max(box.height, 1);
  // Both sides face a target that lies diagonally from the box, so either can be used.
  if (flipped && beside && beyond ? !sideways : sideways) {
    const sign = dx >= 0 ? 1 : -1;
    return {
      direction: { x: sign, y: 0 },
      point: { x: center.x + (sign * box.width) / 2, y: clamp(target.y, box.y, box.height) }
    };
  }
  const sign = dy >= 0 ? 1 : -1;
  return {
    direction: { x: 0, y: sign },
    point: { x: clamp(target.x, box.x, box.width), y: center.y + (sign * box.height) / 2 }
  };
};

/** Whether a line runs back over itself, which looks like a spike instead of a bend. */
const doublesBack = (points: Point[]): boolean =>
  points.some((point, index) => {
    const before = points[index - 1];
    const after = points[index + 1];
    if (!before || !after) return false;
    return (
      (before.x === point.x &&
        point.x === after.x &&
        (point.y - before.y) * (after.y - point.y) < 0) ||
      (before.y === point.y &&
        point.y === after.y &&
        (point.x - before.x) * (after.x - point.x) < 0)
    );
  });

const routeThroughWaypoints = (
  from: EntityBounds,
  to: EntityBounds,
  waypoints: Point[],
  self: boolean
): Point[] => {
  const last = waypoints[waypoints.length - 1];
  const start = portTowards(from, waypoints[0]);
  const end = portTowards(to, last);
  if (self && start.point.x === end.point.x && start.point.y === end.point.y) {
    if (start.direction.x) {
      start.point.y = from.y + from.height / 4;
      end.point.y = from.y + (from.height * 3) / 4;
    } else {
      start.point.x = from.x + from.width / 4;
      end.point.x = from.x + (from.width * 3) / 4;
    }
  }
  const stub = ({ direction, point }: Port, length = 24): Point => ({
    x: point.x + direction.x * length,
    y: point.y + direction.y * length
  });
  /** The straight part at a port ends at the bend when that is closer. */
  const reach = ({ direction, point }: Port, bend: Point): number =>
    Math.min(24, Math.abs(direction.x ? bend.x - point.x : bend.y - point.y));
  const build = (first: Port, final: Port, lengths?: [number, number]): Point[] => {
    const points = [first.point, stub(first, lengths?.[0])];
    let horizontal = first.direction.x !== 0;
    const connect = (point: Point, horizontalFirst: boolean): void => {
      const previous = points[points.length - 1];
      points.push(
        horizontalFirst ? { x: point.x, y: previous.y } : { x: previous.x, y: point.y },
        point
      );
    };
    for (const waypoint of waypoints) {
      const previous = points[points.length - 1];
      connect(waypoint, horizontal);
      if (previous.x !== waypoint.x && previous.y !== waypoint.y) horizontal = !horizontal;
      else if (previous.x !== waypoint.x) horizontal = true;
      else if (previous.y !== waypoint.y) horizontal = false;
    }
    connect(stub(final, lengths?.[1]), final.direction.y !== 0);
    points.push(final.point);
    return simplifyRoute(points);
  };
  const route = build(start, end);
  if (self || !doublesBack(route)) return route;
  // A bend beside both entities: leave them on that side, around whatever lies between them.
  const first = portTowards(from, waypoints[0], true);
  const final = portTowards(to, last, true);
  const around = build(first, final, [reach(first, waypoints[0]), reach(final, last)]);
  return doublesBack(around) ? route : around;
};

const distance = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);
const towards = (a: Point, b: Point, length: number): Point => {
  const ratio = length / distance(a, b);
  return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
};

export const roundedRelationshipPath = (points: Point[]): string => {
  if (points.length < 2) return '';
  let path = `M${points[0].x},${points[0].y}`;
  for (let index = 1; index < points.length - 1; index++) {
    const point = points[index];
    const radius = Math.min(
      8,
      distance(point, points[index - 1]) / 2,
      distance(point, points[index + 1]) / 2
    );
    const entry = towards(point, points[index - 1], radius);
    const exit = towards(point, points[index + 1], radius);
    path += ` L${entry.x},${entry.y} Q${point.x},${point.y} ${exit.x},${exit.y}`;
  }
  const end = points[points.length - 1];
  return `${path} L${end.x},${end.y}`;
};
