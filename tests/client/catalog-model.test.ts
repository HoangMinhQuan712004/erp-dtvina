// The parts of the catalog screens that decide what is sent and shown (docs/design/catalogs.md, "Giao diện"),
// without a page around them.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { activityLines } from '../../client/components/record-page/model.js';
import { resolveDocumentLinks } from '../../client/lib/document-links.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import {
  changesOf,
  createBody,
  draftOf,
  movedProblems,
  onScreenPath,
  parseAmount,
  prefillOf,
  problemsOf,
  untouchedProblems,
} from '../../client/pages/catalogs/form-model.js';
import {
  activeConditions,
  presetOf,
  quickChoice,
  stateOf,
  withQuickChoice,
} from '../../client/pages/catalogs/list-model.js';
import { routeKey } from '../../client/routing/route-navigation.js';

const description: DocumentTypeDescription = {
  key: 'priceList',
  kind: 'catalog',
  title: 'catalogs.types.priceList',
  subsystem: 'sales',
  statuses: [],
  fields: [
    {
      name: 'code',
      type: 'string',
      title: 'documents.columns.code',
      common: true,
      filterable: true,
      searchable: true,
    },
    {
      name: 'name',
      type: 'string',
      title: 'catalogs.fields.name',
      common: false,
      required: true,
      filterable: true,
      searchable: true,
    },
    {
      name: 'itemType',
      type: 'choice',
      title: 'catalogs.fields.itemType',
      common: false,
      default: 'goods',
      filterable: true,
      searchable: false,
    },
  ],
  lines: [
    {
      key: 'items',
      title: 'catalogs.lines.items',
      fields: [
        {
          name: 'item',
          type: 'catalog',
          catalog: 'item',
          title: 'catalogs.fields.item',
          common: false,
          required: true,
          filterable: true,
          searchable: false,
        },
        {
          name: 'price',
          type: 'decimal',
          min: 0,
          title: 'catalogs.fields.price',
          common: false,
          required: true,
          filterable: true,
          searchable: false,
        },
      ],
    },
  ],
};

const record = {
  code: 'BG-001',
  name: 'Retail',
  itemType: 'goods',
  updatedAt: '2026-11-25T00:00:00.000Z',
  lines: { items: [{ id: 7, item: 'i1', price: '3500.000000' }] },
};

const line = (item: string, price: string) => ({
  key: `${item}-${price}`,
  values: { item, price },
});

