import { parse } from '$/util/mermaid';
import { describe, expect, it } from 'vitest';
import { diagramTemplates } from './templates';

describe('diagramTemplates', () => {
  it('starts with the flowchart sample and has unique ids', () => {
    const templates = diagramTemplates();
    expect(templates[0]).toMatchObject({ editable: true, id: 'flowchart' });
    expect(new Set(templates.map(({ id }) => id)).size).toBe(templates.length);
  });

  it('has blank templates Mermaid accepts', async () => {
    const blank = diagramTemplates().filter(({ id }) => id.startsWith('blank-'));
    expect(blank.length).toBeGreaterThan(0);
    for (const { code } of blank) await expect(parse(code)).resolves.toBeTruthy();
  });
});
