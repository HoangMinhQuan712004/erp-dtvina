import { useTranslation } from '@nocobase/i18n/client';
import { createElement } from 'react';

import type {
  RecordPageContextValue,
  RecordSummaryItem,
} from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import { FigureRow } from '#components/record-frame/groups';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { plainNumber } from '../pay/model.js';
import { useSupplierOverview } from './model.js';
import {
  SupplierDebtTab,
  SupplierDocumentsTab,
  SupplierGoodsTab,
} from './tabs.js';

export const supplierTabs = (t: (key: string) => string) => [
  {
    value: 'debts',
    label: t('purchasingPay.supplierPage.tabDebts'),
    content: (page: RecordPageContextValue) =>
      createElement(SupplierDebtTab, { page }),
  },
  {
    value: 'goods',
    label: t('purchasingPay.supplierPage.tabGoods'),
    content: (page: RecordPageContextValue) =>
      createElement(SupplierGoodsTab, { page }),
  },
  {
    value: 'documents',
    label: t('purchasingPay.supplierPage.tabDocuments'),
    content: (page: RecordPageContextValue) =>
      createElement(SupplierDocumentsTab, { page }),
  },
];

/** Who to call or write to, from the supplier's own fields; nothing is drawn when none is filled. */
function contactOf(
  bundle: RecordPageBundle | undefined,
  title: string,
): RecordSummaryItem | undefined {
  const [person, phone, email] = ['contactPerson', 'phone', 'email'].map(
    (field) => textOf(bundle?.record[field]).trim(),
  );
  if (!phone && !email) return undefined;
  const link = 'text-primary hover:underline pointer-coarse:py-2.5';
  return {
    label: title,
    section: true,
    value: (
      <span className='grid justify-items-start gap-0.5 text-13 break-words'>
        {person ? <span>{person}</span> : null}
        {phone ? (
          <a href={`tel:${phone.replace(/\s+/gu, '')}`} className={link}>
            {phone}
          </a>
        ) : null}
        {email ? (
          <a href={`mailto:${email}`} className={link}>
            {email}
          </a>
        ) : null}
      </span>
    ),
    text: [person, phone, email].filter(Boolean).join(' '),
  };
}

export function useSupplierSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t, i18n } = useTranslation();
  const { data } = useSupplierOverview(
    bundle ? textOf(bundle.record.id) : undefined,
  );
  const items: RecordSummaryItem[] = [];
  const summary = data?.debts?.summary;
  const figure = (value: number): string =>
    formatAmount(plainNumber(value), i18n.language);
  if (summary)
    items.push({
      label: t('purchasingPay.debt'),
      section: true,
      value: (
        <div className='grid gap-2'>
          <FigureRow
            label={t('purchasingPay.owedByInvoice')}
            value={figure(summary.debt)}
          />
          {summary.unbilled !== null ? (
            <FigureRow
              label={t('purchasingPay.payables.unbilled')}
              value={figure(summary.unbilled)}
            />
          ) : null}
          {summary.prepaid - summary.returned ? (
            <FigureRow
              label={t('purchasingPay.supplierPage.lessPaidAhead')}
              value={figure(summary.returned - summary.prepaid)}
            />
          ) : null}
          {summary.returned ? (
            <FigureRow
              label={t('purchasingPay.supplierPage.lessReturned')}
              value={figure(-summary.returned)}
            />
          ) : null}
          {summary.net !== null ? (
            <FigureRow
              big
              label={t('purchasingPay.supplierPage.net')}
              value={`${figure(summary.net)} ${t('purchasingScreens.currency')}`}
            />
          ) : null}
        </div>
      ),
    });
  // What was made for this supplier, by kind (the tabs count them all together): the column is not left with the debt alone.
  const made = data?.documents;
  if (made)
    items.push({
      label: t('purchasingPay.supplierPage.docsTitle'),
      section: true,
      value: (
        <div className='grid gap-2'>
          {(
            [
              'purchaseOrder',
              'purchaseReceipt',
              'purchaseInvoice',
              'paymentEntry',
            ] as const
          ).map((key) => (
            <FigureRow
              key={key}
              label={t(`purchasingPay.supplierPage.docs.${key}`)}
              value={String(made[key])}
            />
          ))}
        </div>
      ),
    });
  const contact = contactOf(bundle, t('purchasingPay.supplierPage.contact'));
  if (contact) items.push(contact);
  if (data?.payee)
    items.push({
      label: t('purchasingPay.supplierPage.payee'),
      section: true,
      value: (
        <span className='block text-13 break-words'>
          {data.payee.bank}
          <br />
          {data.payee.accountNo}
        </span>
      ),
      text: `${data.payee.bank ?? ''} ${data.payee.accountNo}`,
    });
  return items;
}

/** The facts under the supplier's name and the numbers of its tabs. */
export function useSupplierHead(bundle: RecordPageBundle | undefined) {
  const { t } = useTranslation();
  const { data, failed } = useSupplierOverview(
    bundle ? textOf(bundle.record.id) : undefined,
  );
  const name = (field: string, catalog: string): string =>
    textOf(
      bundle?.refs?.catalogs?.[catalog]?.[textOf(bundle.record[field])]?.name,
    );
  const facts = bundle
    ? (
        [
          ['taxId', textOf(bundle.record.taxId)],
          ['group', name('supplierGroup', 'supplierGroup')],
          ['terms', name('paymentTerms', 'paymentTermsTemplate')],
        ] as const
      ).filter(([, value]) => value)
    : [];
  return {
    purpose: facts.length ? (
      <span
        data-slot='supplier-facts'
        className='flex flex-wrap gap-x-5 gap-y-1'
      >
        {facts.map(([key, value]) => (
          <span key={key}>
            <span className='text-muted-foreground'>
              {t(`purchasingPay.supplierPage.facts.${key}`)}
            </span>{' '}
            <span className='text-foreground'>{value}</span>
          </span>
        ))}
      </span>
    ) : undefined,
    ...(data
      ? {
          counts: {
            ...(data.counts.debts === null ? {} : { debts: data.counts.debts }),
            goods: data.counts.items,
            documents: data.counts.documents,
          },
        }
      : {}),
    // Someone without any right on purchase documents has no purchasing tabs.
    ...(failed
      ? { hiddenTabs: ['debts', 'goods', 'documents'] }
      : data && !data.history
        ? { hiddenTabs: ['goods'] }
        : {}),
  };
}
