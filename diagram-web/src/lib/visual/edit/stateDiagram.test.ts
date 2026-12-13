import { describe, expect, it } from 'vitest';
import { apply, parse, type StateOp } from './stateDiagram';
import { applyEdits } from './textEdits';

const run = (source: string, op: StateOp) => {
  const result = apply(source, parse(source), op);
  return { ...result, text: applyEdits(source, result.edits) };
};

const SAMPLE = `stateDiagram-v2
    [*] --> Idle
    state "Is Running" as Running
    Idle --> Running : start
    Running --> Idle : stop
    Running --> [*]
    Done : Finished state
    Running --> Done
`;

describe('stateDiagram', () => {
  it('parses states, labels and transitions', () => {
    const model = parse(SAMPLE);
    expect([...model.states.values()].map((s) => `${s.id}=${s.label}`)).toStrictEqual([
      'Idle=Idle',
      'Running=Is Running',
      'Done=Finished state'
    ]);
    expect(model.transitions.map((t) => `${t.from}>${t.to}:${t.label}`)).toStrictEqual([
      '[*]>Idle:',
      'Idle>Running:start',
      'Running>Idle:stop',
      'Running>[*]:',
      'Running>Done:'
    ]);
  });

  it('ignores note blocks and composite bodies stay parseable', () => {
    const model = parse(
      'stateDiagram-v2\n  A --> B\n  note right of A\n    Some: text\n  end note\n  state B {\n    [*] --> C\n  }\n'
    );
    expect([...model.states.keys()]).toStrictEqual(['A', 'B', 'C']);
    expect(model.states.get('B')?.composite).toBe(true);
    expect(model.transitions.length).toBe(2);
  });

  it('addState and addConnectedState', () => {
    expect(
      run(SAMPLE, { type: 'addState' }).text.endsWith('    Running --> Done\n    State1\n')
    ).toBe(true);
    const next = run(SAMPLE, { type: 'addConnectedState', from: 'Done' });
    expect(next.text.endsWith('    Done --> State1\n')).toBe(true);
    expect(next.select).toStrictEqual({ kind: 'state', id: 'State1' });
  });

  it('setStateLabel edits alias, description, renames, or adds a description', () => {
    expect(
      run(SAMPLE, { type: 'setStateLabel', id: 'Running', label: 'Busy' }).text.includes(
        'state "Busy" as Running\n'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setStateLabel', id: 'Done', label: 'All done' }).text.includes(
        'Done : All done\n'
      )
    ).toBe(true);
    const renamed = run(SAMPLE, { type: 'setStateLabel', id: 'Idle', label: 'Waiting' });
    expect(renamed.text.includes('[*] --> Waiting\n')).toBe(true);
    expect(
      renamed.text.includes('Waiting --> Running : start\n    Running --> Waiting : stop\n')
    ).toBe(true);
    expect(renamed.select).toStrictEqual({ kind: 'state', id: 'Waiting' });
    expect(
      run(SAMPLE, { type: 'setStateLabel', id: 'Idle', label: 'Not busy' }).text.endsWith(
        '    Idle : Not busy\n'
      )
    ).toBe(true);
  });

  it('transitions', () => {
    expect(
      run(SAMPLE, { type: 'setTransitionLabel', index: 4, label: 'finish' }).text.endsWith(
        'Running --> Done : finish\n'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setTransitionLabel', index: 1, label: '' }).text.includes(
        'Idle --> Running\n'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setTransitionLabel', index: 1, label: 'go' }).text.includes(
        'Idle --> Running : go\n'
      )
    ).toBe(true);
    const added = run(SAMPLE, { type: 'addTransition', from: 'Done', to: 'Idle' });
    expect(added.text.endsWith('    Done --> Idle\n')).toBe(true);
    expect(added.select).toStrictEqual({ kind: 'transition', id: '5' });
    expect(run(SAMPLE, { type: 'markEnd', id: 'Done' }).text.endsWith('    Done --> [*]\n')).toBe(
      true
    );
  });

  it('deleteTransition keeps states that only existed through it', () => {
    expect(run('stateDiagram-v2\n  A --> B\n', { type: 'deleteTransition', index: 0 }).text).toBe(
      'stateDiagram-v2\n  A\n  B\n'
    );
  });

  it('deleteState removes its lines and keeps neighbours', () => {
    const { text } = run(SAMPLE, { type: 'deleteState', id: 'Running' });
    expect(text).toBe('stateDiagram-v2\n    [*] --> Idle\n    Done : Finished state\n');
    expect(run('stateDiagram-v2\n  A --> B\n', { type: 'deleteState', id: 'B' }).text).toBe(
      'stateDiagram-v2\n  A\n'
    );
  });
});
