import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { GL_TABLE } from './ledger-sql.js';
import { numberOf } from './posting-math.js';

/**
 * The balance of every node of the account or cost centre tree (`get_balance_on`, accounts/utils.py): a ledger node holds the
 * sum of its own live entries, a group the sum of everything below it by `lft`/`rgt`, so a whole tree is two statements,
 * whatever its size. Cancelled lines are skipped; `from` and `to` bound the posting date (both days included).
 */
export type BalanceTree = 'account' | 'costCenter';

export interface NodeBalance {
  readonly id: string;
  readonly debit: number;
  readonly credit: number;
  /** Debit minus credit. */
  readonly balance: number;
}

const TREES: Readonly<Record<BalanceTree, { table: string; column: string }>> =
  {
    account: { table: 'accounts', column: 'account' },
    costCenter: { table: 'cost_centers', column: 'cost_center' },
  };

export async function balancesByNode(
  connection: DatabaseConnection,
  tree: BalanceTree,
  range: {
    readonly from?: string | undefined;
    readonly to?: string | undefined;
  },
): Promise<NodeBalance[]> {
  const { table, column } = TREES[tree];
  const knex = await connection.client<Knex>();
  const nodes: { id: string; lft: number; rgt: number }[] = await knex(
    table,
  ).select('id', 'lft', 'rgt');
  const query = knex(GL_TABLE)
    .select(column)
    .sum({ debit: 'debit', credit: 'credit' })
    .where('is_cancelled', false)
    .whereNotNull(column)
    .groupBy(column);
  if (range.from) query.where('posting_date', '>=', range.from);
  if (range.to) query.where('posting_date', '<=', range.to);
  const sums = new Map<string, { debit: number; credit: number }>();
  for (const row of (await query) as Record<string, unknown>[])
    sums.set(String(row[column]), {
      debit: numberOf(row.debit),
      credit: numberOf(row.credit),
    });
  // Entries sorted by the left edge of their node, with running sums: a node's total is a difference of two of them.
  const byLft = nodes
    .filter((node) => sums.has(node.id))
    .map((node) => ({ lft: Number(node.lft), ...sums.get(node.id)! }))
    .sort((a, b) => a.lft - b.lft);
  const debit: number[] = [0];
  const credit: number[] = [0];
  for (const entry of byLft) {
    debit.push(debit[debit.length - 1] + entry.debit);
    credit.push(credit[credit.length - 1] + entry.credit);
  }
  const firstAtLeast = (lft: number): number => {
    let low = 0;
    let high = byLft.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (byLft[mid].lft < lft) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  return nodes.map((node) => {
    const start = firstAtLeast(Number(node.lft));
    const end = firstAtLeast(Number(node.rgt) + 1);
    const d = debit[end] - debit[start];
    const c = credit[end] - credit[start];
    return {
      id: node.id,
      debit: d,
      credit: c,
      balance: d - c,
    };
  });
}
