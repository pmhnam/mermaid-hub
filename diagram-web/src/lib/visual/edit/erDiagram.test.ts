import { describe, expect, it } from 'vitest';
import { apply, describe as describeElement, parse, type ErOp } from './erDiagram';
import { applyEdits, EditError } from './textEdits';

const SOURCE = `erDiagram
    %% customers and what they buy
    CUSTOMER {
        int id PK
        string name "Full name"
    }
    "sales.order" {
        int id PK
        int customer_id FK
    }
    CUSTOMER ||--o{ "sales.order" : places
    "sales.order" ||--|{ LINE_ITEM : contains
    style CUSTOMER,LINE_ITEM fill:#dbeafe
`;

const run = (source: string, op: ErOp) => {
  const result = apply(source, parse(source), op);
  return { ...result, code: applyEdits(source, result.edits) };
};

describe('erDiagram adapter: parse', () => {
  it('reads tables, columns and relationships', () => {
    const model = parse(SOURCE);
    expect([...model.entities.keys()]).toEqual(['CUSTOMER', 'sales.order', 'LINE_ITEM']);
    expect(model.entities.get('CUSTOMER')?.attributes.map((a) => a.name.text)).toEqual([
      'id',
      'name'
    ]);
    expect(model.entities.get('CUSTOMER')?.attributes[1].comment?.value).toBe('Full name');
    expect(model.entities.get('sales.order')?.attributes[1].keys?.values).toEqual(['FK']);
    expect(model.relations.map((r) => [r.from, r.to, r.label?.value])).toEqual([
      ['CUSTOMER', 'sales.order', 'places'],
      ['sales.order', 'LINE_ITEM', 'contains']
    ]);
  });

  it('skips front matter and reads display names', () => {
    const model = parse('---\ntitle: Shop\n---\nerDiagram\n    p["Product"] {\n    }\n');
    expect(model.entities.get('p')?.alias?.value).toBe('Product');
  });
});

describe('erDiagram adapter: tables', () => {
  it('adds a table and asks to name it', () => {
    const result = run(SOURCE, { type: 'addEntity' });
    expect(result.code).toContain(
      '    style CUSTOMER,LINE_ITEM fill:#dbeafe\n    NEW_TABLE {\n        int id PK\n    }\n'
    );
    expect(result.select).toEqual({ id: 'NEW_TABLE', kind: 'entity' });
    expect(result.editText).toBe(true);
    expect(run(result.code, { type: 'addEntity' }).select?.id).toBe('NEW_TABLE_2');
  });

  it('renames a table everywhere and keeps the comment', () => {
    const result = run(SOURCE, { name: 'CUSTOMER', newName: 'CLIENT', type: 'renameEntity' });
    expect(result.code).toBe(SOURCE.replaceAll('CUSTOMER', 'CLIENT'));
    expect(result.rename).toEqual({ from: 'CUSTOMER', to: 'CLIENT' });
  });

  it('quotes a new name only when needed, and keeps existing quotes', () => {
    const unstyled = SOURCE.replace(/ +style .*\n/, '');
    expect(
      run(unstyled, { name: 'LINE_ITEM', newName: 'line item', type: 'renameEntity' }).code
    ).toContain('"sales.order" ||--|{ "line item" : contains');
    expect(
      run(SOURCE, { name: 'sales.order', newName: 'orders', type: 'renameEntity' }).code
    ).toContain('CUSTOMER ||--o{ "orders" : places');
  });

  it('rejects duplicate names and names a style cannot reference', () => {
    expect(() =>
      run(SOURCE, { name: 'CUSTOMER', newName: 'LINE_ITEM', type: 'renameEntity' })
    ).toThrow(EditError);
    expect(() =>
      run(SOURCE, { name: 'CUSTOMER', newName: 'my client', type: 'renameEntity' })
    ).toThrow(/style/);
  });

  it('edits the display name instead of the id when there is one', () => {
    const source = 'erDiagram\n    p["Product"] {\n        int id\n    }\n';
    const text = describeElement({ id: 'p', kind: 'entity' }, parse(source))?.text;
    expect(text?.value).toBe('Product');
    expect(run(source, text?.op('Item') as ErOp).code).toContain('p["Item"] {');
  });

  it('deletes a table with its relationships and style', () => {
    const result = run(SOURCE, { name: 'CUSTOMER', type: 'deleteEntity' });
    expect(result.code).toBe(`erDiagram
    %% customers and what they buy
    "sales.order" {
        int id PK
        int customer_id FK
    }
    "sales.order" ||--|{ LINE_ITEM : contains
    style LINE_ITEM fill:#dbeafe
`);
    expect(result.select).toBeNull();
  });

  it('keeps a table that was only declared by a deleted relationship', () => {
    const result = run(SOURCE, { name: 'sales.order', type: 'deleteEntity' });
    expect(result.code).toContain('    }\n    LINE_ITEM\n    style CUSTOMER,LINE_ITEM');
    expect(parse(result.code).entities.has('LINE_ITEM')).toBe(true);
  });

  it('duplicates a table with its columns', () => {
    const result = run(SOURCE, { name: 'CUSTOMER', type: 'duplicateEntity' });
    expect(result.code).toContain(
      '    CUSTOMER_copy {\n        int id PK\n        string name "Full name"\n    }'
    );
  });
});

