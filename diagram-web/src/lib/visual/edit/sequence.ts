/**
 * Visual-edit adapter for Mermaid sequence diagrams.
 * Sequence diagrams are strictly one statement per line, so the model is a
 * list of participants and messages with their line and column ranges.
 */
import {
  addHitArea,
  appendStatements,
  bodyIndent,
  findHeaderIndex,
  insertAfterLine,
  mark,
  removeOrReplaceLines,
  scanLines,
  uniqueId,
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

interface SourceRange {
  end: number;
  start: number;
}

interface ParticipantDecl {
  aliasEnd: number | null;
  aliasStart: number | null;
  idEnd: number;
  keyword: string;
  lineIndex: number;
}

interface SequenceParticipant {
  decl: ParticipantDecl | null;
  id: string;
  label: string;
  lineIndexes: Set<number>;
  refs: SourceRange[];
}

type DeclaredParticipant = SequenceParticipant & { decl: ParticipantDecl };

interface SequenceMessage {
  arrow: string;
  arrowEnd: number;
  arrowStart: number;
  colonEnd: number;
  from: string;
  fromEnd: number;
  fromStart: number;
  index: number;
  lineIndex: number;
  text: string;
  textEnd: number;
  textStart: number;
  to: string;
  toEnd: number;
  toStart: number;
}

export interface SequenceModel {
  headerIndex: number;
  kind: 'sequence';
  lines: ScannedLine[];
  messages: SequenceMessage[];
  participants: Map<string, SequenceParticipant>;
  source: string;
}

export type SequenceOp =
  | { actor?: boolean; type: 'addParticipant' }
  | { id: string; label: string; type: 'setParticipantLabel' }
  | { id: string; type: 'deleteParticipant' }
  | { from: string; text?: string; to: string; type: 'addMessage' }
  | { index: number; text: string; type: 'setMessageText' }
  | { arrow: string; index: number; type: 'setMessageArrow' }
  | { index: number; type: 'reverseMessage' }
  | { index: number; type: 'deleteMessage' };

export const ARROWS = [
  { id: '->>', label: 'Solid arrow' },
  { id: '-->>', label: 'Dotted arrow' },
  { id: '->', label: 'Solid line' },
  { id: '-->', label: 'Dotted line' },
  { id: '-x', label: 'Solid cross' },
  { id: '--x', label: 'Dotted cross' },
  { id: '-)', label: 'Async' },
  { id: '--)', label: 'Dotted async' },
  { id: '<<->>', label: 'Two-way' },
  { id: '<<-->>', label: 'Dotted two-way' }
];

const ARROW_SOURCE = [
  '<<-->>',
  '<<->>',
  '-->>',
  '->>',
  '--x',
  '-x',
  '--\\)',
  '-\\)',
  '-->',
  '->'
].join('|');
const MESSAGE_RE = new RegExp(`^(.+?)\\s*(${ARROW_SOURCE})\\s*([+-]?)\\s*(.+?)\\s*:(.*)$`);
const PARTICIPANT_RE = /^(create\s+)?(participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/;
const NOTE_RE = /^note\s+(?:left of|right of|over)\s+([^:]+):/i;
const ACTIVATION_RE = /^(activate|deactivate|destroy)\s+(.+)$/;
const VALID_NAME_RE = /^[^\-+:;,<>#@\n]+$/;

export const parse = (source: string): SequenceModel => {
  const lines = scanLines(source);
  const headerIndex = findHeaderIndex(lines);
  const model: SequenceModel = {
    headerIndex,
    kind: 'sequence',
    lines,
    messages: [],
    participants: new Map(),
    source
  };
  if (headerIndex === -1) return model;

  const participant = (id: string): SequenceParticipant => {
    let p = model.participants.get(id);
    if (!p) {
      p = { decl: null, id, label: id, lineIndexes: new Set(), refs: [] };
      model.participants.set(id, p);
    }
    return p;
  };
  const addRef = (id: string, lineIndex: number, start: number, end: number): void => {
    const p = participant(id);
    p.refs.push({ start, end });
    p.lineIndexes.add(lineIndex);
  };

  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.blank || line.comment) continue;
    const content = line.content;
    const base = line.contentStart;

    let m = PARTICIPANT_RE.exec(content);
    if (m) {
      const rawId = m[3].split('@{')[0].trim();
      const idStart = base + content.indexOf(m[3], (m[1] || '').length + m[2].length);
      const p = participant(rawId);
      p.lineIndexes.add(line.index);
      p.refs.push({ start: idStart, end: idStart + rawId.length });
      if (!p.decl) {
        p.decl = {
          aliasEnd: null,
          aliasStart: null,
          idEnd: idStart + rawId.length,
          keyword: m[2],
          lineIndex: line.index
        };
        if (m[4] !== undefined) {
          const alias = m[4].trim();
          p.decl.aliasStart = base + content.lastIndexOf(alias);
          p.decl.aliasEnd = p.decl.aliasStart + alias.length;
          p.label = alias;
        }
      }
      continue;
    }

    m = MESSAGE_RE.exec(content);
    if (m) {
      const from = m[1].trim();
      const to = m[4].trim();
      const arrowStart = content.indexOf(m[2], m[1].length);
      const arrowEnd = arrowStart + m[2].length;
      let toStart = arrowEnd;
      while (/[\s+-]/.test(content[toStart])) toStart += 1;
      const rawTextStart = content.length - m[5].length;
      const lead = m[5].length - m[5].trimStart().length;
      const text = m[5].trim();
      const message: SequenceMessage = {
        arrow: m[2],
        arrowEnd: base + arrowEnd,
        arrowStart: base + arrowStart,
        colonEnd: base + rawTextStart,
        from,
        fromEnd: base + from.length,
        fromStart: base,
        index: model.messages.length,
        lineIndex: line.index,
        text,
        textEnd: base + rawTextStart + lead + text.length,
        textStart: base + rawTextStart + lead,
        to,
        toEnd: base + toStart + to.length,
        toStart: base + toStart
      };
      model.messages.push(message);
      addRef(from, line.index, message.fromStart, message.fromEnd);
      addRef(to, line.index, message.toStart, message.toEnd);
      continue;
    }

    m = NOTE_RE.exec(content);
    if (m) {
      let cursor = content.indexOf(m[1]);
      for (const part of m[1].split(',')) {
        const name = part.trim();
        const at = content.indexOf(name, cursor);
        if (name) addRef(name, line.index, base + at, base + at + name.length);
        cursor = at + name.length;
      }
      continue;
    }

    m = ACTIVATION_RE.exec(content);
    if (m) {
      const name = m[2].trim();
      const at = content.indexOf(name, m[1].length);
      addRef(name, line.index, base + at, base + at + name.length);
    }
  }
  return model;
};

const requireBody = (model: SequenceModel): void => {
  if (model.headerIndex === -1) throw new EditError('Add the `sequenceDiagram` header first.');
};

export const apply = (source: string, model: SequenceModel, op: SequenceOp): EditResult => {
  requireBody(model);
  const { lines, headerIndex } = model;
  const getParticipant = (id: string): SequenceParticipant => {
    const p = model.participants.get(id);
    if (!p) throw new EditError('This participant can only be edited in the code.');
    return p;
  };
  const getMessage = (index: number): SequenceMessage => {
    const message: SequenceMessage | undefined = model.messages[Number(index)];
    if (!message) throw new EditError('This message can only be edited in the code.');
    return message;
  };

  switch (op.type) {
    case 'addParticipant': {
      const id = uniqueId(new Set(model.participants.keys()), 'P');
      const statement = `${op.actor ? 'actor' : 'participant'} ${id} as ${op.actor ? 'Actor' : 'Participant'}`;
      const all = [...model.participants.values()];
      const declared = all.filter((p): p is DeclaredParticipant => p.decl !== null);
      let edit: TextEdit;
      if (declared.length > 0 && declared.length === all.length) {
        const lastLine = lines[Math.max(...declared.map((p) => p.decl.lineIndex))];
        edit = insertAfterLine(lastLine, [statement], lastLine.indent);
      } else {
        edit = appendStatements(lines, headerIndex, [statement]);
      }
      return { edits: [edit], select: { kind: 'participant', id }, editText: true };
    }

    case 'setParticipantLabel': {
      const p = getParticipant(op.id);
      const label = String(op.label).trim();
      if (!label) throw new EditError('A participant needs a name.');
      if (p.decl && p.decl.aliasStart !== null && p.decl.aliasEnd !== null) {
        return { edits: [{ start: p.decl.aliasStart, end: p.decl.aliasEnd, text: label }] };
      }
      if (p.decl) {
        return { edits: [{ start: p.decl.idEnd, end: p.decl.idEnd, text: ` as ${label}` }] };
      }
      if (label === p.id) return { edits: [] };
      if (!VALID_NAME_RE.test(label)) {
        throw new EditError(
          'Names cannot contain - + : ; , < > # @ unless the participant is declared in the code.'
        );
      }
      if (model.participants.has(label)) throw new EditError(`"${label}" already exists.`);
      return {
        edits: p.refs.map((ref) => ({ start: ref.start, end: ref.end, text: label })),
        select: { kind: 'participant', id: label }
      };
    }

    case 'deleteParticipant': {
      const p = getParticipant(op.id);
      const removed = new Set(p.lineIndexes);
      // Participants that only existed through the removed messages stay on the diagram.
      const replacements = new Map<number, string>();
      for (const other of model.participants.values()) {
        if (other === p || other.decl) continue;
        if ([...other.lineIndexes].every((lineIndex) => removed.has(lineIndex))) {
          const lineIndex = Math.min(...other.lineIndexes);
          if (!replacements.has(lineIndex)) replacements.set(lineIndex, `participant ${other.id}`);
        }
      }
      return { edits: removeOrReplaceLines(lines, removed, replacements), select: null };
    }

    case 'addMessage': {
      getParticipant(op.from);
      getParticipant(op.to);
      return {
        edits: [
          appendStatements(
            lines,
            headerIndex,
            [`${op.from}->>${op.to}: ${op.text || 'Message'}`],
            bodyIndent(lines, headerIndex)
          )
        ],
        select: { kind: 'message', id: String(model.messages.length) },
        editText: true
      };
    }

    case 'setMessageText': {
      const message = getMessage(op.index);
      const text = String(op.text).trim();
      if (!text) throw new EditError('A message needs some text.');
      return {
        edits: [{ start: message.colonEnd, end: lines[message.lineIndex].end, text: ` ${text}` }]
      };
    }

    case 'setMessageArrow': {
      const message = getMessage(op.index);
      if (!ARROWS.some((a) => a.id === op.arrow)) throw new EditError('Unknown arrow.');
      return { edits: [{ start: message.arrowStart, end: message.arrowEnd, text: op.arrow }] };
    }

    case 'reverseMessage': {
      const message = getMessage(op.index);
      if (message.from === message.to) return { edits: [] };
      return {
        edits: [
          { start: message.fromStart, end: message.fromEnd, text: message.to },
          { start: message.toStart, end: message.toEnd, text: message.from }
        ]
      };
    }

    case 'deleteMessage': {
      const message = getMessage(op.index);
      const removed = new Set([message.lineIndex]);
      const replacements = new Map<number, string>();
      for (const id of new Set([message.from, message.to])) {
        const p = model.participants.get(id);
        if (!p) continue;
        if (!p.decl && [...p.lineIndexes].every((lineIndex) => removed.has(lineIndex))) {
          const existing = replacements.get(message.lineIndex);
          replacements.set(
            message.lineIndex,
            existing
              ? `${existing}\n${lines[message.lineIndex].indent}participant ${id}`
              : `participant ${id}`
          );
        }
      }
      return { edits: removeOrReplaceLines(lines, removed, replacements), select: null };
    }

    default:
      throw new EditError('Unsupported operation.');
  }
};

export const palette = (): PaletteItem<SequenceOp>[] => {
  return [
    {
      caption: 'Participant',
      icon: 'rectangle',
      id: 'participant',
      label: 'Add participant',
      op: { type: 'addParticipant' }
    },
    {
      caption: 'Actor',
      icon: 'person',
      id: 'actor',
      label: 'Add actor',
      op: { type: 'addParticipant', actor: true }
    }
  ];
};

export const describe = (
  ref: ElementRef,
  model: SequenceModel
): ElementDescription<SequenceOp> | null => {
  if (ref.kind === 'participant') {
    const p = model.participants.get(ref.id);
    if (!p) return null;
    const order = [...model.participants.keys()];
    const at = order.indexOf(p.id);
    const neighbour = order[at + 1] || order[at - 1] || p.id;
    const range: SourceRange | undefined = p.refs[0];
    return {
      actions: [
        {
          id: 'connect',
          icon: 'connect',
          label: 'Send a message to…',
          connect: {
            kinds: ['participant'],
            hint: 'Click the participant that receives the message',
            op: (target) => ({ type: 'addMessage', from: p.id, to: target.id })
          }
        },
        {
          id: 'self',
          icon: 'replay',
          label: 'Message to self',
          op: { type: 'addMessage', from: p.id, to: p.id }
        },
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete',
          op: { type: 'deleteParticipant', id: p.id }
        }
      ],
      quickAdd: { label: 'Add message', op: { type: 'addMessage', from: p.id, to: neighbour } },
      range: range ? { start: range.start, end: range.end } : undefined,
      text: {
        value: p.label,
        op: (value) => ({ type: 'setParticipantLabel', id: p.id, label: value })
      },
      title: 'Participant'
    };
  }

  if (ref.kind === 'message') {
    const message: SequenceMessage | undefined = model.messages[Number(ref.id)];
    if (!message) return null;
    const line = model.lines[message.lineIndex];
    return {
      title: 'Message',
      text: {
        value: message.text,
        op: (value) => ({ type: 'setMessageText', index: message.index, text: value })
      },
      actions: [
        { id: 'label', icon: 'text', label: 'Edit text', editText: true },
        {
          id: 'arrow',
          icon: 'line',
          label: 'Arrow style',
          menu: ARROWS.map((arrow) => ({
            label: arrow.label,
            active: message.arrow === arrow.id,
            op: { type: 'setMessageArrow', index: message.index, arrow: arrow.id }
          }))
        },
        {
          id: 'reverse',
          icon: 'swap',
          label: 'Reverse direction',
          op: { type: 'reverseMessage', index: message.index }
        },
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete',
          op: { type: 'deleteMessage', index: message.index }
        }
      ],
      range: { start: line.contentStart, end: line.end }
    };
  }
  return null;
};

