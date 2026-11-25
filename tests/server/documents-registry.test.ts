// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { compositeOf } from '../../server/documents/access.js';
import {
  DocumentRegistry,
  DocumentTypeError,
  defineDocumentType,
  fromTokens,
  MAX_CHAIN_DEPTH,
  toTokens,
  type DocumentTypeDefinition,
} from '../../server/documents/registry.js';
import { DOCUMENT_TONES, hashedTone } from '../../server/documents/tone.js';
import { TONES, toneOf } from '../../client/components/tone.js';

const base = (key: string, extra: Partial<DocumentTypeDefinition> = {}) =>
  ({
    key,
    collection: `doc${key}`,
    kind: 'document',
    title: `docs.${key}`,
    subsystem: 'test',
    fields: { title: { type: 'string', title: 't' } },
    ...extra,
  }) as DocumentTypeDefinition;

describe('defineDocumentType', () => {
  it('takes line tables and refs, and refuses ones that cannot work (phase 6g)', () => {
    const line = {
      key: 'items',
      collection: 'docAItems',
      title: 'l',
      fields: {
        product: { type: 'string', title: 'p', filterable: true },
      },
    } as const;
    const type = defineDocumentType(
      base('A', {
        fields: {
          title: { type: 'string', title: 't', filterable: true },
          reviewerId: { type: 'string', title: 'r', ref: 'user' },
        },
        lines: [line],
      }),
    );
    expect(type.lines.map((item) => item.key)).toEqual(['items']);
    expect(
      defineDocumentType(
        base('S', {
          fields: {
            name: { type: 'string', title: 'n', searchable: true },
            note: { type: 'text', title: 'o', searchable: true },
            other: { type: 'string', title: 'x' },
          },
        }),
      ).searchFields,
    ).toEqual(['name', 'note']);
    expect(defineDocumentType(base('B')).lines).toEqual([]);
    // A catalog may have lines (docs/design/catalogs.md).
    expect(
      defineDocumentType(base('K', { kind: 'catalog', lines: [line] })).lines,
    ).toHaveLength(1);
    const refused: Partial<DocumentTypeDefinition>[] = [
      // A ref only on a string field.
      { fields: { amount: { type: 'integer', title: 'a', ref: 'user' } } },
      // A catalog has no sources.
      { kind: 'catalog', sources: ['A'] },
      // A line named like a field or a common column.
      { lines: [{ ...line, key: 'title' }] },
      { lines: [{ ...line, key: 'status' }] },
      // A line on the document's own collection, without fields, or twice.
      { lines: [{ ...line, collection: 'docC' }] },
      { lines: [{ ...line, fields: {} }] },
      { lines: [line, { ...line, collection: 'docCOther' }] },
      // Searchable: text without a ref, outside every group, not on a line (phase 6h).
      { fields: { qty: { type: 'integer', title: 'q', searchable: true } } },
      {
        fields: {
          who: { type: 'string', title: 'w', ref: 'user', searchable: true },
        },
      },
      {
        fields: { secret: { type: 'text', title: 's', searchable: true } },
        fieldGroups: [{ key: 'N1', title: 'g', fields: ['secret'] }],
      },
      {
        lines: [
          {
            ...line,
            fields: {
              product: { type: 'string', title: 'p', searchable: true },
            },
          },
        ],
      },
      // A line field with a bad name or ref.
      {
        lines: [
          { ...line, fields: { 'bad-name': { type: 'string', title: 'x' } } },
        ],
      },
      {
        lines: [
          {
            ...line,
            fields: { qty: { type: 'integer', title: 'q', ref: 'unit' } },
          },
        ],
      },
    ];
    for (const extra of refused)
      expect(() => defineDocumentType(base('C', extra))).toThrow(
        DocumentTypeError,
      );
    // Across types: a line table is one type's only.
    const registry = new DocumentRegistry();
    registry.add(type);
    expect(() =>
      registry.add(defineDocumentType(base('D', { lines: [line] }))),
    ).toThrow(DocumentTypeError);
    expect(() =>
      registry.add(defineDocumentType(base('E', { collection: 'docAItems' }))),
    ).toThrow(DocumentTypeError);
  });

  it('derives base fields, groups and every action of the composite', () => {
    const type = defineDocumentType(
      base('A', {
        fields: {
          title: { type: 'string', title: 't' },
          amount: { type: 'decimal', title: 'a' },
        },
        fieldGroups: [{ key: 'N1', title: 'g', fields: ['amount'] }],
        actions: [{ name: 'pause', title: 'p' }],
      }),
    );
    expect(type.baseFields).toEqual(['title']);
    expect(type.groupOf.get('amount')).toBe('N1');
    expect(type.actionNames).toEqual([
      'view',
      'create',
      'update',
      'delete',
      'submit',
      'cancel',
      'duplicate',
      'changeOwner',
      'export',
      'import',
      'pause',
      'group.N1.view',
      'group.N1.edit',
    ]);
    const composite = compositeOf(type);
    expect(composite.name).toBe('doc.A');
    const view = composite.actions.find((action) => action.name === 'view');
    expect(view?.dataScopes?.[0]).toMatchObject({
      key: 'records',
      options: ['erp.all', 'erp.unit', 'erp.personal'],
      defaultValue: 'erp.personal',
    });
    // The group's fields are read only through its own action.
    expect(JSON.stringify(view?.grants)).not.toContain('amount');
    const group = composite.actions.find(
      (action) => action.name === 'group.N1.edit',
    );
    expect(group?.dataScopes?.[0]?.options).toEqual(['erp.all']);
    expect(JSON.stringify(group?.grants)).toContain('"update"');
  });

  it('gives a catalog two scopes and no sources', () => {
    const catalog = defineDocumentType(base('X', { kind: 'catalog' }));
    const view = compositeOf(catalog).actions.find(
      (action) => action.name === 'view',
    );
    expect(view?.dataScopes?.[0]?.options).toEqual(['erp.all', 'erp.personal']);
    expect(catalog.actionNames).not.toContain('submit');
    expect(() =>
      defineDocumentType(base('Y', { kind: 'catalog', sources: ['A'] })),
    ).toThrow(DocumentTypeError);
  });

  it('refuses bad keys, framework columns, unknown and doubled group fields', () => {
    expect(() => defineDocumentType(base('1A'))).toThrow(DocumentTypeError);
    expect(() =>
      defineDocumentType(
        base('A', { fields: { status: { type: 'string', title: 's' } } }),
      ),
    ).toThrow(/framework column/u);
    expect(() =>
      defineDocumentType(
        base('A', {
          fieldGroups: [{ key: 'N1', title: 'g', fields: ['missing'] }],
        }),
      ),
    ).toThrow(/unknown field/u);
    expect(() =>
      defineDocumentType(
        base('A', {
          fieldGroups: [
            { key: 'N1', title: 'g', fields: ['title'] },
            { key: 'N2', title: 'g', fields: ['title'] },
          ],
        }),
      ),
    ).toThrow(/two groups/u);
    expect(() =>
      defineDocumentType(
        base('A', { actions: [{ name: 'view', title: 'v' }] }),
      ),
    ).toThrow(DocumentTypeError);
  });
});

