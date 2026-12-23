/**
 * Visual-edit adapter for Mermaid state diagrams (stateDiagram / stateDiagram-v2).
 * Handles simple states and transitions; composite states and notes are left
 * to the code editor.
 */
import {
  addHitArea,
  appendStatements,
  findHeaderIndex,
  mark,
  removeOrReplaceLines,
  scanLines,
  uniqueId,
  type ScannedLine
} from './common';
import {
  directionControl,
  retargetStyles,
  setDirectionStatement,
  setStyle,
  styleActions
} from './styles';
import { EditError } from './textEdits';
import type {
  DiagramAdapter,
  DirectionControl,
  EditResult,
  ElementDescription,
  ElementRef,
  PaletteItem,
  StylePatch,
  TextEdit
} from './types';

interface StateRef {
  end: number;
  start: number;
}

interface StateAlias {
  labelEnd: number;
  labelStart: number;
  lineIndex: number;
}

interface StateDescription {
  colonEnd: number;
  end: number;
  lineIndex: number;
  start: number;
}

interface StateNode {
  alias: StateAlias | null;
  composite: boolean;
  declared: boolean;
  description: StateDescription | null;
  id: string;
  label: string;
  lineIndexes: Set<number>;
  refs: StateRef[];
}

interface StateTransition {
  colonStart: number | null;
  from: string;
  index: number;
  label: string;
  lineIndex: number;
  to: string;
  toEnd: number;
}

export interface StateModel {
  headerIndex: number;
  kind: 'state';
  lines: ScannedLine[];
  source: string;
  states: Map<string, StateNode>;
  transitions: StateTransition[];
}

export type StateOp =
  | { type: 'addState' }
  | { direction: string; type: 'setDirection' }
  | { ids: string[]; patch: StylePatch; type: 'setStateStyle' }
  | { from: string; type: 'addConnectedState' }
  | { id: string; label: string; type: 'setStateLabel' }
  | { id: string; type: 'markStart' }
  | { id: string; type: 'markEnd' }
  | { from: string; to: string; type: 'addTransition' }
  | { index: number; label: string; type: 'setTransitionLabel' }
  | { index: number; type: 'deleteTransition' }
  | { id: string; type: 'deleteState' };

const ID = '([\\w.-]+)';
const END = '(\\[\\*\\]|[\\w.-]+)';
const TRANSITION_RE = new RegExp(`^${END}\\s*-->\\s*${END}\\s*(?::(.*))?$`);
const ALIAS_RE = new RegExp(`^state\\s+"([^"]*)"\\s+as\\s+${ID}\\s*(\\{)?$`);
const STATE_RE = new RegExp(`^state\\s+${ID}\\s*(<<[^>]+>>)?\\s*(\\{)?$`);
const DESCRIPTION_RE = new RegExp(`^${ID}\\s*:(.*)$`);
const BARE_RE = new RegExp(`^${ID}$`);
const NOTE_BLOCK_RE = /^note\s+(left|right)\s+of\s+[^:]+$/i;
const VALID_ID_RE = /^\w+$/;
const RESERVED = new Set(['end', 'state', 'note', 'direction', 'classDef', 'class', 'style']);

