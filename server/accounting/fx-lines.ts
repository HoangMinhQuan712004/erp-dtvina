import { roundTo } from './posting-math.js';
import type { PostingLine } from './posting-types.js';

/**
 * The currency of the voucher and its rate on a ledger line, and, for a line no one gave the amount in that currency, the base amount
 * over the rate (`set_transaction_currency_and_rate_in_gl_map`, accounts/general_ledger.py). A line already in the company's currency
 * at rate 1 is left as the builder made it.
 */
export function withTransaction(
  line: PostingLine,
  currency: string,
  rate: number,
  precision: number,
): PostingLine {
  const base = (line.debit ?? 0) - (line.credit ?? 0);
  const derived = (given: number | undefined, amount: number): number =>
    given ?? roundTo(amount / rate, precision);
  return {
    ...line,
    transactionCurrency: currency,
    transactionExchangeRate: rate,
    ...(line.debit
      ? {
          debitInTransactionCurrency: derived(
            line.debitInTransactionCurrency,
            base,
          ),
        }
      : {}),
    ...(line.credit
      ? {
          creditInTransactionCurrency: derived(
            line.creditInTransactionCurrency,
            -base,
          ),
        }
      : {}),
  };
}
