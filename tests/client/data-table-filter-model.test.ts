// Phase 6i (build-plan.md): what the advanced filter writes on the URL and sends to `GET /api/documents/:type/records`.
import { describe, expect, it } from 'vitest';

import {
  periodRange,
  PERIODS,
} from '../../client/components/data-table/date-periods.js';
import {
  isComplete,
  matchesConditions,
  ME,
  parseConditions,
  serializeConditions,
  toServerConditions,
  type DataTableFilterField,
} from '../../client/components/data-table/filter-model.js';

const source = { search: async () => [] };
const fields: DataTableFilterField[] = [
  { name: 'number', label: 'Number', kind: 'string' },
  { name: 'amount', label: 'Amount', kind: 'decimal' },
  { name: 'qty', label: 'Quantity', kind: 'integer' },
  { name: 'dueOn', label: 'Due', kind: 'date' },
  { name: 'createdAt', label: 'Created', kind: 'datetime' },
  { name: 'ownerId', label: 'Owner', kind: 'string', source, me: true },
  {
    name: 'unitId',
    label: 'Unit',
    kind: 'string',
    source,
    hierarchy: true,
  },
  { name: 'active', label: 'In use', kind: 'boolean' },
  { name: 'items.product', label: 'Product', kind: 'string', group: 'Items' },
];
const field = (name: string) => fields.find((item) => item.name === name)!;
/** A local day's instant, as the filter sends it for a date-and-time field. */
const at = (
  ...parts: [number, number, number, number?, number?, number?, number?]
) => new Date(...parts).toISOString();

describe('date ranges', () => {
  it('keeps "last 30 days" relative to the day the link is opened', () => {
    const conditions = parseConditions(
      JSON.stringify([{ field: 'dueOn', op: 'period', value: 'last30days' }]),
      fields,
    );
    // The URL keeps the name only; no day is stored.
    expect(serializeConditions(conditions)).toBe(
      '[{"field":"dueOn","op":"period","value":"last30days"}]',
    );
    const today = toServerConditions(
      conditions,
      fields,
      new Date(2026, 10, 21, 9),
    );
    const tomorrow = toServerConditions(
      conditions,
      fields,
      new Date(2026, 10, 22, 9),
    );
    expect(today).toEqual([
      { field: 'dueOn', op: 'gte', value: '2026-10-23' },
      { field: 'dueOn', op: 'lte', value: '2026-11-21' },
    ]);
    expect(tomorrow).toEqual([
      { field: 'dueOn', op: 'gte', value: '2026-10-24' },
      { field: 'dueOn', op: 'lte', value: '2026-11-22' },
    ]);
  });

  it('turns a range on a date-and-time field into the instants its days start and end in the viewer’s zone', () => {
    expect(
      toServerConditions(
        [{ field: 'createdAt', op: 'period', value: 'today' }],
        fields,
        new Date(2026, 10, 21, 23, 30),
      ),
    ).toEqual([
      { field: 'createdAt', op: 'gte', value: at(2026, 10, 21) },
      {
        field: 'createdAt',
        op: 'lte',
        value: at(2026, 10, 21, 23, 59, 59, 999),
      },
    ]);
    expect(
      toServerConditions(
        [{ field: 'createdAt', op: 'eq', value: '2026-03-01' }],
        fields,
      ),
    ).toEqual([
      { field: 'createdAt', op: 'gte', value: at(2026, 2, 1) },
      { field: 'createdAt', op: 'lte', value: at(2026, 2, 1, 23, 59, 59, 999) },
    ]);
  });

  it('starts weeks on Monday and covers whole months and quarters', () => {
    // Friday 21 November 2026.
    const now = new Date(2026, 10, 21);
    expect(periodRange('thisWeek', now)).toEqual({
      from: '2026-11-16',
      to: '2026-11-22',
    });
    expect(periodRange('lastWeek', now)).toEqual({
      from: '2026-11-09',
      to: '2026-11-15',
    });
    expect(periodRange('lastMonth', now)).toEqual({
      from: '2026-10-01',
      to: '2026-10-31',
    });
    expect(periodRange('thisQuarter', now)).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
    expect(periodRange('lastQuarter', now)).toEqual({
      from: '2026-07-01',
      to: '2026-09-30',
    });
    expect(periodRange('next7days', now)).toEqual({
      from: '2026-11-21',
      to: '2026-11-27',
    });
    // Every named range resolves, on a year's last day too.
    for (const name of PERIODS)
      expect(periodRange(name, new Date(2026, 11, 31)).from).toMatch(
        /^\d{4}-\d{2}-\d{2}$/u,
      );
  });
});

