import type { DatabaseConnection } from '@nocobase/db';
import { describe, expect, it } from 'vitest';

import { keptPart, NOT_READ } from '../../server/home-board/kept-answer.js';
import type { BoardModule } from '../../server/home-board/readers.js';

/** The stamp of the home page: `a` and `f` move with a record's write, the rest with anything else. */
const stamp = (over: Record<string, unknown> = {}): string =>
  JSON.stringify({ a: '1', b: '1', c: 0, e: 0, f: '1', i: '1', k: 1, ...over });

/** A connection whose audit trail holds these types since the last stamp. */
function connectionWith(written: readonly string[]): DatabaseConnection {
  const query = {
    distinct: () => query,
    where: () => query,
    andWhere: async () =>
      written.map((type) => ({ module: type === '' ? null : type })),
  };
  return {
    client: async () => () => query,
  } as unknown as DatabaseConnection;
}

async function computedAfter(
  key: string,
  module: BoardModule,
  written: readonly string[],
  next: string,
): Promise<number> {
  let computed = 0;
  const compute = async () => (computed += 1);
  const connection = connectionWith(written);
  await keptPart(connection, stamp(), key, module, compute);
  await keptPart(connection, next, key, module, compute);
  return computed;
}

describe('one module part of the home page', () => {
  const later = stamp({ a: '2', f: '2', i: '2' });

  it('stays after records the module does not read are written', async () => {
    expect(await computedAfter('u1', 'sales', ['doc.jobCard'], later)).toBe(1);
  });

  it('is worked out again when one of the written records may be read', async () => {
    expect(
      await computedAfter(
        'u2',
        'sales',
        ['doc.jobCard', 'doc.salesOrder'],
        later,
      ),
    ).toBe(2);
    expect(await computedAfter('u3', 'sales', [''], later)).toBe(2);
    expect(await computedAfter('u4', 'sales', [], later)).toBe(2);
  });

  it('is worked out again when rights, the organisation or stock changed', async () => {
    for (const [key, change] of [
      ['u5', { b: '2' }],
      ['u6', { k: 2 }],
      ['u7', { c: 1 }],
    ] as const)
      expect(
        await computedAfter(
          key,
          'sales',
          ['doc.jobCard'],
          stamp({ a: '2', ...change }),
        ),
      ).toBe(2);
  });

  it('is kept apart for each person', async () => {
    const connection = connectionWith([]);
    const of = (person: string) =>
      keptPart(
        connection,
        stamp(),
        `${person}:sales`,
        'sales',
        async () => person,
      );
    expect(await of('an')).toBe('an');
    expect(await of('binh')).toBe('binh');
  });

  it('never skips the types a module keeps as its own work', () => {
    const own: Record<BoardModule, string[]> = {
      sales: ['salesOrder', 'quotation', 'deliveryNote', 'salesInvoice'],
      purchasing: ['purchaseOrder', 'materialRequest', 'purchaseInvoice'],
      stock: ['stockEntry', 'materialRequest', 'deliveryNote'],
      manufacturing: ['workOrder', 'jobCard', 'salesOrder'],
      assets: ['asset', 'assetMovement'],
    };
    for (const [module, types] of Object.entries(own))
      for (const type of types)
        expect(NOT_READ[module as BoardModule]).not.toContain(type);
  });
});
