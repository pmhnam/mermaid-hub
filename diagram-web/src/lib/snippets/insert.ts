/** Puts a snippet into the code of a diagram, where it fits and with names that are still free. */
import { bodyIndent, findHeaderIndex, scanLines, type ScannedLine } from '$/visual/edit/common';
import * as classDiagram from '$/visual/edit/classDiagram';
import * as erDiagram from '$/visual/edit/erDiagram';
import * as sequence from '$/visual/edit/sequence';
import * as stateDiagram from '$/visual/edit/stateDiagram';
import { snippetType, type Snippet } from './catalog';

/** Replace `code.slice(start, end)` with `text`, then select `select` of the new code. */
export interface Insertion {
  end: number;
  select: { end: number; start: number };
  start: number;
  text: string;
}

/** Diagram types where a block in braces holds the parts of one element, not other elements. */
const CLOSED_BLOCKS = new Set(['classdiagram', 'erdiagram', 'requirement', 'requirementdiagram']);

const matches = (source: string, pattern: RegExp): string[] =>
  [...source.matchAll(pattern)].map((match) => match[1]);

const numbers = (list: string | undefined): number[] =>
  (list ?? '').split(',').map(Number).filter(Number.isFinite);

/** Values for one more series: as many as the chart has columns, and within its range. */
const seriesLike = (source: string): string[] => {
  const [drawn] = matches(source, /^\s*(?:bar|line)\b[^\n[]*\[([^\]]*)\]/gm);
  if (drawn) return numbers(drawn).map((value) => String(Math.round(value * 90) / 100));
  const [columns] = matches(source, /^\s*x-axis\b[^\n[]*\[([^\]]*)\]/gm);
  const range = /^\s*y-axis\b[^\n]*?(-?[\d.]+)\s*-->\s*(-?[\d.]+)/m.exec(source);
  const [low, high] = range ? [Number(range[1]), Number(range[2])] : [0, 100];
  return (columns ?? 'a,b,c')
    .split(',')
    .map((_, index) => String(Math.round(low + (high - low) * [0.35, 0.6, 0.8][index % 3])));
};

const COLLECT: Record<string, (source: string) => string[]> = {
  classdiagram: (source) => [...classDiagram.parse(source).classes.keys()],
  erdiagram: (source) => [...erDiagram.parse(source).entities.keys()],
  requirementdiagram: (source) => [
    ...matches(source, /^\s*element\s+(\w+)/gm),
    ...matches(source, /^\s*\w*(?:[Rr]equirement|Constraint)\s+(\w+)/gm)
  ],
  sequencediagram: (source) => [...sequence.parse(source).participants.keys()],
  statediagram: (source) =>
    [...stateDiagram.parse(source).states.keys()].filter((name) => !name.includes('*')),
  venn: (source) => matches(source, /^\s*set\s+(\w+)/gm),
  xychart: (source) => seriesLike(source)
};
const C4_ELEMENT = /^\s*(?:Person|System|Container|Component)\w*\(\s*(\w+)/gm;

/** Elements the diagram already has, in the order they were written. */
const namesIn = (type: string, source: string): string[] => {
  try {
    const names = type.startsWith('c4')
      ? matches(source, C4_ELEMENT)
      : (COLLECT[type]?.(source) ?? []);
    return names.filter((name) => /^[\w.-]+$/.test(name));
  } catch {
    // Code that is being written does not have to make sense yet.
    return [];
  }
};

const escaped = (text: string): string => text.replaceAll(/[$()*+.?[\\\]^{|}-]/g, String.raw`\$&`);
const isUsed = (source: string, name: string): boolean =>
  new RegExp(`(?<![\\w-])${escaped(name)}(?![\\w-])`).test(source);

const withFreeNames = (code: string, source: string): string => {
  const chosen = new Map<string, string>();
  const last = Math.max(0, ...matches(source, /^\s*[rt]f\s+(\d+)/gm).map(Number));
  return code
    .replaceAll(/([A-Z_a-z][\w-]*)\$(\d)/g, (token, prefix: string) => {
      const known = chosen.get(token);
      if (known) return known;
      const taken = new Set(chosen.values());
      let number = 1;
      while (taken.has(`${prefix}${number}`) || isUsed(source, `${prefix}${number}`)) number += 1;
      chosen.set(token, `${prefix}${number}`);
      return `${prefix}${number}`;
    })
    .replaceAll(/#(\d)(?!\w)/g, (_, offset: string) =>
      String(last + Number(offset)).padStart(2, '0')
    );
};

/** Indentation of what hangs below the first element of the diagram. */
const childIndent = (lines: ScannedLine[], header: number): string => {
  const base = bodyIndent(lines, header);
  const deeper = lines
    .slice(header + 1)
    .find((line) => !line.blank && !line.comment && line.indent.length > base.length);
  return deeper?.indent ?? `${base}  `;
};

const depthAfter = (lines: ScannedLine[], from: number, to: number): number => {
  let depth = 0;
  for (const { comment, content } of lines.slice(from, to + 1)) {
    if (comment) continue;
    if (content.endsWith('{')) depth += 1;
    else if (content === '}') depth -= 1;
  }
  return depth;
};

/** The line of the cursor, or the end of the block it is in; -1 when it is outside the diagram. */
const cursorLine = (
  lines: ScannedLine[],
  header: number,
  type: string,
  lineNumber: number | undefined
): number => {
  let index = (lineNumber ?? 0) - 1;
  if (index <= header || index >= lines.length) return -1;
  if (CLOSED_BLOCKS.has(type))
    while (index < lines.length - 1 && depthAfter(lines, header + 1, index) > 0) index += 1;
  return index;
};

const place = (
  source: string,
  lines: ScannedLine[],
  after: number,
  code: string,
  indent: string
): Insertion => {
  const { blank, end, start } = lines[after];
  // An empty line is filled rather than kept above the snippet.
  const from = blank ? start : end;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const body = code
    .split('\n')
    .map((line) => (line ? `${indent}${line}` : line))
    .join(newline);
  const marked = blank ? body : `${newline}${body}`;
  const open = marked.indexOf('«');
  const text = marked.replaceAll(/[«»]/g, '');
  const selected = open === -1 ? text.length : open;
  const length = open === -1 ? 0 : marked.indexOf('»') - open - 1;
  return {
    end,
    select: { end: from + selected + length, start: from + selected },
    start: from,
    text
  };
};

const keywordOf = (line: string): string => /^[a-z][\w-]*/i.exec(line)?.[0] ?? '';

/** What a setting is set to: the text of a leading pair of quotes or brackets, or all of it. */
const valueOf = ({ content, contentStart: from }: ScannedLine): { end: number; start: number } => {
  const [before, value] = /^[\w-]+\s*(.*)$/.exec(content)?.slice(0, 2) ?? [content, ''];
  const at = from + before.length - value.length;
  const inner = /^"([^"]*)"|^\[([^\]]*)\]/.exec(value);
  const text = inner?.[1] ?? inner?.[2];
  if (text !== undefined) return { end: at + 1 + text.length, start: at + 1 };
  return value
    ? { end: at + value.length, start: at }
    : { end: from + content.length, start: from };
};