/**
 * The text of every message, as the elements Mermaid drew for it. A message
 * that wraps (`<br/>`) gets one `<text>` per line, all of them right before
 * the line of the message itself.
 */
const messageTexts = (svg: SVGSVGElement, count: number): Element[][] => {
  const perMessage: Element[][] = [];
  let lines: Element[] = [];
  for (const el of svg.querySelectorAll('text.messageText, [data-et="message"]')) {
    if (el.matches('text.messageText')) lines.push(el);
    else {
      perMessage.push(lines);
      lines = [];
    }
  }
  if (!lines.length && perMessage.length === count) return perMessage;
  // Unknown drawing order: only trust a plain one-to-one match.
  const texts = [...svg.querySelectorAll('text.messageText')];
  return texts.length === count ? texts.map((el) => [el]) : [];
};

/** Lines of one message are grouped, so the selection hugs the whole text. */
const markMessageText = (lines: Element[], index: number): void => {
  const [first] = lines;
  const adjacent = lines.every((el, i) => i === 0 || lines[i - 1].nextElementSibling === el);
  if (lines.length < 2 || !adjacent || !first.parentNode) {
    for (const el of lines) mark(el, 'message', index);
    return;
  }
  const group = first.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
  first.parentNode.insertBefore(group, first);
  group.append(...lines);
  mark(group, 'message', index);
};

