import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from './service.js';

/** A tax code as it is compared: without the spaces and dashes people write it with. */
const bareTaxId = (value: string): string =>
  value.replace(/[\s\u2010-\u2015-]/gu, '').toLowerCase();

/**
 * The other customers or suppliers carrying this tax code, for the reminder under the box of the short forms. It refuses
 * nothing. Needs view on the type, and answers only the records the caller's scope lets them see; at most five.
 */
export async function partyTaxMatches(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  party: { readonly type: 'customer' | 'supplier'; readonly table: string },
  taxId: string,
  exclude: string | undefined,
): Promise<{ readonly id: string; readonly name: string }[]> {
  await documents.assertCanView(caller, party.type);
  const wanted = bareTaxId(taxId);
  if (!wanted) return [];
  const rows = await connection.query
    .selectFrom(party.table)
    .select(['id', 'code', 'taxId'])
    .where('taxId', 'is not', null)
    .execute<Record<string, unknown>>();
  const codes = rows
    .filter(
      (row) =>
        String(row.id) !== exclude && bareTaxId(String(row.taxId)) === wanted,
    )
    .map((row) => String(row.code))
    .slice(0, 5);
  if (!codes.length) return [];
  // Read through the list, so a person sees only the records their scope lets them see.
  const page = await documents.list(caller, party.type, {
    filter: [{ field: 'code', op: 'in', value: codes }],
    limit: codes.length,
  });
  return page.items.map((item) => ({
    id: String(item.id),
    name: text(item.name) ?? text(item.code) ?? '',
  }));
}