export function parse(source: string): StateModel {
  const lines = scanLines(source);
  const headerIndex = findHeaderIndex(lines);
  const model: StateModel = {
    headerIndex,
    kind: 'state',
    lines,
    source,
    states: new Map<string, StateNode>(),
    transitions: []
  };
  if (headerIndex === -1) return model;

  const state = (id: string): StateNode => {
    let s = model.states.get(id);
    if (!s) {
      s = {
        alias: null,
        composite: false,
        declared: false,
        description: null,
        id,
        label: id,
        lineIndexes: new Set<number>(),
        refs: []
      };
      model.states.set(id, s);
    }
    return s;
  };
  const addRef = (id: string, lineIndex: number, start: number): StateNode => {
    const s = state(id);
    s.refs.push({ start, end: start + id.length });
    s.lineIndexes.add(lineIndex);
    return s;
  };

  let inNote = false;
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.blank || line.comment) continue;
    const content = line.content;
    const base = line.contentStart;

    if (inNote) {
      if (/^end\s+note$/i.test(content)) inNote = false;
      continue;
    }
    if (NOTE_BLOCK_RE.test(content)) {
      inNote = true;
      continue;
    }

    let m = TRANSITION_RE.exec(content);
    if (m) {
      const toStart = content.indexOf(m[2], content.indexOf('-->', m[1].length) + 3);
      const transition: StateTransition = {
        colonStart: null,
        from: m[1],
        index: model.transitions.length,
        label: '',
        lineIndex: line.index,
        to: m[2],
        toEnd: base + toStart + m[2].length
      };
      if (m[3] !== undefined) {
        transition.label = m[3].trim();
        transition.colonStart = base + content.length - m[3].length - 1;
      }
      model.transitions.push(transition);
      if (m[1] !== '[*]') addRef(m[1], line.index, base);
      if (m[2] !== '[*]') addRef(m[2], line.index, base + toStart);
      continue;
    }

    m = ALIAS_RE.exec(content);
    if (m) {
      const idStart = content.lastIndexOf(m[2], content.length - (m[3] ? 1 : 0));
      const s = addRef(m[2], line.index, base + idStart);
      const labelStart = base + content.indexOf('"') + 1;
      s.alias = { lineIndex: line.index, labelStart, labelEnd: labelStart + m[1].length };
      s.label = m[1];
      s.declared = true;
      if (m[3]) s.composite = true;
      continue;
    }

    m = STATE_RE.exec(content);
    if (m) {
      const s = addRef(m[1], line.index, base + content.indexOf(m[1], 5));
      s.declared = true;
      if (m[3]) s.composite = true;
      continue;
    }

    const first = /^[\w.-]+/.exec(content);
    if (first && RESERVED.has(first[0])) continue;

    m = DESCRIPTION_RE.exec(content);
    if (m) {
      const s = addRef(m[1], line.index, base);
      const text = m[2].trim();
      const start = base + content.length - m[2].trimStart().length;
      if (!s.description)
        s.description = {
          lineIndex: line.index,
          start,
          end: start + text.length,
          colonEnd: base + content.length - m[2].length
        };
      if (!s.alias) s.label = text || s.id;
      s.declared = true;
      continue;
    }

    m = BARE_RE.exec(content);
    if (m) {
      const s = addRef(m[1], line.index, base);
      s.declared = true;
    }
  }
  return model;
}

/** Keep states alive when the only lines mentioning them are being removed. */
function orphanReplacements(
  model: StateModel,
  removed: Set<number>,
  deleted: StateNode | null
): Map<number, string> {
  const replacements = new Map<number, string>();
  for (const other of model.states.values()) {
    if (other === deleted) continue;
    const mine = [...other.lineIndexes];
    if (mine.length === 0 || !mine.every((lineIndex) => removed.has(lineIndex))) continue;
    const lineIndex = Math.min(...mine);
    const existing = replacements.get(lineIndex);
    replacements.set(
      lineIndex,
      existing ? `${existing}\n${model.lines[lineIndex].indent}${other.id}` : other.id
    );
  }
  return replacements;
}

