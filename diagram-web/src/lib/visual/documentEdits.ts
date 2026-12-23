import { parseDocument } from 'yaml';
import type { MERMAID_THEMES } from '$/constants';
import { buildSourceNavigationIndex } from '$/util/sourceNavigationIndex';
import type { CanvasDocument } from './canvasModel.svelte';
import type { VisualLayout } from './layout';

export const replaceSourceRange = (
  code: string,
  start: number,
  end: number,
  text: string
): string => code.slice(0, start) + text + code.slice(end);

export const renameErEntity = (code: string, oldName: string, name: string): string => {
  if (!name.trim() || /["\\\r\n]/.test(name))
    throw new Error('Use a non-empty name without quotes or line breaks.');
  const index = buildSourceNavigationIndex(code, 'er');
  name = name.trim();
  const identifiers: { start: number; text: string }[] = [];
  for (const range of index.declarations.values()) {
    const match = code.slice(range.start, range.end).match(/^("[^"\n]+"|[\w.-]+)/);
    if (match) identifiers.push({ start: range.start, text: match[0] });
  }
  for (const range of index.edges) {
    const match = code
      .slice(range.start, range.end)
      .match(/^("[^"\n]+"|[\w.-]+)(\s+[\s\S]*?\s+)("[^"\n]+"|[\w.-]+)\s*:/);
    if (!match) continue;
    identifiers.push(
      { start: range.start, text: match[1] },
      { start: range.start + match[1].length + match[2].length, text: match[3] }
    );
  }
  const unquote = (value: string): string => value.replace(/^"|"$/g, '');
  if (name !== oldName && identifiers.some((id) => unquote(id.text) === name))
    throw new Error('An entity with this name already exists.');
  const edits = new Map<number, { end: number; text: string }>();
  for (const identifier of identifiers) {
    if (unquote(identifier.text) === oldName)
      edits.set(identifier.start, {
        end: identifier.start + identifier.text.length,
        text: `"${name}"`
      });
  }
  for (const match of code.matchAll(/^(\s*(?:style|class)\s+)([^\s]+)(\s+)/gm)) {
    const names = match[2].split(',');
    if (!names.includes(oldName)) continue;
    if (!/^[\w.-]+$/.test(name))
      throw new Error(
        'Styled entity names must contain only letters, digits, underscores, dots or hyphens.'
      );
    const start = match.index + match[1].length;
    edits.set(start, {
      end: start + match[2].length,
      text: names.map((id) => (id === oldName ? name : id)).join(',')
    });
  }
  for (const [start, edit] of [...edits].sort((a, b) => b[0] - a[0]))
    code = replaceSourceRange(code, start, edit.end, edit.text);
  return code;
};

const FRONTMATTER = /^(\uFEFF?---[^\S\r\n]*\r?\n)([\s\S]*?)(\r?\n---)/;

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Changes Mermaid settings (`null` removes one). They are kept in the config; a frontmatter
 * block wins over it, so a setting that is already made there is changed there as well.
 */
export const setDocumentConfig = (
  document: CanvasDocument,
  changes: { path: string[]; value: string | null }[]
): CanvasDocument => {
  const config = record(JSON.parse(document.config.trim() || '{}'));
  for (const { path, value } of changes) {
    let parent = config;
    for (const key of path.slice(0, -1)) {
      if (value !== null) parent[key] = { ...record(parent[key]) };
      parent = record(parent[key]);
    }
    const key = path[path.length - 1];
    if (value === null) Reflect.deleteProperty(parent, key);
    else parent[key] = value;
  }
  let code = document.code;
  const frontmatter = FRONTMATTER.exec(document.code);
  if (frontmatter) {
    const yaml = parseDocument(frontmatter[2]);
    if (yaml.errors.length) throw new Error('Invalid frontmatter');
    const known = changes.filter(({ path }) => yaml.hasIn(['config', ...path]));
    for (const { path, value } of known)
      if (value === null) yaml.deleteIn(['config', ...path]);
      else yaml.setIn(['config', ...path], value);
    if (known.length)
      code = `${frontmatter[1]}${yaml.toString().trimEnd()}${frontmatter[3]}${code.slice(frontmatter[0].length)}`;
  }
  return { code, config: JSON.stringify(config, null, 2) };
};

/** The settings in effect: the config with those of the frontmatter on top. */
export const documentConfig = (document: CanvasDocument): Record<string, unknown> => {
  const parse = (read: () => unknown): Record<string, unknown> => {
    try {
      return record(read());
    } catch {
      return {};
    }
  };
  const config = parse(() => JSON.parse(document.config.trim() || '{}'));
  const frontmatter = FRONTMATTER.exec(document.code);
  const own = frontmatter ? record(parse(() => parseDocument(frontmatter[2]).toJS()).config) : {};
  return {
    ...config,
    ...own,
    themeVariables: { ...record(config.themeVariables), ...record(own.themeVariables) }
  };
};

export const themeDocument = (
  document: CanvasDocument,
  theme: (typeof MERMAID_THEMES)[number]
): CanvasDocument => setDocumentConfig(document, [{ path: ['theme'], value: theme }]);

/** Carries saved positions, edge routes and group assignments over to a renamed node. */
export const renameLayoutNode = (
  layout: VisualLayout,
  oldName: string,
  nextName: string
): VisualLayout => {
  const offsets = Object.fromEntries(
    Object.entries(layout.offsets).map(([key, value]) => [key === oldName ? nextName : key, value])
  );
  const edgeRoutes = layout.edgeRoutes
    ? Object.fromEntries(
        Object.entries(layout.edgeRoutes).map(([key, points]) => {
          try {
            const parts: unknown = JSON.parse(key);
            if (Array.isArray(parts) && parts.length === 3)
              return [
                JSON.stringify([
                  parts[0] === oldName ? nextName : parts[0],
                  parts[1] === oldName ? nextName : parts[1],
                  parts[2]
                ]),
                points
              ];
          } catch {
            /* Keep keys from older documents intact. */
          }
          return [key, points];
        })
      )
    : undefined;
  return {
    ...layout,
    ...(edgeRoutes ? { edgeRoutes } : {}),
    offsets,
    ...(layout.arrangement
      ? {
          arrangement: {
            ...layout.arrangement,
            assignments: layout.arrangement.assignments.map((assignment) => ({
              ...assignment,
              tableId: assignment.tableId === oldName ? nextName : assignment.tableId
            }))
          }
        }
      : {})
  };
};
