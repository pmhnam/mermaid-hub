/**
 * Visual-edit adapter for Mermaid ER diagrams (`erDiagram`).
 *
 * `parse` builds a light model (tables, columns, relationships) with source offsets,
 * `apply` turns a UI operation into text edits, `bind` tags the rendered SVG.
 * Lines the scanner does not understand are left untouched and simply are not
 * editable from the diagram.
 */
import { visualNodeElements, visualNodeKey } from '../layout';
import {
  appendStatements,
  findHeaderIndex,
  insertAfterLine,
  mark,
  removeLines,
  removeOrReplaceLines,
  scanLines,
  type ScannedLine
} from './common';
import { directionControl, setDirectionStatement, setStyle, styleActions } from './styles';
import { EditError } from './textEdits';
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

interface Span {
  end: number;
  start: number;
}

/** One occurrence of a table name in the code. */
interface NameRef extends Span {
  lineIndex: number;
  quoted: boolean;
}

/** An optional trailing piece of a line, with the whitespace that precedes it. */
interface Trailing extends Span {
  /** Start of the whitespace in front of the piece. */
  leadStart: number;
}

export type ErKey = 'PK' | 'FK' | 'UK';
const KEYS: ErKey[] = ['PK', 'FK', 'UK'];

export interface ErAttribute {
  comment: (Trailing & { value: string }) | null;
  entity: string;
  /** Position among the columns of its table. */
  index: number;
  keys: (Trailing & { values: ErKey[] }) | null;
  lineIndex: number;
  name: Span & { text: string };
  type: Span & { text: string };
}

export interface ErEntity {
  /** Display name given as `NAME["Alias"]`. */
  alias: (Span & { value: string }) | null;
  attributes: ErAttribute[];
  /** `NAME { ... }` blocks, as line indexes of the opening and closing lines. */
  blocks: { close: number; open: number }[];
  name: string;
  refs: NameRef[];
  /** Lines that only declare the table (`NAME`). */
  standalone: number[];
}

export type Cardinality = 'one' | 'many';

export interface ErRelation {
  from: string;
  index: number;
  /** Text after the colon; `null` when the relationship has no label. */
  label: (Span & { value: string }) | null;
  left: Span & { text: string };
  line: Span & { text: string };
  lineIndex: number;
  right: Span & { text: string };
  to: string;
}

interface ErOther {
  keyword: 'class' | 'style';
  lineIndex: number;
  /** Comma-separated table names the statement applies to. */
  targets: Span & { names: string[] };
}

export interface ErModel {
  entities: Map<string, ErEntity>;
  headerIndex: number;
  kind: 'er';
  lines: ScannedLine[];
  others: ErOther[];
  relations: ErRelation[];
  source: string;
}

export type ErOp =
  | { type: 'addEntity' }
  | { direction: string; type: 'setDirection' }
  | { names: string[]; patch: StylePatch; type: 'setEntityStyle' }
  | { name: string; newName: string; type: 'renameEntity' }
  | { alias: string; name: string; type: 'setEntityAlias' }
  | { name: string; type: 'duplicateEntity' }
  | { name: string; type: 'deleteEntity' }
  | { entity: string; type: 'addAttribute' }
  | {
      entity: string;
      index: number;
      part: 'comment' | 'name' | 'type';
      type: 'setAttribute';
      value: string;
    }
  | { entity: string; index: number; key: ErKey; type: 'toggleKey' }
  | { entity: string; index: number; type: 'deleteAttribute' }
  | { from: string; to: string; type: 'addRelation' }
  | { index: number; label: string; type: 'setRelationLabel' }
  | { from: Cardinality; index: number; to: Cardinality; type: 'setRelationType' }
  | { index: number; line: '--' | '..'; type: 'setRelationLine' }
  | { index: number; type: 'deleteRelation' };

