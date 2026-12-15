import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

/**
 * The catalog rows a chart of accounts ties to accounts: `<key>.masters.json` beside `<key>.defaults.json` and
 * `<key>.taxes.json` (docs/design/du-lieu-mac-dinh.md 4b). The chart loader reads it with the chart and, once the accounts are
 * written, hands each key to its handler in `MASTER_HANDLERS`. A handler points rows at accounts by account NUMBER and leaves a
 * row empty when the chart has no such ledger account (never an error). An uploaded chart has no such file and no handler runs.
 *
 * To add a kind of catalog: add its key to the two JSON files and one entry to `MASTER_HANDLERS`. The contract is in
 * `.agents/rules/accounting.md` ("Danh mục theo chế độ kế toán").
 */

/** The file's content: handler key → the value that handler reads. */
export type ChartMasters = Readonly<Record<string, unknown>>;

export interface MasterContext {
  readonly userId: string;
  /** Ledger (non-group) accounts of the chart just loaded: account number → account id. */
  readonly accounts: ReadonlyMap<string, string>;
}

/** Returns the names of the rows it pointed at an account. Runs inside the loader's transaction. */
export type MasterHandler = (
  tx: DatabaseConnection,
  value: unknown,
  context: MasterContext,
) => Promise<readonly string[]>;

export function parseChartMasters(raw: unknown): ChartMasters {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new Error('A masters file is an object of handler keys.');
  return raw as ChartMasters;
}

/**
 * `modesOfPayment`: `{ "<mode name>": "<account number>" }`. The mode is looked up by name; one with no account row gets one
 * (a chart load removes every such row first, so a mode named here always starts empty). A missing mode or account is skipped.
 */
const modesOfPayment: MasterHandler = async (tx, value, context) => {
  const done: string[] = [];
  for (const [name, number] of Object.entries(
    (value ?? {}) as Record<string, string>,
  )) {
    const account = context.accounts.get(String(number));
    if (!account) continue;
    const mode = (await tx.query
      .selectFrom('modeOfPayments')
      .select('id')
      .where('name', '=', name)
      .executeTakeFirst());
    if (!mode) continue;
    const has = await tx.query
      .selectFrom('modeOfPaymentAccounts')
      .select('id')
      .where('documentId', '=', mode.id)
      .executeTakeFirst();
    if (has) continue;
    await tx.query
      .insertInto('modeOfPaymentAccounts')
      .values({
        id: randomUUID(),
        documentId: mode.id,
        sort: 0,
        defaultAccount: account,
      })
      .execute();
    done.push(name);
  }
  return done;
};

/**
 * `inventoryAccountsByItemGroup` (K1a, D2): `{ "<item group name>": "<account number>" }`. The group is looked up by name and its
 * default row gets the stock account (152 nguyên liệu, 153 công cụ dụng cụ, 155 sản phẩm, 156 hàng hoá of the circulars) the company
 * uses for it when `enableItemWiseInventoryAccount` is on. A group or an account that is missing is skipped.
 */
const inventoryAccountsByItemGroup: MasterHandler = async (tx, value, context) => {
  const done: string[] = [];
  for (const [name, number] of Object.entries(
    (value ?? {}) as Record<string, string>,
  )) {
    const account = context.accounts.get(String(number));
    if (!account) continue;
    const group = await tx.query
      .selectFrom('itemGroups')
      .select('id')
      .where('name', '=', name)
      .executeTakeFirst<{ id: string }>();
    if (!group) continue;
    const has = await tx.query
      .selectFrom('itemGroupDefaultRows')
      .select('id')
      .where('documentId', '=', group.id)
      .executeTakeFirst();
    if (has)
      await tx.query
        .updateTable('itemGroupDefaultRows')
        .set({ defaultInventoryAccount: account })
        .where('documentId', '=', group.id)
        .execute();
    else
      await tx.query
        .insertInto('itemGroupDefaultRows')
        .values({
          id: randomUUID(),
          documentId: group.id,
          sort: 0,
          defaultInventoryAccount: account,
        })
        .execute();
    done.push(name);
  }
  return done;
};

export const MASTER_HANDLERS: Readonly<Record<string, MasterHandler>> = {
  modesOfPayment,
  inventoryAccountsByItemGroup,
};

export async function applyChartMasters(
  tx: DatabaseConnection,
  masters: ChartMasters,
  context: MasterContext,
): Promise<{
  applied: Record<string, readonly string[]>;
  unknown: string[];
}> {
  const applied: Record<string, readonly string[]> = {};
  const unknown: string[] = [];
  for (const [key, value] of Object.entries(masters)) {
    const handler = MASTER_HANDLERS[key];
    if (!handler) unknown.push(key);
    else applied[key] = await handler(tx, value, context);
  }
  return { applied, unknown };
}
