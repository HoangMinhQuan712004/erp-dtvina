import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { AccountingError } from './errors.js';
import { addDays } from './date-math.js';
import { dateText, text } from './records.js';

type Row = Record<string, unknown>;

/**
 * The bank guarantee (B17, gd3-ngoai-te.md 6; ERPNext accounts/doctype/bank_guarantee/bank_guarantee.py): a book of the letters of guarantee
 * a bank gave for a customer or took for a supplier. It posts nothing. `validate` wants a customer or a supplier; approving wants the
 * number, the beneficiary and the bank. The end date is the start date plus the validity in days, less one (the form's own calculation,
 * made here so an API write has it too). Coordinator decision 7: there is no reference to an order (erp2 has no orders) and no invoice
 * stands in for one; decision 9: no reminder before the end date (ERPNext has none).
 */
export function bankGuaranteeRules(): DocumentRules {
  const complete = (values: Row, before?: Row): void => {
    const pick = (name: string): unknown => (name in values ? values[name] : before?.[name]);
    if (!text(pick('customer')) && !text(pick('supplier')))
      throw new AccountingError(
        'ACCOUNTING_BG_PARTY_REQUIRED',
        'Select the customer or supplier.',
        'customer',
      );
    const start = dateText(pick('startDate'));
    const validity = Number(pick('validity') ?? 0);
    if (start && validity > 0) values.endDate = addDays(start, validity - 1);
  };
  return {
    beforeCreate: (_context, values) => {
      complete(values);
      return Promise.resolve();
    },
    beforeUpdate: (_context, { before, values }) => {
      complete(values, before);
      return Promise.resolve();
    },
  };
}

/** `on_submit` (:30): the number, the beneficiary and the bank are given before the letter is approved. */
export async function bankGuaranteeOnStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly transition: string; readonly to: string },
): Promise<void> {
  if (step.to !== 'approved' || (step.transition !== 'submit' && step.transition !== 'approve')) return;
  const row = await tx.query
    .selectFrom('bankGuarantees')
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!row) return;
  if (!text(row.bankGuaranteeNumber))
    throw new AccountingError(
      'ACCOUNTING_BG_NUMBER_REQUIRED',
      'Enter the Bank Guarantee Number before submitting.',
      'bankGuaranteeNumber',
    );
  if (!text(row.nameOfBeneficiary))
    throw new AccountingError(
      'ACCOUNTING_BG_BENEFICIARY_REQUIRED',
      'Enter the name of the Beneficiary before submitting.',
      'nameOfBeneficiary',
    );
  if (!text(row.bank))
    throw new AccountingError(
      'ACCOUNTING_BG_BANK_REQUIRED',
      'Enter the name of the bank or lending institution before submitting.',
      'bank',
    );
}