export function apply(source: string, model: StateModel, op: StateOp): EditResult {
  if (model.headerIndex === -1) throw new EditError('Add the `stateDiagram-v2` header first.');
  const { lines, headerIndex } = model;
  const getState = (id: string): StateNode => {
    const s = model.states.get(id);
    if (!s) throw new EditError('This state can only be edited in the code.');
    return s;
  };
  const getTransition = (index: number): StateTransition => {
    const transition = model.transitions[Number(index)];
    if (!transition) throw new EditError('This transition can only be edited in the code.');
    return transition;
  };
  const append = (...statements: string[]): TextEdit =>
    appendStatements(lines, headerIndex, statements);

  switch (op.type) {
    case 'addState': {
      const id = uniqueId(new Set(model.states.keys()), 'State');
      return { edits: [append(id)], select: { kind: 'state', id }, editText: true };
    }

    case 'addConnectedState': {
      getState(op.from);
      const id = uniqueId(new Set(model.states.keys()), 'State');
      return {
        edits: [append(`${op.from} --> ${id}`)],
        select: { kind: 'state', id },
        editText: true
      };
    }

    case 'setStateLabel': {
      const s = getState(op.id);
      const label = String(op.label).trim();
      if (!label) throw new EditError('A state needs a name.');
      if (s.alias) {
        return {
          edits: [
            { start: s.alias.labelStart, end: s.alias.labelEnd, text: label.replace(/"/g, "'") }
          ]
        };
      }
      if (s.description) {
        return {
          edits: [
            {
              start: s.description.colonEnd,
              end: lines[s.description.lineIndex].end,
              text: ` ${label}`
            }
          ]
        };
      }
      if (label === s.id) return { edits: [] };
      if (VALID_ID_RE.test(label) && !RESERVED.has(label)) {
        if (model.states.has(label)) throw new EditError(`"${label}" already exists.`);
        const styled = retargetStyles(lines, headerIndex, s.id, label);
        return {
          edits: [
            ...s.refs.map((ref) => ({ start: ref.start, end: ref.end, text: label })),
            ...removeOrReplaceLines(lines, styled.removed, styled.replacements)
          ],
          rename: { from: s.id, to: label },
          select: { kind: 'state', id: label }
        };
      }
      return { edits: [append(`${s.id} : ${label}`)] };
    }

    case 'markStart':
      getState(op.id);
      return { edits: [append(`[*] --> ${op.id}`)] };

    case 'markEnd':
      getState(op.id);
      return { edits: [append(`${op.id} --> [*]`)] };

    case 'addTransition': {
      getState(op.from);
      getState(op.to);
      return {
        edits: [append(`${op.from} --> ${op.to}`)],
        select: { kind: 'transition', id: String(model.transitions.length) }
      };
    }

    case 'setTransitionLabel': {
      const transition = getTransition(op.index);
      const label = String(op.label).trim();
      const lineEnd = lines[transition.lineIndex].end;
      if (transition.colonStart !== null) {
        const start = label ? transition.colonStart : transition.toEnd;
        return { edits: [{ start, end: lineEnd, text: label ? `: ${label}` : '' }] };
      }
      return {
        edits: label ? [{ start: transition.toEnd, end: lineEnd, text: ` : ${label}` }] : []
      };
    }

    case 'deleteTransition': {
      const transition = getTransition(op.index);
      const removed = new Set([transition.lineIndex]);
      return {
        edits: removeOrReplaceLines(lines, removed, orphanReplacements(model, removed, null)),
        select: null
      };
    }

    case 'deleteState': {
      const s = getState(op.id);
      if (s.composite) throw new EditError('Composite states can only be deleted in the code.');
      const styled = retargetStyles(lines, headerIndex, s.id, null);
      const removed = new Set([...s.lineIndexes, ...styled.removed]);
      const replacements = new Map([
        ...styled.replacements,
        ...orphanReplacements(model, removed, s)
      ]);
      return { edits: removeOrReplaceLines(lines, removed, replacements), select: null };
    }

    case 'setStateStyle': {
      for (const id of op.ids) getState(id);
      return { edits: setStyle(lines, headerIndex, op.ids, op.patch) };
    }

    case 'setDirection':
      return { edits: setDirectionStatement(lines, headerIndex, op.direction), resetLayout: true };

    default:
      throw new EditError('Unsupported operation.');
  }
}

export function palette(): PaletteItem<StateOp>[] {
  return [
    {
      caption: 'State',
      icon: 'rectangle',
      id: 'state',
      label: 'Add state',
      op: { type: 'addState' }
    }
  ];
}

export function describe(ref: ElementRef, model: StateModel): ElementDescription<StateOp> | null {
  if (ref.kind === 'state') {
    const s = model.states.get(ref.id);
    if (!s) return null;
    const range = s.refs[0];
    return {
      actions: [
        {
          id: 'connect',
          icon: 'connect',
          label: 'Add transition to…',
          connect: {
            kinds: ['state'],
            hint: 'Click the state to transition to',
            op: (target) => ({ type: 'addTransition', from: s.id, to: target.id })
          }
        },
        {
          id: 'self',
          icon: 'replay',
          label: 'Transition to itself',
          op: { type: 'addTransition', from: s.id, to: s.id }
        },
        { id: 'start', icon: 'play', label: 'Mark as start', op: { type: 'markStart', id: s.id } },
        { id: 'end', icon: 'stop', label: 'Mark as end', op: { type: 'markEnd', id: s.id } },
        ...styleActions<StateOp>(model.lines, model.headerIndex, [s.id], (patch) => ({
          ids: [s.id],
          patch,
          type: 'setStateStyle'
        })),
        { id: 'delete', icon: 'delete', label: 'Delete', op: { type: 'deleteState', id: s.id } }
      ],
      connectNew: { type: 'addConnectedState', from: s.id },
      quickAdd: { label: 'Add next state', op: { type: 'addConnectedState', from: s.id } },
      range: range ? { start: range.start, end: range.end } : undefined,
      text: {
        value: s.label,
        op: (value) => ({ type: 'setStateLabel', id: s.id, label: value })
      },
      title: 'State'
    };
  }

  if (ref.kind === 'transition') {
    const transition = model.transitions[Number(ref.id)];
    if (!transition) return null;
    const line = model.lines[transition.lineIndex];
    return {
      title: 'Transition',
      text: {
        value: transition.label,
        placeholder: 'Label',
        allowEmpty: true,
        op: (value) => ({ type: 'setTransitionLabel', index: transition.index, label: value })
      },
      actions: [
        { id: 'label', icon: 'text', label: 'Edit label', editText: true },
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete',
          op: { type: 'deleteTransition', index: transition.index }
        }
      ],
      range: { start: line.contentStart, end: line.end }
    };
  }
  return null;
}

export function describeMany(ids: string[], model: StateModel): ElementDescription<StateOp> | null {
  const states = ids.filter((id) => model.states.has(id));
  if (states.length < 2) return null;
  return {
    actions: styleActions<StateOp>(model.lines, model.headerIndex, states, (patch) => ({
      ids: states,
      patch,
      type: 'setStateStyle'
    })),
    title: `${states.length} states`
  };
}

export const direction = (model: StateModel): DirectionControl<StateOp> | null =>
  directionControl(model.lines, model.headerIndex, (value) => ({
    direction: value,
    type: 'setDirection'
  }));

export function bind(svg: SVGSVGElement, model: StateModel): void {
  const prefix = `${svg.id}-state-`;
  svg.querySelectorAll('g.node').forEach((el) => {
    if (!el.id.startsWith(prefix)) return;
    const id = el.id.slice(prefix.length).replace(/-\d+$/, '');
    if (model.states.has(id)) mark(el, 'state', id);
  });

  const paths = [...svg.querySelectorAll('path[data-edge="true"]')];
  if (paths.length !== model.transitions.length) return;
  const indexed = paths.map((path) => {
    const m = /^edge(\d+)$/.exec(path.getAttribute('data-id') || '');
    return m ? Number(m[1]) : -1;
  });
  if (
    indexed.some((index) => index < 0 || index >= paths.length) ||
    new Set(indexed).size !== paths.length
  )
    return;

  paths.forEach((path, i) => {
    const index = indexed[i];
    mark(path, 'transition', index);
    addHitArea(path, 'transition', index);
    const dataId = path.getAttribute('data-id');
    svg.querySelectorAll('g.edgeLabel g.label').forEach((label) => {
      if (label.getAttribute('data-id') === dataId && label.textContent?.trim())
        mark(label.closest('g.edgeLabel') || label, 'transition', index);
    });
  });
}

const adapter: DiagramAdapter<StateModel, StateOp> = {
  apply,
  bind,
  describe,
  describeMany,
  direction,
  kind: 'state',
  palette,
  parse
};

export default adapter;
