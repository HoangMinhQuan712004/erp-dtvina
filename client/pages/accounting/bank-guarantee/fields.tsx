import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocFold,
  DocGrid,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import { useLatest } from '#hooks/use-latest';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../catalogs/form-model.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { endDateOf, GUARANTEE_KEY } from './model.js';

/**
 * The form of a bank guarantee in the order of bank_guarantee.json: the type (receiving from a customer or providing to a supplier,
 * which decides the party), the amount and the dates (the end date is the server's and is read only), the bank and the bank account
 * whose own details are copied in (`add_fetch`), the letter's number and beneficiary (asked before approval), the margin details.
 */
export function GuaranteeFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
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

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
    }),
  );
  const bankFilled = Boolean(
    values.bank || values.bankAccount || values.bankAccountNo || values.iban,
  );
  const marginFilled = Boolean(
    values.marginMoney || values.charges || values.fixedDepositNumber,
  );

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          <DocGrid>
            {cells.head('bgType', {
              span: 2,
              after: (next) => {
                // A receiving letter is the customer's, a providing one the supplier's: the other party is not kept.
                const base = latest();
                onChange?.({
                  ...base,
                  values: {
                    ...base.values,
                    bgType: next,
                    ...(next === 'receiving'
                      ? { supplier: '' }
                      : { customer: '' }),
                  },
                });
              },
            })}
            {receiving
              ? cells.head('customer', { span: 2, required: true })
              : cells.head('supplier', { span: 2, required: true })}
            {cells.head('project', { span: 2 })}
            {cells.head('amount', { span: 2, unit: 'money', required: true })}
            {cells.head('startDate', { span: 1, required: true })}
            {cells.head('validity', { span: 1 })}
            {end ? (
              <div
                className='col-span-2 grid min-w-0 content-start gap-1.5'
                data-slot='guarantee-end'
              >
                <span className='text-[13px] font-medium'>
                  {t('accounting.bankGuarantee.fields.endDate')}
                </span>
                <p className='min-h-8 text-sm leading-8 tabular-nums'>
                  {dayText(end)}
                </p>
              </div>
            ) : null}
            {cells.head('bankGuaranteeNumber', { span: 2 })}
            {cells.head('nameOfBeneficiary', { span: 2 })}
          </DocGrid>
          <DocFold
            title={t('accounting.guaranteeScreen.bank')}
            summary={values.bankAccountNo || undefined}
            defaultOpen={bankFilled}
            view={!editing}
            empty={!bankFilled}
          >
            <DocGrid>
              {cells.head('bank', {
                span: 2,
                after: (next) => void fillBank(next),
              })}
              {cells.head('bankAccount', {
                span: 2,
                after: (next) => void fillBankAccount(next),
              })}
              {cells.head('account', { span: 2, readOnly: true })}
              {cells.head('bankAccountNo', { span: 2, readOnly: true })}
              {cells.head('iban', { span: 2, readOnly: true })}
              {cells.head('branchCode', { span: 1, readOnly: true })}
              {cells.head('swiftNumber', { span: 1, readOnly: true })}
            </DocGrid>
          </DocFold>
          <DocFold
            title={t('accounting.guaranteeScreen.margin')}
            summary={
              values.marginMoney
                ? formatAmount(values.marginMoney, i18n.language)
                : undefined
            }
            defaultOpen={marginFilled}
            view={!editing}
            empty={!marginFilled}
          >
            <DocGrid>
              {cells.head('marginMoney', { span: 2, unit: 'money' })}
              {cells.head('charges', { span: 2, unit: 'money' })}
              {cells.head('fixedDepositNumber', { span: 2 })}
            </DocGrid>
          </DocFold>
          <DocGrid>{cells.head('moreInformation', { span: 4, rows: 3 })}</DocGrid>
        </div>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accounting.guaranteeScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.guaranteeScreen.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}
