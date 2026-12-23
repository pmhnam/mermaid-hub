/**
 * `style` / `linkStyle` statements shared by the adapters.
 *
 * Every element ends up with at most one statement of its own: changing a colour
 * updates that statement instead of appending another one that overrides it.
 */
import { appendStatements, bodyIndent, removeOrReplaceLines, type ScannedLine } from './common';
import { EditError } from './textEdits';
import type { DirectionControl, EditAction, EditOp, StylePatch, TextEdit } from './types';

export type StyleProps = Record<string, string>;

type StyleKeyword = 'linkStyle' | 'style';

interface StyleStatement {
  lineIndex: number;
  props: StyleProps;
  targets: string[];
}

export interface LineChanges {
  appended: string[];
  removed: number[];
  replacements: Map<number, string>;
}

const STATEMENT_RE: Record<StyleKeyword, RegExp> = {
  linkStyle: /^linkStyle\s+(default|\d+(?:\s*,\s*\d+)*)\s+(?!interpolate\b)(.+?);?$/,
  style: /^style\s+(\S+)\s+(.+?);?$/
};

/** Splits on commas that are not escaped and not inside parentheses (`rgb(1, 2, 3)`). */
const splitProps = (text: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '(') depth += 1;
    else if (char === ')') depth -= 1;
    if (char === ',' && depth <= 0 && text[i - 1] !== '\\') {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts;
};

export const parseStyleProps = (text: string): StyleProps => {
  const props: StyleProps = {};
  for (const part of splitProps(text)) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const name = part.slice(0, colon).trim();
    const value = part.slice(colon + 1).trim();
    if (name && value) props[name] = value;
  }
  return props;
};

export const formatStyleProps = (props: StyleProps): string =>
  Object.entries(props)
    .map(([name, value]) => `${name}:${value}`)
    .join(',');

