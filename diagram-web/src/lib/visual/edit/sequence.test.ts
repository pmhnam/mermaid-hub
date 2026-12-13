import { describe, expect, it } from 'vitest';
import { apply, bind, parse, type SequenceOp } from './sequence';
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

  it('bind tags the text of every message, including text that wraps', () => {
    const src = [
      'sequenceDiagram',
      '    A->>B: Upload<br/>report.xlsx',
      '    B-->>A: Done',
      '    A->>A: Parse'
    ].join('\n');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    // Mermaid draws the text lines of a message right before its line.
    svg.innerHTML = [
      '<text class="messageText">Upload</text><text class="messageText">report.xlsx</text>',
      '<line data-et="message" data-from="A" data-to="B"></line>',
      '<text class="messageText">Done</text>',
      '<line data-et="message" data-from="B" data-to="A"></line>',
      '<text class="messageText">Parse</text>',
      '<path data-et="message" data-from="A" data-to="A"></path>'
    ].join('');
    bind(svg, parse(src));

    const tagged = (index: number): Element[] =>
      [...svg.querySelectorAll(`[data-ve-kind="message"][data-ve-id="${index}"]`)].filter(
        (el) => !el.hasAttribute('data-ve-hit')
      );
    const wrapped = tagged(0).find((el) => el.localName === 'g');
    expect(wrapped?.textContent).toBe('Uploadreport.xlsx');
    expect(tagged(1).map((el) => el.localName)).toEqual(['text', 'line']);
    expect(tagged(2).map((el) => el.localName)).toEqual(['text', 'path']);
    for (const text of svg.querySelectorAll('text.messageText'))
      expect(text.closest('[data-ve-kind="message"]')).not.toBeNull();
  });

  it('bind leaves message text alone when the drawing does not match the code', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.innerHTML =
      '<text class="messageText">Hi</text><line data-et="message" data-from="A" data-to="B"></line>';
    bind(svg, parse('sequenceDiagram\n    A->>B: Hi\n    B->>A: Bye'));
    expect(svg.querySelector('[data-ve-kind="message"]')).toBeNull();
  });
});
