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
  drawnNodes,
  findHeaderIndex,
  mark,
  quoteLabel,
  removeLines,
  removeOrReplaceLines,
  scanLines,
  uniqueId,
  unquoteLabel,
  type ScannedLine
} from './common';
import { isBracketShape, shapeById, shapeByName, SHAPES, UNLABELLED_SHAPES } from './shapes';
import {
  isDirection,
  readStyle,
  renumberLinkStyles,
  setStyle,
  styleActions,
  type Direction
} from './styles';
import { applyEdits, diffRange, EditError } from './textEdits';
import type {
  DiagramAdapter,
  DirectionControl,
  EditAction,
  EditResult,
  ElementDescription,
  ElementRef,
  PaletteItem,
  StylePatch,
  TextEdit
} from './types';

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
  /** Height of the picture, and where that is written. */
  height?: { end: number; start: number; value: number };
  image?: string;
  imageEnd?: number;
  imageStart?: number;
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
  /** Address of the picture shown instead of a shape. */
  image?: string;
  imageHeight?: number;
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

/** A `subgraph ... end` block. */
export interface FlowGroup {
  endLine: number;
  id: string;
  /** Nodes that belong to this group itself, not to a group inside it. */
  nodes: string[];
  parent: string | null;
  startLine: number;
  title: string;
}