const patched = (props: StyleProps, patch: StylePatch): StyleProps => {
  const next = { ...props };
  for (const [name, value] of Object.entries(patch)) {
    if (value === null) Reflect.deleteProperty(next, name);
    // Characters that would end the statement or smuggle in another property.
    else if (/[;\n\r"<>\\]/.test(value) || /[,:]/.test(value.replaceAll(/\([^()]*\)/g, '')))
      throw new EditError('This style value is not supported.');
    else next[name] = value;
  }
  return next;
};

const statementsOf = (
  lines: ScannedLine[],
  headerIndex: number,
  keyword: StyleKeyword
): StyleStatement[] => {
  const statements: StyleStatement[] = [];
  for (const line of lines.slice(headerIndex + 1)) {
    const match = STATEMENT_RE[keyword].exec(line.content);
    if (!match) continue;
    statements.push({
      lineIndex: line.index,
      props: parseStyleProps(match[2]),
      targets: match[1]
        .split(',')
        .map((target) => target.trim())
        .filter(Boolean)
    });
  }
  return statements;
};

/** The properties in effect for one element, merged in source order. */
export const readStyle = (
  lines: ScannedLine[],
  headerIndex: number,
  target: string,
  keyword: StyleKeyword = 'style'
): StyleProps =>
  Object.assign(
    {},
    ...statementsOf(lines, headerIndex, keyword)
      .filter((statement) => statement.targets.includes(target))
      .map((statement) => statement.props)
  ) as StyleProps;

export const styleChanges = (
  lines: ScannedLine[],
  headerIndex: number,
  targets: string[],
  patch: StylePatch,
  keyword: StyleKeyword = 'style'
): LineChanges => {
  const statements = statementsOf(lines, headerIndex, keyword);
  const remaining = new Map(
    statements.map((statement) => [statement.lineIndex, [...statement.targets]])
  );
  const changes: LineChanges = { appended: [], removed: [], replacements: new Map() };
  const own = new Set<number>();

  for (const target of targets) {
    if (keyword === 'style' && !canStyle(target))
      throw new EditError(
        'Names with spaces or special characters can only be styled in the code.'
      );
    const mine = statements.filter((statement) => statement.targets.includes(target));
    const props = patched(Object.assign({}, ...mine.map((s) => s.props)) as StyleProps, patch);
    let home: number | undefined;
    for (const statement of mine) {
      remaining.set(
        statement.lineIndex,
        (remaining.get(statement.lineIndex) ?? []).filter((id) => id !== target)
      );
      if (statement.targets.length === 1) home = statement.lineIndex;
    }
    if (!Object.keys(props).length) continue;
    const text = `${keyword} ${target} ${formatStyleProps(props)}`;
    if (home === undefined) changes.appended.push(text);
    else {
      changes.replacements.set(home, text);
      own.add(home);
    }
  }

  for (const statement of statements) {
    if (own.has(statement.lineIndex)) continue;
    const left = remaining.get(statement.lineIndex) ?? [];
    if (left.length === statement.targets.length) continue;
    if (!left.length) changes.removed.push(statement.lineIndex);
    else
      changes.replacements.set(
        statement.lineIndex,
        `${keyword} ${left.join(',')} ${formatStyleProps(statement.props)}`
      );
  }
  return changes;
};

/** Text edits that patch the style of one or more elements. */
export const setStyle = (
  lines: ScannedLine[],
  headerIndex: number,
  targets: string[],
  patch: StylePatch,
  keyword: StyleKeyword = 'style'
): TextEdit[] => {
  const { appended, removed, replacements } = styleChanges(
    lines,
    headerIndex,
    targets,
    patch,
    keyword
  );
  const edits = removeOrReplaceLines(lines, removed, replacements);
  return appended.length ? mergeAppend(lines, headerIndex, edits, appended) : edits;
};

/**
 * Appending goes after the last line; when that line is itself removed, the new
 * statements take its place instead so the two edits do not overlap.
 */
const mergeAppend = (
  lines: ScannedLine[],
  headerIndex: number,
  edits: TextEdit[],
  appended: string[]
): TextEdit[] => {
  const added = appendStatements(lines, headerIndex, appended);
  const clash = edits.find((edit) => edit.start < added.start && edit.end > added.start);
  if (!clash) return [...edits, added];
  const indent = bodyIndent(lines, headerIndex);
  return edits.map((edit) =>
    edit === clash
      ? { ...clash, text: `${appended.map((statement) => indent + statement).join('\n')}\n` }
      : edit
  );
};

/**
 * `linkStyle` refers to links by their position, so removing or moving a link has to
 * renumber the statements that follow it.
 */
export const renumberLinkStyles = (
  lines: ScannedLine[],
  headerIndex: number,
  next: (index: number) => number | undefined
): Pick<LineChanges, 'removed' | 'replacements'> => {
  const removed: number[] = [];
  const replacements = new Map<number, string>();
  for (const line of lines.slice(headerIndex + 1)) {
    const match = /^linkStyle\s+(\d+(?:\s*,\s*\d+)*)(\s[\s\S]*)$/.exec(line.content);
    if (!match) continue;
    const before = match[1].split(',').map((value) => Number(value.trim()));
    const after = before
      .map((index) => next(index))
      .filter((index): index is number => index !== undefined)
      .sort((a, b) => a - b);
    if (!after.length) removed.push(line.index);
    else if (after.join() !== before.join())
      replacements.set(line.index, `linkStyle ${after.join(',')}${match[2]}`);
  }
  return { removed, replacements };
};

/** Lines that only style `target`, and the rewritten shared ones, once `target` is gone or renamed. */
export const retargetStyles = (
  lines: ScannedLine[],
  headerIndex: number,
  target: string,
  next: string | null
): Pick<LineChanges, 'removed' | 'replacements'> => {
  const removed: number[] = [];
  const replacements = new Map<number, string>();
  for (const line of lines.slice(headerIndex + 1)) {
    const match = /^(style|class)(\s+)(\S+)(\s[\s\S]*)$/.exec(line.content);
    if (!match) continue;
    const before = match[3].split(',');
    if (!before.includes(target)) continue;
    const after = before
      .map((id) => (id === target ? next : id))
      .filter((id): id is string => id !== null);
    if (after.length)
      replacements.set(line.index, `${match[1]}${match[2]}${after.join(',')}${match[4]}`);
    else removed.push(line.index);
  }
  return { removed, replacements };
};

/** Whether an element's name can be the target of a `style` statement. */
export const canStyle = (id: string): boolean => /^[\p{L}\p{N}_.-]+$/u.test(id);

/** Fill, border, text colour and ready-made styles, for one or more elements. */
export const styleActions = <O extends EditOp>(
  lines: ScannedLine[],
  headerIndex: number,
  ids: string[],
  op: (patch: StylePatch) => O,
  { onlyColors = false } = {}
): EditAction<O>[] => {
  if (!ids.every((id) => canStyle(id))) return [];
  const styles = ids.map((id) => readStyle(lines, headerIndex, id));
  // Only mark a choice as current when every selected element has it.
  const style = Object.fromEntries(
    Object.entries(styles[0] ?? {}).filter(([name, value]) =>
      styles.every((other) => other[name] === value)
    )
  );
  return [
    {
      icon: 'fill',
      id: 'fill',
      label: 'Fill color',
      panel: { kind: 'color', op, property: 'fill', style, title: 'Background color' }
    },
    {
      icon: 'border',
      id: 'border',
      label: 'Border',
      panel: { kind: 'border', onlyColors, op, style, title: 'Border' }
    },
    {
      icon: 'textColor',
      id: 'text-color',
      label: onlyColors ? 'Text color' : 'Text style',
      panel: { kind: 'text', onlyColors, op, style, title: 'Text style' }
    },
    {
      icon: 'brush',
      id: 'presets',
      label: 'Apply style',
      panel: { kind: 'presets', op, style, title: 'Apply style' }
    }
  ];
};

const DIRECTIONS = ['TB', 'BT', 'LR', 'RL'] as const;
export type Direction = (typeof DIRECTIONS)[number];
export const isDirection = (value: string): value is Direction =>
  (DIRECTIONS as readonly string[]).includes(value);

/** `direction LR` statement at the top level of a class, state or ER diagram. */
export const readDirection = (lines: ScannedLine[], headerIndex: number): Direction => {
  let depth = 0;
  for (const line of lines.slice(headerIndex + 1)) {
    if (line.comment) continue;
    const match = /^direction\s+(TB|TD|BT|LR|RL)\s*;?$/.exec(line.content);
    if (match && depth === 0) return match[1] === 'TD' ? 'TB' : (match[1] as Direction);
    if (line.content.endsWith('{')) depth += 1;
    else if (line.content === '}') depth -= 1;
  }
  return 'TB';
};

export const directionControl = <O extends EditOp>(
  lines: ScannedLine[],
  headerIndex: number,
  op: (direction: Direction) => O
): DirectionControl<O> | null =>
  headerIndex === -1 ? null : { op, value: readDirection(lines, headerIndex) };

export const setDirectionStatement = (
  lines: ScannedLine[],
  headerIndex: number,
  direction: string
): TextEdit[] => {
  if (!isDirection(direction)) throw new EditError('Unknown direction.');
  let depth = 0;
  for (const line of lines.slice(headerIndex + 1)) {
    if (line.comment) continue;
    if (depth === 0 && /^direction\s+(TB|TD|BT|LR|RL)\s*;?$/.test(line.content))
      return [{ end: line.end, start: line.contentStart, text: `direction ${direction}` }];
    if (line.content.endsWith('{')) depth += 1;
    else if (line.content === '}') depth -= 1;
  }
  const header = lines[headerIndex];
  const body = lines.slice(headerIndex + 1).find((line) => !line.blank && !line.comment);
  return [
    {
      end: header.end,
      start: header.end,
      text: `\n${body?.indent ?? '    '}direction ${direction}`
    }
  ];
};