describe('conditions', () => {
  it('sends "between" as two conditions and numbers as numbers', () => {
    expect(
      toServerConditions(
        [
          { field: 'amount', op: 'between', value: ['10,5', '20'] },
          { field: 'qty', op: 'gt', value: '3' },
        ],
        fields,
      ),
    ).toEqual([
      { field: 'amount', op: 'gte', value: '10.5' },
      { field: 'amount', op: 'lte', value: '20' },
      { field: 'qty', op: 'gt', value: 3 },
    ]);
  });

  it('keeps "Me" as a symbol and includes sub-units unless turned off', () => {
    expect(
      toServerConditions(
        [
          { field: 'ownerId', op: 'in', value: [ME, 'u-7'] },
          { field: 'unitId', op: 'in', value: ['sales'] },
          {
            field: 'unitId',
            op: 'notIn',
            value: ['hq'],
            descendants: false,
          },
        ],
        fields,
      ),
    ).toEqual([
      { field: 'ownerId', op: 'in', value: ['@me', 'u-7'] },
      { field: 'unitId', op: 'in', value: ['sales'], descendants: true },
      { field: 'unitId', op: 'notIn', value: ['hq'], descendants: false },
    ]);
  });

  it('marks a condition without its value as unfinished', () => {
    expect(
      isComplete({ field: 'number', op: 'contains' }, field('number')),
    ).toBe(false);
    expect(
      isComplete(
        { field: 'number', op: 'contains', value: '  ' },
        field('number'),
      ),
    ).toBe(false);
    expect(
      isComplete(
        { field: 'amount', op: 'between', value: ['1', ''] },
        field('amount'),
      ),
    ).toBe(false);
    expect(
      isComplete({ field: 'ownerId', op: 'in', value: [] }, field('ownerId')),
    ).toBe(false);
    expect(isComplete({ field: 'number', op: 'empty' }, field('number'))).toBe(
      true,
    );
    // An operator the field does not take.
    expect(
      isComplete(
        { field: 'active', op: 'contains', value: 'x' },
        field('active'),
      ),
    ).toBe(false);
  });

  it('drops what a hand-edited link cannot send', () => {
    expect(parseConditions('not json', fields)).toEqual([]);
    expect(
      parseConditions(
        JSON.stringify([
          { field: 'secret', op: 'eq', value: 'x' },
          { field: 'number', op: 'contains' },
          { field: 'items.product', op: 'contains', value: ' bolt ' },
        ]),
        fields,
      ),
    ).toEqual([{ field: 'items.product', op: 'contains', value: 'bolt' }]);
  });

  it('filters rows in the browser the way a list without a server filter needs, the old presets included', () => {
    const rows = [
      { number: 'SO-1', qty: 0, active: true, ownerId: ['u1', 'u2'] },
      { number: 'so-2', qty: 3, active: false, ownerId: [] },
      { number: 'PO-3', qty: 5, active: true, ownerId: { id: 'x' } },
    ];
    const pick = (conditions: Parameters<typeof matchesConditions>[0]) =>
      rows
        .filter((row) =>
          matchesConditions(
            conditions,
            fields,
            (name) => row[name as keyof typeof row],
          ),
        )
        .map((row) => row.number);
    // "Unassigned" of the roles is a count equal to 0; "failed" of the queues a count above 0.
    expect(pick([{ field: 'qty', op: 'eq', value: '0' }])).toEqual(['SO-1']);
    expect(pick([{ field: 'qty', op: 'gt', value: '0' }])).toEqual([
      'so-2',
      'PO-3',
    ]);
    // A yes/no field, as "With a channel off" or "Edited".
    expect(pick([{ field: 'active', op: 'eq', value: false }])).toEqual([
      'so-2',
    ]);
    // Text without regard to case; a list matches any of its values.
    expect(pick([{ field: 'number', op: 'contains', value: 'so' }])).toEqual([
      'SO-1',
      'so-2',
    ]);
    expect(pick([{ field: 'ownerId', op: 'in', value: ['u2'] }])).toEqual([
      'SO-1',
    ]);
    // Conditions join with AND; an unfinished one is left out.
    expect(
      pick([
        { field: 'active', op: 'eq', value: true },
        { field: 'qty', op: 'gt', value: '1' },
        { field: 'number', op: 'contains' },
      ]),
    ).toEqual(['PO-3']);
  });
});
