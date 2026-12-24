import { useTranslation } from '@nocobase/i18n/client';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import type { ReactElement } from 'react';

import { DocField } from '#components/document-form';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';

import type { FieldKit } from '../../accounting/invoices/doc-fields.js';
import type { CatalogDraft } from '../../catalogs/form-model.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import {
  sourceName,
  type PaySource,
} from '../../purchasing/invoice/pay-sources.js';

/**
 * "Thu tiền luôn" of a sales invoice draft (mock hoa-don-kiem-xuat; ERPNext `is_pos` and its payment row): the customer pays at
 * the counter, so the invoice takes the money when it is approved. The rows of the group: the switch, where the money goes and how
 * much; the account follows from the source on the server (invoice-rules.ts).
 */
export function SalePayNow({
  kit,
  draft,
  onChange,
  idPrefix,
  total,
}: {
  readonly kit: FieldKit;
  readonly draft: () => CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly idPrefix: string;
  readonly total: number;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const values = kit.values;
  const collects = useMoneySide('collect');
  const paying = values.isPos === 'true' && values.isReturn !== 'true';
  const sources =
    useListData<{ data: readonly PaySource[] }>('sales/invoicePaymentSources', {
      active: Boolean(kit.field('isPos')) && paying,
      remember: true,
    }).data?.data ?? [];
  if (!collects || !kit.field('isPos') || values.isReturn === 'true')
    return null;
  const cash = t('sales.screens.invoice.pay.cash');
  const label = t('sales.screens.invoice.pay.source');
  const id = `${idPrefix}-paymentSource`;
  const toggle = (): void => {
    const now = draft();
    const on = now.values.isPos !== 'true';
    onChange({
      ...now,
      values: {
        ...now.values,
        isPos: on ? 'true' : 'false',
        paymentSource: on ? now.values.paymentSource || 'cash' : '',
        paidAmount: '',
      },
    });
  };
  return (
    <>
      <div
        data-doc-field='isPos'
        className='flex min-h-8 items-center justify-between gap-3 pointer-coarse:min-h-11'
      >
        <label htmlFor={`${idPrefix}-isPos`} className='text-13'>
          {t('sales.screens.invoice.pay.now')}
        </label>
        <Switch
          id={`${idPrefix}-isPos`}
          checked={paying}
          onCheckedChange={toggle}
        />
      </div>
      {paying ? (
        <>
          <DocField name='paymentSource' label={label} htmlFor={id}>
            <ChoiceField
              search
              id={id}
              label={label}
              value={values.paymentSource ?? ''}
              options={sources.map((source) => ({
                value: source.id,
                label: sourceName(source, cash),
              }))}
              onChange={(next) => kit.set('paymentSource', next)}
              compact
              className='w-full min-w-0'
            />
          </DocField>
          {kit.head('paidAmount', {
            label: t('sales.screens.invoice.pay.amount'),
            sub: values.paidAmount
              ? undefined
              : t('sales.screens.invoice.pay.whole', {
                  amount: formatAmount(String(total), i18n.language),
                }),
          })}
        </>
      ) : null}
    </>
  );
}
