import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { DocGrid } from '#components/document-form';
import { useLatest } from '#hooks/use-latest';
import { dayText } from '#lib/day-text';

import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { endDateOf, GUARANTEE_KEY } from './model.js';

/**
 * The form of a bank guarantee in the order of bank_guarantee.json: the type (receiving from a customer or providing to a supplier,
 * which decides the party), the amount and the dates (the end date is the server's and is read only), the bank and the bank account
 * whose own details are copied in (`add_fetch`), the letter's number and beneficiary (asked before approval), the margin details.
 */
export function GuaranteeFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const { description, draft, onChange, problems, idPrefix, bar, refs } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: GUARANTEE_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const latest = useLatest(draft);
  const receiving = (values.bgType || 'receiving') === 'receiving';
  const end =
    endDateOf(values.startDate, values.validity) || values.endDate || '';

  /** `add_fetch`: the bank account's account, number, IBAN and branch fill their cells (read only in ERPNext). */
  async function fillBankAccount(id: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const base = latest();
    if (!id) {
      onChange?.({
        ...base,
        values: {
          ...base.values,
          account: '',
          bankAccountNo: '',
          iban: '',
          branchCode: '',
        },
      });
      return;
    }
    try {
      const { data } = await api.request<{ data: Record<string, unknown> }>({
        path: `documents/bankAccount/records/${encodeURIComponent(id)}`,
      });
      const now = latest();
      if (now.values.bankAccount !== id) return;
      onChange?.({
        ...now,
        values: {
          ...now.values,
          account: textOf(data.companyAccount),
          bankAccountNo: textOf(data.bankAccountNo),
          iban: textOf(data.iban),
          branchCode: textOf(data.branchCode),
          bank: now.values.bank || textOf(data.bank),
        },
      });
    } catch {
      // The account could not be read: the cells keep what they hold.
    }
  }
  /** `add_fetch`: the bank's SWIFT code. */
  async function fillBank(id: string): Promise<void> {
    if (!id) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const { data } = await api.request<{ data: Record<string, unknown> }>({
        path: `documents/bank/records/${encodeURIComponent(id)}`,
      });
      const now = latest();
      if (now.values.bank !== id) return;
      onChange?.({
        ...now,
        values: { ...now.values, swiftNumber: textOf(data.swiftNumber) },
      });
    } catch {
      // The bank could not be read: the cell keeps what it holds.
    }
  }

  const group = (key: 'money' | 'other'): string =>
    t(`accountingDocument.screenGroups.${key}`);

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      saveLabel={t('accounting.guaranteeScreen.save')}
      bar={bar}
      // Rule 37: the kind choice, the party, the amount and the start day are what a letter cannot be saved without: one row.
      band={[
        {
          name: 'bgType',
          options: {
            after: (next) => {
              // A receiving letter is the customer's, a providing one the supplier's: the other party is not kept.
              const base = latest();
              onChange?.({
                ...base,
                values: {
                  ...base.values,
                  bgType: next,
                  ...(next === 'receiving' ? { supplier: '' } : { customer: '' }),
                },
              });
            },
          },
        },
        { name: receiving ? 'customer' : 'supplier', options: { required: true } },
        { name: 'amount', options: { unit: 'money', required: true } },
        { name: 'startDate', options: { required: true } },
      ]}
      groups={[
        {
          key: 'money',
          title: group('money'),
          summary: true,
          fields: [
            { name: 'marginMoney', options: { unit: 'money' } },
            { name: 'charges', options: { unit: 'money' } },
          ],
        },
        {
          key: 'bank',
          title: t('accounting.guaranteeScreen.bank'),
          fields: [
            { name: 'bank', options: { after: (next) => void fillBank(next) } },
            {
              name: 'bankAccount',
              options: { after: (next) => void fillBankAccount(next) },
            },
            { name: 'account', options: { readOnly: true } },
            { name: 'bankAccountNo', options: { readOnly: true } },
            { name: 'iban', options: { readOnly: true } },
            { name: 'branchCode', options: { readOnly: true } },
            { name: 'swiftNumber', options: { readOnly: true } },
          ],
        },
        {
          key: 'other',
          title: group('other'),
          fields: [
            'validity',
            'project',
            'bankGuaranteeNumber',
            'nameOfBeneficiary',
            'fixedDepositNumber',
          ],
        },
        {
          key: 'end',
          title: t('accounting.bankGuarantee.fields.endDate'),
          filled: Boolean(end),
          node: end ? (
            <p
              className='text-sm leading-8 tabular-nums'
              data-slot='guarantee-end'
            >
              {dayText(end)}
            </p>
          ) : null,
        },
      ]}
      lines={
        <DocGrid>{cells.head('moreInformation', { span: 4, rows: 1 })}</DocGrid>
      }
    />
  );
}
