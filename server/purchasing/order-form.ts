import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import { readCompany } from '../accounting/company.js';
import { readSettings } from '../accounting/settings.js';
import type { CommandDeps } from './commands.js';
import { PURCHASE_ORDER } from './documents.js';
import { itemTaxRowsOf, templateTaxes } from './money.js';
import type { DocumentCaller } from '../documents/service.js';
import { partyTaxMatches } from '../documents/tax-matches.js';
import type { Row } from './shared.js';

/**
 * What the short order form needs to show the money the server will save (chủ dự án 2026-12-22): the rows of the chosen tax
 * template and of the lines' item tax templates, for who may only see the order. The accounts are replaced by opaque marks
 * (`a0`, `a1`), the same mark for the same account, so the arithmetic matches a line's own tax to the order's row and no
 * account leaves the server (a project without the books shows none).
 */
export interface OrderTaxRows {
  readonly taxes: readonly Row[];
  readonly itemTaxTemplates: Readonly<
    Record<
      string,
      readonly {
        readonly taxType: string;
        readonly taxRate: number | null;
        readonly notApplicable: boolean;
      }[]
    >
  >;
  readonly addFromItems: boolean;
}

export async function orderTaxRows(
  connection: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  template: string | undefined,
  itemTemplates: readonly string[],
): Promise<OrderTaxRows> {
  await deps.documents().assertCanView(caller, PURCHASE_ORDER);
  const marks = new Map<string, string>();
  const mark = (account: unknown): string => {
    const key = text(account);
    if (!key) return '';
    let found = marks.get(key);
    if (!found) {
      found = `a${marks.size}`;
      marks.set(key, found);
    }
    return found;
  };
  // A row without an account is on the deductible VAT account, as the save reads it.
  const input = (await readCompany(connection)).importVatDeductibleAccount;
  // A template switched off cannot be read into an order: the save says so, the estimate shows none.
  const rows = await templateTaxes(connection, template ?? null).catch(
    () => [] as Row[],
  );
  const taxes = rows.map((row) => {
    const { accountHead, costCenter: _costCenter, ...rest } = row;
    return { ...rest, accountHead: mark(text(accountHead) ?? input) };
  });
  const itemTaxTemplates: Record<
    string,
    OrderTaxRows['itemTaxTemplates'][string]
  > = {};
  for (const id of itemTemplates) {
    const found = await itemTaxRowsOf(connection, id, 'purchase');
    if (found.length)
      itemTaxTemplates[id] = found.map((row) => ({
        taxRate: row.taxRate ?? null,
        notApplicable: Boolean(row.notApplicable),
        taxType: mark(row.taxType),
      }));
  }
  // Whether the save adds a row for a line's own tax when the document has none (`withItemTaxRows`).
  const { addTaxesFromItemTaxTemplate: addFromItems } =
    await readSettings(connection);
  return { taxes, itemTaxTemplates, addFromItems: Boolean(addFromItems) };
}

/** The other suppliers carrying this tax code, for the reminder under the box. It refuses nothing. */
export async function supplierTaxMatches(
  connection: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  taxId: string,
  exclude: string | undefined,
): Promise<{ readonly id: string; readonly name: string }[]> {
  return partyTaxMatches(
    connection,
    deps.documents(),
    caller,
    { type: 'supplier', table: 'suppliers' },
    taxId,
    exclude,
  );
}
