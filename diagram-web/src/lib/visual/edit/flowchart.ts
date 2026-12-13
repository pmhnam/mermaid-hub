/**
 * Visual-edit adapter for Mermaid flowcharts.
 *
 * `parse` builds a light model (nodes, edges, statements) with source offsets,
 * `apply` turns a UI operation into text edits, `bind` tags the rendered SVG.
 * Lines the scanner does not understand are left untouched and simply are not
 * editable from the diagram.
 */
import {
  addHitArea,
  appendStatements,
  findHeaderIndex,
  mark,
  quoteLabel,
  removeLines,
  scanLines,
  uniqueId,
  unquoteLabel,
  type ScannedLine
} from './common';
import { EditError } from './textEdits';
import type {
  DiagramAdapter,
  EditResult,
  ElementDescription,
  ElementRef,
  PaletteItem,
  TextEdit
} from './types';

interface ShapeDef {
  /** Names of the shape in the `@{ shape: ... }` form. */
  at: string[];
  close: string;
  id: string;
  label: string;
  open: string;
}

interface LinkStyle {
  arrow: string;
  id: string;
  label: string;
}

/** `A[Label]`: the bracket part. */
interface BracketDef {
  end: number;
  label: string;
  labelEnd: number;
  labelStart: number;
  shape: string;
  start: number;
}

/** `A@{ shape: x, label: "y" }`: the `@{ ... }` part. */
interface AtBlock {
  bodyEnd: number;
  bodyStart: number;
  end: number;
  label: string | null;
  labelEnd?: number;
  labelStart?: number;
  shape: string | null;
  shapeEnd?: number;
  shapeStart?: number;
  start: number;
}

/** An `@{}` block that sets a label: the label offsets are known. */
interface LabelledAtBlock extends AtBlock {
  label: string;
  labelEnd: number;
  labelStart: number;
}

/** An `@{}` block that sets a shape: the shape offsets are known. */
interface ShapedAtBlock extends AtBlock {
  shape: string;
  shapeEnd: number;
  shapeStart: number;
}

type NodeDef = AtBlock | BracketDef;

interface NodeRef {
  at: AtBlock | null;
  end: number;
  id: string;
  idEnd: number;
  shape: BracketDef | null;
  start: number;
  /** Set once the statement is part of the model. */
  statement?: Statement;
}

/** A node reference of a statement that is part of the model. */
type PlacedRef = NodeRef & { statement: Statement };

interface Group {
  end: number;
  refs: NodeRef[];
  start: number;
}

interface LinkBase {
  arrowEnd: number;
  end: number;
  label: string;
  start: number;
}

interface InlineLink extends LinkBase {
  closer: string;
  head: string;
  labelEnd: number;
  labelForm: 'inline';
  labelStart: number;
}

interface PipeLink extends LinkBase {
  labelEnd: number;
  labelForm: 'pipe';
  labelStart: number;
  pipeEnd: number;
  pipeStart: number;
}

interface PlainLink extends LinkBase {
  labelForm: null;
}

type Link = InlineLink | PipeLink | PlainLink;

interface Chain {
  end: number;
  groups: Group[];
  links: Link[];
  start: number;
}

interface Statement extends Chain {
  indent: string;
  index: number;
  lineIndex: number;
  wholeLine: boolean;
}

interface OtherStatement {
  className?: string;
  keyword: string;
  lineIndex: number;
  subgraphId?: string;
  targets: string[];
}

interface FlowNode {
  hasShape: boolean;
  id: string;
  label: string;
  refs: PlacedRef[];
  shape: string;
}

interface Edge {
  from: string;
  fromRef: NodeRef;
  index: number;
  link: Link;
  linkIndex: number;
  statement: Statement;
  to: string;
  toRef: NodeRef;
}

export interface FlowchartModel {
  edges: Edge[];
  headerIndex: number;
  kind: 'flowchart';
  lineStatements: Map<number, Statement[]>;
  lines: ScannedLine[];
  nodes: Map<string, FlowNode>;
  others: OtherStatement[];
  source: string;
  statements: Statement[];
  unparsed: number[];
}

export type FlowchartOp =
  | { label?: string; shape?: string; type: 'addNode' }
  | { from: string; label?: string; type: 'addConnectedNode' }
  | { id: string; type: 'duplicateNode' }
  | { id: string; label: string; type: 'setNodeLabel' }
  | { id: string; shape: string; type: 'setNodeShape' }
  | { id: string; type: 'deleteNode' }
  | { from: string; to: string; type: 'addEdge' }
  | { index: number; label: string; type: 'setEdgeLabel' }
  | { index: number; style: string; type: 'setEdgeStyle' }
  | { index: number; type: 'deleteEdge' };

