import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';

import type { LineDraft } from '../../catalogs/form-model.js';
import { useInvoiceNumbers } from '../dunning/use-invoice-numbers.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { UNRECONCILE_KEY, UNRECONCILE_LINES } from './config.js';

/**
 * A made Unreconcile Payment: the voucher and the rows it stopped paying (unreconcile_payment.json). Everything reads only; the rows
 * are chosen in the voucher's own dialog from what the payment ledger holds.
 */
export function UnreconcileFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const { description, draft, idPrefix, problems, refs } = props;
  const cells = useScreenCells({
    typeKey: UNRECONCILE_KEY,
    description,
    draft,
    onChange: undefined,
    problems,
    refs,
    idPrefix,
  });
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
  // A buying cost typed by hand is owed on its receipt or voucher.
  const receipts = useInvoiceNumbers(
    'purchaseReceipt',
    referenceIds('buyingCharge'),
  );
  const costVouchers = useInvoiceNumbers(
    'landedCostVoucher',
    referenceIds('landedCostVoucher'),
  );
  const numberOf = (row: LineDraft): string => {
    const id = row.values.referenceName ?? '';
    const found = {
      salesInvoice: sales,
      purchaseInvoice: purchases,
      journalEntry: journals,
      buyingCharge: receipts,
      landedCostVoucher: costVouchers,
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
  const facts: readonly (readonly [string, string, string])[] = [
    [
      'voucherType',
      label('voucherType'),
      typeTitle('voucherType', voucherType),
    ],
    [
      'voucherNo',
      label('voucherNo'),
      textOf(voucherNumbers[values.voucherNo ?? '']),
    ],
  ];
  return (
    <ScreenFrame
      cells={cells}
      editing={false}
      problems={{}}
      band={[]}
      saveLabel=''
      // The voucher is only read (rule 28): one wrapping facts line, then the rows it stopped paying in the one tab.
      head={
        <dl
          data-slot='doc-facts'
          className='flex flex-wrap items-baseline gap-x-6 gap-y-1 pt-1 pb-2'
        >
          {facts
            .filter(([, , text]) => text)
            .map(([name, title, text]) => (
              <div
                key={name}
                data-doc-field={name}
                className='flex min-w-0 items-baseline gap-1.5'
              >
                <dt className='text-sm whitespace-nowrap text-muted-foreground'>
                  {title}
                </dt>
                <dd className='min-w-0 text-[15px] font-medium break-words'>
                  {text}
                </dd>
              </div>
            ))}
        </dl>
      }
      lines={
        rows.length === 0 ? (
          <p
            data-slot='unreconcile-no-rows'
            className='rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground'
          >
            {t('doc.frame.emptyLines')}
          </p>
        ) : (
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
        )
      }
    />
  );
}