const NAME = String.raw`"[^"\n]+"|[\w.-]+`;
const ALIAS = String.raw`(\s*\[)([^\]\n]*)\]`;
const OPEN_RE = new RegExp(String.raw`^(${NAME})(?:${ALIAS})?\s*\{$`);
const STANDALONE_RE = new RegExp(String.raw`^(${NAME})(?:${ALIAS})?$`);
const RELATION_RE = new RegExp(
  String.raw`^(${NAME})(\s+)([|o{}]+)(\s*)(--|\.\.)(\s*)([|o{}]+)(\s+)(${NAME})(?:(\s*:\s*)(.*))?$`
);
const ATTRIBUTE_RE =
  /^(\S+)(\s+)(\S+)(?:(\s+)((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:(\s+)"([^"]*)")?$/;
const KEYWORD_RE = /^(direction|style|classDef|class|accTitle|accDescr|title)(?=\s|$|:)/;
const TARGETS_RE = /^(style|class)(\s+)(\S+)/;

const unquote = (value: string): string => {
  const text = value.trim();
  return text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1) : text;
};

/** Table name as written in code: quoted only when it has to be (or already was). */
const token = (name: string, quoted = false): string =>
  !quoted && /^[A-Za-z_][\w-]*$/.test(name) ? name : `"${name}"`;

const attributeId = (entity: string, index: number): string => `${index}:${entity}`;

const parseAttributeId = (id: string): { entity: string; index: number } => {
  const at = id.indexOf(':');
  return { entity: id.slice(at + 1), index: Number(id.slice(0, at)) };
};

export const parse = (source: string): ErModel => {
  const lines = scanLines(source);
  const headerIndex = findHeaderIndex(lines);
  const model: ErModel = {
    entities: new Map(),
    headerIndex,
    kind: 'er',
    lines,
    others: [],
    relations: [],
    source
  };
  if (headerIndex === -1) return model;

  const entity = (name: string): ErEntity => {
    let found = model.entities.get(name);
    if (!found) {
      found = { alias: null, attributes: [], blocks: [], name, refs: [], standalone: [] };
      model.entities.set(name, found);
    }
    return found;
  };
  const declare = (line: ScannedLine, raw: string, lead: string | undefined, alias?: string) => {
    const found = entity(unquote(raw));
    const end = line.contentStart + raw.length;
    found.refs.push({
      end,
      lineIndex: line.index,
      quoted: raw.startsWith('"'),
      start: line.contentStart
    });
    if (lead !== undefined && alias !== undefined) {
      const start = end + lead.length;
      found.alias = { end: start + alias.length, start, value: unquote(alias) };
    }
    return found;
  };

  let current: { entity: ErEntity; open: number } | undefined;
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.blank || line.comment) continue;
    const { content, contentStart } = line;

    if (current) {
      if (content === '}') {
        current.entity.blocks.push({ close: line.index, open: current.open });
        current = undefined;
        continue;
      }
      const field = ATTRIBUTE_RE.exec(content);
      if (!field) continue;
      const typeEnd = contentStart + field[1].length;
      const nameStart = typeEnd + field[2].length;
      const nameEnd = nameStart + field[3].length;
      let position = nameEnd;
      let keys: ErAttribute['keys'] = null;
      if (field[5] !== undefined) {
        const start = position + field[4].length;
        keys = {
          end: start + field[5].length,
          leadStart: position,
          start,
          values: field[5].split(/\s*,\s*/) as ErKey[]
        };
        position = keys.end;
      }
      let comment: ErAttribute['comment'] = null;
      if (field[7] !== undefined) {
        const start = position + field[6].length;
        comment = {
          end: start + field[7].length + 2,
          leadStart: position,
          start,
          value: field[7]
        };
      }
      current.entity.attributes.push({
        comment,
        entity: current.entity.name,
        index: current.entity.attributes.length,
        keys,
        lineIndex: line.index,
        name: { end: nameEnd, start: nameStart, text: field[3] },
        type: { end: typeEnd, start: contentStart, text: field[1] }
      });
      continue;
    }

    const keyword = KEYWORD_RE.exec(content);
    if (keyword) {
      const targets = TARGETS_RE.exec(content);
      if (targets) {
        const start = contentStart + targets[1].length + targets[2].length;
        model.others.push({
          keyword: targets[1] as ErOther['keyword'],
          lineIndex: line.index,
          targets: { end: start + targets[3].length, names: targets[3].split(','), start }
        });
      }
      continue;
    }

    const open = OPEN_RE.exec(content);
    if (open) {
      current = { entity: declare(line, open[1], open[2], open[3]), open: line.index };
      continue;
    }

    const relation = RELATION_RE.exec(content);
    if (relation) {
      const from = declare(line, relation[1], undefined);
      const leftStart = contentStart + relation[1].length + relation[2].length;
      const lineStart = leftStart + relation[3].length + relation[4].length;
      const rightStart = lineStart + relation[5].length + relation[6].length;
      const toStart = rightStart + relation[7].length + relation[8].length;
      const toEnd = toStart + relation[9].length;
      const to = entity(unquote(relation[9]));
      to.refs.push({
        end: toEnd,
        lineIndex: line.index,
        quoted: relation[9].startsWith('"'),
        start: toStart
      });
      let label: ErRelation['label'] = null;
      if (relation[10] !== undefined) {
        const start = toEnd + relation[10].length;
        label = { end: line.contentStart + content.length, start, value: unquote(relation[11]) };
      }
      model.relations.push({
        from: from.name,
        index: model.relations.length,
        label,
        left: { end: leftStart + relation[3].length, start: leftStart, text: relation[3] },
        line: { end: lineStart + relation[5].length, start: lineStart, text: relation[5] },
        lineIndex: line.index,
        right: { end: rightStart + relation[7].length, start: rightStart, text: relation[7] },
        to: to.name
      });
      continue;
    }

    const standalone = STANDALONE_RE.exec(content);
    if (standalone)
      declare(line, standalone[1], standalone[2], standalone[3]).standalone.push(line.index);
  }
  return model;
};

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