export const SHAPES: ShapeDef[] = [
  {
    at: ['rect', 'rectangle', 'process', 'proc'],
    close: ']',
    id: 'rect',
    label: 'Rectangle',
    open: '['
  },
  { at: ['rounded', 'event'], close: ')', id: 'rounded', label: 'Rounded', open: '(' },
  { at: ['stadium', 'pill', 'terminal'], close: '])', id: 'stadium', label: 'Stadium', open: '([' },
  {
    at: ['subproc', 'subprocess', 'subroutine', 'fr-rect', 'framed-rectangle'],
    close: ']]',
    id: 'subroutine',
    label: 'Subprocess',
    open: '[['
  },
  {
    at: ['cyl', 'cylinder', 'database', 'db'],
    close: ')]',
    id: 'cylinder',
    label: 'Database',
    open: '[('
  },
  { at: ['circle', 'circ'], close: '))', id: 'circle', label: 'Circle', open: '((' },
  {
    at: ['diam', 'diamond', 'decision', 'question'],
    close: '}',
    id: 'diamond',
    label: 'Decision',
    open: '{'
  },
  { at: ['hex', 'hexagon', 'prepare'], close: '}}', id: 'hexagon', label: 'Hexagon', open: '{{' },
  {
    at: ['lean-r', 'lean-right', 'in-out'],
    close: '/]',
    id: 'parallelogram',
    label: 'Input / output',
    open: '[/'
  },
  {
    at: ['lean-l', 'lean-left', 'out-in'],
    close: '\\]',
    id: 'parallelogram-alt',
    label: 'Output / input',
    open: '[\\'
  },
  {
    at: ['trap-b', 'trapezoid', 'trapezoid-bottom', 'priority'],
    close: '\\]',
    id: 'trapezoid',
    label: 'Trapezoid',
    open: '[/'
  },
  {
    at: ['trap-t', 'inv-trapezoid', 'trapezoid-top', 'manual'],
    close: '/]',
    id: 'trapezoid-alt',
    label: 'Inverted trapezoid',
    open: '[\\'
  },
  {
    at: ['dbl-circ', 'double-circle'],
    close: ')))',
    id: 'double-circle',
    label: 'Double circle',
    open: '((('
  },
  { at: ['odd'], close: ']', id: 'flag', label: 'Flag', open: '>' }
];

const SHAPE_BY_ID = new Map(SHAPES.map((s) => [s.id, s]));
const RECT_SHAPE = SHAPES[0];
const SHAPES_LONGEST_FIRST = [...SHAPES].sort((a, b) => b.open.length - a.open.length);
const SHAPE_MENU = [
  'rect',
  'rounded',
  'stadium',
  'diamond',
  'circle',
  'subroutine',
  'cylinder',
  'hexagon',
  'parallelogram',
  'double-circle'
];

export const LINK_STYLES: LinkStyle[] = [
  { id: 'arrow', label: 'Arrow', arrow: '-->' },
  { id: 'open', label: 'Line', arrow: '---' },
  { id: 'dotted', label: 'Dotted arrow', arrow: '-.->' },
  { id: 'thick', label: 'Thick arrow', arrow: '==>' }
];

const ID_RE = /[\p{L}\p{N}_]+(?:[-.][\p{L}\p{N}_]+)*/uy;
const CLASS_RE = /:::[\w-]+/y;
const KEYWORD_RE =
  /^(subgraph|end|direction|classDef|class|style|linkStyle|click|accTitle|accDescr)(?=\s|$|:)/;
// `A -- text --> B`, `A == text ==> B`, `A -. text .-> B`
const LINK_TEXT_RE =
  /(<|[ox](?=--|==|-\.))?(--(?![-.>ox])|==(?![=>ox])|-\.(?![-.>]))([^\n]+?)(-{2,}[>ox]?|={2,}[>ox]?|\.+-+[>ox]?)(?=\s|$|[\p{L}\p{N}_])/uy;
// `-->`, `---`, `-.->`, `==>`, `--o`, `<-->`, `~~~`
const LINK_RE = /(<|[ox](?=-{2}|={2}|-\.))?(-{2,}|={2,}|-\.+-+|~{3,})([>ox])?/uy;
const PIPE_RE = /[ \t]*\|([^|\n]*)\|/y;

function skipWs(source: string, from: number, to: number): number {
  let p = from;
  while (p < to && (source[p] === ' ' || source[p] === '\t')) p += 1;
  return p;
}

