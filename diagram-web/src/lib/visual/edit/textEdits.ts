import type { TextEdit } from './types';

/**
 * Applies edits whose offsets all refer to the ORIGINAL source, so a list of edits
 * can be computed independently and applied in one go.
 */
export const applyEdits = (source: string, edits: TextEdit[]): string => {
  const sorted = edits
    .map((edit, order) => ({ ...edit, order }))
    .sort((a, b) => a.start - b.start || a.end - b.end || a.order - b.order);

  let out = '';
  let position = 0;
  for (const edit of sorted) {
    if (edit.start < position || edit.end < edit.start) throw new Error('Overlapping text edits');
    out += source.slice(position, edit.start) + edit.text;
    position = edit.end;
  }
  return out + source.slice(position);
};

/** Smallest single replacement that turns `before` into `after`. */
export const diffRange = (before: string, after: string): TextEdit => {
  const max = Math.min(before.length, after.length);
  let start = 0;
  while (start < max && before[start] === after[start]) start += 1;

  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return { end: endBefore, start, text: after.slice(start, endAfter) };
};

/** Error whose message is safe to show to the user as-is. */
export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}
