// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '@nocobase/db';

import { invoicePaymentsRelated } from '../../server/accounting/invoice-payments-related.js';

/**
 * The payments an invoice lists under "Liên quan" are the payment entries whose reference rows name it. The query builder is
 * replaced by a recording stub: what is asked of each table is the thing under test (who may SEE the entries is decided by
 * `DocumentService.related`, which drops a payment the caller may not open; `tests/server/record-page.test.ts`).
 */
function stub(
  references: readonly { documentId: string }[],
  live: readonly { id: string }[],
) {
  const asked: { table: string; where: unknown[][] }[] = [];
  const connection = {
    query: {
      selectFrom: (table: string) => {
        const call = { table, where: [] as unknown[][] };
        asked.push(call);
        const builder = {
          select: () => builder,
          where: (...args: unknown[]) => {
            call.where.push(args);
            return builder;
          },
          orderBy: () => builder,
          limit: () => builder,
          execute: async () =>
            table === 'paymentEntryReferences' ? references : live,
        };
        return builder;
      },
    },
  } as unknown as DatabaseConnection;
  return { connection, asked };
}

describe('the payments of an invoice', () => {
  it('lists the live payment entries that name the invoice in a reference row', async () => {
    const { connection, asked } = stub(
      [{ documentId: 'p1' }, { documentId: 'p1' }, { documentId: 'p2' }],
      [{ id: 'p1' }],
    );
    const found = await invoicePaymentsRelated('salesInvoice')(
      connection,
      'inv-1',
    );
    expect(found.descendants).toEqual([{ type: 'paymentEntry', id: 'p1' }]);
    expect(asked[0]?.where).toContainEqual([
      'referenceDoctype',
      '=',
      'salesInvoice',
    ]);
    expect(asked[0]?.where).toContainEqual(['referenceName', '=', 'inv-1']);
    expect(asked[1]?.where).toContainEqual(['status', '!=', 'cancelled']);
  });

  it('is empty, and reads no payment table, when no reference row names the invoice', async () => {
    const { connection, asked } = stub([], []);
    const found = await invoicePaymentsRelated('purchaseInvoice')(
      connection,
      'inv-2',
    );
    expect(found).toEqual({});
    expect(asked).toHaveLength(1);
  });
});