describe('DocumentRegistry', () => {
  it('needs sources registered first, which rules out a cycle', () => {
    const registry = new DocumentRegistry();
    expect(() =>
      registry.add(defineDocumentType(base('B', { sources: ['A'] }))),
    ).toThrow(/register sources first/u);
    registry.add(defineDocumentType(base('A')));
    registry.add(defineDocumentType(base('B', { sources: ['A'] })));
    expect(() => registry.add(defineDocumentType(base('A')))).toThrow(
      /already exists/u,
    );
    expect(() =>
      registry.add(defineDocumentType(base('Z', { collection: 'docA' }))),
    ).toThrow(/already belongs/u);
  });

  it(`stops a chain of types deeper than ${MAX_CHAIN_DEPTH}`, () => {
    const registry = new DocumentRegistry();
    registry.add(defineDocumentType(base('T0')));
    for (let level = 1; level < MAX_CHAIN_DEPTH; level += 1)
      registry.add(
        defineDocumentType(base(`T${level}`, { sources: [`T${level - 1}`] })),
      );
    expect(() =>
      registry.add(
        defineDocumentType(
          base(`T${MAX_CHAIN_DEPTH}`, {
            sources: [`T${MAX_CHAIN_DEPTH - 1}`],
          }),
        ),
      ),
    ).toThrow(/deeper/u);
  });

  it('tells listeners about types already there and later ones', () => {
    const registry = new DocumentRegistry();
    registry.add(defineDocumentType(base('A')));
    const seen: string[] = [];
    registry.subscribe((type) => seen.push(type.key));
    registry.add(defineDocumentType(base('B')));
    expect(seen).toEqual(['A', 'B']);
  });
});

describe('scope lists', () => {
  it('writes sorted, unique `|id|` lists and reads them back', () => {
    expect(toTokens(['u2', 'u1', 'u2'])).toBe('|u1|u2|');
    expect(toTokens([])).toBe('');
    expect(fromTokens('|u1|u2|')).toEqual(['u1', 'u2']);
    expect(fromTokens(null)).toEqual([]);
  });
});

// Visual redo A1 follow-up (visual-language.md, "Gán màu cho từng thứ"): a type's identity tone.
describe('document type tones', () => {
  it("takes the type's own tone, else its subsystem's, else the hash, so two types of a subsystem can differ", () => {
    const registry = new DocumentRegistry();
    const order = defineDocumentType(base('SO', { subsystem: 'sales' }));
    const customer = defineDocumentType(
      base('KH', { subsystem: 'sales', kind: 'catalog', tone: 'violet' }),
    );
    const lone = defineDocumentType(base('IV', { subsystem: 'finance' }));
    registry.add(order);
    registry.add(customer);
    registry.add(lone);
    // The subsystem may declare its tone after its types registered.
    expect(registry.toneOf(order)).toBe(hashedTone('SO'));
    const undo = registry.declareSubsystemTone('sales', 'orange');
    expect(
      [order, customer, lone].map((type) => registry.toneOf(type)),
    ).toEqual(['orange', 'violet', hashedTone('IV')]);
    expect(() => registry.declareSubsystemTone('sales', 'blue')).toThrow(
      /already has the tone orange/u,
    );
    undo();
    expect(registry.toneOf(order)).toBe(hashedTone('SO'));
  });

  it('refuses a tone outside the palette', () => {
    expect(() =>
      defineDocumentType(
        base('A', { tone: 'red' as unknown as DocumentTypeDefinition['tone'] }),
      ),
    ).toThrow(/is not an identity tone/u);
    expect(() =>
      new DocumentRegistry().declareSubsystemTone(
        'sales',
        'gold' as unknown as (typeof DOCUMENT_TONES)[number],
      ),
    ).toThrow(DocumentTypeError);
  });

  it("keeps the palette and the hash equal to the client's, so both sides draw a type alike", () => {
    expect(DOCUMENT_TONES).toEqual(TONES);
    for (const key of ['salesOrder', 'customer', 'invoice', 'A', 'X', 'Đơn'])
      expect(hashedTone(key)).toBe(toneOf(key));
  });
});
