/**
 * Visual-edit adapter for Mermaid class diagrams.
 * Understands `class X`, `class X { ... }` blocks, `X : member` lines and
 * relation lines; everything else is left untouched.
 */
import {
  addHitArea,
  appendStatements,
  drawnNodes,
  findHeaderIndex,
  insertAfterLine,
  mark,
  removeOrReplaceLines,
  scanLines,
  uniqueId,
  type ScannedLine
} from './common';
import { directionControl, setDirectionStatement, setStyle, styleActions } from './styles';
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

export const RELATIONS = [
  { id: '-->', label: 'Association' },
  { id: '<|--', label: 'Inheritance' },
  { id: '*--', label: 'Composition' },
  { id: 'o--', label: 'Aggregation' },
  { id: '..>', label: 'Dependency' },
  { id: '..|>', label: 'Realization' },
  { id: '--', label: 'Link' },
  { id: '..', label: 'Dashed link' }
];

const NAME = '(`[^`]+`|\\w+)';
const REL = '((?:<\\||\\*|o|<)?(?:--|\\.\\.)(?:\\|>|\\*|o|>)?)';
const RELATION_RE = new RegExp(
  `^${NAME}\\s*("[^"]*")?\\s*${REL}\\s*("[^"]*")?\\s*${NAME}\\s*(?::(.*))?$`
);
const CLASS_RE = new RegExp(
  `^class\\s+${NAME}(~[^~]*~)?\\s*(\\["([^"]*)"\\])?\\s*(:::[\\w-]+)?\\s*(\\{)?\\s*(\\})?$`
);
const MEMBER_RE = new RegExp(`^${NAME}\\s*:(.+)$`);
const ANNOTATION_RE = new RegExp(`^<<[^>]+>>\\s+${NAME}$`);
const TARGET_RE = new RegExp(`^(?:note\\s+for|link|click|callback|style)\\s+${NAME}`);
const VALID_NAME_RE = /^\w+$/;
export const MEMBER_SEP = '\u001f';

export interface ClassRef {
  end: number;
  start: number;
}

export interface ClassDecl {
  closeLine: number | null;
  lineIndex: number;
  openLine: number | null;
}

/** A `class X { ... }` declaration whose closing brace was found. */
interface ClosedBlockDecl extends ClassDecl {
  closeLine: number;
  openLine: number;
}

export interface ClassMember {
  end: number;
  form: 'block' | 'colon';
  index: number;
  isMethod: boolean;
  lineIndex: number;
  start: number;
  text: string;
}

export interface ClassInfo {
  decls: ClassDecl[];
  label: string | null;
  labelEnd: number | null;
  labelStart: number | null;
  lineIndexes: Set<number>;
  /** Lines that refer to the class without creating it, such as `style A ...`. */
  mentions: Set<number>;
  members: ClassMember[];
  name: string;
  refs: ClassRef[];
}

export interface ClassRelation {
  a: string;
  b: string;
  bEnd: number;
  colonStart: number | null;
  index: number;
  label: string;
  lineIndex: number;
  rel: string;
  relEnd: number;
  relStart: number;
}

export interface ClassModel {
  classes: Map<string, ClassInfo>;
  headerIndex: number;
  kind: 'class';
  lines: ScannedLine[];
  relations: ClassRelation[];
  source: string;
}

export type ClassOp =
  | { type: 'addClass' }
  | { direction: string; type: 'setDirection' }
  | { names: string[]; patch: StylePatch; type: 'setClassStyle' }
  | { name: string; newName: string; type: 'renameClass' }
  | { name: string; text?: string; type: 'addMember' }
  | { id: string; text: string; type: 'setMember' }
  | { id: string; type: 'deleteMember' }
  | { name: string; type: 'deleteClass' }
  | { a: string; b: string; rel?: string; type: 'addRelation' }
  | { index: number; rel: string; type: 'setRelationType' }
  | { index: number; label: string; type: 'setRelationLabel' }
  | { index: number; type: 'deleteRelation' };

const isMethod = (text: string): boolean => text.includes('(') && text.includes(')');
const bare = (name: string): string => (name.startsWith('`') ? name.slice(1, -1) : name);
const isClosedBlock = (decl: ClassDecl): decl is ClosedBlockDecl =>
  decl.closeLine !== null && decl.openLine !== null;