describe('erDiagram adapter: columns', () => {
  it('adds a column at the end of the block', () => {
    const result = run(SOURCE, { entity: 'CUSTOMER', type: 'addAttribute' });
    expect(result.code).toContain(
      '        string name "Full name"\n        string new_column\n    }'
    );
    expect(result.select).toEqual({ id: '2:CUSTOMER', kind: 'attribute' });
  });

  it('opens a block for a table that has none', () => {
    const result = run(SOURCE, { entity: 'LINE_ITEM', type: 'addAttribute' });
    expect(result.code).toContain('    LINE_ITEM {\n        string new_column\n    }\n');
    const bare = run('erDiagram\n  A\n', { entity: 'A', type: 'addAttribute' });
    expect(bare.code).toBe('erDiagram\n  A {\n      string new_column\n  }\n');
  });

  it('edits name, type and comment in place', () => {
    const set = (part: 'comment' | 'name' | 'type', value: string, index = 1) =>
      run(SOURCE, { entity: 'CUSTOMER', index, part, type: 'setAttribute', value }).code;
    expect(set('name', 'full_name')).toContain('string full_name "Full name"');
    expect(set('type', 'varchar(80)')).toContain('varchar(80) name "Full name"');
    expect(set('comment', 'Shown on invoices')).toContain('string name "Shown on invoices"');
    expect(set('comment', '')).toContain('        string name\n');
    expect(set('comment', 'Surrogate key', 0)).toContain('int id PK "Surrogate key"');
  });

  it('rejects names with spaces and duplicate names', () => {
    const set = (value: string) =>
      run(SOURCE, { entity: 'CUSTOMER', index: 1, part: 'name', type: 'setAttribute', value });
    expect(() => set('full name')).toThrow(EditError);
    expect(() => set('id')).toThrow(/already has a column/);
  });

  it('toggles keys', () => {
    const toggle = (index: number, key: 'FK' | 'PK' | 'UK') =>
      run(SOURCE, { entity: 'CUSTOMER', index, key, type: 'toggleKey' }).code;
    expect(toggle(0, 'PK')).toContain('        int id\n');
    expect(toggle(0, 'UK')).toContain('int id PK, UK\n');
    expect(toggle(1, 'UK')).toContain('string name UK "Full name"');
  });

  it('deletes a column and selects its table', () => {
    const result = run(SOURCE, { entity: 'CUSTOMER', index: 0, type: 'deleteAttribute' });
    expect(result.code).toContain('CUSTOMER {\n        string name "Full name"\n    }');
    expect(result.select).toEqual({ id: 'CUSTOMER', kind: 'entity' });
  });
});

describe('erDiagram adapter: relationships', () => {
  it('adds a relationship and asks for its label', () => {
    const result = run(SOURCE, { from: 'LINE_ITEM', to: 'sales.order', type: 'addRelation' });
    expect(result.code).toContain('    LINE_ITEM ||--o{ "sales.order" : has\n');
    expect(result.select).toEqual({ id: '2', kind: 'relation' });
  });

  it('edits the label, quoting it when needed', () => {
    const label = (value: string) =>
      run(SOURCE, { index: 0, label: value, type: 'setRelationLabel' }).code;
    expect(label('buys')).toContain('CUSTOMER ||--o{ "sales.order" : buys');
    expect(label('customer_id -> id')).toContain(': "customer_id -> id"');
    expect(() => label('')).toThrow(EditError);
  });

  it('changes cardinality and line style', () => {
    const type = (from: 'many' | 'one', to: 'many' | 'one', index = 0) =>
      run(SOURCE, { from, index, to, type: 'setRelationType' }).code;
    expect(type('many', 'many')).toContain('CUSTOMER }o--o{ "sales.order"');
    expect(type('one', 'one')).toContain('CUSTOMER ||--|| "sales.order"');
    // The side that stays "many" keeps its "one or more" marker.
    expect(type('many', 'many', 1)).toContain('"sales.order" }o--|{ LINE_ITEM');
    expect(run(SOURCE, { index: 0, line: '..', type: 'setRelationLine' }).code).toContain(
      'CUSTOMER ||..o{ "sales.order"'
    );
  });

  it('deletes a relationship without losing the table it declared', () => {
    const result = run(SOURCE, { index: 1, type: 'deleteRelation' });
    expect(result.code).toContain('    CUSTOMER ||--o{ "sales.order" : places\n    LINE_ITEM\n');
    expect(run(SOURCE, { index: 0, type: 'deleteRelation' }).code).not.toContain('places');
  });
});

describe('erDiagram adapter: describe', () => {
  it('describes the part of a column that was clicked', () => {
    const model = parse(SOURCE);
    const ref = { id: '1:CUSTOMER', kind: 'attribute' };
    expect(describeElement(ref, model)?.text?.value).toBe('name');
    expect(describeElement(ref, model, 'type')?.text?.value).toBe('string');
    expect(describeElement(ref, model, 'comment')?.text?.value).toBe('Full name');
    expect(describeElement(ref, model)?.anchor).toEqual({ id: 'CUSTOMER', kind: 'entity' });
  });

  it('returns null for elements that are gone', () => {
    const model = parse(SOURCE);
    expect(describeElement({ id: 'NOPE', kind: 'entity' }, model)).toBeNull();
    expect(describeElement({ id: '9', kind: 'relation' }, model)).toBeNull();
  });
});
