import { z } from 'zod';

import {
  movementOf,
  variantKey,
  type MovementVariant,
} from '../financial/movement-batch.js';
import type { CustomSource, RunEnv } from '../financial/sources.js';

/**
 * `fs.noteMovement`: the movement of accounts named by number over each column, for the figures of the Thuyết minh (B09) that no statement
 * line gives by itself (docs/design/accounting-fields/bctc-bo-sung.md 2.4): the amounts a tax account owes and has paid in the year, an
 * income account less its cost account, one cost account of a statement line that adds several. An account is named by its number and takes
 * its detail accounts; the closing vouchers of the period are left out (`family: 'pl'` also leaves out what counters account 911, as the
 * profit and loss statement does; `family: 'mv'` is for balance accounts and leaves out the opening lines).
 */
const schema = z.object({
  accounts: z.array(z.string().min(1)).min(1).max(40),
  family: z.enum(['pl', 'mv']),
  side: z.enum(['debit', 'credit', 'debitMinusCredit', 'creditMinusDebit']),
  /** Account numbers whose vouchers are left out (a voucher with a line on one of them). */
  excludeCounter: z.array(z.string()).default(['911']),
});

const variantOf = (
  env: RunEnv,
  params: z.infer<typeof schema>,
): MovementVariant => ({
  family: params.family,
  counter: env.accounts
    .filter(
      (account) =>
        !account.isGroup &&
        !!account.number &&
        params.excludeCounter.some((n) => account.number!.startsWith(n)),
    )
    .map((account) => account.id),
  excludeRevaluation: false,
});

export const noteMovement: CustomSource<z.infer<typeof schema>> = {
  name: 'fs.noteMovement',
  schema,
  plan(env, params) {
    const variant = variantOf(env, params);
    env.planned<MovementVariant>('movement').set(variantKey(variant), variant);
  },
  async compute(env, params) {
    const read = await movementOf(env, variantOf(env, params));
    const accounts = env.accounts.filter(
      (account) =>
        !account.isGroup &&
        !!account.number &&
        params.accounts.some((n) => account.number!.startsWith(n)),
    );
    const out: Record<string, { value: number }> = {};
    for (const column of env.columns) {
      let debit = 0;
      let credit = 0;
      for (const account of accounts) {
        const row = read.get(account.id);
        debit += row?.[`d_${column.key}`] ?? 0;
        credit += row?.[`c_${column.key}`] ?? 0;
      }
      const value =
        params.side === 'debit'
          ? debit
          : params.side === 'credit'
            ? credit
            : params.side === 'debitMinusCredit'
              ? debit - credit
              : credit - debit;
      out[column.key] = { value: env.round(value) };
    }
    return out;
  },
  drill(params, column) {
    return {
      screen: 'generalLedger',
      filters: { accounts: params.accounts, from: column.from, to: column.to },
    };
  },
};