describe("a catalog form's values", () => {
  it('starts a new record from the prefill, then the declared default', () => {
    expect(draftOf(description).values).toEqual({
      code: '',
      name: '',
      itemType: 'goods',
    });
    expect(
      draftOf(description, undefined, { itemType: 'service' }).values.itemType,
    ).toBe('service');
  });

  it('sends only what differs, never the code, and nothing when nothing does', () => {
    const base = draftOf(description, record);
    expect(base.lines.items[0].values.price).toBe('3500');
    expect(changesOf(description, base, base)).toBeUndefined();
    expect(
      changesOf(description, base, {
        ...base,
        values: { ...base.values, code: 'OTHER', name: '  Wholesale ' },
      }),
    ).toEqual({ values: { name: 'Wholesale' } });
    expect(
      changesOf(description, base, {
        ...base,
        lines: { items: [...base.lines.items, line('', '')] },
      }),
    ).toBeUndefined();
    expect(
      changesOf(description, base, {
        ...base,
        lines: { items: [line('i1', '4000')] },
      }),
    ).toEqual({
      lines: { items: [{ values: { item: 'i1', price: 4000 } }] },
    });
  });

  it('sends a whole number as a number, which the server asks for', () => {
    const counted: DocumentTypeDescription = {
      ...description,
      lines: [],
      fields: [
        ...description.fields,
        {
          name: 'creditDays',
          type: 'integer',
          title: 'catalogs.fields.creditDays',
          common: false,
          filterable: false,
          searchable: false,
        },
      ],
    };
    const base = draftOf(counted, { ...record, creditDays: 30 });
    const typed = (creditDays: string) => ({
      ...base,
      values: { ...base.values, creditDays },
    });
    expect(createBody(counted, typed(' 15 ')).values.creditDays).toBe(15);
    expect(changesOf(counted, base, typed('0'))).toEqual({
      values: { creditDays: 0 },
    });
    expect(changesOf(counted, base, typed(''))).toEqual({
      values: { creditDays: null },
    });
  });

  it('leaves an empty code to the server', () => {
    const draft = draftOf(description, undefined, { name: 'Retail' });
    expect(createBody(description, draft)).toEqual({
      values: { name: 'Retail', itemType: 'goods' },
      lines: { items: [] },
    });
  });

  it('checks required fields and numbers, skipping blank lines but keeping their place on screen', () => {
    const draft = {
      ...draftOf(description),
      lines: { items: [line('', ''), line('i1', '-1')] },
    };
    const problems = problemsOf(description, draft, (field) => field.name);
    expect(Object.keys(problems)).toEqual(['name', 'lines.items.1.price']);
    expect(problems['lines.items.1.price'].key).toBe(
      'catalogs.errors.negative',
    );
    // The server counts the lines sent, so its first is the second on screen.
    expect(onScreenPath('lines.items.0.price', draft)).toBe(
      'lines.items.1.price',
    );
  });

  it("reads an amount typed in the language's own way", () => {
    expect(parseAmount('50.000.000', 'vi-VN')).toBe('50000000');
    expect(parseAmount('1.234,5', 'vi-VN')).toBe('1234.5');
    expect(parseAmount('1,234.5', 'en-US')).toBe('1234.5');
    expect(parseAmount('abc', 'vi-VN')).toBe('abc');
  });

  it('prefills a new record from the one group a list is filtered on', () => {
    const config = {
      ...CATALOG_CONFIGS.uom!,
      keepOnCreateMore: ['itemGroup'],
    };
    const filter = (value: string[]) =>
      JSON.stringify([{ field: 'itemGroup', op: 'in', value }]);
    expect(prefillOf(config, filter(['g1']))).toEqual({ itemGroup: 'g1' });
    expect(prefillOf(config, filter(['g1', 'g2']))).toEqual({});
    expect(prefillOf(config, null)).toEqual({});
  });
});

describe('the list shows records in use', () => {
  const status = (value: string[]) => ({
    field: 'active',
    op: 'in' as const,
    value,
  });

  it('by default, and as chosen otherwise', () => {
    expect(activeConditions([])).toEqual([
      { field: 'active', op: 'eq', value: true },
    ]);
    expect(activeConditions([status(['false'])])).toEqual([
      { field: 'active', op: 'eq', value: false },
    ]);
    expect(activeConditions([status(['true', 'false'])])).toEqual([]);
  });
});

describe('a type shown by two modules', () => {
  const route = (name: string, path: string): AppClientRegisteredRoute => ({
    id: `test:${name}`,
    name,
    path,
    auth: 'required',
    authz: 'skip',
    packageName: 'app',
    source: 'application',
    componentLoader: async () => ({ default: () => null }),
  });
  const routes = [
    route('stockItems', '/stock/items'),
    route('stockItemsRecord', '/stock/items/:id'),
    route('salesItems', '/sales/items'),
    route('salesItemsRecord', '/sales/items/:id'),
  ];
  const entry = [
    {
      type: 'item',
      title: 'catalogs.types.item',
      list: ['stockItems', 'salesItems'],
      record: ['stockItemsRecord', 'salesItemsRecord'],
    },
  ];

  it('links to the first list the viewer may open, and its record under it', () => {
    const all = resolveDocumentLinks(routes, new Set(), routeKey, entry);
    expect(all.recordPath('item', 'a')).toBe('/stock/items/a');
    const sales = resolveDocumentLinks(
      routes,
      new Set([routeKey(routes[0])]),
      routeKey,
      entry,
    );
    expect(sales.listPath('item')).toBe('/sales/items');
    expect(sales.recordPath('item', 'a')).toBe('/sales/items/a');
  });
});