export function parse(source: string): ClassModel {
  const lines = scanLines(source);
  const headerIndex = findHeaderIndex(lines);
  const model: ClassModel = {
    classes: new Map(),
    headerIndex,
    kind: 'class',
    lines,
    relations: [],
    source
  };
  if (headerIndex === -1) return model;

  const cls = (rawName: string): ClassInfo => {
    const name = bare(rawName);
    let c = model.classes.get(name);
    if (!c) {
      c = {
        decls: [],
        label: null,
        labelEnd: null,
        labelStart: null,
        lineIndexes: new Set(),
        members: [],
        mentions: new Set(),
        name,
        refs: []
      };
      model.classes.set(name, c);
    }
    return c;
  };
  const addRef = (c: ClassInfo, lineIndex: number, start: number, rawName: string): void => {
    c.refs.push({ start, end: start + rawName.length });
    c.lineIndexes.add(lineIndex);
  };
  const addMember = (
    c: ClassInfo,
    line: ScannedLine,
    text: string,
    start: number,
    form: ClassMember['form']
  ): void => {
    c.members.push({
      end: start + text.length,
      form,
      // Placeholder: the real index is assigned once the members are sorted, below.
      index: 0,
      isMethod: isMethod(text),
      lineIndex: line.index,
      start,
      text
    });
    c.lineIndexes.add(line.index);
  };

  let block: { cls: ClassInfo; decl: ClassDecl } | null = null; // { cls, decl }
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.blank || line.comment) continue;
    const content = line.content;
    const base = line.contentStart;

    if (block) {
      if (content === '}') {
        block.decl.closeLine = line.index;
        block.cls.lineIndexes.add(line.index);
        block = null;
      } else if (/^<<[^>]+>>$/.test(content)) {
        block.cls.lineIndexes.add(line.index);
      } else {
        addMember(block.cls, line, content, base, 'block');
      }
      continue;
    }

    let m = CLASS_RE.exec(content);
    if (m) {
      const c = cls(m[1]);
      const nameStart = base + content.indexOf(m[1], 5);
      addRef(c, line.index, nameStart, m[1]);
      const decl: ClassDecl = { lineIndex: line.index, openLine: null, closeLine: null };
      if (m[3]) {
        c.label = m[4];
        c.labelStart = base + content.indexOf(m[3]) + 2;
        c.labelEnd = c.labelStart + m[4].length;
      }
      if (m[6] && !m[7]) {
        decl.openLine = line.index;
        block = { cls: c, decl };
      }
      c.decls.push(decl);
      continue;
    }

    m = RELATION_RE.exec(content);
    if (m) {
      const a = cls(m[1]);
      const b = cls(m[5]);
      const relStart = content.indexOf(m[3], m[1].length + (m[2] || '').length);
      const bStart = content.indexOf(m[5], relStart + m[3].length + (m[4] || '').length);
      const relation: ClassRelation = {
        a: a.name,
        b: b.name,
        bEnd: base + bStart + m[5].length,
        colonStart: null,
        index: model.relations.length,
        label: '',
        lineIndex: line.index,
        rel: m[3],
        relEnd: base + relStart + m[3].length,
        relStart: base + relStart
      };
      if (m[6] !== undefined) {
        relation.label = m[6].trim();
        relation.colonStart = base + content.length - m[6].length - 1;
      }
      model.relations.push(relation);
      addRef(a, line.index, base, m[1]);
      addRef(b, line.index, base + bStart, m[5]);
      continue;
    }

    m = MEMBER_RE.exec(content);
    if (m) {
      const c = cls(m[1]);
      addRef(c, line.index, base, m[1]);
      const text = m[2].trim();
      addMember(c, line, text, base + content.length - m[2].trimStart().length, 'colon');
      continue;
    }

    m = ANNOTATION_RE.exec(content);
    if (m) {
      addRef(cls(m[1]), line.index, base + content.lastIndexOf(m[1]), m[1]);
      continue;
    }

    m = TARGET_RE.exec(content);
    if (m && model.classes.has(bare(m[1]))) {
      const c = cls(m[1]);
      addRef(c, line.index, base + content.indexOf(m[1], m[0].length - m[1].length), m[1]);
      c.mentions.add(line.index);
    }
  }

  for (const c of model.classes.values()) {
    c.members.sort((x, y) => x.start - y.start);
    c.members.forEach((member, index) => {
      member.index = index;
    });
  }
  return model;
}

export const memberId = (className: string, index: number): string =>
  `${className}${MEMBER_SEP}${index}`;

