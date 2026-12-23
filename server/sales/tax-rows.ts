import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import { readSettings } from '../accounting/settings.js';
import { itemTaxRowsOf, templateTaxes } from '../purchasing/money.js';
import type { Row } from '../purchasing/shared.js';

/**
 * What the short quotation needs to show the money the server will save (chủ dự án 2026-12-22): the rows of the chosen sales
 * tax template and of the lines' item tax templates. The accounts are replaced by opaque marks (`a0`, `a1`), the same mark
 * for the same account, so a line's own tax finds the row it replaces and no account leaves the server. The rows are only
 * for the estimate: the save takes the template's own rows, accounts and all.
 */
export async function salesTaxRows(
  connection: DatabaseConnection,
  template: string | undefined,
  itemTemplates: readonly string[],
): Promise<{
  readonly taxes: readonly Row[];
  readonly itemTaxTemplates: Readonly<Record<string, readonly Row[]>>;
  readonly addFromItems: boolean;
}> {
  const marks = new Map<string, string>();
  const mark = (account: unknown): string => {
    const key = text(account);
    if (!key) return '';
    const found = marks.get(key) ?? `a${marks.size}`;
    marks.set(key, found);
    return found;
  };
  // A template switched off cannot be read into a quotation: the save says so, the estimate shows none.
  const rows = await templateTaxes(connection, template ?? null, 'sales').catch(
    () => [] as Row[],
  );
  const taxes = rows.map((row) => {
    const { accountHead, costCenter: _costCenter, ...rest } = row;
    return { ...rest, accountHead: mark(accountHead) };
  });
  const itemTaxTemplates: Record<string, readonly Row[]> = {};
  for (const id of itemTemplates) {
    const found = await itemTaxRowsOf(connection, id, 'sales');
    if (found.length)
      itemTaxTemplates[id] = found.map((row) => ({
        ...row,
        taxType: mark(row.taxType),
      }));
  }
  // Whether the save adds a row for a line's own tax when the document has none (`withItemTaxRows`).
  const { addTaxesFromItemTaxTemplate: addFromItems } =
    await readSettings(connection);
  return { taxes, itemTaxTemplates, addFromItems: Boolean(addFromItems) };
}