/** Where the diagram already has what a snippet adds only once. */
const existing = (
  { once }: Snippet,
  code: string,
  lines: ScannedLine[],
  header: number,
  base: string
): Insertion | undefined => {
  if (!once) return undefined;
  const keywords = new Set(code.split('\n').map((line) => keywordOf(line)));
  const line = lines
    .slice(header + 1)
    .find(
      ({ comment, content, indent }) =>
        !comment && indent.length <= base.length && keywords.has(keywordOf(content))
    );
  if (!line) return undefined;
  if (once === 'edit') return { end: line.end, select: valueOf(line), start: line.end, text: '' };
  const start = line.contentStart;
  const end = start + line.content.length;
  return {
    end,
    select: { end: start + code.length, start: start + code.length },
    start,
    text: code
  };
};

export const applyInsertion = (source: string, { end, start, text }: Insertion): string =>
  source.slice(0, start) + text + source.slice(end);

/**
 * Where the snippet can go, best place first. The caller takes the first one that leaves the
 * diagram valid.
 */
export const insertionsFor = (source: string, snippet: Snippet, cursor?: number): Insertion[] => {
  const lines = scanLines(source);
  const header = findHeaderIndex(lines);
  const type = snippetType(lines[header]?.content ?? '');
  const code = withFreeNames(
    typeof snippet.code === 'string' ? snippet.code : snippet.code(namesIn(type, source)),
    source
  );
  let last = lines.length - 1;
  while (last > 0 && lines[last].blank) last -= 1;
  if (header === -1) return [place(source, lines, last, code, '')];

  const base = bodyIndent(lines, header);
  const present = existing(snippet, code, lines, header, base);
  if (present) return [present];
  const indent = snippet.level ? childIndent(lines, header) : base;
  const atEnd = place(source, lines, last, code, indent);
  if (snippet.place === 'end') return [atEnd];
  if (snippet.place === 'start') return [place(source, lines, header, code, indent), atEnd];
  const line = cursorLine(lines, header, type, cursor);
  if (line === -1) return [atEnd];
  const found = lines[line].indent;
  const own = lines[line].blank || (snippet.level && found.length <= base.length) ? indent : found;
  return [place(source, lines, line, code, own), atEnd];
};