function splitMemberId(id: string): { className: string; index: number } {
  const at = String(id).lastIndexOf(MEMBER_SEP);
  return { className: String(id).slice(0, at), index: Number(String(id).slice(at + 1)) };
}

const creatingLines = (c: ClassInfo): number[] =>
  [...c.lineIndexes].filter((lineIndex) => !c.mentions.has(lineIndex));

/** Replacement lines that keep implicitly declared classes alive when `removed` lines go away. */
function removalFor(
  model: ClassModel,
  removed: Set<number>,
  deleted: ClassInfo | null = null
): Map<number, string> {
  const replacements = new Map<number, string>();
  for (const other of model.classes.values()) {
    if (other === deleted || other.decls.length > 0) continue;
    const mine = creatingLines(other);
    if (mine.length === 0 || !mine.every((lineIndex) => removed.has(lineIndex))) continue;
    const lineIndex = Math.min(...mine);
    const existing = replacements.get(lineIndex);
    const statement = `class ${other.name}`;
    replacements.set(
      lineIndex,
      existing ? `${existing}\n${model.lines[lineIndex].indent}${statement}` : statement
    );
  }
  return replacements;
}

export function apply(source: string, model: ClassModel, op: ClassOp): EditResult {
  if (model.headerIndex === -1) throw new EditError('Add the `classDiagram` header first.');
  const { lines, headerIndex } = model;
  const getClass = (name: string): ClassInfo => {
    const c = model.classes.get(name);
    if (!c) throw new EditError('This class can only be edited in the code.');
    return c;
  };
  const getRelation = (index: number): ClassRelation => {
    const relation: ClassRelation | undefined = model.relations[Number(index)];
    if (!relation) throw new EditError('This relation can only be edited in the code.');
    return relation;
  };
  const getMember = (id: string): { c: ClassInfo; member: ClassMember } => {
    const { className, index } = splitMemberId(id);
    const c = getClass(className);
    const member: ClassMember | undefined = c.members[index];
    if (!member) throw new EditError('This member can only be edited in the code.');
    return { c, member };
  };

  switch (op.type) {
    case 'addClass': {
      const name = uniqueId(new Set(model.classes.keys()), 'Class');
      return {
        edits: [appendStatements(lines, headerIndex, [`class ${name}`])],
        select: { kind: 'class', id: name },
        editText: true
      };
    }

    case 'renameClass': {
      const c = getClass(op.name);
      const next = String(op.newName).trim();
      if (c.label !== null && c.labelStart !== null && c.labelEnd !== null) {
        if (!next) throw new EditError('A class needs a name.');
        return { edits: [{ start: c.labelStart, end: c.labelEnd, text: next.replace(/"/g, "'") }] };
      }
      if (next === c.name) return { edits: [] };
      if (!VALID_NAME_RE.test(next))
        throw new EditError('Class names can only contain letters, digits and underscores.');
      if (model.classes.has(next)) throw new EditError(`"${next}" already exists.`);
      return {
        edits: c.refs.map((ref) => ({ start: ref.start, end: ref.end, text: next })),
        rename: { from: c.name, to: next },
        select: { kind: 'class', id: next }
      };
    }

    case 'addMember': {
      const c = getClass(op.name);
      const text = op.text || '+attribute';
      const blockDecl = c.decls.find(isClosedBlock);
      let edit: TextEdit;
      if (blockDecl) {
        const close = lines[blockDecl.closeLine];
        const inBlock = c.members.filter(
          (member) =>
            member.form === 'block' &&
            member.lineIndex > blockDecl.openLine &&
            member.lineIndex < blockDecl.closeLine
        );
        const indent =
          inBlock.length > 0
            ? lines[inBlock[inBlock.length - 1].lineIndex].indent
            : `${lines[blockDecl.openLine].indent}    `;
        edit = { start: close.start, end: close.start, text: `${indent}${text}\n` };
      } else if (c.lineIndexes.size > 0 && (c.decls.length > 0 || c.members.length > 0)) {
        const owned = [
          ...c.decls.map((decl) => decl.lineIndex),
          ...c.members.map((member) => member.lineIndex)
        ];
        const after = lines[Math.max(...owned)];
        edit = insertAfterLine(after, [`${c.name} : ${text}`], after.indent);
      } else {
        edit = appendStatements(lines, headerIndex, [`${c.name} : ${text}`]);
      }
      const index = c.members.filter((member) => member.start < edit.start).length;
      return {
        edits: [edit],
        select: { kind: 'member', id: memberId(c.name, index) },
        editText: true
      };
    }

    case 'setMember': {
      const { c, member } = getMember(op.id);
      const text = String(op.text).trim();
      if (!text) return apply(source, model, { type: 'deleteMember', id: op.id });
      if (member.form === 'block' && (text === '}' || text.includes('{')))
        throw new EditError('Members cannot contain braces.');
      return {
        edits: [{ start: member.start, end: member.end, text }],
        select: { kind: 'member', id: memberId(c.name, member.index) }
      };
    }

    case 'deleteMember': {
      const { c, member } = getMember(op.id);
      const removed = new Set([member.lineIndex]);
      const replacements = new Map<number, string>();
      if (c.decls.length === 0 && creatingLines(c).every((lineIndex) => removed.has(lineIndex))) {
        replacements.set(member.lineIndex, `class ${c.name}`);
      }
      return {
        edits: removeOrReplaceLines(lines, removed, replacements),
        select: { kind: 'class', id: c.name }
      };
    }

    case 'deleteClass': {
      const c = getClass(op.name);
      const removed = new Set(c.lineIndexes);
      for (const decl of c.decls) {
        if (!isClosedBlock(decl)) continue;
        for (let i = decl.openLine; i <= decl.closeLine; i += 1) removed.add(i);
      }
      return {
        edits: removeOrReplaceLines(lines, removed, removalFor(model, removed, c)),
        select: null
      };
    }

    case 'addRelation': {
      getClass(op.a);
      getClass(op.b);
      return {
        edits: [appendStatements(lines, headerIndex, [`${op.a} ${op.rel || '-->'} ${op.b}`])],
        select: { kind: 'relation', id: String(model.relations.length) }
      };
    }

    case 'setRelationType': {
      const relation = getRelation(op.index);
      if (!RELATIONS.some((r) => r.id === op.rel)) throw new EditError('Unknown relation type.');
      return { edits: [{ start: relation.relStart, end: relation.relEnd, text: op.rel }] };
    }

    case 'setRelationLabel': {
      const relation = getRelation(op.index);
      const label = String(op.label).trim();
      const lineEnd = lines[relation.lineIndex].end;
      if (relation.colonStart !== null) {
        const start = label ? relation.colonStart : relation.bEnd;
        return { edits: [{ start, end: lineEnd, text: label ? `: ${label}` : '' }] };
      }
      return {
        edits: label ? [{ start: relation.bEnd, end: lineEnd, text: ` : ${label}` }] : []
      };
    }

    case 'deleteRelation': {
      const relation = getRelation(op.index);
      const removed = new Set([relation.lineIndex]);
      return {
        edits: removeOrReplaceLines(lines, removed, removalFor(model, removed)),
        select: null
      };
    }

    case 'setClassStyle': {
      for (const name of op.names) getClass(name);
      return { edits: setStyle(lines, headerIndex, op.names, op.patch) };
    }

    case 'setDirection':
      return { edits: setDirectionStatement(lines, headerIndex, op.direction), resetLayout: true };

    default:
      throw new EditError('Unsupported operation.');
  }
}

export function palette(): PaletteItem<ClassOp>[] {
  return [
    {
      caption: 'Class',
      icon: 'table',
      id: 'class',
      label: 'Add class',
      op: { type: 'addClass' }
    }
  ];
}

export function describe(ref: ElementRef, model: ClassModel): ElementDescription<ClassOp> | null {
  if (ref.kind === 'class') {
    const c = model.classes.get(ref.id);
    if (!c) return null;
    const range: ClassRef | undefined = c.refs[0];
    return {
      actions: [
        {
          id: 'attribute',
          icon: 'add',
          label: 'Add attribute',
          op: { type: 'addMember', name: c.name, text: '+attribute' }
        },
        {
          id: 'method',
          icon: 'function',
          label: 'Add method',
          op: { type: 'addMember', name: c.name, text: '+method()' }
        },
        {
          id: 'connect',
          icon: 'connect',
          label: 'Relate to another class',
          connect: {
            kinds: ['class'],
            hint: 'Click the class to relate to',
            op: (target) => ({ type: 'addRelation', a: c.name, b: target.id })
          }
        },
        ...styleActions<ClassOp>(
          model.lines,
          model.headerIndex,
          [c.name],
          (patch) => ({
            names: [c.name],
            patch,
            type: 'setClassStyle'
          }),
          { onlyColors: true }
        ),
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete',
          op: { type: 'deleteClass', name: c.name }
        }
      ],
      quickAdd: {
        label: 'Add attribute',
        op: { type: 'addMember', name: c.name, text: '+attribute' }
      },
      range: range ? { start: range.start, end: range.end } : undefined,
      text: {
        value: c.label !== null ? c.label : c.name,
        part: 'name',
        op: (value) => ({ type: 'renameClass', name: c.name, newName: value })
      },
      title: 'Class'
    };
  }

  if (ref.kind === 'member') {
    const { className, index } = splitMemberId(ref.id);
    const c = model.classes.get(className);
    const member: ClassMember | undefined = c && c.members[index];
    if (!member) return null;
    return {
      actions: [
        { id: 'label', icon: 'text', label: 'Edit', editText: true },
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete',
          op: { type: 'deleteMember', id: ref.id }
        }
      ],
      anchor: { kind: 'class', id: className },
      range: { start: member.start, end: member.end },
      text: {
        value: member.text,
        allowEmpty: true,
        op: (value) => ({ type: 'setMember', id: ref.id, text: value })
      },
      title: member.isMethod ? 'Method' : 'Attribute'
    };
  }

  if (ref.kind === 'relation') {
    const relation: ClassRelation | undefined = model.relations[Number(ref.id)];
    if (!relation) return null;
    const line = model.lines[relation.lineIndex];
    return {
      title: 'Relation',
      text: {
        value: relation.label,
        placeholder: 'Label',
        allowEmpty: true,
        op: (value) => ({ type: 'setRelationLabel', index: relation.index, label: value })
      },
      actions: [
        { id: 'label', icon: 'text', label: 'Edit label', editText: true },
        {
          id: 'type',
          icon: 'line',
          label: 'Relation type',
          menu: RELATIONS.map((r) => ({
            label: `${r.label}  ${r.id}`,
            active: relation.rel === r.id,
            op: { type: 'setRelationType', index: relation.index, rel: r.id }
          }))
        },
        {
          id: 'delete',
          icon: 'delete',
          label: 'Delete',
          op: { type: 'deleteRelation', index: relation.index }
        }
      ],
      range: { start: line.contentStart, end: line.end }
    };
  }
  return null;
}

export function describeMany(ids: string[], model: ClassModel): ElementDescription<ClassOp> | null {
  const names = ids.filter((id) => model.classes.has(id));
  if (names.length < 2) return null;
  return {
    actions: styleActions<ClassOp>(
      model.lines,
      model.headerIndex,
      names,
      (patch) => ({
        names,
        patch,
        type: 'setClassStyle'
      }),
      { onlyColors: true }
    ),
    title: `${names.length} classes`
  };
}

export const direction = (model: ClassModel): DirectionControl<ClassOp> | null =>
  directionControl(model.lines, model.headerIndex, (value) => ({
    direction: value,
    type: 'setDirection'
  }));

export function bind(svg: SVGSVGElement, model: ClassModel): void {
  for (const [el, name] of drawnNodes(svg, `${svg.id}-classId-`)) {
    const c = model.classes.get(name);
    if (!c) continue;
    mark(el, 'class', name);
    const title = el.querySelector('g.label-group');
    if (title) title.setAttribute('data-ve-part', 'name');

    const groups: [NodeListOf<Element>, ClassMember[]][] = [
      [
        el.querySelectorAll('g.members-group g.label'),
        c.members.filter((member) => !member.isMethod)
      ],
      [
        el.querySelectorAll('g.methods-group g.label'),
        c.members.filter((member) => member.isMethod)
      ]
    ];
    for (const [els, members] of groups) {
      if (els.length !== members.length) continue;
      els.forEach((memberEl, i) => mark(memberEl, 'member', memberId(name, members[i].index)));
    }
  }

  const paths = [...svg.querySelectorAll('path[data-edge="true"]')];
  if (paths.length !== model.relations.length) return;
  paths.forEach((path, i) => {
    mark(path, 'relation', i);
    addHitArea(path, 'relation', i);
    const dataId = path.getAttribute('data-id');
    svg.querySelectorAll('g.edgeLabel g.label').forEach((label) => {
      if (label.getAttribute('data-id') === dataId && label.textContent.trim())
        mark(label.closest('g.edgeLabel') || label, 'relation', i);
    });
  });
}

const adapter: DiagramAdapter<ClassModel, ClassOp> = {
  apply,
  bind,
  describe,
  describeMany,
  direction,
  kind: 'class',
  palette,
  parse
};

export default adapter;
