// U-B17: the journal the server makes for an exchange gain or loss holds its amounts in the company's currency only (`debit`,
// `credit`; the amounts in the account's currency are 0, as ERPNext's `make_exchange_gain_loss_journal` writes them). Reading a saved
// entry counts them; typing one still counts the amounts in the account's currency times the rate.
import { describe, expect, it } from 'vitest';

import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import { totalsOf } from '../../client/pages/accounting/journal/lines-spec.js';

const line = (values: Record<string, string>): LineDraft => ({
  key: values.account ?? 'x',
  values,
});

describe('the totals of a journal', () => {
  const gain = [
    line({
      account: 'receivable-usd',
      accountCurrency: 'USD',
      exchangeRate: '0',
      debitInAccountCurrency: '0',
      debit: '100000',
      creditInAccountCurrency: '0',
      credit: '0',
    }),
    line({
      account: '515',
      accountCurrency: 'VND',
      exchangeRate: '1',
      debitInAccountCurrency: '0',
      debit: '0',
      creditInAccountCurrency: '0',
      credit: '100000',
    }),
  ];

  it('counts the company-currency amounts of a saved entry whose account-currency amounts are 0', () => {
    expect(totalsOf(gain, true)).toEqual({
      debit: 100000,
      credit: 100000,
      difference: 0,
    });
  });

  it('counts only what is typed while an entry is edited', () => {
    expect(totalsOf(gain)).toEqual({ debit: 0, credit: 0, difference: 0 });
  });

  it('counts a dollar line by its rate, saved or not', () => {
    const rows = [
      line({
        account: 'usd',
        accountCurrency: 'USD',
        exchangeRate: '25000',
        debitInAccountCurrency: '100',
        debit: '2500000',
      }),
      line({
        account: 'vnd',
        accountCurrency: 'VND',
        exchangeRate: '1',
        creditInAccountCurrency: '2500000',
        credit: '2500000',
      }),
    ];
    expect(totalsOf(rows).difference).toBe(0);
    expect(totalsOf(rows, true)).toEqual({
      debit: 2500000,
      credit: 2500000,
      difference: 0,
    });
  });
});