/** Index of the bracket closing the one at `open`, ignoring brackets inside "strings". */
function scanBalanced(source: string, open: number, to: number): number {
  let depth = 0;
  let inString = false;
  for (let i = open; i < to; i += 1) {
    const c = source[i];
    if (inString) {
      if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
    } else if (c === '(' || c === '[' || c === '{') {
      depth += 1;
    } else if (c === ')' || c === ']' || c === '}') {
      depth -= 1;
      if (depth === 0) return i;
      if (depth < 0) return -1;
    }
  }
  return -1;
}

function indexOfUnquoted(source: string, char: string, from: number, to: number): number {
  let inString = false;
  for (let i = from; i < to; i += 1) {
    const c = source[i];
    if (c === '"') inString = !inString;
    else if (!inString && c === char) return i;
  }
  return -1;
}

function parseShape(source: string, at: number, to: number): BracketDef | null {
  const close =
    source[at] === '>' ? indexOfUnquoted(source, ']', at + 1, to) : scanBalanced(source, at, to);
  if (close === -1) return null;
  const raw = source.slice(at, close + 1);
  const def = SHAPES_LONGEST_FIRST.find(
    (s) =>
      raw.length >= s.open.length + s.close.length &&
      raw.startsWith(s.open) &&
      raw.endsWith(s.close)
  );
  if (!def) return null;
  const labelStart = at + def.open.length;
  const labelEnd = close + 1 - def.close.length;
  return {
    end: close + 1,
    label: unquoteLabel(source.slice(labelStart, labelEnd)),
    labelEnd,
    labelStart,
    shape: def.id,
    start: at
  };
}

function parseAtBlock(source: string, at: number, to: number): AtBlock | null {
  const close = scanBalanced(source, at + 1, to);
  if (close === -1) return null;
  const bodyStart = at + 2;
  const body = source.slice(bodyStart, close);
  const block: AtBlock = {
    bodyEnd: close,
    bodyStart,
    end: close + 1,
    label: null,
    shape: null,
    start: at
  };

  const shape = /(^|[,\s])shape\s*:\s*([\w-]+)/.exec(body);
  if (shape) {
    const valueStart = bodyStart + shape.index + shape[0].length - shape[2].length;
    block.shapeStart = valueStart;
    block.shapeEnd = valueStart + shape[2].length;
    const def = SHAPES.find((s) => s.at.includes(shape[2]));
    block.shape = def ? def.id : shape[2];
  }
  const label = /(^|[,\s])label\s*:\s*("[^"]*"|[^,}\n]+)/.exec(body);
  if (label) {
    const valueStart = bodyStart + label.index + label[0].length - label[2].length;
    block.labelStart = valueStart;
    block.labelEnd = valueStart + label[2].trimEnd().length;
    block.label = unquoteLabel(label[2]);
  }
  return block;
}

function parseNodeRef(source: string, p: number, to: number): NodeRef | null {
  ID_RE.lastIndex = p;
  const m = ID_RE.exec(source);
  if (!m) return null;
  let end = p + m[0].length;
  if (end > to) return null;
  const ref: NodeRef = { at: null, end, id: m[0], idEnd: end, shape: null, start: p };

  if (source.startsWith('@{', end)) {
    ref.at = parseAtBlock(source, end, to);
    if (!ref.at) return null;
    end = ref.at.end;
  } else if (end < to && '[({>'.includes(source[end])) {
    ref.shape = parseShape(source, end, to);
    if (!ref.shape) return null;
    end = ref.shape.end;
  }
  CLASS_RE.lastIndex = end;
  const cls = CLASS_RE.exec(source);
  if (cls && end + cls[0].length <= to) end += cls[0].length;
  ref.end = end;
  return ref;
}

function parseGroup(source: string, p: number, to: number): Group | null {
  const first = parseNodeRef(source, p, to);
  if (!first) return null;
  const refs = [first];
  for (;;) {
    let q = skipWs(source, refs[refs.length - 1].end, to);
    if (source[q] !== '&' || q >= to) break;
    q = skipWs(source, q + 1, to);
    const next = parseNodeRef(source, q, to);
    if (!next) return null;
    refs.push(next);
  }
  return { refs, start: first.start, end: refs[refs.length - 1].end };
}

