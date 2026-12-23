/**
 * Line-level helpers shared by the adapters.
 * Mermaid sources are statement-per-line, so every adapter works on a list of
 * lines with absolute offsets instead of a full grammar.
 */
import type { TextEdit } from './types';

export interface ScannedLine {
  blank: boolean;
  comment: boolean;
  /** Line text without surrounding whitespace. */
  content: string;
  contentStart: number;
  /** Offset just after the last character, before the line break. */
  end: number;
  indent: string;
  index: number;
  /** Offset where the following line starts. */
  next: number;
  start: number;
  text: string;
}

export const scanLines = (source: string): ScannedLine[] => {
  const lines: ScannedLine[] = [];
  let start = 0;
  let index = 0;
  while (start <= source.length) {
    let newline = source.indexOf('\n', start);
    if (newline === -1) newline = source.length;
    let end = newline;
    if (end > start && source.charCodeAt(end - 1) === 13) end -= 1; // \r\n
    const text = source.slice(start, end);
    const indent = /^[ \t]*/.exec(text)?.[0] ?? '';
    const content = text.trim();
    lines.push({
      blank: content === '',
      comment: content.startsWith('%%'),
      content,
      contentStart: start + indent.length,
      end,
      indent,
      index,
      next: Math.min(newline + 1, source.length),
      start,
      text
    });
    index += 1;
    if (newline >= source.length) break;
    start = newline + 1;
  }
  return lines;
};

/** Index of the line that declares the diagram type (skips front matter, comments, directives). */
export const findHeaderIndex = (lines: ScannedLine[]): number => {
  let i = 0;
  while (i < lines.length && lines[i].blank) i += 1;
  if (i < lines.length && lines[i].content === '---') {
    i += 1;
    while (i < lines.length && lines[i].content !== '---') i += 1;
    i += 1;
  }
  while (i < lines.length && (lines[i].blank || lines[i].comment)) i += 1;
  return i < lines.length ? i : -1;
};

/** Indentation used by the first statement after the header (default: 4 spaces). */
export const bodyIndent = (lines: ScannedLine[], headerIndex: number): string => {
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    if (!lines[i].blank && !lines[i].comment) return lines[i].indent;
  }
  return '    ';
};

/** Edit that appends statements after the last non-blank line. */
export const appendStatements = (
  lines: ScannedLine[],
  headerIndex: number,
  statements: string[],
  indent?: string
): TextEdit => {
  let last = lines.length - 1;
  while (last > headerIndex && lines[last].blank) last -= 1;
  const at = lines[Math.max(last, 0)].end;
  const pad = indent ?? bodyIndent(lines, headerIndex);
  return { end: at, start: at, text: statements.map((s) => `\n${pad}${s}`).join('') };
};

/** Edits that delete whole lines (merging consecutive lines into one edit). */
export const removeLines = (lines: ScannedLine[], indexes: Iterable<number>): TextEdit[] => {
  const sorted = [...new Set(indexes)].sort((a, b) => a - b);
  const edits: TextEdit[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    const first = lines[sorted[i]];
    const last = lines[sorted[j]];
    if (last.index < lines.length - 1) {
      edits.push({ end: lines[last.index + 1].start, start: first.start, text: '' });
    } else if (first.index > 0) {
      edits.push({ end: last.end, start: lines[first.index - 1].end, text: '' });
    } else {
      edits.push({ end: last.end, start: first.start, text: '' });
    }
    i = j + 1;
  }
  return edits;
};

/**
 * Delete lines, except those listed in `replacements` (lineIndex -> new content),
 * which are rewritten in place. Used when deleting an element would otherwise
 * make an unrelated, implicitly declared element disappear.
 */
export const removeOrReplaceLines = (
  lines: ScannedLine[],
  removed: Iterable<number>,
  replacements = new Map<number, string>()
): TextEdit[] => {
  const edits: TextEdit[] = [];
  for (const [lineIndex, text] of replacements) {
    const line = lines[lineIndex];
    edits.push({ end: line.end, start: line.contentStart, text });
  }
  const toRemove = [...removed].filter((lineIndex) => !replacements.has(lineIndex));
  return [...edits, ...removeLines(lines, toRemove)];
};

/** Edit that inserts statements right after a given line. */
export const insertAfterLine = (
  line: ScannedLine,
  statements: string[],
  indent: string
): TextEdit => ({
  end: line.end,
  start: line.end,
  text: statements.map((s) => `\n${indent}${s}`).join('')
});

export const uniqueId = (taken: Set<string>, prefix: string): string => {
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
};

/** Double-quoted Mermaid label. Mermaid has no escape for `"`, it uses the `#quot;` entity. */
export const quoteLabel = (label: string): string => `"${label.replaceAll('"', '#quot;')}"`;

export const unquoteLabel = (raw: string): string => {
  let value = raw.trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    value = value.slice(1, -1);
    if (value.length >= 2 && value.startsWith('`') && value.endsWith('`'))
      value = value.slice(1, -1);
  }
  return value.replaceAll('#quot;', '"');
};

/**
 * Groups Mermaid drew for the nodes whose element id starts with `prefix`, with the id each
 * has in the code. The class is no guide: it is `node`, `rough-node` in the hand-drawn look,
 * and `icon-shape` or `image-shape` for nodes that show an icon or a picture.
 */
export const drawnNodes = (svg: SVGSVGElement, prefix: string): [element: Element, id: string][] =>
  [...svg.querySelectorAll('g[id]:not(.cluster, .statediagram-cluster)')]
    .filter((element) => element.id.startsWith(prefix))
    .map((element) => [element, element.id.slice(prefix.length).replace(/-\d+$/, '')]);

/** Mark an SVG element as the visual representation of a model element. */
export const mark = (
  element: Element | null | undefined,
  kind: string,
  id: string | number,
  part?: string
): void => {
  if (!element) return;
  element.setAttribute('data-ve-kind', kind);
  element.setAttribute('data-ve-id', String(id));
  if (part) element.setAttribute('data-ve-part', part);
};

/**
 * Edges are thin: add a wide transparent copy so they are easy to click.
 * The copy is marked as a hit area so it is ignored when measuring the selection
 * box and is dropped from exports.
 */
export const addHitArea = (
  element: Element | null | undefined,
  kind: string,
  id: string | number
): void => {
  if (!element?.parentNode) return;
  const hit = element.cloneNode(false) as Element;
  // `data-canvas-id` and the source range stay, so the copy selects the same edge.
  for (const name of [
    'id',
    'marker-end',
    'marker-start',
    'class',
    'data-id',
    'data-edge',
    'data-et'
  ])
    hit.removeAttribute(name);
  hit.setAttribute(
    'style',
    'stroke: transparent; stroke-width: 16px; fill: none; pointer-events: stroke; cursor: pointer;'
  );
  hit.setAttribute('data-ve-hit', 'true');
  hit.setAttribute('data-canvas-overlay', 'hit-area');
  mark(hit, kind, id);
  element.parentNode.insertBefore(hit, element.nextSibling);
};