export const bind = (svg: SVGSVGElement, model: SequenceModel): void => {
  svg.querySelectorAll('[data-et="participant"]').forEach((el) => {
    const id = el.getAttribute('data-id');
    if (id !== null && model.participants.has(id)) mark(el, 'participant', id);
  });
  svg.querySelectorAll('.actor-bottom[name]').forEach((el) => {
    const id = el.getAttribute('name');
    if (id === null || !model.participants.has(id)) return;
    // The bottom box and its name share an anonymous group: tag the group, so
    // that a click on the name counts as well.
    const group = el.parentElement;
    const wraps =
      group?.localName === 'g' && group.attributes.length === 0 && group.childElementCount <= 3;
    mark(wraps ? group : el, 'participant', id);
  });

  const messages = [...svg.querySelectorAll('[data-et="message"]')];
  const consistent =
    messages.length === model.messages.length &&
    messages.every(
      (el, i) =>
        el.getAttribute('data-from') === model.messages[i].from &&
        el.getAttribute('data-to') === model.messages[i].to
    );
  if (!consistent) return;

  messageTexts(svg, messages.length).forEach((lines, i) => markMessageText(lines, i));
  messages.forEach((el, i) => {
    mark(el, 'message', i);
    addHitArea(el, 'message', i);
  });
};

const adapter: DiagramAdapter<SequenceModel, SequenceOp> = {
  apply,
  bind,
  describe,
  kind: 'sequence',
  palette,
  parse
};

export default adapter;
