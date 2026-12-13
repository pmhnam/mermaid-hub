import { describe, expect, it } from 'vitest';
import { apply, parse, type SequenceOp } from './sequence';
import { applyEdits } from './textEdits';

const run = (source: string, op: SequenceOp) => {
  const result = apply(source, parse(source), op);
  return { ...result, text: applyEdits(source, result.edits) };
};

const SAMPLE = `sequenceDiagram
    participant A as Alice
    actor B as Bob
    A->>B: Hello Bob
    B-->>A: Hi Alice
    Note over A,B: A note
    loop Every minute
      A->>+B: ping
    end
`;

describe('sequence adapter', () => {
  it('parses participants and messages', () => {
    const model = parse(SAMPLE);
    expect([...model.participants.values()].map((p) => `${p.id}=${p.label}`)).toStrictEqual([
      'A=Alice',
      'B=Bob'
    ]);
    expect(model.messages.map((m) => `${m.from}${m.arrow}${m.to}:${m.text}`)).toStrictEqual([
      'A->>B:Hello Bob',
      'B-->>A:Hi Alice',
      'A->>B:ping'
    ]);
  });

  it('parses implicit participants and every arrow type', () => {
    const model = parse(
      'sequenceDiagram\n  Alice Smith->>Bob: hi\n  Bob-)Alice Smith: async\n  Bob--xBob: self: with colon\n'
    );
    expect([...model.participants.keys()]).toStrictEqual(['Alice Smith', 'Bob']);
    expect(model.messages.map((m) => m.arrow)).toStrictEqual(['->>', '-)', '--x']);
    expect(model.messages[2].text).toBe('self: with colon');
  });

  it('addParticipant goes after the declarations when everyone is declared', () => {
    const { text, select } = run(SAMPLE, { type: 'addParticipant' });
    expect(
      text.includes('    actor B as Bob\n    participant P1 as Participant\n    A->>B: Hello Bob')
    ).toBe(true);
    expect(select).toStrictEqual({ kind: 'participant', id: 'P1' });
  });

  it('addParticipant is appended when participants are implicit', () => {
    const { text } = run('sequenceDiagram\n  A->>B: hi\n', { type: 'addParticipant', actor: true });
    expect(text).toBe('sequenceDiagram\n  A->>B: hi\n  actor P1 as Actor\n');
  });

  it('setParticipantLabel edits the alias, adds one, or renames an implicit participant', () => {
    expect(
      run(SAMPLE, { type: 'setParticipantLabel', id: 'A', label: 'Alicia' }).text.includes(
        'participant A as Alicia\n'
      )
    ).toBe(true);
    expect(
      run('sequenceDiagram\n  participant A\n  A->>B: x\n', {
        type: 'setParticipantLabel',
        id: 'A',
        label: 'Web app'
      }).text.includes('participant A as Web app\n')
    ).toBe(true);
    const renamed = run('sequenceDiagram\n  A->>B: x\n  Note over A,B: n\n  B-->>A: y\n', {
      type: 'setParticipantLabel',
      id: 'A',
      label: 'Client'
    });
    expect(renamed.text).toBe(
      'sequenceDiagram\n  Client->>B: x\n  Note over Client,B: n\n  B-->>Client: y\n'
    );
    expect(() =>
      run('sequenceDiagram\n  A->>B: x\n', { type: 'setParticipantLabel', id: 'A', label: 'a-b' })
    ).toThrow(/cannot contain/);
  });

  it('message edits', () => {
    expect(
      run(SAMPLE, { type: 'setMessageText', index: 0, text: 'Hey: you' }).text.includes(
        'A->>B: Hey: you\n'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setMessageArrow', index: 2, arrow: '--)' }).text.includes(
        'A--)+B: ping\n'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'reverseMessage', index: 0 }).text.includes('B->>A: Hello Bob\n')
    ).toBe(true);
    const added = run(SAMPLE, { type: 'addMessage', from: 'B', to: 'A' });
    expect(added.text.endsWith('    end\n    B->>A: Message\n')).toBe(true);
    expect(added.select).toStrictEqual({ kind: 'message', id: '3' });
  });

  it('deleteMessage keeps implicit participants on the diagram', () => {
    expect(
      run('sequenceDiagram\n  A->>B: x\n  B->>C: y\n', { type: 'deleteMessage', index: 1 }).text
    ).toBe('sequenceDiagram\n  A->>B: x\n  participant C\n');
    expect(run(SAMPLE, { type: 'deleteMessage', index: 1 }).text.includes('Hi Alice')).toBe(false);
  });

  it('deleteParticipant removes its declaration, messages and notes', () => {
    const { text } = run(SAMPLE, { type: 'deleteParticipant', id: 'B' });
    expect(text).toBe(
      'sequenceDiagram\n    participant A as Alice\n    loop Every minute\n    end\n'
    );
  });
});
