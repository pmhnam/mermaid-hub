import { describe, expect, it } from 'vitest';
import {
  apply,
  describe as describeElement,
  describeMany,
  direction,
  dropInGroup,
  parse
} from './flowchart';
import type { FlowchartOp } from './flowchart';
import { ALL_SHAPES, isBracketShape, shapeByName } from './shapes';
import { applyEdits } from './textEdits';

const run = (source: string, op: FlowchartOp): string =>
  applyEdits(source, apply(source, parse(source), op).edits);

const links = (source: string): string[] =>
  parse(source).edges.map((edge) => `${edge.from}>${edge.to}`);

const groups = (source: string): Record<string, string[]> =>
  Object.fromEntries([...parse(source).groups.values()].map((group) => [group.id, group.nodes]));

const GROUPED = `flowchart TB
    subgraph s1["Front"]
        A["Web"] --> B["App"]
        subgraph s2["Inner"]
            C
        end
    end
    B --> D["API"]
    D --> C
    linkStyle 1 stroke:#f00
`;

describe('flowchart groups', () => {
  it('reads groups, their titles and which nodes they own', () => {
    const model = parse(GROUPED);
    expect(groups(GROUPED)).toStrictEqual({ s1: ['A', 'B'], s2: ['C'] });
    expect(model.groups.get('s1')?.title).toBe('Front');
    expect(model.groups.get('s2')?.parent).toBe('s1');
  });

  it('names untitled groups the way Mermaid does', () => {
    const source = 'flowchart TB\nsubgraph One two\nA\nend\nsubgraph solo\nB\nend\n';
    expect([...parse(source).groups.keys()]).toStrictEqual(['subGraph0', 'solo']);
  });

  it('wraps selected nodes and keeps every link', () => {
    const source = 'flowchart TB\n    A --> B\n    B --> C\n';
    const next = run(source, { ids: ['A', 'B'], type: 'groupNodes' });
    expect(next).toBe(
      'flowchart TB\n    A --> B\n    B --> C\n    subgraph s1["New group"]\n        A\n        B\n    end\n'
    );
    expect(groups(next)).toStrictEqual({ s1: ['A', 'B'] });
  });

  it('wraps nodes of a group in a group inside it', () => {
    const next = run(GROUPED, { ids: ['A'], type: 'groupNodes' });
    expect(groups(next)).toStrictEqual({ s1: ['B'], s2: ['C'], s3: ['A'] });
    expect(parse(next).groups.get('s3')?.parent).toBe('s1');
  });

  it('refuses to wrap nodes that live in different groups', () => {
    expect(() => run(GROUPED, { ids: ['A', 'D'], type: 'groupNodes' })).toThrow();
  });

  it('renames a group and keeps its id', () => {
    expect(run(GROUPED, { id: 's2', title: 'Data [1]', type: 'setGroupTitle' })).toContain(
      'subgraph s2["Data [1]"]'
    );
    const bare = 'flowchart TB\nsubgraph solo\nB\nend\nA --> solo\n';
    expect(run(bare, { id: 'solo', title: 'Only one', type: 'setGroupTitle' })).toBe(
      'flowchart TB\nsubgraph solo["Only one"]\nB\nend\nA --> solo\n'
    );
  });

  it('adds nodes inside a group and next to the node they come from', () => {
    expect(groups(run(GROUPED, { group: 's2', type: 'addNode' }))).toStrictEqual({
      s1: ['A', 'B'],
      s2: ['C', 'n1']
    });
    const next = run(GROUPED, { from: 'A', type: 'addConnectedNode' });
    expect(groups(next)).toStrictEqual({ s1: ['A', 'B', 'n1'], s2: ['C'] });
    // The new link comes before `B --> D`, whose colour has to follow it.
    expect(links(next)).toStrictEqual(['A>B', 'A>n1', 'B>D', 'D>C']);
    expect(next).toContain('linkStyle 2 stroke:#f00');
  });

  it('ungroups without losing nodes or links', () => {
    const next = run(GROUPED, { id: 's1', type: 'ungroup' });
    expect(groups(next)).toStrictEqual({ s2: ['C'] });
    expect(links(next)).toStrictEqual(links(GROUPED));
  });

  it('deletes a group with everything in it', () => {
    const next = run(GROUPED, { id: 's1', type: 'deleteGroup' });
    expect(next).toBe('flowchart TB\n    D["API"]\n');
  });

  it('moves a node into a group', () => {
    const next = run(GROUPED, { group: 's2', ids: ['D'], type: 'moveToGroup' });
    expect(groups(next)).toStrictEqual({ s1: ['A', 'B'], s2: ['C', 'D'] });
    expect(links(next)).toStrictEqual(links(GROUPED));
    expect(parse(next).nodes.get('D')?.label).toBe('API');
  });

  it('moves a node out of a group with its link, label and colour', () => {
    const source =
      'flowchart TB\n    subgraph s1["Front"]\n        A["Web"] --> B["App"]\n    end\n    B --> C\n    linkStyle 0 stroke:#f00\n';
    const next = run(source, { group: null, ids: ['B'], type: 'moveToGroup' });
    expect(groups(next)).toStrictEqual({ s1: ['A'] });
    expect(links(next)).toStrictEqual(['A>B', 'B>C']);
    expect(parse(next).nodes.get('B')?.label).toBe('App');
    expect(parse(next).nodes.get('A')?.label).toBe('Web');
    expect(next).toContain('linkStyle 0 stroke:#f00');
  });

  it('moves a node that is only mentioned by name out of its group', () => {
    const source =
      'flowchart TB\n    A --> B\n    subgraph s1["G"]\n        A\n        B\n    end\n';
    const next = run(source, { group: null, ids: ['A'], type: 'moveToGroup' });
    expect(groups(next)).toStrictEqual({ s1: ['B'] });
    const alone = 'flowchart TB\n    subgraph s1["G"]\n        A\n        B\n    end\n';
    const out = run(alone, { group: null, ids: ['A'], type: 'moveToGroup' });
    expect(groups(out)).toStrictEqual({ s1: ['B'] });
    expect([...parse(out).nodes.keys()].sort()).toStrictEqual(['A', 'B']);
  });

  it('moves a node between sibling groups', () => {
    const source =
      'flowchart TB\n  subgraph a\n    A["One"]\n    B\n  end\n  subgraph b\n    C\n  end\n  A --> C\n';
    const next = run(source, { group: 'b', ids: ['A'], type: 'moveToGroup' });
    expect(groups(next)).toStrictEqual({ a: ['B'], b: ['C', 'A'] });
    expect(parse(next).nodes.get('A')?.label).toBe('One');
  });

  it('only offers a move when the group really changes', () => {
    const model = parse(GROUPED);
    expect(dropInGroup(['A'], 's1', model)).toBeNull();
    expect(dropInGroup(['A', 'D'], 's1', model)).toStrictEqual({
      group: 's1',
      ids: ['D'],
      type: 'moveToGroup'
    });
  });
});

