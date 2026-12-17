import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { DocField } from '#components/document-form';
import { PropertyGroup } from '#components/record-frame/groups';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';

import type { FieldKit } from '../../accounting/invoices/doc-fields.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import type { CatalogDraft } from '../../catalogs/form-model.js';
import { formatAmount } from '../../catalogs/form-model.js';

export interface PaySource {
  readonly id: string;
  readonly name: string | null;
  readonly accountNo: string | null;
  readonly currency: string;
}

/** Cash and the company's bank accounts, as the person who buys may see them. */
export function usePaySources(active = true): readonly PaySource[] {
  return (
    useListData<{ data: readonly PaySource[] }>(
      'purchasing/invoices/paymentSources',
      { active, remember: true },
    ).data?.data ?? []
  );
}

export function sourceName(source: PaySource, cash: string): string {
  if (source.id === 'cash') return cash;
  return [source.name, source.accountNo].filter(Boolean).join(' ');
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
}: {
  readonly kit: FieldKit;
  readonly draft: () => CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly idPrefix: string;
  readonly total: number;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const sources = usePaySources(Boolean(kit.field('paymentSource')));
  const values = kit.values;
  const paying = values.isPaid === 'true';
  const cash = t('purchasingScreens.invoice.pay.cash');
  const label = t('purchasingScreens.invoice.pay.source');
  const id = `${idPrefix}-paymentSource`;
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
  return (
    <PropertyGroup title={t('purchasingScreens.invoice.pay.title')}>
      {kit.field('isPaid') ? (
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
    </PropertyGroup>
  );
}