function parseLink(source: string, p: number, to: number): Link | null {
  LINK_TEXT_RE.lastIndex = p;
  let m = LINK_TEXT_RE.exec(source);
  if (m && p + m[0].length <= to && m[3].trim() !== '') {
    const inner = m[3];
    const innerStart = p + (m[1] || '').length + m[2].length;
    const lead = inner.length - inner.trimStart().length;
    return {
      arrowEnd: p + m[0].length,
      closer: m[4],
      end: p + m[0].length,
      head: m[1] || '',
      label: unquoteLabel(inner),
      labelEnd: innerStart + inner.trimEnd().length,
      labelForm: 'inline',
      labelStart: innerStart + lead,
      start: p
    };
  }

  LINK_RE.lastIndex = p;
  m = LINK_RE.exec(source);
  if (!m || p + m[0].length > to) return null;
  const arrowEnd = p + m[0].length;
  PIPE_RE.lastIndex = arrowEnd;
  const pipe = PIPE_RE.exec(source);
  if (pipe && arrowEnd + pipe[0].length <= to) {
    const pipeEnd = arrowEnd + pipe[0].length;
    const labelEnd = pipeEnd - 1;
    return {
      arrowEnd,
      end: pipeEnd,
      label: unquoteLabel(pipe[1]),
      labelEnd,
      labelForm: 'pipe',
      labelStart: labelEnd - pipe[1].length,
      pipeEnd,
      pipeStart: arrowEnd,
      start: p
    };
  }
  return { arrowEnd, end: arrowEnd, label: '', labelForm: null, start: p };
}

function parseChain(source: string, p: number, to: number): Chain | null {
  const first = parseGroup(source, p, to);
  if (!first) return null;
  const groups = [first];
  const links: Link[] = [];
  let end = first.end;
  for (;;) {
    const linkStart = skipWs(source, end, to);
    const link = parseLink(source, linkStart, to);
    if (!link) break;
    const group = parseGroup(source, skipWs(source, link.end, to), to);
    if (!group) return null;
    links.push(link);
    groups.push(group);
    end = group.end;
  }
  return { start: first.start, end, groups, links };
}

