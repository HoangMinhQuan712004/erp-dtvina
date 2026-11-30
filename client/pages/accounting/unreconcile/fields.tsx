import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  DocField,
  DocGrid,
  DocLines,
  DocSection,
  type DocLineColumn,
} from '#components/document-form';

import type { LineDraft } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useInvoiceNumbers } from '../dunning/use-invoice-numbers.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { UNRECONCILE_LINES } from './config.js';

/**
 * A made Unreconcile Payment: the voucher and the rows it stopped paying (unreconcile_payment.json). Everything reads only; the rows
 * are chosen in the voucher's own dialog from what the payment ledger holds.
 */
export function UnreconcileFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const { description, draft, idPrefix } = props;
  const values = draft.values;
  const rows = draft.lines[UNRECONCILE_LINES] ?? [];
  const voucherType = values.voucherType ?? '';
  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const voucherNumbers = useInvoiceNumbers(
    voucherType as 'paymentEntry' | 'journalEntry',
    voucherType && values.voucherNo ? [values.voucherNo] : [],
  );
  const referenceIds = (type: string): string[] =>
    rows
      .filter((row) => row.values.referenceDoctype === type)
      .map((row) => row.values.referenceName ?? '');
  const sales = useInvoiceNumbers('salesInvoice', referenceIds('salesInvoice'));
  const purchases = useInvoiceNumbers(
    'purchaseInvoice',
    referenceIds('purchaseInvoice'),
  );
  const journals = useInvoiceNumbers(
    'journalEntry',
    referenceIds('journalEntry'),
  );
  const numberOf = (row: LineDraft): string => {
    const id = row.values.referenceName ?? '';
    const found = {
      salesInvoice: sales,
      purchaseInvoice: purchases,
      journalEntry: journals,
    }[row.values.referenceDoctype ?? ''];
    return found?.[id] ?? '';
  };
  const typeTitle = (field: string, value: string | undefined): string => {
    const option = byName
      .get(field)
      ?.options?.find((item) => item.value === value);
    return option ? t(option.title) : '';
  };
  const lineField = description.lines.find(
    (item) => item.key === UNRECONCILE_LINES,
  );
  const lineOption = (value: string | undefined): string => {
    const option = lineField?.fields
      .find((field) => field.name === 'referenceDoctype')
      ?.options?.find((item) => item.value === value);
    return option ? t(option.title) : '';
  };
  const columns: DocLineColumn[] = [
    {
      key: 'referenceDoctype',
      header: t('accounting.unreconcilePayment.fields.referenceDoctype'),
      role: 'text',
      width: '10rem',
    },
    {
      key: 'referenceName',
      header: t('accounting.unreconcilePayment.fields.referenceName'),
      role: 'name',
    },
    {
      key: 'allocatedAmount',
      header: t('accounting.unreconcilePayment.fields.allocatedAmount'),
      role: 'amount',
    },
    {
      key: 'unlinked',
      header: t('accounting.unreconcilePayment.fields.unlinked'),
      role: 'text',
      width: '9rem',
    },
  ];
  return (
    <div data-slot='unreconcile-fields' className='flex flex-col gap-6'>
      <DocGrid>
        <DocField
          name='voucherType'
          label={label('voucherType')}
          htmlFor={fieldId(idPrefix, 'voucherType')}
        >
          <p className='min-h-8 text-sm leading-8'>
            {typeTitle('voucherType', voucherType) || '—'}
          </p>
        </DocField>
        <DocField
          name='voucherNo'
          label={label('voucherNo')}
          htmlFor={fieldId(idPrefix, 'voucherNo')}
        >
          <p className='min-h-8 text-sm leading-8'>
            {textOf(voucherNumbers[values.voucherNo ?? '']) || '—'}
          </p>
        </DocField>
      </DocGrid>
      <DocSection
        title={t('accounting.unreconcilePayment.lines.allocations')}
        count={rows.length}
      >
        <DocLines<LineDraft & { readonly id: string }>
          mode='view'
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          rowLabel={(row) => numberOf(row)}
          renderCell={(row, column) => {
            const value = row.values;
            switch (column.key) {
              case 'referenceDoctype':
                return <span>{lineOption(value.referenceDoctype)}</span>;
              case 'referenceName':
                return (
                  <span className='min-w-0 break-words'>{numberOf(row)}</span>
                );
              case 'unlinked':
                return (
                  <span>
                    {value.unlinked === 'true'
                      ? t('accounting.unreconcileScreen.done')
                      : '—'}
                  </span>
                );
              default:
                return (
                  <span className='tabular-nums'>
                    {value.allocatedAmount ?? ''}
                  </span>
                );
            }
          }}
        />
      </DocSection>
    </div>
  );
}
