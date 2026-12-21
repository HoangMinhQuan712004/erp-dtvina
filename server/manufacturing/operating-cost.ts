/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   Raw knex rows are untyped; each value is narrowed where it is read (`String`, `numberOf`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readStockContext } from '../stock/context.js';
import { accountIdOfNumber } from '../stock/voucher-common.js';
import {
  numberOf,
  roundTo,
  text,
  type Order,
  type Row,
} from './material-common.js';
import { materialError } from './material-errors.js';
import { readManufacturingSettings } from './settings.js';

/**
 * The accounts the operating cost of a finished-goods entry is booked against (docs/design/san-xuat.md 3 and 5).
 *
 * ERPNext adds the operating cost of the work order to the entry as an additional cost whose expense account is the company's
 * `default_operating_cost_account` (`bom/services/operations_cost.py:16-17`, `add_additional_cost`): the value of the finished good takes it
 * and the account it is credited to carries it, so the stock value and the books move together. The circulars choose the account:
 *   TT99:  labour is Chi phí nhân công trực tiếp (622) and the rest is Chi phí sản xuất chung (627); the account of a cost sits in the
 *          detail account of that group (`storage/legal-sources/tt99/congbao/59646-1-20251573-157499.txt:1405-1444` TK 622, `:1607-1661` TK 627;
 *          TK 154 mục 6.b, 6.c, 6.d at `59637-1-20251567-156899.txt:630`, `:636`, `:642`).
 *   TT133: no 622 and 627; labour and overhead are collected on 154 (`tt133full.txt:7757` the chart, Điều 26 :1151-1186).
 * A workstation names its own account (`operatingComponentAccountId`) and then all its cost goes there; with no account of its own its
 * labour component goes to the labour account and the rest to the setting `defaultOperatingCostAccountId`; a setting left empty is filled
 * from the chart by the regime (627's last detail account for TT99, 154 for TT133).
 */

export interface OperatingPart {
  readonly account: string;
  readonly amount: number;
}

/** The detail account of a group (627 is a group the chart splits into 6271..6278); the last of them is the one "khác" (6278). */
async function leafOf(
  knex: Knex,
  prefix: string,
): Promise<string | null> {
  const exact = await knex('accounts')
    .where({ account_number: prefix, is_group: false })
    .first('id');
  if (exact) return String(exact.id);
  const rows = (await knex('accounts')
    .where('account_number', 'like', `${prefix}%`)
    .where({ is_group: false })
    .orderBy('account_number', 'desc')
    .first('id'));
  return rows ? String(rows.id) : null;
}

/** The account every cost with no account of its own goes to; `null` when neither the setting nor the chart gives one. */
export async function defaultOperatingAccount(
  tx: DatabaseConnection,
): Promise<string | null> {
  const knex = await tx.client<Knex>();
  const chosen = (await readManufacturingSettings(tx))
    .defaultOperatingCostAccountId;
  if (chosen) {
    const found = await knex('accounts')
      .where({ id: chosen, is_group: false })
      .first('id');
    if (found) return chosen;
  }
  const { company } = await readStockContext(tx);
  return company.framework === 'tt99'
    ? leafOf(knex, '627')
    : accountIdOfNumber(tx, '154');
}

/** The account of the labour part of a workstation's cost: 622 for TT99, 154 (the one account) for TT133. */
async function labourAccount(
  tx: DatabaseConnection,
  fallback: string,
): Promise<string> {
  const { company } = await readStockContext(tx);
  if (company.framework !== 'tt99') return fallback;
  return (await accountIdOfNumber(tx, '622')) ?? fallback;
}

/**
 * The operating cost of an entry split over the accounts it is booked to. The order's cost is the cost of its operations (each with its
 * workstation) and its additional operating cost; the entry's share is cut in the same proportions. Rounding goes to the default account.
 */
export async function operatingParts(
  tx: DatabaseConnection,
  order: Order,
  share: number,
): Promise<readonly OperatingPart[]> {
  if (!(share > 0)) return [];
  const fallback = await defaultOperatingAccount(tx);
  if (!fallback)
    throw materialError(
      'ACCOUNTING_MFG_ENTRY_OPERATING_ACCOUNT',
      'The operating cost of this entry has no account to be booked to: set the default operating cost account in the manufacturing settings.',
      'operatingCost',
    );
  const labour = await labourAccount(tx, fallback);
  const weights = new Map<string, number>();
  const add = (account: string, value: number): void => {
    if (value > 0) weights.set(account, (weights.get(account) ?? 0) + value);
  };
  for (const operation of order.operations) {
    const cost = numberOf(operation.actualOperatingCost);
    if (!(cost > 0)) continue;
    const station = text(operation.workstationId)
      ? await tx.query
          .selectFrom('workstations')
          .select(['hourRate', 'hourRateLabour', 'operatingComponentAccountId'])
          .where('id', '=', String(operation.workstationId))
          .executeTakeFirst<Row>()
      : undefined;
    const own = text(station?.operatingComponentAccountId);
    if (own) {
      add(own, cost);
      continue;
    }
    const rate = numberOf(station?.hourRate);
    const labourPart =
      rate > 0 ? Math.min(1, numberOf(station?.hourRateLabour) / rate) : 0;
    add(labour, cost * labourPart);
    add(fallback, cost * (1 - labourPart));
  }
  add(fallback, numberOf(order.head.additionalOperatingCost));
  const total = [...weights.values()].reduce((all, value) => all + value, 0);
  if (!(total > 0)) return [{ account: fallback, amount: share }];
  const parts = [...weights].map(([account, weight]) => ({
    account,
    amount: roundTo((share * weight) / total, 9),
  }));
  const given = parts.reduce((all, part) => all + part.amount, 0);
  const rest = roundTo(share - given, 9);
  if (Math.abs(rest) > 0) {
    const home = parts.find((part) => part.account === fallback);
    if (home)
      parts.splice(parts.indexOf(home), 1, {
        account: fallback,
        amount: roundTo(home.amount + rest, 9),
      });
    else parts.push({ account: fallback, amount: rest });
  }
  return parts.filter((part) => part.amount !== 0);
}

/**
 * What an entry credits other than 154: its operating cost by account and each additional cost row on its own account (the row's
 * `expenseAccountId`, else the default). Throws when a cost has no account at all, so nothing is posted askew.
 */
export async function entryCostParts(
  tx: DatabaseConnection,
  order: Order,
  entry: { readonly operating: number; readonly costs: readonly Row[] },
): Promise<readonly OperatingPart[]> {
  const parts = [...(await operatingParts(tx, order, entry.operating))];
  const fallback = await defaultOperatingAccount(tx);
  for (const row of entry.costs) {
    const amount = numberOf(row.amount);
    if (!amount) continue;
    const account = text(row.expenseAccountId) ?? fallback;
    if (!account)
      throw materialError(
        'ACCOUNTING_MFG_ENTRY_OPERATING_ACCOUNT',
        'An additional cost of this entry has no expense account, and the manufacturing settings name no default.',
        'costs',
      );
    parts.push({ account, amount });
  }
  return parts;
}
