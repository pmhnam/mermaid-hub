import { describe, expect, it } from 'vitest';
import classAdapter from './classDiagram';
import erAdapter from './erDiagram';
import stateAdapter from './stateDiagram';
import { applyEdits } from './textEdits';
import type { DiagramAdapter, EditOp } from './types';

const run = <M, O extends EditOp>(adapter: DiagramAdapter<M, O>, source: string, op: O) => {
  const result = adapter.apply(source, adapter.parse(source), op);
  return { ...result, text: applyEdits(source, result.edits) };
};

describe('styling outside flowcharts', () => {
  it('styles, renames and deletes a state together with its style', () => {
    const source = 'stateDiagram-v2\n    Idle --> Busy\n';
    const styled = run(stateAdapter, source, {
      ids: ['Idle'],
      patch: { fill: '#fff' },
      type: 'setStateStyle'
    }).text;
    expect(styled).toBe('stateDiagram-v2\n    Idle --> Busy\n    style Idle fill:#fff\n');
    const renamed = run(stateAdapter, styled, {
      id: 'Idle',
      label: 'Ready',
      type: 'setStateLabel'
    });
    expect(renamed.text).toBe('stateDiagram-v2\n    Ready --> Busy\n    style Ready fill:#fff\n');
    expect(renamed.rename).toStrictEqual({ from: 'Idle', to: 'Ready' });
    expect(run(stateAdapter, styled, { id: 'Idle', type: 'deleteState' }).text).toBe(
      'stateDiagram-v2\n    Busy\n'
    );
  });

  it('keeps a class that only a style statement still mentions', () => {
    const source = 'classDiagram\n    A --> B\n    style A fill:#fff\n';
    const next = run(classAdapter, source, { index: 0, type: 'deleteRelation' }).text;
    expect(next).toBe('classDiagram\n    class A\n    class B\n    style A fill:#fff\n');
    expect(run(classAdapter, source, { name: 'A', type: 'deleteClass' }).text).toBe(
      'classDiagram\n    class B\n'
    );
  });

  it('styles several classes and tables at once', () => {
    expect(
      run(classAdapter, 'classDiagram\n    A --> B\n', {
        names: ['A', 'B'],
        patch: { stroke: '#f00' },
        type: 'setClassStyle'
      }).text
    ).toBe('classDiagram\n    A --> B\n    style A stroke:#f00\n    style B stroke:#f00\n');
    expect(
      run(erAdapter, 'erDiagram\n    A ||--o{ B : has\n', {
        names: ['A'],
        patch: { fill: '#eee' },
        type: 'setEntityStyle'
      }).text
    ).toBe('erDiagram\n    A ||--o{ B : has\n    style A fill:#eee\n');
  });

  it('leaves out styling for names a style statement cannot target', () => {
    const model = erAdapter.parse('erDiagram\n    "Order line" {\n        int id\n    }\n');
    const actions = erAdapter.describe({ id: 'Order line', kind: 'entity' }, model)?.actions;
    expect(actions?.map((action) => action.id)).toStrictEqual([
      'attribute',
      'connect',
      'duplicate',
      'delete'
    ]);
  });

  it('changes the direction of every graph diagram', () => {
    expect(
      run(stateAdapter, 'stateDiagram-v2\n    A --> B\n', {
        direction: 'LR',
        type: 'setDirection'
      })
    ).toMatchObject({
      resetLayout: true,
      text: 'stateDiagram-v2\n    direction LR\n    A --> B\n'
    });
    expect(
      run(classAdapter, 'classDiagram\n    direction LR\n    class A\n', {
        direction: 'TB',
        type: 'setDirection'
      }).text
    ).toBe('classDiagram\n    direction TB\n    class A\n');
    expect(erAdapter.direction?.(erAdapter.parse('erDiagram\n direction RL\n A'))?.value).toBe(
      'RL'
    );
  });
});
