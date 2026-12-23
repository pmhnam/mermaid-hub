/** Path arithmetic for links that follow the nodes they connect. No DOM access. */
import type { VisualLayoutOffset as Point } from './layout';

export interface Box {
  height: number;
  width: number;
  x: number;
  y: number;
}

interface PathCommand {
  letter: string;
  points: Point[];
}

export const centerOf = (box: Box): Point => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2
});

export const contains = (box: Box, point: Point): boolean =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

/** Distance from a point to a box, 0 inside it. */
export const distanceTo = (box: Box, point: Point): number =>
  Math.hypot(
    Math.max(box.x - point.x, 0, point.x - box.x - box.width),
    Math.max(box.y - point.y, 0, point.y - box.y - box.height)
  );

/** Commands made of absolute points. Mermaid only draws links with these. */
const parsePath = (d: string): PathCommand[] | undefined => {
  const commands: PathCommand[] = [];
  for (const match of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const [, letter, rest] = match;
    if (!'MLCQSTZ'.includes(letter)) return undefined;
    const numbers = (rest.match(/-?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    if (numbers.length % 2) return undefined;
    const points: Point[] = [];
    for (let i = 0; i < numbers.length; i += 2) points.push({ x: numbers[i], y: numbers[i + 1] });
    commands.push({ letter, points });
  }
  return commands.length ? commands : undefined;
};

/**
 * Moves the two ends of a path by different amounts and spreads the difference over the
 * points in between, so the link keeps the shape Mermaid gave it.
 */
export const deformPath = (d: string, from: Point, to: Point): string | undefined => {
  const commands = parsePath(d);
  if (!commands) return undefined;
  const points = commands.flatMap((command) => command.points);
  if (points.length < 2) return undefined;
  const first = points[0];
  const last = points[points.length - 1];
  const strokes = commands.filter((command) => command.letter === 'M').length;
  let position: (index: number) => number;
  if (strokes > 1) {
    // Hand-drawn links go back and forth: place each point by how far along the link it is.
    const chord = { x: last.x - first.x, y: last.y - first.y };
    const square = chord.x ** 2 + chord.y ** 2 || 1;
    position = (index) =>
      Math.min(
        1,
        Math.max(
          0,
          ((points[index].x - first.x) * chord.x + (points[index].y - first.y) * chord.y) / square
        )
      );
  } else {
    const lengths = [0];
    for (let i = 1; i < points.length; i += 1)
      lengths.push(
        lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y)
      );
    const total = lengths[lengths.length - 1] || 1;
    position = (index) => lengths[index] / total;
  }
  let index = 0;
  return commands
    .map(
      ({ letter, points: own }) =>
        letter +
        own
          .map((point) => {
            const t = position(index);
            index += 1;
            const x = point.x + from.x + (to.x - from.x) * t;
            const y = point.y + from.y + (to.y - from.y) * t;
            return `${round(x)},${round(y)}`;
          })
          .join(' ')
    )
    .join('');
};

const round = (value: number): number => Math.round(value * 1000) / 1000;

/** Whether the nodes still sit roughly the way they did, so the original shape still fits. */
export const keepsShape = (from: Box, to: Box, nextFrom: Box, nextTo: Box): boolean => {
  const vector = (a: Box, b: Box): Point => {
    const start = centerOf(a);
    const end = centerOf(b);
    return { x: end.x - start.x, y: end.y - start.y };
  };
  const before = vector(from, to);
  const after = vector(nextFrom, nextTo);
  const lengths = Math.hypot(before.x, before.y) * Math.hypot(after.x, after.y);
  if (!lengths) return false;
  const cosine = (before.x * after.x + before.y * after.y) / lengths;
  const gap = Math.max(
    Math.abs(after.x) - (nextFrom.width + nextTo.width) / 2,
    Math.abs(after.y) - (nextFrom.height + nextTo.height) / 2
  );
  return cosine > Math.cos((40 * Math.PI) / 180) && gap > 12;
};

export interface Curve {
  control1: Point;
  control2: Point;
  end: Point;
  start: Point;
}

/** Point half way along a curve, where its label goes. */
export const curveMiddle = ({ control1, control2, end, start }: Curve): Point => ({
  x: (start.x + 3 * control1.x + 3 * control2.x + end.x) / 8,
  y: (start.y + 3 * control1.y + 3 * control2.y + end.y) / 8
});

/**
 * A fresh curve between two boxes, leaving and entering through the middle of the sides
 * that face each other. The middle of a side lies on the outline of every shape, including
 * circles and diamonds. `lane` separates links that join the same two nodes.
 */
export const connectBoxes = (
  from: Box,
  to: Box,
  { endGap = 0, lane = 0, startGap = 0 }: { endGap?: number; lane?: number; startGap?: number } = {}
): Curve => {
  const a = centerOf(from);
  const b = centerOf(to);
  const gapX = Math.abs(a.x - b.x) - (from.width + to.width) / 2;
  const gapY = Math.abs(a.y - b.y) - (from.height + to.height) / 2;
  const vertical = gapY >= gapX;
  const sign = vertical ? (b.y >= a.y ? 1 : -1) : b.x >= a.x ? 1 : -1;
  const limit = (size: number) => Math.max(-size / 4, Math.min(size / 4, lane));
  const start = vertical
    ? { x: a.x + limit(from.width), y: a.y + sign * (from.height / 2 + startGap) }
    : { x: a.x + sign * (from.width / 2 + startGap), y: a.y + limit(from.height) };
  const end = vertical
    ? { x: b.x + limit(to.width), y: b.y - sign * (to.height / 2 + endGap) }
    : { x: b.x - sign * (to.width / 2 + endGap), y: b.y + limit(to.height) };
  const reach = Math.max(20, Math.abs(vertical ? end.y - start.y : end.x - start.x) / 2);
  return vertical
    ? {
        control1: { x: start.x, y: start.y + sign * reach },
        control2: { x: end.x, y: end.y - sign * reach },
        end,
        start
      }
    : {
        control1: { x: start.x + sign * reach, y: start.y },
        control2: { x: end.x - sign * reach, y: end.y },
        end,
        start
      };
};

export const curvePath = ({ control1, control2, end, start }: Curve): string =>
  `M${[start, control1, control2, end]
    .map((point) => `${round(point.x)},${round(point.y)}`)
    .join(' ')
    .replace(' ', 'C')}`;

/** Shortens both ends of a polyline to leave room for arrowheads. */
export const trimEnds = (points: Point[], startGap: number, endGap: number): Point[] => {
  if (points.length < 2) return points;
  const pull = (end: Point, towards: Point, gap: number): Point => {
    const length = Math.hypot(towards.x - end.x, towards.y - end.y);
    const ratio = length ? Math.min(gap, length / 2) / length : 0;
    return {
      x: end.x + (towards.x - end.x) * ratio,
      y: end.y + (towards.y - end.y) * ratio
    };
  };
  const result = [...points];
  result[0] = pull(points[0], points[1], startGap);
  result[result.length - 1] = pull(points[points.length - 1], points[points.length - 2], endGap);
  return result;
};

/**
 * Space a link keeps from its node for the arrowhead. Mermaid shortens the link by a
 * different amount for each marker.
 */
export const markerGap = (marker: string | null): number => {
  if (!marker) return 0;
  if (/extension|composition|aggregation/i.test(marker)) return 18;
  if (/lollipop/i.test(marker)) return 13.5;
  if (/dependency/i.test(marker)) return 6;
  return /point|cross|circle/i.test(marker) ? 4 : 0;
};

/** Smallest box around `boxes` with the given space left on each side. */
export const fitAround = (
  boxes: Box[],
  padding: { bottom: number; left: number; right: number; top: number }
): Box => {
  const x = Math.min(...boxes.map((box) => box.x)) - padding.left;
  const y = Math.min(...boxes.map((box) => box.y)) - padding.top;
  return {
    height: Math.max(...boxes.map((box) => box.y + box.height)) + padding.bottom - y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) + padding.right - x,
    x,
    y
  };
};
