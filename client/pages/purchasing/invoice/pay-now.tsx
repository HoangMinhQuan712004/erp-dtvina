import { useTranslation } from '@nocobase/i18n/client';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import type { ReactElement, ReactNode } from 'react';

import { DocField } from '#components/document-form';
import { PropertyGroup } from '#components/record-frame/groups';
import { Switch } from '#components/ui/switch';

import type { FieldKit } from '../../accounting/invoices/doc-fields.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import type { CatalogDraft } from '../../catalogs/form-model.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { sourceName, usePaySources } from './pay-sources.js';

/** "Trả tiền luôn": where it can be paid from, whether it is on, and turning it (the form and the short form). */
// eslint-disable-next-line react-refresh/only-export-components -- the short form turns it the same way
export function usePayNow(
  kit: FieldKit,
  draft: () => CatalogDraft,
  onChange: (draft: CatalogDraft) => void,
) {
  const sources = usePaySources(Boolean(kit.field('paymentSource')));
  const paying = kit.values.isPaid === 'true';
  const toggle = (): void => {
    const now = draft();
    const on = now.values.isPaid !== 'true';
    onChange({
      ...now,
      values: {
        ...now.values,
        isPaid: on ? 'true' : 'false',
        paymentSource: on ? now.values.paymentSource || 'cash' : '',
        paidAmount: '',
      },
    });
  };
  return { sources, paying, toggle };
}

/**
 * "Thanh toán" of a purchase invoice draft (mockups/mua-hang/hoa-don.html): pay at once and from where, the day it is due
 * and the terms. The account paid from follows from the source on the server.
 */
export function PayNowGroup({
  kit,
  draft,
  onChange,
  idPrefix,
  total,
  children,
}: {
  readonly kit: FieldKit;
  readonly draft: () => CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly idPrefix: string;
  readonly total: number;
  /** The dates a direct entry keeps here (the due day; the voucher day with Kế toán off). */
  readonly children?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { sources, paying, toggle } = usePayNow(kit, draft, onChange);
  const pays = useMoneySide('pay');
  const values = kit.values;
  const cash = t('purchasingScreens.invoice.pay.cash');
  const label = t('purchasingScreens.invoice.pay.source');
  const id = `${idPrefix}-paymentSource`;
  return (
    <PropertyGroup title={t('purchasingScreens.invoice.pay.title')}>
      {pays && kit.field('isPaid') ? (
        <div
          data-doc-field='isPaid'
          className='flex min-h-8 items-center justify-between gap-3 pointer-coarse:min-h-11'
        >
          <label htmlFor={`${idPrefix}-payNow`} className='text-13'>
            {t('purchasingScreens.invoice.pay.now')}
          </label>
          <Switch
            id={`${idPrefix}-payNow`}
            checked={paying}
            onCheckedChange={toggle}
          />
        </div>
      ) : null}
      {paying ? (
        <>
          {kit.field('paymentSource') ? (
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
          ) : null}
          {kit.head('paidAmount', {
            sub: values.paidAmount
              ? undefined
              : t('purchasingScreens.invoice.pay.whole', {
                  amount: formatAmount(String(total), i18n.language),
                }),
          })}
          {values.paymentSource ? null : kit.head('cashBankAccount')}
          {kit.head('modeOfPayment')}
          {values.clearanceDate ? kit.head('clearanceDate') : null}
        </>
      ) : (
        kit.head('paymentTermsTemplate')
      )}
      {children}
    </PropertyGroup>
  );
}
