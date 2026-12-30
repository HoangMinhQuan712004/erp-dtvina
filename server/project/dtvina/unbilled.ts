import type { DatabaseConnection } from '@nocobase/db';

import type { PartyReach } from '../../documents/party-reach.js';

/**
 * Whose orders the box "Đã đặt, chưa xuất kho" of Công nợ phải thu adds up. The core asks only for customers who owe already, so
 * an order of one who owes nothing yet is not counted. With no filter: every customer with something left to invoice whom the
 * person may see. Under a filter: `listed`, the customers on the screen, as the core does.
 */
export async function customersOfUnbilled(
  connection: DatabaseConnection,
  input: { readonly reach?: PartyReach; readonly filters: object },
  listed: readonly string[],
): Promise<readonly string[]> {
  const { reach } = input;
  if (!reach || Object.values(input.filters).some(Boolean)) return listed;
  if (reach.parties !== true) return [...reach.parties];
  const found = new Set<string>();
  for (const table of ['salesOrders', 'deliveryNotes'])
    for (const row of await connection.query
      .selectFrom(table)
      .select(['customer'])
      .where('progressInvoiced', '<', 100)
      .groupBy('customer')
      .execute<{ customer: string | null }>())
      if (row.customer) found.add(row.customer);
  return [...found];
}