const cleanName = (value: string): string => {
  const name = value.trim();
  if (!name || /["\r\n]/.test(name))
    throw new EditError('Use a non-empty name without quotes or line breaks.');
  return name;
};

const cleanToken = (value: string, what: string): string => {
  const text = value.trim();
  if (!text || /[\s"]/.test(text))
    throw new EditError(`A ${what} is a single word without spaces or quotes.`);
  return text;
};

const uniqueName = (taken: (name: string) => boolean, base: string): string => {
  if (!taken(base)) return base;
  let n = 2;
  while (taken(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
};

const innerIndent = (model: ErModel, entity?: ErEntity): string => {
  const sample = entity?.attributes[0] ?? [...model.entities.values()][0]?.attributes[0];
  if (sample) return model.lines[sample.lineIndex].indent;
  const open = entity?.blocks[0]?.open;
  return `${open === undefined ? '    ' : model.lines[open].indent}    `;
};

/**
 * Deletes whole lines. A table that was only mentioned on those lines would
 * silently vanish from the diagram, so it is kept as a bare declaration instead.
 */
const dropLines = (model: ErModel, removed: Set<number>, deleted: Set<string>): TextEdit[] => {
  const replacements = new Map<number, string>();
  for (const entity of model.entities.values()) {
    if (deleted.has(entity.name) || !entity.refs.length) continue;
    if (!entity.refs.every((ref) => removed.has(ref.lineIndex))) continue;
    const { lineIndex, quoted } = entity.refs[0];
    const previous = replacements.get(lineIndex);
    const text = token(entity.name, quoted);
    replacements.set(
      lineIndex,
      previous ? `${previous}\n${model.lines[lineIndex].indent}${text}` : text
    );
  }
  return removeOrReplaceLines(model.lines, removed, replacements);
};

const isMany = (symbol: string): boolean => symbol.includes('{') || symbol.includes('}');

export const apply = (_source: string, model: ErModel, op: ErOp): EditResult => {
  if (model.headerIndex === -1) throw new EditError('Add the `erDiagram` header first.');
  const { headerIndex, lines } = model;
  const append = (...statements: string[]) => appendStatements(lines, headerIndex, statements);
  const getEntity = (name: string): ErEntity => {
    const found = model.entities.get(name);
    if (!found) throw new EditError('This table can only be edited in the code.');
    return found;
  };
  const getAttribute = (name: string, index: number): ErAttribute => {
    const found = getEntity(name).attributes[index];
    if (!found) throw new EditError('This column can only be edited in the code.');
    return found;
  };
  const getRelation = (index: number): ErRelation => {
    const found = model.relations[index];
    if (!found) throw new EditError('This relationship can only be edited in the code.');
    return found;
  };
  const block = (name: string, fields: string[]): string[] => [
    `${token(name)} {`,
    ...fields.map((field) => `    ${field}`),
    '}'
  ];

  switch (op.type) {
    case 'addEntity': {
      const name = uniqueName((candidate) => model.entities.has(candidate), 'NEW_TABLE');
      return {
        edits: [append(...block(name, ['int id PK']))],
        editText: true,
        select: { id: name, kind: 'entity' }
      };
    }

    case 'renameEntity': {
      const entity = getEntity(op.name);
      const name = cleanName(op.newName);
      if (name === entity.name) return { edits: [] };
      if (model.entities.has(name)) throw new EditError('A table with this name already exists.');
      const edits: TextEdit[] = entity.refs.map((ref) => ({
        end: ref.end,
        start: ref.start,
        text: token(name, ref.quoted)
      }));
      for (const other of model.others) {
        if (!other.targets.names.includes(entity.name)) continue;
        if (!/^[\w.-]+$/.test(name))
          throw new EditError(
            'This table has a style, so its name can only use letters, digits, underscores, dots or hyphens.'
          );
        edits.push({
          end: other.targets.end,
          start: other.targets.start,
          text: other.targets.names.map((id) => (id === entity.name ? name : id)).join(',')
        });
      }
      return {
        edits,
        rename: { from: entity.name, to: name },
        select: { id: name, kind: 'entity' }
      };
    }

    case 'setEntityAlias': {
      const entity = getEntity(op.name);
      if (!entity.alias) throw new EditError('This table has no display name.');
      const alias = cleanName(op.alias);
      return { edits: [{ end: entity.alias.end, start: entity.alias.start, text: `"${alias}"` }] };
    }

    case 'duplicateEntity': {
      const entity = getEntity(op.name);
      const name = uniqueName((candidate) => model.entities.has(candidate), `${entity.name}_copy`);
      const fields = entity.attributes.map((attribute) => lines[attribute.lineIndex].content);
      return {
        edits: [append(...block(name, fields))],
        select: { id: name, kind: 'entity' }
      };
    }

    case 'deleteEntity': {
      const entity = getEntity(op.name);
      const removed = new Set<number>(entity.standalone);
      for (const { close, open } of entity.blocks)
        for (let i = open; i <= close; i += 1) removed.add(i);
      for (const relation of model.relations)
        if (relation.from === entity.name || relation.to === entity.name)
          removed.add(relation.lineIndex);
      const edits: TextEdit[] = [];
      for (const other of model.others) {
        if (!other.targets.names.includes(entity.name)) continue;
        const names = other.targets.names.filter((id) => id !== entity.name);
        if (names.length)
          edits.push({ end: other.targets.end, start: other.targets.start, text: names.join(',') });
        else removed.add(other.lineIndex);
      }
      return {
        edits: [...edits, ...dropLines(model, removed, new Set([entity.name]))],
        select: null
      };
    }

    case 'addAttribute': {
      const entity = getEntity(op.entity);
      const name = uniqueName(
        (candidate) => entity.attributes.some((attribute) => attribute.name.text === candidate),
        'new_column'
      );
      const field = `string ${name}`;
      const select = {
        id: attributeId(entity.name, entity.attributes.length),
        kind: 'attribute'
      };
      const last = entity.blocks.at(-1);
      if (last) {
        const after = entity.attributes.findLast(
          ({ lineIndex }) => lineIndex > last.open && lineIndex < last.close
        );
        const line = lines[after?.lineIndex ?? last.open];
        return {
          edits: [insertAfterLine(line, [field], innerIndent(model, entity))],
          editText: true,
          select
        };
      }
      const declared = entity.standalone[0];
      if (declared !== undefined) {
        const line = lines[declared];
        return {
          edits: [
            {
              end: line.end,
              start: line.end,
              text: ` {\n${line.indent}    ${field}\n${line.indent}}`
            }
          ],
          editText: true,
          select
        };
      }
      return { edits: [append(...block(entity.name, [field]))], editText: true, select };
    }

    case 'setAttribute': {
      const attribute = getAttribute(op.entity, op.index);
      if (op.part === 'comment') {
        const value = op.value.trim();
        if (/["\r\n]/.test(value))
          throw new EditError('A comment cannot contain quotes or line breaks.');
        const { comment } = attribute;
        if (!value)
          return {
            edits: comment ? [{ end: comment.end, start: comment.leadStart, text: '' }] : []
          };
        if (comment)
          return { edits: [{ end: comment.end, start: comment.start, text: `"${value}"` }] };
        const at = attribute.keys?.end ?? attribute.name.end;
        return { edits: [{ end: at, start: at, text: ` "${value}"` }] };
      }
      const target = op.part === 'type' ? attribute.type : attribute.name;
      const value = cleanToken(op.value, op.part === 'type' ? 'data type' : 'column name');
      if (
        op.part === 'name' &&
        getEntity(op.entity).attributes.some(
          (other) => other !== attribute && other.name.text === value
        )
      )
        throw new EditError('This table already has a column with this name.');
      return { edits: [{ end: target.end, start: target.start, text: value }] };
    }

    case 'toggleKey': {
      const attribute = getAttribute(op.entity, op.index);
      const current = attribute.keys?.values ?? [];
      const next = KEYS.filter((key) =>
        key === op.key ? !current.includes(key) : current.includes(key)
      );
      const text = next.join(', ');
      if (!attribute.keys) {
        const at = attribute.name.end;
        return { edits: [{ end: at, start: at, text: ` ${text}` }] };
      }
      return {
        edits: [
          text
            ? { end: attribute.keys.end, start: attribute.keys.start, text }
            : { end: attribute.keys.end, start: attribute.keys.leadStart, text: '' }
        ]
      };
    }

    case 'deleteAttribute': {
      const attribute = getAttribute(op.entity, op.index);
      return {
        edits: removeLines(lines, [attribute.lineIndex]),
        select: { id: op.entity, kind: 'entity' }
      };
    }

    case 'addRelation': {
      const from = getEntity(op.from);
      const to = getEntity(op.to);
      const quoted = (entity: ErEntity) => entity.refs[0]?.quoted ?? false;
      return {
        edits: [
          append(`${token(from.name, quoted(from))} ||--o{ ${token(to.name, quoted(to))} : has`)
        ],
        editText: true,
        select: { id: String(model.relations.length), kind: 'relation' }
      };
    }

    case 'setRelationLabel': {
      const relation = getRelation(op.index);
      const label = op.label.trim();
      if (!label || /["\r\n]/.test(label))
        throw new EditError('Use a non-empty label without quotes or line breaks.');
      const text = /^[\w-]+$/.test(label) ? label : `"${label}"`;
      if (relation.label)
        return { edits: [{ end: relation.label.end, start: relation.label.start, text }] };
      const at = lines[relation.lineIndex].contentStart + lines[relation.lineIndex].content.length;
      return { edits: [{ end: at, start: at, text: ` : ${text}` }] };
    }

    case 'setRelationType': {
      const relation = getRelation(op.index);
      // Keep "zero or ..." markers the author chose when that side does not change.
      const left = (op.from === 'many') === isMany(relation.left.text) ? relation.left.text : '';
      const right = (op.to === 'many') === isMany(relation.right.text) ? relation.right.text : '';
      return {
        edits: [
          {
            end: relation.left.end,
            start: relation.left.start,
            text: left || (op.from === 'many' ? '}o' : '||')
          },
          {
            end: relation.right.end,
            start: relation.right.start,
            text: right || (op.to === 'many' ? 'o{' : '||')
          }
        ]
      };
    }

    case 'setRelationLine': {
      const relation = getRelation(op.index);
      return { edits: [{ end: relation.line.end, start: relation.line.start, text: op.line }] };
    }

    case 'deleteRelation': {
      const relation = getRelation(op.index);
      return { edits: dropLines(model, new Set([relation.lineIndex]), new Set()), select: null };
    }

    case 'setEntityStyle': {
      for (const name of op.names) getEntity(name);
      return { edits: setStyle(lines, headerIndex, op.names, op.patch) };
    }

    case 'setDirection':
      return { edits: setDirectionStatement(lines, headerIndex, op.direction), resetLayout: true };

    default:
      throw new EditError('Unsupported operation.');
  }
};

// ---------------------------------------------------------------------------
// UI description
// ---------------------------------------------------------------------------

export const palette = (): PaletteItem<ErOp>[] => [
  {
    caption: 'Table',
    icon: 'table',
    id: 'entity',
    label: 'Add table',
    op: { type: 'addEntity' }
  }
];

const RELATION_TYPES: { from: Cardinality; label: string; to: Cardinality }[] = [
  { from: 'one', label: 'One to one', to: 'one' },
  { from: 'one', label: 'One to many', to: 'many' },
  { from: 'many', label: 'Many to one', to: 'one' },
  { from: 'many', label: 'Many to many', to: 'many' }
];

const lineRange = (model: ErModel, lineIndex: number): Span => {
  const line = model.lines[lineIndex];
  return { end: line.contentStart + line.content.length, start: line.contentStart };
};

export const describe = (
  ref: ElementRef,
  model: ErModel,
  part?: string | null
): ElementDescription<ErOp> | null => {
  if (ref.kind === 'entity') {
    const entity = model.entities.get(ref.id);
    if (!entity) return null;
    const { alias, name } = entity;
    const addColumn: ErOp = { entity: name, type: 'addAttribute' };
    const firstLine = entity.blocks[0]?.open ?? entity.refs[0]?.lineIndex;
    return {
      actions: [
        { icon: 'add', id: 'attribute', label: 'Add column', op: addColumn },
        {
          connect: {
            hint: 'Click the table to relate to',
            kinds: ['entity', 'attribute'],
            op: (target) => ({
              from: name,
              to: target.kind === 'attribute' ? parseAttributeId(target.id).entity : target.id,
              type: 'addRelation'
            })
          },
          icon: 'connect',
          id: 'connect',
          label: 'Add relationship to another table'
        },
        {
          icon: 'copy',
          id: 'duplicate',
          label: 'Duplicate',
          op: { name, type: 'duplicateEntity' }
        },
        ...styleActions<ErOp>(model.lines, model.headerIndex, [name], (patch) => ({
          names: [name],
          patch,
          type: 'setEntityStyle'
        })),
        { icon: 'delete', id: 'delete', label: 'Delete', op: { name, type: 'deleteEntity' } }
      ],
      quickAdd: { label: 'Add column', op: addColumn },
      range: firstLine === undefined ? undefined : lineRange(model, firstLine),
      text: {
        op: (value) =>
          alias
            ? { alias: value, name, type: 'setEntityAlias' }
            : { name, newName: value, type: 'renameEntity' },
        part: 'name',
        value: alias?.value ?? name
      },
      title: 'Table'
    };
  }

  if (ref.kind === 'attribute') {
    const { entity, index } = parseAttributeId(ref.id);
    const attribute = model.entities.get(entity)?.attributes[index];
    if (!attribute) return null;
    const edited = part === 'type' || part === 'comment' ? part : 'name';
    const keys = attribute.keys?.values ?? [];
    const toggles: EditAction<ErOp>[] = KEYS.map((key) => ({
      active: keys.includes(key),
      id: key,
      label: { FK: 'Foreign key', PK: 'Primary key', UK: 'Unique key' }[key],
      op: { entity, index, key, type: 'toggleKey' },
      text: key
    }));
    return {
      actions: [
        ...toggles,
        { editPart: 'type', icon: 'shape', id: 'type', label: 'Edit data type' },
        { editPart: 'comment', icon: 'note', id: 'comment', label: 'Edit comment' },
        {
          icon: 'delete',
          id: 'delete',
          label: 'Delete column',
          op: { entity, index, type: 'deleteAttribute' }
        }
      ],
      anchor: { id: entity, kind: 'entity' },
      range: lineRange(model, attribute.lineIndex),
      text: {
        allowEmpty: edited === 'comment',
        op: (value) => ({ entity, index, part: edited, type: 'setAttribute', value }),
        part: edited,
        placeholder: { comment: 'Comment', name: 'Column name', type: 'Data type' }[edited],
        value:
          edited === 'type'
            ? attribute.type.text
            : edited === 'comment'
              ? (attribute.comment?.value ?? '')
              : attribute.name.text
      },
      title: 'Column'
    };
  }

  if (ref.kind === 'relation') {
    const relation = model.relations[Number(ref.id)];
    if (!relation) return null;
    const { index } = relation;
    const from: Cardinality = isMany(relation.left.text) ? 'many' : 'one';
    const to: Cardinality = isMany(relation.right.text) ? 'many' : 'one';
    return {
      actions: [
        { editText: true, icon: 'text', id: 'label', label: 'Edit label' },
        {
          icon: 'swap',
          id: 'type',
          label: 'Relationship type',
          menu: RELATION_TYPES.map((type) => ({
            active: type.from === from && type.to === to,
            label: type.label,
            op: { from: type.from, index, to: type.to, type: 'setRelationType' }
          }))
        },
        {
          icon: 'line',
          id: 'line',
          label: 'Line style',
          menu: [
            {
              active: relation.line.text === '--',
              label: 'Solid (identifying)',
              op: { index, line: '--', type: 'setRelationLine' }
            },
            {
              active: relation.line.text === '..',
              label: 'Dashed (non-identifying)',
              op: { index, line: '..', type: 'setRelationLine' }
            }
          ]
        },
        { icon: 'delete', id: 'delete', label: 'Delete', op: { index, type: 'deleteRelation' } }
      ],
      range: lineRange(model, relation.lineIndex),
      text: {
        op: (value) => ({ index, label: value, type: 'setRelationLabel' }),
        placeholder: 'Label',
        value: relation.label?.value ?? ''
      },
      title: 'Relationship'
    };
  }
  return null;
};

export const describeMany = (ids: string[], model: ErModel): ElementDescription<ErOp> | null => {
  const names = ids.filter((id) => model.entities.has(id));
  if (names.length < 2) return null;
  return {
    actions: styleActions<ErOp>(model.lines, model.headerIndex, names, (patch) => ({
      names,
      patch,
      type: 'setEntityStyle'
    })),
    title: `${names.length} tables`
  };
};

export const direction = (model: ErModel): DirectionControl<ErOp> | null =>
  directionControl(model.lines, model.headerIndex, (value) => ({
    direction: value,
    type: 'setDirection'
  }));

// ---------------------------------------------------------------------------
// SVG binding
// ---------------------------------------------------------------------------

const ATTRIBUTE_PARTS = ['type', 'name', 'keys', 'comment'] as const;

export const bind = (svg: SVGSVGElement, model: ErModel): void => {
  for (const element of visualNodeElements(svg)) {
    const entity = model.entities.get(visualNodeKey(element) ?? '');
    if (!entity) continue;
    mark(element, 'entity', entity.name);
    element.querySelector('.label.name, .name')?.setAttribute('data-ve-part', 'name');

    const { attributes } = entity;
    const tag = (selector: string, part?: string) => {
      const cells = [...element.querySelectorAll(selector)];
      // Only trust the drawing order when every column of the table was drawn.
      if (cells.length !== attributes.length) return;
      cells.forEach((cell, i) => mark(cell, 'attribute', attributeId(entity.name, i), part));
    };
    tag('.row-rect-even, .row-rect-odd');
    for (const part of ATTRIBUTE_PARTS) tag(`.attribute-${part}`, part);
  }

  // ELK may emit paths in layout order; Mermaid's ER edge ids end with the
  // ordinal of the relationship in the source.
  const paths = [...svg.querySelectorAll('path[data-et="edge"], path.relationshipLine')];
  const ordinals = paths.map((path) =>
    Number(/^id_.*_(\d+)$/.exec(path.getAttribute('data-id') ?? '')?.[1] ?? -1)
  );
  const count = model.relations.length;
  if (
    paths.length !== count ||
    new Set(ordinals).size !== count ||
    ordinals.some((ordinal) => ordinal < 0 || ordinal >= count)
  )
    return;
  paths.forEach((path, i) => {
    mark(path, 'relation', ordinals[i]);
    const id = path.getAttribute('data-id');
    for (const label of svg.querySelectorAll('.edgeLabel .label[data-id]'))
      if (label.getAttribute('data-id') === id && label.textContent?.trim())
        mark(label.closest('.edgeLabel') ?? label, 'relation', ordinals[i]);
  });
};

const adapter: DiagramAdapter<ErModel, ErOp> = {
  apply,
  bind,
  describe,
  describeMany,
  direction,
  kind: 'er',
  palette,
  parse
};
export default adapter;
