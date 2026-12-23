/** Small outline drawings of the flowchart shapes, for a 32 × 24 box. */

export const SHAPE_ICON_BOX = '0 0 32 24';

const RECT = 'M4 5h24v14H4z';
const DOC = 'M4 5h24v12c-4-2.5-8-2.5-12 0s-8 2.5-12 0z';
const CYLINDER =
  'M7 6.5c0-1.7 4-3 9-3s9 1.3 9 3-4 3-9 3-9-1.3-9-3z M7 6.5v11c0 1.7 4 3 9 3s9-1.3 9-3v-11';
const circle = (radius: number): string =>
  `M${16 + radius} 12a${radius} ${radius} 0 1 1-${radius * 2} 0 ${radius} ${radius} 0 0 1 ${radius * 2} 0z`;

/** Keyed by the shape ids of `edit/shapes.ts`. */
export const SHAPE_ICONS: Record<string, string> = {
  bang: 'M16 3l2.2 4 4.3-2-.6 4.6 5 .6-3.6 3 3.2 3.6-4.7.6.4 4.4-4-2.4L16 21.6l-2.2-3.2-4 2.4.4-4.4-4.7-.6 3.2-3.6-3.6-3 5-.6L9.5 5l4.3 2z',
  bolt: 'M19 3l-9 10h6l-3 8 9-10h-6z',
  'bow-rect': 'M9 6h19c-3 3-3 9 0 12H9c-4 0-5-3-5-6s1-6 5-6z',
  brace: 'M12 4c-3 0-3 2-3 4s0 4-3 4c3 0 3 2 3 4s0 4 3 4 M16 9h9 M16 15h7',
  'brace-r': 'M20 4c3 0 3 2 3 4s0 4 3 4c-3 0-3 2-3 4s0 4-3 4 M7 9h9 M9 15h7',
  braces:
    'M10 4c-2.6 0-2.6 2-2.6 4s0 4-2.6 4c2.6 0 2.6 2 2.6 4s0 4 2.6 4 M22 4c2.6 0 2.6 2 2.6 4s0 4 2.6 4c-2.6 0-2.6 2-2.6 4s0 4-2.6 4 M13 10h6 M13 14h6',
  circle: circle(9),
  cloud: 'M10 18a4.5 4.5 0 0 1-.8-8.9A6.5 6.5 0 0 1 21.6 8 5 5 0 0 1 22.5 18z',
  'cross-circ': `${circle(9)} M9.6 5.6l12.8 12.8 M22.4 5.6L9.6 18.4`,
  'curv-trap': 'M10 5h13a7 7 0 0 1 0 14H10l-6-7z',
  cylinder: CYLINDER,
  datastore: 'M4 6h24 M4 18h24',
  delay: 'M5 5h14a7 7 0 0 1 0 14H5z',
  diamond: 'M16 2.5L25.5 12 16 21.5 6.5 12z',
  'div-rect': `${RECT} M4 9h24`,
  doc: DOC,
  docs: 'M4 9h19v10c-3.2-2-6.3-2-9.5 0S7.2 21 4 19z M6.5 9V6.2h19v9.6c-.8-.4-1.6-.7-2.5-.8 M9 6.2V3.4h19v9.6c-.8-.4-1.6-.7-2.5-.8',
  'double-circle': `${circle(9.5)} ${circle(6.5)}`,
  'f-circ': circle(5),
  flag: 'M4 6h24v12H4l5-6z',
  'flip-tri': 'M6 4h20L16 20z',
  fork: 'M5 10.5h22v3H5z',
  'fr-circ': `${circle(8)} ${circle(4)}`,
  'h-cyl':
    'M8 6h16c1.9 0 3.5 2.7 3.5 6s-1.6 6-3.5 6H8c-1.9 0-3.5-2.7-3.5-6S6.1 6 8 6z M24 6c-1.9 0-3.5 2.7-3.5 6s1.6 6 3.5 6',
  hexagon: 'M9 5h14l5 7-5 7H9l-5-7z',
  hourglass: 'M9 4h14L9 20h14z',
  'lin-cyl': `${CYLINDER} M7 9.5c0 1.7 4 3 9 3s9-1.3 9-3`,
  'lin-doc': `${DOC} M7.5 5v13.6`,
  'lin-rect': `${RECT} M7.5 5v14`,
  'notch-pent': 'M9 5h14l5 5v9H4v-9z',
  'notch-rect': 'M9 5h19v14H4v-9z',
  'paper-tape': 'M4 6c4 2.5 8 2.5 12 0s8-2.5 12 0v12c-4-2.5-8-2.5-12 0s-8 2.5-12 0z',
  parallelogram: 'M9 6h19l-5 12H4z',
  'parallelogram-alt': 'M4 6h19l5 12H9z',
  rect: RECT,
  rounded: 'M8 5h16a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z',
  'sl-rect': 'M4 10l24-5v14H4z',
  'sm-circ': circle(5),
  'st-rect': 'M4 9.5h18.5V20H4z M6.8 9.5V6.7h18.5v10.5h-2.8 M9.6 6.7V4h18.4v10.5h-2.7',
  stadium: 'M10 6h12a6 6 0 0 1 0 12H10a6 6 0 0 1 0-12z',
  subroutine: `${RECT} M8 5v14 M24 5v14`,
  'tag-doc': `${DOC} M20 16l8-5`,
  'tag-rect': `${RECT} M21 19l7-6`,
  text: 'M10.5 6.5h11 M16 6.5v11.5',
  trapezoid: 'M9 6h14l5 12H4z',
  'trapezoid-alt': 'M4 6h24l-5 12H9z',
  tri: 'M16 4l10 16H6z',
  'win-pane': `${RECT} M8 5v14 M4 9h24`
};

/** Shapes Mermaid draws solid. */
export const SOLID_SHAPES = new Set(['f-circ', 'fork']);
