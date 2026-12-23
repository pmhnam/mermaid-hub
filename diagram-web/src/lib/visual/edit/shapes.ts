/** Flowchart node shapes: how each one is written, named and grouped in the shape picker. */

export type ShapeCategory = 'Basic' | 'Process' | 'Technical';

interface ShapeBase {
  /** Names of the shape in the `@{ shape: ... }` form; the first one is written. */
  at: string[];
  category: ShapeCategory;
  id: string;
  label: string;
}

/** Shapes with a bracket form, such as `A[Label]`. */
export interface BracketShape extends ShapeBase {
  close: string;
  open: string;
}

export type FlowShape = BracketShape | ShapeBase;

export const SHAPES: BracketShape[] = [
  {
    at: ['rect', 'rectangle', 'process', 'proc'],
    category: 'Basic',
    close: ']',
    id: 'rect',
    label: 'Rectangle',
    open: '['
  },
  {
    at: ['rounded', 'event'],
    category: 'Basic',
    close: ')',
    id: 'rounded',
    label: 'Rounded',
    open: '('
  },
  {
    at: ['stadium', 'pill', 'terminal'],
    category: 'Basic',
    close: '])',
    id: 'stadium',
    label: 'Start / end',
    open: '(['
  },
  {
    at: ['diam', 'diamond', 'decision', 'question'],
    category: 'Basic',
    close: '}',
    id: 'diamond',
    label: 'Decision',
    open: '{'
  },
  {
    at: ['circle', 'circ'],
    category: 'Basic',
    close: '))',
    id: 'circle',
    label: 'Circle',
    open: '(('
  },
  {
    at: ['dbl-circ', 'double-circle'],
    category: 'Basic',
    close: ')))',
    id: 'double-circle',
    label: 'Double circle',
    open: '((('
  },
  {
    at: ['hex', 'hexagon', 'prepare'],
    category: 'Basic',
    close: '}}',
    id: 'hexagon',
    label: 'Hexagon',
    open: '{{'
  },
  {
    at: ['lean-r', 'lean-right', 'in-out'],
    category: 'Basic',
    close: '/]',
    id: 'parallelogram',
    label: 'Input / output',
    open: '[/'
  },
  {
    at: ['lean-l', 'lean-left', 'out-in'],
    category: 'Basic',
    close: '\\]',
    id: 'parallelogram-alt',
    label: 'Output / input',
    open: '[\\'
  },
  {
    at: ['trap-b', 'trapezoid', 'trapezoid-bottom', 'priority'],
    category: 'Basic',
    close: '\\]',
    id: 'trapezoid',
    label: 'Trapezoid',
    open: '[/'
  },
  {
    at: ['trap-t', 'inv-trapezoid', 'trapezoid-top', 'manual'],
    category: 'Basic',
    close: '/]',
    id: 'trapezoid-alt',
    label: 'Inverted trapezoid',
    open: '[\\'
  },
  { at: ['odd'], category: 'Basic', close: ']', id: 'flag', label: 'Flag', open: '>' },
  {
    at: ['subproc', 'subprocess', 'subroutine', 'fr-rect', 'framed-rectangle'],
    category: 'Process',
    close: ']]',
    id: 'subroutine',
    label: 'Subprocess',
    open: '[['
  },
  {
    at: ['cyl', 'cylinder', 'database', 'db'],
    category: 'Technical',
    close: ')]',
    id: 'cylinder',
    label: 'Database',
    open: '[('
  }
];

/** Shapes that only exist in the `@{ shape: ... }` form. Their id is the name that is written. */
const extended = (
  category: ShapeCategory,
  shapes: [id: string, label: string, ...aliases: string[]][]
): ShapeBase[] =>
  shapes.map(([id, label, ...aliases]) => ({ at: [id, ...aliases], category, id, label }));

export const EXTENDED_SHAPES: ShapeBase[] = [
  ...extended('Basic', [
    ['text', 'Text'],
    ['tri', 'Triangle', 'extract', 'triangle'],
    ['notch-rect', 'Card', 'card', 'notched-rectangle'],
    ['cloud', 'Cloud'],
    ['bang', 'Burst']
  ]),
  ...extended('Process', [
    ['lin-rect', 'Lined process', 'lin-proc', 'lined-process', 'lined-rectangle', 'shaded-process'],
    ['div-rect', 'Divided process', 'div-proc', 'divided-process', 'divided-rectangle'],
    ['st-rect', 'Multiple processes', 'procs', 'processes', 'stacked-rectangle'],
    ['tag-rect', 'Tagged process', 'tag-proc', 'tagged-process', 'tagged-rectangle'],
    ['sl-rect', 'Manual input', 'manual-input', 'sloped-rectangle'],
    ['flip-tri', 'Manual file', 'flipped-triangle', 'manual-file'],
    ['notch-pent', 'Loop limit', 'loop-limit', 'notched-pentagon'],
    ['hourglass', 'Collate', 'collate'],
    ['delay', 'Delay', 'half-rounded-rectangle'],
    ['doc', 'Document', 'document'],
    ['docs', 'Multiple documents', 'documents', 'st-doc', 'stacked-document'],
    ['lin-doc', 'Lined document', 'lined-document'],
    ['tag-doc', 'Tagged document', 'tagged-document'],
    ['sm-circ', 'Start', 'small-circle', 'start'],
    ['fr-circ', 'Stop', 'framed-circle', 'stop'],
    ['f-circ', 'Junction', 'filled-circle', 'junction'],
    ['cross-circ', 'Summary', 'crossed-circle', 'summary'],
    ['fork', 'Fork / join', 'join'],
    ['brace', 'Comment, left', 'brace-l', 'comment'],
    ['brace-r', 'Comment, right'],
    ['braces', 'Comment, both sides']
  ]),
  ...extended('Technical', [
    ['h-cyl', 'Direct access storage', 'das', 'horizontal-cylinder'],
    ['lin-cyl', 'Disk storage', 'disk', 'lined-cylinder'],
    ['win-pane', 'Internal storage', 'internal-storage', 'window-pane'],
    ['bow-rect', 'Stored data', 'bow-tie-rectangle', 'stored-data'],
    ['datastore', 'Data store', 'data-store'],
    ['curv-trap', 'Display', 'curved-trapezoid', 'display'],
    ['bolt', 'Communication link', 'com-link', 'lightning-bolt'],
    ['flag', 'Paper tape', 'paper-tape']
  ]).map((shape) =>
    // `flag` already names the bracket shape `>text]`, which Mermaid calls `odd`.
    shape.id === 'flag' ? { ...shape, id: 'paper-tape' } : shape
  )
];

export const ALL_SHAPES: FlowShape[] = [...SHAPES, ...EXTENDED_SHAPES];
export const SHAPE_CATEGORIES: ShapeCategory[] = ['Basic', 'Process', 'Technical'];

export const isBracketShape = (shape: FlowShape): shape is BracketShape => 'open' in shape;

const byId = new Map(ALL_SHAPES.map((shape) => [shape.id, shape]));
const byName = new Map(ALL_SHAPES.flatMap((shape) => shape.at.map((name) => [name, shape])));

export const shapeById = (id: string): FlowShape | undefined => byId.get(id);
/** Shape for a name used in `@{ shape: name }`. */
export const shapeByName = (name: string): FlowShape | undefined => byName.get(name);

/** Shapes too small to hold their text inside; Mermaid draws them without a label. */
export const UNLABELLED_SHAPES = new Set([
  'cross-circ',
  'f-circ',
  'fork',
  'fr-circ',
  'hourglass',
  'sm-circ'
]);
