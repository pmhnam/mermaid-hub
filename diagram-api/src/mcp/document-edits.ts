import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';

export interface TextEdit {
  oldText: string;
  newText: string;
}

/** Identifies the exact code and config a client has read. */
export function documentRevision(document: {
  content: string;
  config: string;
}): string {
  return createHash('sha256')
    .update(JSON.stringify([document.content, document.config]))
    .digest('hex')
    .slice(0, 16);
}

/** Applies the edits in order; each must match exactly one place. */
export function applyTextEdits(source: string, edits: TextEdit[]): string {
  return edits.reduce((text, { oldText, newText }, index) => {
    const first = text.indexOf(oldText);
    if (first === -1) {
      throw new BadRequestException(
        `Edit ${index + 1}: oldText was not found in the diagram code`,
      );
    }
    if (text.includes(oldText, first + 1)) {
      throw new BadRequestException(
        `Edit ${index + 1}: oldText matches more than one place; include more surrounding text`,
      );
    }
    return text.slice(0, first) + newText + text.slice(first + oldText.length);
  }, source);
}

export function assertConfigObject(config: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(config);
  } catch {
    throw new BadRequestException('config must be valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadRequestException('config must be a JSON object');
  }
}