describe('line problems', () => {
  const draftWith = (...rows: ReturnType<typeof line>[]) => ({
    values: { name: 'Retail' },
    lines: { items: rows },
  });

  it('names the earlier line of a repeated item', () => {
    const found = problemsOf(
      {
        ...description,
        lines: [{ ...description.lines[0], unique: ['item'] }],
      },
      draftWith(line('i1', '1'), line('i2', '2'), line('i1', '3')),
      (field) => field.name,
    );
    expect(found['lines.items.2.item']).toEqual({
      key: 'catalogs.errors.duplicateLineAt',
      values: { line: 1 },
    });
  });

  it('follow their line, go with a removed one, and drop when it is retyped', () => {
    const [a, b, c] = [line('i1', '1'), line('i2', ''), line('i3', '')];
    const problems = { 'lines.items.1.price': 'b', 'lines.items.2.price': 'c' };
    expect(
      movedProblems(problems, draftWith(a, b, c), draftWith(b, c)),
    ).toEqual({ 'lines.items.0.price': 'b', 'lines.items.1.price': 'c' });
    expect(
      movedProblems(problems, draftWith(a, b, c), draftWith(a, c)),
    ).toEqual({ 'lines.items.1.price': 'c' });
    expect(
      untouchedProblems(
        problems,
        draftWith(a, b, c),
        draftWith(b, { ...c, values: { item: 'i3', price: '9' } }),
      ),
    ).toEqual({ 'lines.items.0.price': 'b' });
  });
});

describe('the list controls of a catalog', () => {
  it('reads a record in use unless it says otherwise, so a third state is one more branch', () => {
    expect(stateOf({ active: true })).toBe('active');
    expect(stateOf({})).toBe('active');
    expect(stateOf({ active: false })).toBe('inactive');
  });

  it("maps the sort to a preset: none is the server's newest first, another column matches none", () => {
    expect(presetOf([])).toBe('created');
    expect(presetOf([{ id: 'updatedAt', desc: true }])).toBe('updated');
    expect(presetOf([{ id: 'name', desc: false }])).toBe('name');
    expect(presetOf([{ id: 'name', desc: true }])).toBe('');
    expect(presetOf([{ id: 'phone', desc: false }])).toBe('');
  });

  it('keeps a quick filter and the Filter popover on the same condition', () => {
    const none = [
      { field: 'customerType', op: 'in' as const, value: ['company'] },
    ];
    expect(quickChoice(none, 'territory')).toEqual({ kind: 'none' });
    const one = withQuickChoice(none, 'territory', 't1');
    expect(one).toEqual([
      ...none,
      { field: 'territory', op: 'in', value: ['t1'] },
    ]);
    expect(quickChoice(one, 'territory')).toEqual({ kind: 'one', id: 't1' });
    // Choosing another record replaces the condition; clearing removes it and leaves the others alone.
    expect(
      quickChoice(withQuickChoice(one, 'territory', 't2'), 'territory'),
    ).toEqual({ kind: 'one', id: 't2' });
    expect(withQuickChoice(one, 'territory', null)).toEqual(none);
    // A condition the popover made that the box cannot show as one record.
    expect(
      quickChoice(
        [{ field: 'territory', op: 'in', value: ['a', 'b'] }],
        'territory',
      ),
    ).toEqual({ kind: 'other', count: 2 });
    expect(
      quickChoice(
        [{ field: 'territory', op: 'notIn', value: ['a'] }],
        'territory',
      ),
    ).toEqual({ kind: 'other', count: 1 });
  });

  it('gives the customer its two quick filters and no other catalog any', () => {
    expect(CATALOG_CONFIGS.customer?.quickFilters).toEqual([
      'customerGroup',
      'territory',
    ]);
    expect(CATALOG_CONFIGS.item?.quickFilters).toBeUndefined();
  });
});

describe('the Nhật ký line of a change of owner', () => {
  it('names both people from the row, not only the one the record has now', () => {
    const lines = activityLines(
      {
        id: 'a1',
        occurredAt: '2026-11-25T10:00:00.000Z',
        action: 'record.changeOwner',
        actor: { type: 'user', id: 'x', name: 'Admin' },
        changes: { fields: { ownerId: { from: 'p-old', to: 'p-new' } } },
        people: { 'p-old': 'Sale cũ', 'p-new': 'Sale mới' },
      },
      (key, values) => `${key} ${JSON.stringify(values ?? {})}`,
      (field) => field,
      { users: {}, units: {} },
    );
    expect(lines[0]?.text).toContain('Sale cũ');
    expect(lines[0]?.text).toContain('Sale mới');
    expect(lines[0]?.text).not.toContain('p-old');
  });
});