function parseOther(line: ScannedLine, keyword: string): OtherStatement {
  const rest = line.content.slice(keyword.length).trim();
  const other: OtherStatement = { keyword, lineIndex: line.index, targets: [] };
  if (keyword === 'style' || keyword === 'click') {
    const m = /^([^\s,]+)/.exec(rest);
    if (m) other.targets = [m[1]];
  } else if (keyword === 'class') {
    const m = /^(\S+)\s+(\S+)/.exec(rest);
    if (m) {
      other.targets = m[1].split(',').filter(Boolean);
      other.className = m[2];
    }
  } else if (keyword === 'subgraph') {
    const m = /^([^\s[]+)/.exec(rest);
    if (m) other.subgraphId = m[1];
  }
  return other;
}

export function parse(source: string): FlowchartModel {
  const lines = scanLines(source);
  const headerIndex = findHeaderIndex(lines);
  const model: FlowchartModel = {
    edges: [],
    headerIndex,
    kind: 'flowchart',
    lineStatements: new Map(),
    lines,
    nodes: new Map(),
    others: [],
    source,
    statements: [],
    unparsed: []
  };
  if (headerIndex === -1) return model;

  for (let i = headerIndex; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.blank || line.comment) continue;
    let from = line.contentStart;
    const to = line.contentStart + line.content.length;

    if (i === headerIndex) {
      // `graph TD; A --> B` puts statements on the header line.
      const semi = line.content.indexOf(';');
      if (semi === -1) continue;
      from = line.contentStart + semi + 1;
    } else {
      const keyword = KEYWORD_RE.exec(line.content);
      if (keyword) {
        model.others.push(parseOther(line, keyword[1]));
        continue;
      }
    }

    const chains: Chain[] = [];
    let ok = true;
    let p = skipWs(source, from, to);
    while (p < to) {
      const chain = parseChain(source, p, to);
      if (!chain) {
        ok = false;
        break;
      }
      chains.push(chain);
      p = skipWs(source, chain.end, to);
      if (p < to) {
        if (source[p] !== ';') {
          ok = false;
          break;
        }
        p = skipWs(source, p + 1, to);
      }
    }
    if (!ok) {
      model.unparsed.push(line.index);
      continue;
    }
    if (chains.length === 0) continue;

    const wholeLine = i !== headerIndex;
    const statements = chains.map((chain) => {
      const statement: Statement = Object.assign(chain, {
        index: model.statements.length,
        lineIndex: line.index,
        indent: line.indent,
        wholeLine
      });
      model.statements.push(statement);
      return statement;
    });
    model.lineStatements.set(line.index, statements);
  }

  for (const statement of model.statements) {
    for (const group of statement.groups) {
      for (const ref of group.refs) {
        const placed: PlacedRef = Object.assign(ref, { statement });
        let node = model.nodes.get(ref.id);
        if (!node) {
          node = { hasShape: false, id: ref.id, label: ref.id, refs: [], shape: 'rect' };
          model.nodes.set(ref.id, node);
        }
        node.refs.push(placed);
        const def = ref.shape || ref.at;
        if (def) {
          if (def.label !== null && def.label !== undefined) node.label = def.label;
          if (def.shape) {
            node.shape = def.shape;
            node.hasShape = true;
          }
        }
      }
    }
    statement.links.forEach((link, linkIndex) => {
      for (const fromRef of statement.groups[linkIndex].refs) {
        for (const toRef of statement.groups[linkIndex + 1].refs) {
          model.edges.push({
            from: fromRef.id,
            fromRef,
            index: model.edges.length,
            link,
            linkIndex,
            statement,
            to: toRef.id,
            toRef
          });
        }
      }
    });
  }
  return model;
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

function requireBody(model: FlowchartModel): void {
  if (model.headerIndex === -1)
    throw new EditError('Add a diagram header (for example `flowchart TD`) first.');
}

function nodeIds(model: FlowchartModel): Set<string> {
  const ids = new Set(model.nodes.keys());
  for (const other of model.others) if (other.subgraphId) ids.add(other.subgraphId);
  return ids;
}

function wrapLabel(shapeId: string, label: string): string {
  const shape = SHAPE_BY_ID.get(shapeId) || RECT_SHAPE;
  return `${shape.open}${quoteLabel(label)}${shape.close}`;
}

function plainEdgeLabel(label: string): string {
  return /^[\p{L}\p{N} _.,!?'-]+$/u.test(label) ? label : quoteLabel(label);
}

type Definition<A extends AtBlock = AtBlock> =
  { def: A; form: 'at'; ref: PlacedRef } | { def: BracketDef; form: 'bracket'; ref: PlacedRef };

/** Latest definition (bracket or `@{}`) of a node that satisfies `pick`. */
function lastDefinition(
  node: FlowNode,
  pick: (def: NodeDef) => def is BracketDef | LabelledAtBlock
): Definition<LabelledAtBlock> | null;
function lastDefinition(
  node: FlowNode,
  pick: (def: NodeDef) => def is BracketDef | ShapedAtBlock
): Definition<ShapedAtBlock> | null;
function lastDefinition(node: FlowNode, pick: (def: NodeDef) => boolean): Definition | null;
function lastDefinition(node: FlowNode, pick: (def: NodeDef) => boolean): Definition | null {
  for (let i = node.refs.length - 1; i >= 0; i -= 1) {
    const ref = node.refs[i];
    if (ref.shape && pick(ref.shape)) return { ref, def: ref.shape, form: 'bracket' };
    if (ref.at && pick(ref.at)) return { ref, def: ref.at, form: 'at' };
  }
  return null;
}

function edgeKey(
  statement: Statement,
  linkIndex: number,
  fromRef: NodeRef,
  toRef: NodeRef
): string {
  return `${statement.index}:${linkIndex}:${fromRef.start}:${toRef.start}`;
}

interface Piece {
  groups: NodeRef[][];
  links: Link[];
}

function rewriteStatement(
  model: FlowchartModel,
  statement: Statement,
  dropNodes: Set<string>,
  dropEdgeKeys: Set<string>
): string[] {
  const source = model.source;
  const raw = (ref: NodeRef) => source.slice(ref.start, ref.end);
  const groups = statement.groups.map((group) =>
    group.refs.filter((ref) => !dropNodes.has(ref.id))
  );

  const pieces: Piece[] = [];
  const extras: { ids: string[]; text: string }[] = [];
  let piece: Piece = { groups: [groups[0]], links: [] };
  statement.links.forEach((link, i) => {
    const a = groups[i];
    const b = groups[i + 1];
    const kept: [NodeRef, NodeRef][] = [];
    let dropped = 0;
    for (const x of a) {
      for (const y of b) {
        if (dropEdgeKeys.has(edgeKey(statement, i, x, y))) dropped += 1;
        else kept.push([x, y]);
      }
    }
    if (a.length > 0 && b.length > 0 && dropped === 0) {
      piece.links.push(link);
      piece.groups.push(b);
    } else {
      if (dropped > 0) {
        for (const [x, y] of kept)
          extras.push({
            text: `${x.id} ${source.slice(link.start, link.end)} ${y.id}`,
            ids: [x.id, y.id]
          });
      }
      pieces.push(piece);
      piece = { groups: [b], links: [] };
    }
  });
  pieces.push(piece);

  const emitted = new Set<string>();
  for (const extra of extras) extra.ids.forEach((id) => emitted.add(id));
  for (const pc of pieces) {
    if (pc.links.length > 0) pc.groups.forEach((g) => g.forEach((ref) => emitted.add(ref.id)));
  }

  const out: string[] = [];
  for (const pc of pieces) {
    if (pc.links.length > 0) {
      let text = pc.groups[0].map(raw).join(' & ');
      pc.links.forEach((link, i) => {
        text += ` ${source.slice(link.start, link.end)} ${pc.groups[i + 1].map(raw).join(' & ')}`;
      });
      out.push(text);
      continue;
    }
    // A node left on its own: keep it when it carries a definition, or when
    // dropping it would make the node disappear from the diagram.
    for (const ref of pc.groups[0]) {
      const defines = ref.shape || ref.at || ref.end > ref.idEnd;
      const elsewhere = model.nodes
        .get(ref.id)
        ?.refs.some((other) => other.statement !== statement);
      if (defines || (!emitted.has(ref.id) && !elsewhere)) {
        out.push(raw(ref));
        emitted.add(ref.id);
      }
    }
  }
  return out.concat(extras.map((extra) => extra.text));
}

/** Rewrite every statement on the given lines, dropping nodes / edges. */
function rewriteLines(
  model: FlowchartModel,
  lineIndexes: number[],
  dropNodes: Set<string>,
  dropEdgeKeys: Set<string>
): { edits: TextEdit[]; removed: number[] } {
  const edits: TextEdit[] = [];
  const removed: number[] = [];
  for (const lineIndex of lineIndexes) {
    const statements = model.lineStatements.get(lineIndex);
    if (!statements) continue;
    const texts = statements.flatMap((statement) =>
      rewriteStatement(model, statement, dropNodes, dropEdgeKeys)
    );
    const first = statements[0];
    const last = statements[statements.length - 1];
    const original = model.source.slice(first.start, last.end);
    if (texts.length === 0 && first.wholeLine) {
      removed.push(lineIndex);
      continue;
    }
    const joiner = statements.length === 1 && first.wholeLine ? `\n${first.indent}` : '; ';
    const next = texts.join(joiner);
    if (next !== original) edits.push({ start: first.start, end: last.end, text: next });
  }
  return { edits, removed };
}

function linkArrowRange(link: Link): { end: number; start: number } {
  return { start: link.start, end: link.labelForm === 'inline' ? link.end : link.arrowEnd };
}

export function apply(source: string, model: FlowchartModel, op: FlowchartOp): EditResult {
  requireBody(model);
  const { lines, headerIndex } = model;
  const append = (...statements: string[]) => appendStatements(lines, headerIndex, statements);
  const getNode = (id: string) => {
    const node = model.nodes.get(id);
    if (!node) throw new EditError('This node can only be edited in the code.');
    return node;
  };
  const getEdge = (index: number) => {
    const edge = model.edges[Number(index)];
    if (!edge) throw new EditError('This link can only be edited in the code.');
    return edge;
  };

  switch (op.type) {
    case 'addNode': {
      const id = uniqueId(nodeIds(model), 'n');
      return {
        edits: [append(`${id}${wrapLabel(op.shape || 'rect', op.label || 'New node')}`)],
        select: { kind: 'node', id },
        editText: true
      };
    }

    case 'addConnectedNode': {
      getNode(op.from);
      const id = uniqueId(nodeIds(model), 'n');
      return {
        edits: [append(`${op.from} --> ${id}${wrapLabel('rect', op.label || 'New node')}`)],
        select: { kind: 'node', id },
        editText: true
      };
    }

    case 'duplicateNode': {
      const node = getNode(op.id);
      const id = uniqueId(nodeIds(model), 'n');
      const shape = SHAPE_BY_ID.has(node.shape) ? node.shape : 'rect';
      return {
        edits: [append(`${id}${wrapLabel(shape, node.label)}`)],
        select: { kind: 'node', id }
      };
    }

    case 'setNodeLabel': {
      const node = getNode(op.id);
      const label = String(op.label).trim();
      if (!label) throw new EditError('A node needs a label.');
      const found = lastDefinition(
        node,
        (def): def is BracketDef | LabelledAtBlock => def.label !== null && def.label !== undefined
      );
      if (found) {
        return {
          edits: [{ start: found.def.labelStart, end: found.def.labelEnd, text: quoteLabel(label) }]
        };
      }
      const atOnly = lastDefinition(node, () => true);
      if (atOnly && atOnly.form === 'at') {
        const body = model.source.slice(atOnly.def.bodyStart, atOnly.def.bodyEnd).trim();
        const parts = [body, `label: ${quoteLabel(label)}`].filter(Boolean).join(', ');
        return {
          edits: [{ start: atOnly.def.bodyStart, end: atOnly.def.bodyEnd, text: ` ${parts} ` }]
        };
      }
      const ref = node.refs[0];
      return { edits: [{ start: ref.idEnd, end: ref.idEnd, text: wrapLabel(node.shape, label) }] };
    }

    case 'setNodeShape': {
      const node = getNode(op.id);
      const shape = SHAPE_BY_ID.get(op.shape);
      if (!shape) throw new EditError('Unknown shape.');
      const found = lastDefinition(node, (def): def is BracketDef | ShapedAtBlock => !!def.shape);
      if (found && found.form === 'at') {
        return {
          edits: [{ start: found.def.shapeStart, end: found.def.shapeEnd, text: shape.at[0] }]
        };
      }
      if (found) {
        return {
          edits: [
            {
              start: found.def.start,
              end: found.def.end,
              text: wrapLabel(shape.id, found.def.label)
            }
          ]
        };
      }
      const ref = node.refs[0];
      if (ref.at) {
        const body = model.source.slice(ref.at.bodyStart, ref.at.bodyEnd).trim();
        const parts = [`shape: ${shape.at[0]}`, body].filter(Boolean).join(', ');
        return { edits: [{ start: ref.at.bodyStart, end: ref.at.bodyEnd, text: ` ${parts} ` }] };
      }
      return {
        edits: [{ start: ref.idEnd, end: ref.idEnd, text: wrapLabel(shape.id, node.label) }]
      };
    }

    case 'deleteNode': {
      const node = getNode(op.id);
      const dropNodes = new Set([node.id]);
      const lineIndexes = [...new Set(node.refs.map((ref) => ref.statement.lineIndex))];
      const { edits, removed } = rewriteLines(model, lineIndexes, dropNodes, new Set());
      for (const other of model.others) {
        if (!other.targets.includes(node.id)) continue;
        if (other.keyword === 'class' && other.targets.length > 1) {
          const line = lines[other.lineIndex];
          const targets = other.targets.filter((id) => id !== node.id).join(',');
          edits.push({
            start: line.contentStart,
            end: line.end,
            text: `class ${targets} ${other.className}`
          });
        } else {
          removed.push(other.lineIndex);
        }
      }
      return { edits: edits.concat(removeLines(lines, removed)), select: null };
    }

    case 'addEdge': {
      getNode(op.from);
      getNode(op.to);
      return {
        edits: [append(`${op.from} --> ${op.to}`)],
        select: { kind: 'edge', id: String(model.edges.length) }
      };
    }

    case 'setEdgeLabel': {
      const { link } = getEdge(op.index);
      const label = String(op.label).trim();
      if (!label) {
        if (link.labelForm === 'pipe')
          return { edits: [{ start: link.pipeStart, end: link.pipeEnd, text: '' }] };
        if (link.labelForm === 'inline') {
          const closer = link.closer.startsWith('.') ? `-${link.closer}` : link.closer;
          return { edits: [{ start: link.start, end: link.end, text: `${link.head}${closer}` }] };
        }
        return { edits: [] };
      }
      if (link.labelForm === 'pipe') {
        return {
          edits: [{ start: link.labelStart, end: link.labelEnd, text: plainEdgeLabel(label) }]
        };
      }
      if (link.labelForm === 'inline') {
        return {
          edits: [{ start: link.labelStart, end: link.labelEnd, text: plainEdgeLabel(label) }]
        };
      }
      return {
        edits: [{ start: link.arrowEnd, end: link.arrowEnd, text: `|${plainEdgeLabel(label)}|` }]
      };
    }

    case 'setEdgeStyle': {
      const { link } = getEdge(op.index);
      const style = LINK_STYLES.find((s) => s.id === op.style);
      if (!style) throw new EditError('Unknown line style.');
      const range = linkArrowRange(link);
      const text =
        link.labelForm === 'inline' ? `${style.arrow}|${plainEdgeLabel(link.label)}|` : style.arrow;
      return { edits: [{ ...range, text }] };
    }

    case 'deleteEdge': {
      const edge = getEdge(op.index);
      const keys = new Set([edgeKey(edge.statement, edge.linkIndex, edge.fromRef, edge.toRef)]);
      const { edits, removed } = rewriteLines(model, [edge.statement.lineIndex], new Set(), keys);
      return { edits: edits.concat(removeLines(lines, removed)), select: null };
    }

    default:
      throw new EditError('Unsupported operation.');
  }
}

// ---------------------------------------------------------------------------
// UI description
// ---------------------------------------------------------------------------

export function palette(): PaletteItem<FlowchartOp>[] {
  return [
    {
      id: 'node',
      icon: 'rectangle',
      label: 'Add node',
      op: { type: 'addNode', shape: 'rect', label: 'New node' }
    },
    {
      id: 'decision',
      icon: 'diamond',
      label: 'Add decision',
      op: { type: 'addNode', shape: 'diamond', label: 'Decision' }
    },
    {
      id: 'terminal',
      icon: 'circle',
      label: 'Add start / end',
      op: { type: 'addNode', shape: 'stadium', label: 'Start' }
    }
  ];
}

function linkStyleOf(model: FlowchartModel, link: Link): string {
  const text = model.source.slice(link.start, link.end);
  if (text.includes('==')) return 'thick';
  if (text.includes('-.') || text.includes('.-')) return 'dotted';
  if (/[>ox]\s*(\|[^|]*\|)?$/.test(model.source.slice(link.start, link.arrowEnd))) return 'arrow';
  return 'open';
}

export function describe(
  ref: ElementRef,
  model: FlowchartModel
): ElementDescription<FlowchartOp> | null {
  if (ref.kind === 'node') {
    const node = model.nodes.get(ref.id);
    if (!node) return null;
    const first = node.refs[0];
    return {
      actions: [
        {
          id: 'shape',
          icon: 'shape',
          label: 'Change shape',
          menu: SHAPE_MENU.map((id) => ({
            label: SHAPE_BY_ID.get(id)?.label ?? id,
            active: node.shape === id,
            op: { type: 'setNodeShape', id: node.id, shape: id }
          }))
        },
        {
          id: 'connect',
          icon: 'connect',
          label: 'Connect to another node',
          connect: {
            kinds: ['node'],
            hint: 'Click the node to connect to',
            op: (target) => ({ type: 'addEdge', from: node.id, to: target.id })
          }
        },
        {
          id: 'duplicate',
          icon: 'copy',
          label: 'Duplicate',
          op: { type: 'duplicateNode', id: node.id }
        },
        { id: 'delete', icon: 'delete', label: 'Delete', op: { type: 'deleteNode', id: node.id } }
      ],
      quickAdd: { label: 'Add connected node', op: { type: 'addConnectedNode', from: node.id } },
      range: { start: first.start, end: first.end },
      text: {
        value: node.label,
        op: (value) => ({ type: 'setNodeLabel', id: node.id, label: value })
      },
      title: 'Node'
    };
  }

  if (ref.kind === 'edge') {
    const edge = model.edges[Number(ref.id)];
    if (!edge) return null;
    const current = linkStyleOf(model, edge.link);
    return {
      title: 'Link',
      text: {
        value: edge.link.label || '',
        placeholder: 'Label',
        allowEmpty: true,
        op: (value) => ({ type: 'setEdgeLabel', index: edge.index, label: value })
      },
      actions: [
        { id: 'label', icon: 'text', label: 'Edit label', editText: true },
        {
          id: 'style',
          icon: 'line',
          label: 'Line style',
          menu: LINK_STYLES.map((style) => ({
            label: style.label,
            active: current === style.id,
            op: { type: 'setEdgeStyle', index: edge.index, style: style.id }
          }))
        },
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete',
          op: { type: 'deleteEdge', index: edge.index }
        }
      ],
      range: { start: edge.link.start, end: edge.link.end }
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// SVG binding
// ---------------------------------------------------------------------------

export function bind(svg: SVGSVGElement, model: FlowchartModel): void {
  const prefix = `${svg.id}-flowchart-`;
  svg.querySelectorAll('g.node').forEach((el) => {
    if (!el.id.startsWith(prefix)) return;
    const id = el.id.slice(prefix.length).replace(/-\d+$/, '');
    if (model.nodes.has(id)) mark(el, 'node', id);
  });

  // Mermaid renders edges in source order; only trust that when every id agrees.
  const paths = [...svg.querySelectorAll('path[data-edge="true"]')];
  const consistent =
    paths.length === model.edges.length &&
    paths.every((path, i) =>
      (path.getAttribute('data-id') || '').startsWith(
        `L_${model.edges[i].from}_${model.edges[i].to}_`
      )
    );
  if (!consistent) return;

  paths.forEach((path, i) => {
    mark(path, 'edge', i);
    addHitArea(path, 'edge', i);
    const dataId = path.getAttribute('data-id');
    svg.querySelectorAll('g.edgeLabel g.label').forEach((label) => {
      if (label.getAttribute('data-id') === dataId && label.textContent.trim()) {
        mark(label.closest('g.edgeLabel') || label, 'edge', i);
      }
    });
  });
}

const adapter: DiagramAdapter<FlowchartModel, FlowchartOp> = {
  apply,
  bind,
  describe,
  kind: 'flowchart',
  palette,
  parse
};

export default adapter;
