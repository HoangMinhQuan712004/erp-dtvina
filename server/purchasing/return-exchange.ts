import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { AccountingError } from '../accounting/errors.js';
import type { PostingLine } from '../accounting/posting-types.js';

/**
 * A debt revalued at the end of a period leaves at the value it is booked at, while the goods go back at the rate they
 * were bought at: the difference is exchange gain (515) or loss (635). `exchange` is what revaluations added to the part
 * taken off; above zero the return takes more off the debt than the goods are worth, a gain.
 */
export async function returnExchangeLines(
  tx: DatabaseConnection,
  input: {
    readonly exchange: number;
    readonly payable: string;
    readonly supplier: string;
    readonly currency: string;
    readonly accountCurrency: string;
    readonly against: { readonly type: string; readonly id: string };
  },
): Promise<PostingLine[]> {
  const { exchange } = input;
  const company = await readCompany(tx);
  const account =
    (exchange > 0
      ? company.exchangeGainAccount
      : company.exchangeLossAccount) ?? company.exchangeGainLossAccount;
  if (!account)
    throw new AccountingError(
      'ACCOUNTING_FX_GAIN_LOSS_ACCOUNT',
      'Set the exchange gain and loss accounts in the company.',
    );
  return [
    {
      account: input.payable,
      debit: exchange,
      partyType: 'supplier',
      party: input.supplier,
      againstVoucherType: input.against.type,
      againstVoucher: input.against.id,
      accountCurrency: input.accountCurrency,
      debitInAccountCurrency: 0,
      debitInTransactionCurrency: 0,
    },
    {
      account,
      credit: exchange,
      costCenter: company.costCenter,
    },
  ];
}