export interface FlowchartModel {
  edges: Edge[];
  groups: Map<string, FlowGroup>;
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

export type LineKind = 'dotted' | 'solid' | 'thick';
export type ArrowKind =
  'arrow' | 'arrow-both' | 'circle' | 'circle-both' | 'cross' | 'cross-both' | 'none';

export type FlowchartOp =
  | { group?: string; image?: string; label?: string; shape?: string; type: 'addNode' }
  | { from: string; label?: string; shape?: string; type: 'addConnectedNode' }
  | { ids: string[]; type: 'deleteNodes' }
  | { ids: string[]; patch: StylePatch; type: 'setNodeStyle' }
  | { ids: string[]; type: 'groupNodes' }
  | { type: 'addGroup' }
  | { id: string; title: string; type: 'setGroupTitle' }
  | { id: string; type: 'ungroup' }
  | { id: string; type: 'deleteGroup' }
  | { group: string | null; ids: string[]; type: 'moveToGroup' }
  | { direction: string; type: 'setDirection' }
  | { index: number; patch: StylePatch; type: 'setEdgeColor' }
  | { arrow?: ArrowKind; index: number; line?: LineKind; type: 'setEdgeLook' }
  | { index: number; type: 'reverseEdge' }
  | { id: string; type: 'duplicateNode' }
  | { id: string; label: string; type: 'setNodeLabel' }
  | { id: string; shape: string; type: 'setNodeShape' }
  | { id: string; image: string; type: 'setNodeImage' }
  | { height: number; id: string; type: 'setNodeImageHeight' }
  | { id: string; type: 'deleteNode' }
  | { from: string; to: string; type: 'addEdge' }
  | { index: number; label: string; type: 'setEdgeLabel' }
  | { index: number; style: string; type: 'setEdgeStyle' }
  | { index: number; type: 'deleteEdge' };

const RECT_SHAPE = SHAPES[0];
const SHAPES_LONGEST_FIRST = [...SHAPES].sort((a, b) => b.open.length - a.open.length);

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

/** The same text with everything between quotes blanked, so offsets stay right. */
const quotesBlanked = (text: string): string =>
  text.replaceAll(/"[^"]*"|'[^']*'/g, (quoted) => ' '.repeat(quoted.length));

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
    block.shape = shapeByName(shape[2])?.id ?? shape[2];
  }
  const label = /(^|[,\s])label\s*:\s*("[^"]*"|[^,}\n]+)/.exec(body);
  if (label) {
    const valueStart = bodyStart + label.index + label[0].length - label[2].length;
    block.labelStart = valueStart;
    block.labelEnd = valueStart + label[2].trimEnd().length;
    block.label = unquoteLabel(label[2]);
  }
  const image = /(^|[,\s])img\s*:\s*("[^"]*"|'[^']*'|[^\s,}]+)/.exec(body);
  if (image) {
    block.imageStart = bodyStart + image.index + image[0].length - image[2].length;
    block.imageEnd = block.imageStart + image[2].length;
    block.image = image[2].replaceAll(/^["']|["']$/g, '');
  }
  const height = /(^|[,\s])h\s*:\s*(\d+(?:\.\d+)?)/.exec(quotesBlanked(body));
  if (height) {
    const end = bodyStart + height.index + height[0].length;
    block.height = { end, start: end - height[2].length, value: Number(height[2]) };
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

  // `A[Label]:::class@{ shape: x }`: every part is optional.
  if (end < to && '[({>'.includes(source[end])) {
    ref.shape = parseShape(source, end, to);
    if (!ref.shape) return null;
    end = ref.shape.end;
  }
  const readClass = () => {
    CLASS_RE.lastIndex = end;
    const cls = CLASS_RE.exec(source);
    if (cls && end + cls[0].length <= to) end += cls[0].length;
  };
  readClass();
  if (source.startsWith('@{', end)) {
    ref.at = parseAtBlock(source, end, to);
    if (!ref.at) return null;
    end = ref.at.end;
    readClass();
  }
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

/**
 * Collects the subgraphs and which nodes belong to each. Mermaid closes inner blocks
 * first and keeps a node in the first group that mentions it, so blocks are visited in
 * the order they end.
 */
function readGroups(model: FlowchartModel): void {
  const open: FlowGroup[] = [];
  const taken = new Set<string>();
  let closed = 0;
  for (const other of model.others) {
    const line = model.lines[other.lineIndex];
    if (other.keyword === 'subgraph') {
      const rest = line.content.slice('subgraph'.length).replace(/;$/, '').trim();
      const titled = /^([^\s[]+)\s*\[([\s\S]*)\]$/.exec(rest);
      open.push({
        endLine: -1,
        id: titled ? titled[1] : rest,
        nodes: [],
        parent: null,
        startLine: other.lineIndex,
        title: unquoteLabel(titled ? titled[2] : rest)
      });
    } else if (other.keyword === 'end') {
      const group = open.pop();
      if (!group) continue;
      group.endLine = other.lineIndex;
      const titleOnly = unquoteLabel(group.id);
      // A title with spaces is not an id: Mermaid numbers those blocks itself.
      group.id = !titleOnly || /\s/.test(titleOnly) ? `subGraph${closed}` : titleOnly;
      closed += 1;
      for (const statement of model.statements) {
        if (statement.lineIndex < group.startLine || statement.lineIndex > group.endLine) continue;
        for (const ref of statement.groups.flatMap((part) => part.refs)) {
          if (taken.has(ref.id)) continue;
          taken.add(ref.id);
          group.nodes.push(ref.id);
        }
      }
      model.groups.set(group.id, group);
    }
  }
  for (const group of model.groups.values()) {
    let parent: FlowGroup | undefined;
    for (const candidate of model.groups.values()) {
      if (candidate.startLine >= group.startLine || candidate.endLine <= group.endLine) continue;
      if (!parent || candidate.startLine > parent.startLine) parent = candidate;
    }
    group.parent = parent?.id ?? null;
    // Links may point at a group itself; those mentions are not nodes.
    group.nodes = group.nodes.filter((id) => !model.groups.has(id));
  }
}

const groupOf = (model: FlowchartModel, id: string): FlowGroup | undefined =>
  [...model.groups.values()].find((group) => group.nodes.includes(id));

export function parse(source: string): FlowchartModel {
  const lines = scanLines(source);
  const headerIndex = findHeaderIndex(lines);
  const model: FlowchartModel = {
    edges: [],
    groups: new Map(),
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

  readGroups(model);
  for (const statement of model.statements) {
    for (const group of statement.groups) {
      for (const ref of group.refs) {
        const placed: PlacedRef = Object.assign(ref, { statement });
        if (model.groups.has(ref.id)) continue;
        let node = model.nodes.get(ref.id);
        if (!node) {
          node = { hasShape: false, id: ref.id, label: ref.id, refs: [], shape: 'rect' };
          model.nodes.set(ref.id, node);
        }
        node.refs.push(placed);
        for (const def of [ref.shape, ref.at]) {
          if (!def) continue;
          if (def.label !== null && def.label !== undefined) node.label = def.label;
          if ('image' in def && def.image) {
            node.image = def.image;
            node.imageHeight = def.height?.value;
          }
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
  for (const id of model.groups.keys()) ids.add(id);
  return ids;
}

/** The part after a node id that gives it a shape and a label. */
function wrapLabel(shapeId: string, label: string): string {
  const shape = shapeById(shapeId) ?? RECT_SHAPE;
  if (isBracketShape(shape)) return `${shape.open}${quoteLabel(label)}${shape.close}`;
  return atBlock(shape.at[0], label);
}

const atBlock = (name: string, label: string): string =>
  `@{ shape: ${name}, label: ${quoteLabel(label)} }`;
const imageBlock = (url: string, label: string): string =>
  `@{ img: "${url}", label: ${quoteLabel(label)}, pos: "b", h: 160, constraint: "on" }`;

// ---------------------------------------------------------------------------
// Links: `<-->`, `-.->`, `==o` ...
// ---------------------------------------------------------------------------

interface LinkLook {
  arrow: ArrowKind;
  /** Extra length makes Mermaid spread the two nodes over more ranks. */
  length: number;
  line: LineKind | 'invisible';
}

const ARROW_ENDS: Record<ArrowKind, [string, string]> = {
  arrow: ['', '>'],
  'arrow-both': ['<', '>'],
  circle: ['', 'o'],
  'circle-both': ['o', 'o'],
  cross: ['', 'x'],
  'cross-both': ['x', 'x'],
  none: ['', '']
};

function linkLook(source: string, link: Link): LinkLook {
  const inline = link.labelForm === 'inline';
  const text = inline ? link.closer : source.slice(link.start, link.arrowEnd);
  const start = inline ? link.head : (/^[<ox](?=[-=])/.exec(text)?.[0] ?? '');
  const end = /[>ox]$/.exec(text)?.[0] ?? '';
  const arrow =
    (Object.entries(ARROW_ENDS) as [ArrowKind, [string, string]][]).find(
      ([, ends]) => ends[0] === start && ends[1] === end
    )?.[0] ?? (end === 'o' ? 'circle' : end === 'x' ? 'cross' : end ? 'arrow' : 'none');
  if (text.includes('~')) return { arrow: 'none', length: 1, line: 'invisible' };
  if (text.includes('.'))
    return { arrow, length: (text.match(/\./g) ?? []).length, line: 'dotted' };
  const dashes = (text.match(/[-=]/g) ?? []).length;
  return {
    arrow,
    length: Math.max(1, dashes - (end ? 1 : 2)),
    line: text.includes('=') ? 'thick' : 'solid'
  };
}

function linkText({ arrow, length, line }: LinkLook): string {
  const [start, end] = ARROW_ENDS[arrow];
  if (line === 'invisible') return '~'.repeat(length + 2);
  if (line === 'dotted') return `${start}-${'.'.repeat(length)}-${end}`;
  const dash = line === 'thick' ? '=' : '-';
  return `${start}${dash.repeat(length + 1)}${end || dash}`;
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
    // `A[x]@{ ... }`: the block comes last, so it wins over the brackets.
    if (ref.at && pick(ref.at)) return { ref, def: ref.at, form: 'at' };
    if (ref.shape && pick(ref.shape)) return { ref, def: ref.shape, form: 'bracket' };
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

/**
 * Links are numbered by position, so `linkStyle` statements have to follow their link
 * when an edit removes, adds or moves links. `moved` maps a link to the text it is now
 * known by when the edit rewrote it.
 */
function keepLinkStyles(
  model: FlowchartModel,
  text: string,
  { dropped = new Set(), moved = new Map() }: { dropped?: Set<number>; moved?: Map<number, string> }
): string {
  if (!model.others.some((other) => other.keyword === 'linkStyle')) return text;
  const next = parse(text);
  const nameOf = (source: string, edge: Edge) =>
    `${edge.from} ${edge.to} ${source.slice(edge.link.start, edge.link.end)}`;
  const available = new Map<string, number[]>();
  for (const edge of next.edges) {
    const name = nameOf(text, edge);
    available.set(name, [...(available.get(name) ?? []), edge.index]);
  }
  const positions = new Map<number, number>();
  for (const edge of model.edges) {
    if (dropped.has(edge.index)) continue;
    const index = available.get(moved.get(edge.index) ?? nameOf(model.source, edge))?.shift();
    if (index !== undefined) positions.set(edge.index, index);
  }
  const { removed, replacements } = renumberLinkStyles(next.lines, next.headerIndex, (index) =>
    positions.get(index)
  );
  return applyEdits(text, removeOrReplaceLines(next.lines, removed, replacements));
}

const changeTo = (source: string, text: string): TextEdit[] =>
  text === source ? [] : [diffRange(source, text)];

/** Applies operations one after another and returns the overall change. */
function sequence(source: string, ops: ((model: FlowchartModel) => TextEdit[])[]): TextEdit[] {
  let text = source;
  for (const op of ops) text = applyEdits(text, op(parse(text)));
  return changeTo(source, text);
}

/** Indentation for statements inside a group. */
const innerIndent = (model: FlowchartModel, group: FlowGroup): string => {
  const first = model.lines
    .slice(group.startLine + 1, group.endLine)
    .find((line) => !line.blank && !line.comment);
  return first?.indent ?? `${model.lines[group.startLine].indent}    `;
};

/** Adds statements at the end of a group, or of the diagram. */
function addStatements(
  model: FlowchartModel,
  group: FlowGroup | undefined,
  statements: string[]
): TextEdit[] {
  if (!group) return [appendStatements(model.lines, model.headerIndex, statements)];
  const at = model.lines[group.endLine].start;
  const indent = innerIndent(model, group);
  const text = statements.map((statement) => `${indent}${statement}\n`).join('');
  const added = applyEdits(model.source, [{ end: at, start: at, text }]);
  return changeTo(model.source, keepLinkStyles(model, added, {}));
}

/** Removes nodes with their links and any style, class or click statement about them. */
function deleteNodes(model: FlowchartModel, ids: string[]): TextEdit[] {
  const { lines } = model;
  const dropNodes = new Set(ids);
  const lineIndexes = [
    ...new Set(
      ids.flatMap((id) => model.nodes.get(id)?.refs.map((ref) => ref.statement.lineIndex) ?? [])
    )
  ];
  const { edits, removed } = rewriteLines(model, lineIndexes, dropNodes, new Set());
  for (const other of model.others) {
    if (!other.targets.some((id) => dropNodes.has(id))) continue;
    const targets = other.targets.filter((id) => !dropNodes.has(id));
    if (other.keyword === 'class' && targets.length > 0) {
      const line = lines[other.lineIndex];
      edits.push({
        end: line.end,
        start: line.contentStart,
        text: `class ${targets.join(',')} ${other.className}`
      });
    } else if (other.keyword !== 'linkStyle') removed.push(other.lineIndex);
  }
  const text = applyEdits(model.source, edits.concat(removeLines(lines, removed)));
  const dropped = new Set(
    model.edges
      .filter((edge) => dropNodes.has(edge.from) || dropNodes.has(edge.to))
      .map((edge) => edge.index)
  );
  return changeTo(model.source, keepLinkStyles(model, text, { dropped }));
}

/**
 * Moves one node into a group (`null`: out of every group). A node belongs to the first
 * group that mentions it, so statements about it have to leave the groups it is leaving;
 * the other nodes of those statements stay behind by name.
 */
function moveNode(model: FlowchartModel, id: string, target: string | null): TextEdit[] {
  const { lines, source } = model;
  const destination = target === null ? undefined : model.groups.get(target);
  if (target !== null && !destination) throw new EditError('This group no longer exists.');
  if (groupOf(model, id)?.id === destination?.id) return [];

  // Groups that contain the destination may keep mentioning the node.
  const allowed = new Set<string>();
  for (let group = destination; group; group = model.groups.get(group.parent ?? ''))
    allowed.add(group.id);
  const leaving = [...model.groups.values()].filter((group) => !allowed.has(group.id));

  const evacuated = model.statements.filter(
    (statement) =>
      statement.groups.some((part) => part.refs.some((ref) => ref.id === id)) &&
      leaving.some(
        (group) => statement.lineIndex > group.startLine && statement.lineIndex < group.endLine
      )
  );
  const lineIndexes = [...new Set(evacuated.map((statement) => statement.lineIndex))];
  const replacements = new Map<number, string>();
  const removed: number[] = [];
  const insertions = new Map<number, string[]>();
  for (const lineIndex of lineIndexes) {
    const line = lines[lineIndex];
    const inside = (group: FlowGroup) => lineIndex > group.startLine && lineIndex < group.endLine;
    const outermost = leaving
      .filter(inside)
      .reduce((best, group) => (group.startLine < best.startLine ? group : best));
    const current = leaving
      .filter(inside)
      .reduce((best, group) => (group.startLine > best.startLine ? group : best));
    const others = [
      ...new Set(
        (model.lineStatements.get(lineIndex) ?? []).flatMap((statement) =>
          statement.groups.flatMap((part) => part.refs.map((ref) => ref.id))
        )
      )
    ].filter((other) => other !== id && current.nodes.includes(other));
    // Members that nothing else in the group mentions would silently drop out of it.
    const orphans = others.filter(
      (other) =>
        !model.nodes
          .get(other)
          ?.refs.some(
            (ref) =>
              !lineIndexes.includes(ref.statement.lineIndex) &&
              ref.statement.lineIndex > current.startLine &&
              ref.statement.lineIndex < current.endLine
          )
    );
    if (orphans.length) replacements.set(lineIndex, orphans.join(`\n${line.indent}`));
    else removed.push(lineIndex);
    const mentionsMore = (model.lineStatements.get(lineIndex) ?? []).some(
      (statement) =>
        statement.links.length > 0 || statement.groups[0].refs.some((ref) => ref.end > ref.idEnd)
    );
    if (mentionsMore || others.length)
      insertions.set(outermost.endLine, [
        ...(insertions.get(outermost.endLine) ?? []),
        line.content
      ]);
  }
  const edits = removeOrReplaceLines(lines, removed, replacements);
  for (const [lineIndex, statements] of insertions) {
    const line = lines[lineIndex];
    edits.push({
      end: line.end,
      start: line.end,
      text: statements.map((statement) => `\n${line.indent}${statement}`).join('')
    });
  }
  if (destination) {
    const at = lines[destination.endLine].start;
    edits.push({ end: at, start: at, text: `${innerIndent(model, destination)}${id}\n` });
  } else if (
    !insertions.size &&
    !model.nodes.get(id)?.refs.some((ref) => !lineIndexes.includes(ref.statement.lineIndex))
  ) {
    // The only mention was the bare id inside the group.
    edits.push(appendStatements(lines, model.headerIndex, [id]));
  }
  return changeTo(source, keepLinkStyles(model, applyEdits(source, edits), {}));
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
  const getGroup = (id: string) => {
    const group = model.groups.get(id);
    if (!group) throw new EditError('This group can only be edited in the code.');
    return group;
  };
  /** Nodes and groups can both be the end of a link. */
  const requireEnd = (id: string) => {
    if (!model.groups.has(id)) getNode(id);
  };

  switch (op.type) {
    case 'addNode': {
      const id = uniqueId(nodeIds(model), 'n');
      const label = op.label || 'New node';
      const statement = `${id}${op.image ? imageBlock(op.image, label) : wrapLabel(op.shape || 'rect', label)}`;
      return {
        edits: addStatements(model, op.group ? getGroup(op.group) : undefined, [statement]),
        select: { kind: 'node', id },
        // A new picture is a sample: changing the picture comes before naming it.
        editText: !op.image && !UNLABELLED_SHAPES.has(op.shape ?? '')
      };
    }

    case 'addConnectedNode': {
      requireEnd(op.from);
      const id = uniqueId(nodeIds(model), 'n');
      return {
        edits: addStatements(model, groupOf(model, op.from), [
          `${op.from} --> ${id}${wrapLabel(op.shape || 'rect', op.label || 'New node')}`
        ]),
        select: { kind: 'node', id },
        editText: !UNLABELLED_SHAPES.has(op.shape ?? '')
      };
    }

    case 'duplicateNode': {
      const node = getNode(op.id);
      const id = uniqueId(nodeIds(model), 'n');
      const shape = shapeById(node.shape) ? node.shape : 'rect';
      const style = readStyle(lines, headerIndex, op.id);
      const added = addStatements(model, groupOf(model, op.id), [
        `${id}${node.image ? imageBlock(node.image, node.label) : wrapLabel(shape, node.label)}`
      ]);
      return {
        edits: Object.keys(style).length
          ? sequence(source, [
              () => added,
              (next) => setStyle(next.lines, next.headerIndex, [id], style)
            ])
          : added,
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
      const shape = shapeById(op.shape);
      if (!shape) throw new EditError('Unknown shape.');
      const found = lastDefinition(node, (def): def is BracketDef | ShapedAtBlock => !!def.shape);
      if (found && found.form === 'at') {
        return {
          edits: [{ start: found.def.shapeStart, end: found.def.shapeEnd, text: shape.at[0] }]
        };
      }
      if (found) {
        if (isBracketShape(shape))
          return {
            edits: [
              {
                start: found.def.start,
                end: found.def.end,
                text: wrapLabel(shape.id, found.def.label)
              }
            ]
          };
        // `@{ ... }` goes after a `:::class`, so it may not sit where the brackets were.
        return {
          edits: [
            { start: found.def.start, end: found.def.end, text: '' },
            {
              start: found.ref.end,
              end: found.ref.end,
              text: atBlock(shape.at[0], found.def.label)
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
      const at = isBracketShape(shape) ? ref.idEnd : ref.end;
      return { edits: [{ start: at, end: at, text: wrapLabel(shape.id, node.label) }] };
    }

    case 'setNodeImage': {
      const block = getNode(op.id).refs.findLast((ref) => ref.at?.image)?.at;
      if (block?.imageStart === undefined || block.imageEnd === undefined)
        throw new EditError('This node has no picture.');
      return { edits: [{ start: block.imageStart, end: block.imageEnd, text: `"${op.image}"` }] };
    }

    case 'setNodeImageHeight': {
      const block = getNode(op.id).refs.findLast((ref) => ref.at?.image)?.at;
      if (!block) throw new EditError('This node has no picture.');
      if (!Number.isFinite(op.height) || op.height < 16 || op.height > 2000)
        throw new EditError('Enter a height between 16 and 2000.');
      const height = String(Math.round(op.height));
      const written = source.slice(block.bodyStart, block.bodyEnd);
      const body = quotesBlanked(written);
      const kept = /(^|[,\s])constraint\s*:/.test(body) ? '' : ', constraint: "on"';
      const end = block.bodyStart + written.trimEnd().length;
      return {
        edits: block.height
          ? [
              { end: block.height.end, start: block.height.start, text: height },
              ...(kept ? [{ end, start: end, text: kept }] : [])
            ]
          : [{ end, start: end, text: `, h: ${height}${kept}` }]
      };
    }

    case 'setNodeStyle': {
      for (const id of op.ids) if (!model.groups.has(id)) getNode(id);
      return { edits: setStyle(lines, headerIndex, op.ids, op.patch) };
    }

    case 'deleteNode':
    case 'deleteNodes': {
      const ids = op.type === 'deleteNode' ? [op.id] : op.ids;
      for (const id of ids) getNode(id);
      return { edits: deleteNodes(model, ids), select: null };
    }

    case 'addEdge': {
      requireEnd(op.from);
      requireEnd(op.to);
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

    case 'setEdgeLook': {
      const { link } = getEdge(op.index);
      const look = linkLook(source, link);
      const { end, start } = linkArrowRange(link);
      const line = op.line ?? look.line;
      const text = linkText({ arrow: op.arrow ?? look.arrow, length: look.length, line });
      const label = link.labelForm === 'inline' ? `|${plainEdgeLabel(link.label)}|` : '';
      // `A---oB` would read as a circle arrow, so the ends need room around them.
      const before = /\s/.test(source[start - 1] ?? ' ') ? '' : ' ';
      const after = label || /[\s|]/.test(source[end] ?? ' ') ? '' : ' ';
      return { edits: [{ end, start, text: `${before}${text}${label}${after}` }] };
    }

    case 'setEdgeColor': {
      getEdge(op.index);
      return { edits: setStyle(lines, headerIndex, [String(op.index)], op.patch, 'linkStyle') };
    }

    case 'reverseEdge': {
      const edge = getEdge(op.index);
      const { fromRef, link, statement, toRef } = edge;
      const raw = (ref: NodeRef) => source.slice(ref.start, ref.end);
      const name = source.slice(link.start, link.end);
      const moved = new Map([[edge.index, `${edge.to} ${edge.from} ${name}`]]);
      if (
        statement.links.length === 1 &&
        statement.groups.every((part) => part.refs.length === 1)
      ) {
        const text = applyEdits(source, [
          { end: fromRef.end, start: fromRef.start, text: raw(toRef) },
          { end: toRef.end, start: toRef.start, text: raw(fromRef) }
        ]);
        return { edits: changeTo(source, text), select: { kind: 'edge', id: String(edge.index) } };
      }
      const keys = new Set([edgeKey(statement, edge.linkIndex, fromRef, toRef)]);
      const { edits, removed } = rewriteLines(model, [statement.lineIndex], new Set(), keys);
      const without = applyEdits(source, edits.concat(removeLines(lines, removed)));
      const rest = parse(without);
      const text = applyEdits(without, [
        appendStatements(rest.lines, rest.headerIndex, [`${edge.to} ${name} ${edge.from}`])
      ]);
      return {
        edits: changeTo(source, keepLinkStyles(model, text, { moved })),
        select: { kind: 'edge', id: String(model.edges.length - 1) }
      };
    }

    case 'deleteEdge': {
      const edge = getEdge(op.index);
      const keys = new Set([edgeKey(edge.statement, edge.linkIndex, edge.fromRef, edge.toRef)]);
      const { edits, removed } = rewriteLines(model, [edge.statement.lineIndex], new Set(), keys);
      const text = applyEdits(source, edits.concat(removeLines(lines, removed)));
      return {
        edits: changeTo(source, keepLinkStyles(model, text, { dropped: new Set([edge.index]) })),
        select: null
      };
    }

    case 'addGroup': {
      const id = uniqueId(nodeIds(model), 's');
      const node = uniqueId(nodeIds(model), 'n');
      return {
        edits: [
          append(
            `subgraph ${id}["New group"]`,
            `    ${node}${wrapLabel('rect', 'New node')}`,
            'end'
          )
        ],
        select: { kind: 'group', id },
        editText: true
      };
    }

    case 'groupNodes': {
      for (const id of op.ids) getNode(id);
      if (!op.ids.length) throw new EditError('Select the nodes to group first.');
      const parents = new Set(op.ids.map((id) => groupOf(model, id)?.id));
      if (parents.size > 1)
        throw new EditError('Nodes from different groups cannot be grouped together.');
      const id = uniqueId(nodeIds(model), 's');
      const parent = groupOf(model, op.ids[0]);
      return {
        edits: addStatements(model, parent, [
          `subgraph ${id}["New group"]`,
          ...op.ids.map((node) => `    ${node}`),
          'end'
        ]),
        select: { kind: 'group', id },
        editText: true
      };
    }

    case 'setGroupTitle': {
      const group = getGroup(op.id);
      const title = op.title.trim();
      if (!title) throw new EditError('A group needs a title.');
      const line = lines[group.startLine];
      return {
        edits: [
          {
            end: line.end,
            start: line.contentStart,
            text: `subgraph ${group.id}[${quoteLabel(title)}]`
          }
        ]
      };
    }

    case 'ungroup': {
      const group = getGroup(op.id);
      const inner = lines
        .slice(group.startLine + 1, group.endLine)
        .filter((line) => /^direction\s/.test(line.content))
        .filter((line) => innermostGroup(model, line.index)?.id === group.id)
        .map((line) => line.index);
      const mentions = model.others
        .filter((other) => other.keyword === 'style' && other.targets.includes(group.id))
        .map((other) => other.lineIndex);
      if (model.edges.some((edge) => edge.from === group.id || edge.to === group.id))
        throw new EditError('Remove the links attached to this group first.');
      return {
        edits: removeLines(lines, [group.startLine, group.endLine, ...inner, ...mentions]),
        select: null
      };
    }

    case 'deleteGroup': {
      const group = getGroup(op.id);
      const inside = [...model.groups.values()].filter(
        (other) => other.startLine >= group.startLine && other.endLine <= group.endLine
      );
      const nodes = inside.flatMap((other) => other.nodes);
      const names = new Set(inside.map((other) => other.id));
      return {
        edits: sequence(source, [
          (next) => (nodes.length ? deleteNodes(next, nodes) : []),
          // The nodes are gone; what is left of the blocks are their own lines.
          (next) => {
            const start = next.groups.get(group.id);
            if (!start) return [];
            const linked = next.edges.filter((edge) => names.has(edge.from) || names.has(edge.to));
            const doomed = next.lines
              .slice(start.startLine, start.endLine + 1)
              .map((line) => line.index);
            for (const other of next.others)
              if (other.keyword === 'style' && names.has(other.targets[0]))
                doomed.push(other.lineIndex);
            const text = applyEdits(
              next.source,
              removeLines(next.lines, [
                ...doomed,
                ...linked.map((edge) => edge.statement.lineIndex)
              ])
            );
            const dropped = new Set(linked.map((edge) => edge.index));
            return changeTo(next.source, keepLinkStyles(next, text, { dropped }));
          }
        ]),
        select: null
      };
    }

    case 'moveToGroup': {
      const ids = op.ids.filter((id) => model.nodes.has(id));
      return {
        edits: sequence(
          source,
          ids.map((id) => (next) => moveNode(next, id, op.group))
        )
      };
    }

    case 'setDirection': {
      if (!isDirection(op.direction)) throw new EditError('Unknown direction.');
      const header = lines[headerIndex];
      const match = /^(flowchart(?:-elk)?|graph)(?:\s+(TB|TD|BT|LR|RL))?/i.exec(header.content);
      if (!match) throw new EditError('This diagram has no direction to change.');
      return {
        edits: [
          {
            end: header.contentStart + match[0].length,
            start: header.contentStart,
            text: `${match[1]} ${op.direction}`
          }
        ],
        resetLayout: true
      };
    }

    default:
      throw new EditError('Unsupported operation.');
  }
}

function innermostGroup(model: FlowchartModel, lineIndex: number): FlowGroup | undefined {
  let found: FlowGroup | undefined;
  for (const group of model.groups.values())
    if (
      lineIndex > group.startLine &&
      lineIndex < group.endLine &&
      (!found || group.startLine > found.startLine)
    )
      found = group;
  return found;
}

// ---------------------------------------------------------------------------
// UI description
// ---------------------------------------------------------------------------

export function palette(): PaletteItem<FlowchartOp>[] {
  return [
    {
      caption: 'Shape',
      icon: 'shapes',
      id: 'shape',
      label: 'Add shape',
      picker: { kind: 'shapes', op: (shape) => newShape(shape) }
    },
    {
      caption: 'Text box',
      icon: 'textBox',
      id: 'text',
      label: 'Add text',
      op: { label: 'Text', shape: 'text', type: 'addNode' }
    },
    {
      caption: 'Image',
      icon: 'image',
      id: 'image',
      label: 'Add image',
      picker: { kind: 'image', op: (image) => ({ image, label: 'Picture', type: 'addNode' }) }
    },
    {
      caption: 'Icon',
      icon: 'cloud',
      id: 'icon',
      label: 'Add icon',
      picker: {
        kind: 'icons',
        op: (icon, label) => ({ label: `${icon} ${label}`, shape: 'rounded', type: 'addNode' })
      }
    },
    {
      caption: 'Subgraph',
      icon: 'subgraph',
      id: 'group',
      label: 'Add group',
      op: { type: 'addGroup' }
    }
  ];
}

const newShape = (shape: string): FlowchartOp => ({
  label: shapeById(shape)?.id === 'rect' ? 'New node' : (shapeById(shape)?.label ?? 'New node'),
  shape,
  type: 'addNode'
});

export function direction(model: FlowchartModel): DirectionControl<FlowchartOp> | null {
  const header = model.lines[model.headerIndex];
  const match = /^(?:flowchart(?:-elk)?|graph)(?:\s+(TB|TD|BT|LR|RL))?/i.exec(
    header?.content ?? ''
  );
  if (!match) return null;
  const current = (match[1] ?? 'TB').toUpperCase();
  return {
    op: (value) => ({ direction: value, type: 'setDirection' }),
    value: current === 'TD' ? 'TB' : (current as Direction)
  };
}

const stylingFor = (model: FlowchartModel, ids: string[]): EditAction<FlowchartOp>[] =>
  styleActions(model.lines, model.headerIndex, ids, (patch) => ({
    ids,
    patch,
    type: 'setNodeStyle'
  }));

const pictureActions = (node: FlowNode, image: string): EditAction<FlowchartOp>[] => [
  {
    icon: 'image',
    id: 'image',
    label: 'Change image',
    panel: {
      kind: 'image',
      op: (next) => ({ id: node.id, image: next, type: 'setNodeImage' }),
      title: 'Change image',
      value: image
    }
  },
  {
    icon: 'size',
    id: 'size',
    label: 'Picture size',
    panel: {
      kind: 'size',
      op: (height) => ({ height, id: node.id, type: 'setNodeImageHeight' }),
      title: 'Picture size',
      value: node.imageHeight
    }
  },
  { editText: true, icon: 'text', id: 'caption', label: 'Edit caption' }
];

const ARROW_OPTIONS: { id: ArrowKind; label: string }[] = [
  { id: 'arrow', label: 'Arrow' },
  { id: 'arrow-both', label: 'Arrow, both ends' },
  { id: 'none', label: 'No arrow' },
  { id: 'circle', label: 'Circle' },
  { id: 'circle-both', label: 'Circle, both ends' },
  { id: 'cross', label: 'Cross' },
  { id: 'cross-both', label: 'Cross, both ends' }
];
const LINE_OPTIONS: { id: LineKind; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dotted', label: 'Dotted' },
  { id: 'thick', label: 'Thick' }
];

export function describeMany(
  ids: string[],
  model: FlowchartModel
): ElementDescription<FlowchartOp> | null {
  const nodes = ids.filter((id) => model.nodes.has(id));
  if (nodes.length < 2) return null;
  return {
    actions: [
      ...stylingFor(model, nodes),
      {
        icon: 'group',
        id: 'group',
        label: 'Group nodes',
        op: { ids: nodes, type: 'groupNodes' }
      },
      { icon: 'delete', id: 'delete', label: 'Delete', op: { ids: nodes, type: 'deleteNodes' } }
    ],
    title: `${nodes.length} nodes`
  };
}

export function dropInGroup(
  ids: string[],
  group: string | null,
  model: FlowchartModel
): FlowchartOp | null {
  const moving = ids.filter(
    (id) => model.nodes.has(id) && (groupOf(model, id)?.id ?? null) !== group
  );
  return moving.length ? { group, ids: moving, type: 'moveToGroup' } : null;
}

export const insideGroup = (op: FlowchartOp, group: string): FlowchartOp =>
  op.type === 'addNode' ? { ...op, group } : op;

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
        ...(node.image
          ? pictureActions(node, node.image)
          : [
              {
                id: 'shape',
                icon: 'shape' as const,
                label: 'Change shape',
                panel: {
                  kind: 'shapes' as const,
                  op: (shape: string): FlowchartOp => ({
                    type: 'setNodeShape',
                    id: node.id,
                    shape
                  }),
                  title: 'Change shape',
                  value: node.shape
                }
              }
            ]),
        // A picture covers its background.
        ...stylingFor(model, [node.id]).filter(
          ({ id }) => !node.image || id === 'border' || id === 'text-color'
        ),
        {
          id: 'connect',
          icon: 'connect',
          label: 'Connect to another node',
          connect: {
            kinds: ['node', 'group'],
            hint: 'Click the node to connect to',
            op: (target) => ({ type: 'addEdge', from: node.id, to: target.id })
          }
        },
        {
          id: 'group',
          icon: 'group',
          label: 'Put in a new group',
          op: { ids: [node.id], type: 'groupNodes' }
        },
        {
          id: 'duplicate',
          icon: 'copy',
          label: 'Duplicate',
          op: { type: 'duplicateNode', id: node.id }
        },
        { id: 'delete', icon: 'delete', label: 'Delete', op: { type: 'deleteNode', id: node.id } }
      ],
      connectNew: { type: 'addConnectedNode', from: node.id },
      quickAdd: { label: 'Add connected node', op: { type: 'addConnectedNode', from: node.id } },
      range: { start: first.start, end: first.end },
      ...(UNLABELLED_SHAPES.has(node.shape)
        ? {}
        : {
            text: {
              value: node.label,
              op: (value: string): FlowchartOp => ({
                type: 'setNodeLabel',
                id: node.id,
                label: value
              })
            }
          }),
      title: 'Node'
    };
  }

  if (ref.kind === 'group') {
    const group = model.groups.get(ref.id);
    if (!group) return null;
    const line = model.lines[group.startLine];
    return {
      actions: [
        { id: 'rename', icon: 'text', label: 'Rename group', editText: true },
        ...stylingFor(model, [group.id]),
        {
          id: 'add',
          icon: 'add',
          label: 'Add node to group',
          op: { group: group.id, type: 'addNode' }
        },
        {
          id: 'connect',
          icon: 'connect',
          label: 'Connect to another node',
          connect: {
            kinds: ['node', 'group'],
            hint: 'Click the node to connect to',
            op: (target) => ({ type: 'addEdge', from: group.id, to: target.id })
          }
        },
        {
          id: 'ungroup',
          icon: 'ungroup',
          label: 'Ungroup, keep the nodes',
          op: { id: group.id, type: 'ungroup' }
        },
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete group and nodes',
          op: { id: group.id, type: 'deleteGroup' }
        }
      ],
      range: { start: line.contentStart, end: line.end },
      text: {
        op: (title) => ({ id: group.id, title, type: 'setGroupTitle' }),
        part: 'title',
        value: group.title
      },
      title: 'Group'
    };
  }

  if (ref.kind === 'edge') {
    const edge = model.edges[Number(ref.id)];
    if (!edge) return null;
    const look = linkLook(model.source, edge.link);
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
          id: 'arrow',
          icon: 'arrow',
          label: 'Arrow type',
          menu: ARROW_OPTIONS.map((option) => ({
            label: option.label,
            active: look.arrow === option.id,
            drawing: option.id,
            op: { type: 'setEdgeLook', index: edge.index, arrow: option.id }
          }))
        },
        {
          id: 'style',
          icon: 'line',
          label: 'Line style',
          menu: LINE_OPTIONS.map((option) => ({
            label: option.label,
            active: look.line === option.id,
            drawing: option.id,
            op: { type: 'setEdgeLook', index: edge.index, line: option.id }
          }))
        },
        {
          id: 'color',
          icon: 'fill',
          label: 'Line color',
          panel: {
            kind: 'color',
            op: (patch) => ({ type: 'setEdgeColor', index: edge.index, patch }),
            property: 'stroke',
            style: readStyle(model.lines, model.headerIndex, String(edge.index), 'linkStyle'),
            title: 'Line color'
          }
        },
        {
          id: 'reverse',
          icon: 'swap',
          label: 'Reverse direction',
          op: { type: 'reverseEdge', index: edge.index }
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
  for (const [el, id] of drawnNodes(svg, `${svg.id}-flowchart-`))
    if (model.nodes.has(id)) mark(el, 'node', id);
  svg.querySelectorAll('g.cluster').forEach((el) => {
    const id = el.id.startsWith(`${svg.id}-`) ? el.id.slice(svg.id.length + 1) : el.id;
    if (!model.groups.has(id)) return;
    mark(el, 'group', id);
    el.querySelector('.cluster-label')?.setAttribute('data-ve-part', 'title');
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
  describeMany,
  direction,
  dropInGroup,
  insideGroup,
  kind: 'flowchart',
  palette,
  parse
};

export default adapter;
