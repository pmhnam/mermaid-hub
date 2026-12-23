import { SNIPPET_ICONS } from '$/snippets/icons';
import { SHAPE_ICONS } from '$/visual/shapeIcons';
import { parse } from '$/util/mermaid';
import { diagramData } from '@mermaid-js/examples';
import { describe, expect, it } from 'vitest';
import { SNIPPET_TYPES, snippetGroups, snippetType, type Snippet } from './catalog';
import { applyInsertion, insertionsFor } from './insert';

const isValid = async (code: string): Promise<boolean> =>
  parse(code).then(
    () => true,
    () => false
  );
const typeOf = (code: string): string => {
  const body = code.replace(/^\s*---\n[\S\s]*?\n---\n/, '');
  return snippetType(body.trim());
};
const find = (type: string, label: string): Snippet => {
  const found = snippetGroups(type)
    .flatMap(({ items }) => items)
    .find((snippet) => snippet.label === label);
  if (!found) throw new Error(`No snippet ${label}`);
  return found;
};
const add = (code: string, label: string, cursor?: number): string =>
  applyInsertion(code, insertionsFor(code, find(typeOf(code), label), cursor)[0]);

describe('snippet catalogue', () => {
  const samples = diagramData.flatMap(({ examples, id }) =>
    examples.map(({ code }, index) => ({ code, name: `${id} ${index + 1}` }))
  );

  it('has snippets for every diagram type of the samples', () => {
    const missing = samples.filter(({ code }) => !snippetGroups(typeOf(code)).length);
    expect(missing.map(({ name }) => name)).toStrictEqual([]);
  });

  it.each(samples)('can add each snippet to $name', async ({ code }) => {
    const broken: string[] = [];
    for (const { items } of snippetGroups(typeOf(code)))
      for (const snippet of items) {
        const candidates = insertionsFor(code, snippet);
        const results = await Promise.all(
          candidates.map((insertion) => isValid(applyInsertion(code, insertion)))
        );
        if (!results.some(Boolean)) broken.push(snippet.label);
      }
    expect(broken).toStrictEqual([]);
  });

  it('starts a diagram from nothing', async () => {
    for (const snippet of snippetGroups('')[0].items) {
      const code = applyInsertion('', insertionsFor('', snippet)[0]);
      expect(await isValid(code), snippet.label).toBe(true);
      expect(snippetGroups(typeOf(code)).length, snippet.label).toBeGreaterThan(0);
    }
  });

  it('draws an icon for each snippet and names it once per type', () => {
    for (const type of ['', ...SNIPPET_TYPES]) {
      const items = snippetGroups(type).flatMap((group) => group.items);
      for (const { icon, label } of items)
        expect(SNIPPET_ICONS[icon] ?? SHAPE_ICONS[icon], `${type} ${label}`).toBeTruthy();
      for (const { items: own, title } of snippetGroups(type))
        expect(new Set(own.map(({ label }) => label)).size, `${type} ${title}`).toBe(own.length);
    }
  });
});

describe('inserting a snippet', () => {
  it('uses free names and selects the text to replace', () => {
    const code = 'flowchart TD\n    n1[One] --> n2[Two]\n';
    const [insertion] = insertionsFor(code, find('flowchart', 'Rectangle'));
    const next = applyInsertion(code, insertion);
    expect(next).toBe('flowchart TD\n    n1[One] --> n2[Two]\n    n3["Rectangle"]\n');
    expect(next.slice(insertion.select.start, insertion.select.end)).toBe('Rectangle');
  });

  it('goes after the line of the cursor, with its indentation', () => {
    const code = 'flowchart TD\n    subgraph A\n        n1\n    end\n    n2';
    expect(add(code, 'Circle', 3)).toBe(
      'flowchart TD\n    subgraph A\n        n1\n        n3(("Circle"))\n    end\n    n2'
    );
  });

  it('does not split a class or a table', () => {
    const code = 'classDiagram\n    class Animal {\n        +run()\n    }\n    class Dog';
    expect(add(code, 'Inheritance', 3)).toBe(
      'classDiagram\n    class Animal {\n        +run()\n    }\n    Animal <|-- Dog : relates to\n    class Dog'
    );
  });

  it('relates what is already there', () => {
    expect(add('sequenceDiagram\n  Ann->>Ben: Hi', 'Reply')).toBe(
      'sequenceDiagram\n  Ann->>Ben: Hi\n  Ann-->>Ben: Message'
    );
    expect(add('erDiagram\n  SHOP {\n    int id\n  }', 'One to many')).toBe(
      'erDiagram\n  SHOP {\n    int id\n  }\n  SHOP ||--|{ ORDER : has'
    );
  });

  it('puts settings right below the type, after the front matter', () => {
    const code = '---\ntitle: Plan\n---\ngantt\n    section A\n    Task : 2024-01-01, 1d';
    expect(add(code, 'Date format')).toContain('gantt\n    dateFormat YYYY-MM-DD\n    section A');
  });

  it('adds mindmap topics and kanban cards below the first element', () => {
    expect(add('mindmap\n  root((Idea))', 'Topic')).toBe('mindmap\n  root((Idea))\n    New topic');
    expect(add('kanban\n  todo[Todo]\n    a[One]\n  done[Done]', 'Card', 3)).toBe(
      'kanban\n  todo[Todo]\n    a[One]\n    card1[New card]\n  done[Done]'
    );
  });

  it('does not add a setting a second time', () => {
    const chart = 'xychart\n    title "Sales"\n    x-axis [a, b]\n    bar [10, 20]';
    const [title] = insertionsFor(chart, find('xychart', 'Title'));
    expect(applyInsertion(chart, title)).toBe(chart);
    expect(chart.slice(title.select.start, title.select.end)).toBe('Sales');
    const [axis] = insertionsFor(chart, find('xychart', 'Named x-axis'));
    expect(chart.slice(axis.select.start, axis.select.end)).toBe('a, b');
    const plan = 'gantt\n  title  My plan\n  Task : 2024-01-01, 1d';
    const [name] = insertionsFor(plan, find('gantt', 'Title'));
    expect(plan.slice(name.select.start, name.select.end)).toBe('My plan');
    expect(add('classDiagram\n    direction TB\n    class A', 'Left to right')).toBe(
      'classDiagram\n    direction LR\n    class A'
    );
  });

  it('adds as many values as a chart has columns', () => {
    expect(add('xychart\n    x-axis [a, b, c, d]\n    y-axis 0 --> 1000', 'Bars')).toContain(
      'bar [350, 600, 800, 350]'
    );
    expect(add('xychart\n    bar [10, 20]', 'Line')).toContain('line [9, 18]');
  });

  it('continues the numbers of an event model', () => {
    expect(add('eventmodeling\n\ntf 01 ui Shop\ntf 02 cmd Add', 'Event')).toBe(
      'eventmodeling\n\ntf 01 ui Shop\ntf 02 cmd Add\ntf 03 evt SomethingDone'
    );
  });

  it('keeps Windows line endings', () => {
    expect(add('flowchart TD\r\n    a', 'Circle')).toBe(
      'flowchart TD\r\n    a\r\n    n1(("Circle"))'
    );
  });
});