describe('flowchart styling', () => {
  it('styles nodes and groups', () => {
    const next = run(GROUPED, { ids: ['A', 's1'], patch: { fill: '#fff' }, type: 'setNodeStyle' });
    expect(next).toContain('    style A fill:#fff\n    style s1 fill:#fff');
    const both = describeMany(['A', 'B'], parse(next));
    expect(both?.actions.map((action) => action.id)).toStrictEqual([
      'fill',
      'border',
      'text-color',
      'presets',
      'group',
      'delete'
    ]);
  });

  it('copies the style of a duplicated node', () => {
    const source = 'flowchart TB\n    A["x"]\n    style A fill:#fff\n';
    expect(run(source, { id: 'A', type: 'duplicateNode' })).toBe(
      'flowchart TB\n    A["x"]\n    style A fill:#fff\n    n1["x"]\n    style n1 fill:#fff\n'
    );
  });

  it('keeps link colours on their link when others are deleted', () => {
    const source =
      'flowchart TB\n  A --> B --> C\n  C --> D\n  linkStyle 0 stroke:#111\n  linkStyle 1,2 stroke:#222\n';
    expect(run(source, { index: 0, type: 'deleteEdge' })).toBe(
      'flowchart TB\n  A\n  B --> C\n  C --> D\n  linkStyle 0,1 stroke:#222\n'
    );
    expect(run(source, { id: 'B', type: 'deleteNode' })).toContain('linkStyle 0 stroke:#222');
  });

  it('changes arrow and line separately and keeps the label', () => {
    const source = 'flowchart TB\n  A-->|yes|B\n  B -- no --> C\n';
    expect(run(source, { arrow: 'circle', index: 0, type: 'setEdgeLook' })).toContain(
      'A --o|yes|B'
    );
    expect(run(source, { index: 0, line: 'dotted', type: 'setEdgeLook' })).toContain(
      'A -.->|yes|B'
    );
    const thick = run(source, { index: 1, line: 'thick', type: 'setEdgeLook' });
    expect(thick).toContain('B ==>|no| C');
    expect(run(thick, { arrow: 'arrow-both', index: 1, type: 'setEdgeLook' })).toContain(
      'B <==>|no| C'
    );
    expect(run(thick, { arrow: 'none', index: 1, type: 'setEdgeLook' })).toContain('B ===|no| C');
  });

  it('every arrow and line combination reads back as itself', () => {
    const arrows = [
      'arrow',
      'arrow-both',
      'circle',
      'circle-both',
      'cross',
      'cross-both',
      'none'
    ] as const;
    for (const arrow of arrows)
      for (const line of ['solid', 'dotted', 'thick'] as const) {
        const next = run('flowchart TB\nA-->B', { arrow, index: 0, line, type: 'setEdgeLook' });
        const actions = describeElement({ id: '0', kind: 'edge' }, parse(next))?.actions;
        const active = (id: string) =>
          actions?.find((action) => action.id === id)?.menu?.filter((option) => option.active);
        expect(links(next)).toStrictEqual(['A>B']);
        expect(active('arrow')).toHaveLength(1);
        expect(active('arrow')?.[0].op).toMatchObject({ arrow });
        expect(active('style')?.[0].op).toMatchObject({ line });
      }
  });

  it('reverses links in place and inside chains', () => {
    expect(run('flowchart TB\n  A["x"] -->|y| B\n', { index: 0, type: 'reverseEdge' })).toBe(
      'flowchart TB\n  B -->|y| A["x"]\n'
    );
    const chain = 'flowchart TB\n  A --> B --> C\n  linkStyle 0 stroke:#111\n';
    const next = run(chain, { index: 0, type: 'reverseEdge' });
    expect(links(next).sort()).toStrictEqual(['B>A', 'B>C']);
    expect(next).toContain('linkStyle 1 stroke:#111');
  });
});

