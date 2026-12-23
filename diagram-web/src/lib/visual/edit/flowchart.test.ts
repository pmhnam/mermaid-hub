import { describe, expect, it } from 'vitest';
import { apply, parse, type FlowchartOp } from './flowchart';
import { applyEdits } from './textEdits';

const run = (source: string, op: FlowchartOp) => {
  const result = apply(source, parse(source), op);
  return { ...result, text: applyEdits(source, result.edits) };
};

const SAMPLE = `flowchart TB
    %% a comment
    A[Start] --> B{Is it?}
    B -->|Yes| C(OK)
    B -- No --> D[[Sub]]
    C --> E((End))
`;

describe('flowchart adapter', () => {
  it('parses nodes, labels, shapes and edges in source order', () => {
    const model = parse(SAMPLE);
    expect([...model.nodes.keys()]).toStrictEqual(['A', 'B', 'C', 'D', 'E']);
    expect(model.nodes.get('B')?.label).toBe('Is it?');
    expect(model.nodes.get('B')?.shape).toBe('diamond');
    expect(model.nodes.get('D')?.shape).toBe('subroutine');
    expect(model.nodes.get('E')?.shape).toBe('circle');
    expect(model.edges.map((e) => `${e.from}>${e.to}:${e.link.label}`)).toStrictEqual([
      'A>B:',
      'B>C:Yes',
      'B>D:No',
      'C>E:'
    ]);
  });

  it('parses chains, groups, hyphenated ids and statements on the header line', () => {
    const model = parse(
      'graph LR; A --> B --> C\n  A & B --> my-node & x_1\n  B -.-> C ==> D --- E\n'
    );
    expect(model.edges.map((e) => `${e.from}>${e.to}`)).toStrictEqual([
      'A>B',
      'B>C',
      'A>my-node',
      'A>x_1',
      'B>my-node',
      'B>x_1',
      'B>C',
      'C>D',
      'D>E'
    ]);
  });

  it('understands the @{ shape } form used by mermaid.ai', () => {
    const model = parse('flowchart TB\n    n1["Sub Process"]\n\n    n1@{ shape: subproc}\n');
    const node = model.nodes.get('n1');
    expect(node?.label).toBe('Sub Process');
    expect(node?.shape).toBe('subroutine');
  });

  it('addNode appends a statement and keeps comments', () => {
    const { text, select } = run(SAMPLE, { type: 'addNode', shape: 'rect', label: 'New node' });
    expect(text.includes('%% a comment')).toBe(true);
    expect(text.endsWith('    C --> E((End))\n    n1["New node"]\n')).toBe(true);
    expect(select).toStrictEqual({ kind: 'node', id: 'n1' });
  });

  it('addNode works on a diagram that only has a header', () => {
    const { text } = run('flowchart TD', { type: 'addNode' });
    expect(text).toBe('flowchart TD\n    n1["New node"]');
  });

  it('addConnectedNode picks an unused id', () => {
    const { text } = run('flowchart TD\n  n1 --> n2\n', { type: 'addConnectedNode', from: 'n2' });
    expect(text).toBe('flowchart TD\n  n1 --> n2\n  n2 --> n3["New node"]\n');
  });

  it('setNodeLabel edits the definition in place', () => {
    const { text } = run(SAMPLE, { type: 'setNodeLabel', id: 'B', label: 'Really "sure"?' });
    expect(text.includes('A[Start] --> B{"Really #quot;sure#quot;?"}')).toBe(true);
  });

  it('setNodeLabel on a bare node adds a label next to its first use', () => {
    const { text } = run('flowchart TD\n  A --> B\n', {
      type: 'setNodeLabel',
      id: 'B',
      label: 'Done'
    });
    expect(text).toBe('flowchart TD\n  A --> B["Done"]\n');
  });

  it('setNodeShape rewrites the brackets and keeps the label', () => {
    const { text } = run(SAMPLE, { type: 'setNodeShape', id: 'A', shape: 'stadium' });
    expect(text.includes('A(["Start"]) --> B{Is it?}')).toBe(true);
    const again = parse(text);
    expect(again.nodes.get('A')?.shape).toBe('stadium');
    expect(again.nodes.get('A')?.label).toBe('Start');
  });

  it('setNodeShape updates an existing @{ shape } block', () => {
    const { text } = run('flowchart TB\n    n1["Sub Process"]\n    n1@{ shape: subproc}\n', {
      type: 'setNodeShape',
      id: 'n1',
      shape: 'diamond'
    });
    expect(text).toBe('flowchart TB\n    n1["Sub Process"]\n    n1@{ shape: diam}\n');
  });

  it('setEdgeLabel adds, changes and removes labels', () => {
    expect(
      run(SAMPLE, { type: 'setEdgeLabel', index: 0, label: 'go' }).text.includes(
        'A[Start] -->|go| B{Is it?}'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setEdgeLabel', index: 1, label: 'Yep: sure' }).text.includes(
        'B -->|"Yep: sure"| C(OK)'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setEdgeLabel', index: 2, label: 'Nope' }).text.includes(
        'B -- Nope --> D[[Sub]]'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setEdgeLabel', index: 1, label: '' }).text.includes('B --> C(OK)')
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setEdgeLabel', index: 2, label: '' }).text.includes('B --> D[[Sub]]')
    ).toBe(true);
  });

  it('setEdgeStyle swaps the arrow and keeps the label', () => {
    expect(
      run(SAMPLE, { type: 'setEdgeStyle', index: 1, style: 'dotted' }).text.includes(
        'B -.->|Yes| C(OK)'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setEdgeStyle', index: 2, style: 'thick' }).text.includes(
        'B ==>|No| D[[Sub]]'
      )
    ).toBe(true);
  });

  it('deleteEdge keeps both nodes', () => {
    const { text } = run('flowchart TD\n  A --> B\n', { type: 'deleteEdge', index: 0 });
    expect(text).toBe('flowchart TD\n  A\n  B\n');
  });

  it('deleteEdge in the middle of a chain splits the chain', () => {
    const { text } = run('flowchart TD\n  A[One] --> B --> C[Three]\n', {
      type: 'deleteEdge',
      index: 0
    });
    expect(text).toBe('flowchart TD\n  A[One]\n  B --> C[Three]\n');
  });

  it('deleteEdge on a grouped link keeps the other pairs', () => {
    const { text } = run('flowchart TD\n  A & B --> C\n', { type: 'deleteEdge', index: 0 });
    const model = parse(text);
    expect(model.edges.map((e) => `${e.from}>${e.to}`)).toStrictEqual(['B>C']);
    expect(model.nodes.has('A')).toBe(true);
  });

  it('deleteNode removes the node, its links and its style lines', () => {
    const source =
      'flowchart TD\n  A --> B --> C\n  B --> D\n  style B fill:#f00\n  class A,B hot\n';
    const { text, select } = run(source, { type: 'deleteNode', id: 'B' });
    expect(text).toBe('flowchart TD\n  A\n  C\n  D\n  class A hot\n');
    expect(select).toBe(null);
  });

  it('deleteNode drops a line that only defined the node', () => {
    const { text } = run(SAMPLE, { type: 'deleteNode', id: 'E' });
    expect(text.includes('E((')).toBe(false);
    expect(text.includes('    B -- No --> D[[Sub]]\n')).toBe(true);
    const model = parse(text);
    expect([...model.nodes.keys()]).toStrictEqual(['A', 'B', 'C', 'D']);
  });

  it('adds a picture, keeps it in a copy and changes its address', () => {
    const image = 'https://example.com/a.png';
    const { text } = run('flowchart TD', { image, label: 'Office', type: 'addNode' });
    const id = [...parse(text).nodes.keys()][0];
    const node = parse(text).nodes.get(id);
    expect(node?.image).toBe(image);
    expect(node?.label).toBe('Office');
    const copied = run(text, { id, type: 'duplicateNode' }).text;
    expect([...parse(copied).nodes.values()].map((found) => found.image)).toStrictEqual([
      image,
      image
    ]);
    const next = 'https://example.com/b.png';
    const changed = run(text, { id, image: next, type: 'setNodeImage' }).text;
    expect(changed).toBe(text.replace(image, next));
    expect(() => run(SAMPLE, { id: 'A', image: next, type: 'setNodeImage' })).toThrow('no picture');
  });

  it('changes the height of a picture and keeps its proportions', () => {
    const { text } = run('flowchart TD', {
      image: 'https://a.b/c.png',
      label: 'h: 1',
      type: 'addNode'
    });
    const id = [...parse(text).nodes.keys()][0];
    const sized = run(text, { height: 240, id, type: 'setNodeImageHeight' }).text;
    expect(parse(sized).nodes.get(id)?.imageHeight).toBe(240);
    expect(sized).toMatch(/h: 240\b/);
    expect(sized.match(/constraint: "on"/g)).toHaveLength(1);
    expect(parse(sized).nodes.get(id)?.label).toBe('h: 1');
    const bare = 'flowchart TD\n  A@{ img: "https://a.b/c.png", label: "Office" }';
    expect(run(bare, { height: 99.6, id: 'A', type: 'setNodeImageHeight' }).text).toBe(
      'flowchart TD\n  A@{ img: "https://a.b/c.png", label: "Office", h: 100, constraint: "on" }'
    );
    for (const height of [15, 2001, Number.NaN])
      expect(() => run(text, { height, id, type: 'setNodeImageHeight' })).toThrow('between');
    expect(() => run(SAMPLE, { height: 50, id: 'A', type: 'setNodeImageHeight' })).toThrow(
      'no picture'
    );
  });

  it('addEdge and duplicateNode', () => {
    const added = run(SAMPLE, { type: 'addEdge', from: 'E', to: 'A' });
    expect(added.text.endsWith('    E --> A\n')).toBe(true);
    expect(added.select).toStrictEqual({ kind: 'edge', id: '4' });
    const dup = run(SAMPLE, { type: 'duplicateNode', id: 'B' });
    expect(dup.text.endsWith('    n1{"Is it?"}\n')).toBe(true);
  });

  it('lines the scanner does not understand are left alone', () => {
    const source =
      'flowchart TD\n  A --> B\n  this is ??? not valid\n  subgraph one [Group]\n    C --> D\n  end\n';
    const model = parse(source);
    expect(model.unparsed.length).toBe(1);
    const { text } = run(source, { type: 'deleteNode', id: 'D' });
    expect(text.includes('this is ??? not valid')).toBe(true);
    expect(text.includes('subgraph one [Group]\n    C\n  end')).toBe(true);
  });
});
