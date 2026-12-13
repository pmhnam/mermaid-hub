import { describe, expect, it } from 'vitest';
import { apply, memberId, parse, type ClassOp } from './classDiagram';
import { applyEdits } from './textEdits';

const run = (source: string, op: ClassOp) => {
  const result = apply(source, parse(source), op);
  return { ...result, text: applyEdits(source, result.edits) };
};

const SAMPLE = `classDiagram
    class Animal {
      +String name
      +eat() void
    }
    class Dog
    Dog : +bark()
    Animal <|-- Dog : extends
    Animal "1" --> "*" Food : eats
`;

describe('classDiagram', () => {
  it('parses classes, members and relations', () => {
    const model = parse(SAMPLE);
    expect([...model.classes.keys()]).toStrictEqual(['Animal', 'Dog', 'Food']);
    expect(
      model.classes.get('Animal')?.members.map((m) => `${m.text}|${m.isMethod}`)
    ).toStrictEqual(['+String name|false', '+eat() void|true']);
    expect(model.classes.get('Dog')?.members.map((m) => m.text)).toStrictEqual(['+bark()']);
    expect(model.relations.map((r) => `${r.a} ${r.rel} ${r.b} : ${r.label}`)).toStrictEqual([
      'Animal <|-- Dog : extends',
      'Animal --> Food : eats'
    ]);
  });

  it('addClass and renameClass', () => {
    const added = run(SAMPLE, { type: 'addClass' });
    expect(added.text.endsWith('    class Class1\n')).toBe(true);
    const renamed = run(SAMPLE, { type: 'renameClass', name: 'Dog', newName: 'Puppy' });
    expect(
      renamed.text.includes(
        '    class Puppy\n    Puppy : +bark()\n    Animal <|-- Puppy : extends\n'
      )
    ).toBe(true);
    expect(renamed.select).toStrictEqual({ kind: 'class', id: 'Puppy' });
    expect(() => run(SAMPLE, { type: 'renameClass', name: 'Dog', newName: 'Animal' })).toThrow(
      /already exists/
    );
    expect(() => run(SAMPLE, { type: 'renameClass', name: 'Dog', newName: 'big dog' })).toThrow(
      /letters/
    );
  });

  it('renameClass edits the label when the class has one', () => {
    const { text } = run('classDiagram\n  class B["Label B"]\n', {
      type: 'renameClass',
      name: 'B',
      newName: 'Better'
    });
    expect(text).toBe('classDiagram\n  class B["Better"]\n');
  });

  it('addMember inside a block, after a plain class and for an implicit class', () => {
    const inBlock = run(SAMPLE, { type: 'addMember', name: 'Animal', text: '+age' });
    expect(inBlock.text.includes('      +eat() void\n      +age\n    }\n')).toBe(true);
    expect(inBlock.select).toStrictEqual({ kind: 'member', id: memberId('Animal', 2) });
    const plain = run(SAMPLE, { type: 'addMember', name: 'Dog', text: '+fetch()' });
    expect(plain.text.includes('    Dog : +bark()\n    Dog : +fetch()\n')).toBe(true);
    const implicit = run(SAMPLE, { type: 'addMember', name: 'Food' });
    expect(implicit.text.endsWith('    Food : +attribute\n')).toBe(true);
    expect(implicit.select).toStrictEqual({ kind: 'member', id: memberId('Food', 0) });
  });

  it('setMember and deleteMember', () => {
    expect(
      run(SAMPLE, { type: 'setMember', id: memberId('Animal', 0), text: '-int age' }).text.includes(
        '      -int age\n      +eat() void\n'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setMember', id: memberId('Dog', 0), text: '+run()' }).text.includes(
        '    Dog : +run()\n'
      )
    ).toBe(true);
    const deleted = run(SAMPLE, { type: 'setMember', id: memberId('Animal', 1), text: '' });
    expect(deleted.text.includes('      +String name\n    }\n')).toBe(true);
    expect(
      run('classDiagram\n  Cat : +meow()\n', { type: 'deleteMember', id: memberId('Cat', 0) }).text
    ).toBe('classDiagram\n  class Cat\n');
  });

  it('relations', () => {
    expect(
      run(SAMPLE, { type: 'setRelationType', index: 1, rel: '*--' }).text.includes(
        'Animal "1" *-- "*" Food : eats'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setRelationLabel', index: 0, label: 'is a' }).text.includes(
        'Animal <|-- Dog : is a\n'
      )
    ).toBe(true);
    expect(
      run(SAMPLE, { type: 'setRelationLabel', index: 0, label: '' }).text.includes(
        'Animal <|-- Dog\n'
      )
    ).toBe(true);
    expect(
      run('classDiagram\n  A --> B\n', {
        type: 'setRelationLabel',
        index: 0,
        label: 'uses'
      }).text.includes('A --> B : uses\n')
    ).toBe(true);
    const added = run(SAMPLE, { type: 'addRelation', a: 'Dog', b: 'Food' });
    expect(added.text.endsWith('    Dog --> Food\n')).toBe(true);
    expect(added.select).toStrictEqual({ kind: 'relation', id: '2' });
  });

  it('deleteRelation keeps classes that were only declared by it', () => {
    const { text } = run(SAMPLE, { type: 'deleteRelation', index: 1 });
    expect(text.endsWith('    Animal <|-- Dog : extends\n    class Food\n')).toBe(true);
  });

  it('deleteClass removes the block, members and relations', () => {
    const { text } = run(SAMPLE, { type: 'deleteClass', name: 'Animal' });
    expect(text).toBe('classDiagram\n    class Dog\n    Dog : +bark()\n    class Food\n');
    const dog = run(SAMPLE, { type: 'deleteClass', name: 'Dog' });
    expect(dog.text.includes('Dog')).toBe(false);
    expect(dog.text.includes('Animal "1" --> "*" Food : eats')).toBe(true);
  });
});