describe('flowchart direction and shapes', () => {
  it('changes the direction in the header', () => {
    expect(run('graph TD; A --> B', { direction: 'LR', type: 'setDirection' })).toBe(
      'graph LR; A --> B'
    );
    expect(run('flowchart\n  A', { direction: 'BT', type: 'setDirection' })).toBe(
      'flowchart BT\n  A'
    );
    expect(direction(parse('graph TD\nA'))?.value).toBe('TB');
    expect(direction(parse('flowchart RL\nA'))?.value).toBe('RL');
  });

  it('writes every shape so that it reads back as the same shape', () => {
    for (const shape of ALL_SHAPES) {
      const added = run('flowchart TB', { label: 'x', shape: shape.id, type: 'addNode' });
      expect(parse(added).nodes.get('n1')).toMatchObject({ label: 'x', shape: shape.id });
      const changed = run('flowchart TB\nA["x"]:::hot --> B', {
        id: 'A',
        shape: shape.id,
        type: 'setNodeShape'
      });
      expect(parse(changed).nodes.get('A')).toMatchObject({ label: 'x', shape: shape.id });
      expect(links(changed)).toStrictEqual(['A>B']);
      expect(changed).toContain(isBracketShape(shape) ? ':::hot -->' : ':::hot@{ shape:');
    }
  });

  it('has no shape name that means two shapes', () => {
    const names = ALL_SHAPES.flatMap((shape) => shape.at.map((name) => ({ name, shape })));
    for (const { name, shape } of names) expect(shapeByName(name)).toBe(shape);
    expect(new Set(ALL_SHAPES.map((shape) => shape.id)).size).toBe(ALL_SHAPES.length);
  });
});
