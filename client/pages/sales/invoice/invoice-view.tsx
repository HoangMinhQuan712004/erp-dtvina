/**
 * The view of a confirmed sales invoice in a project of short forms (`de-bai-man-xem.md`, mock `mau-that/xem-hoa-don-ban`).
 * The invoice's record drawer (`accounting/invoices/record-drawer.tsx`) puts both into `RecordPage`.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, ClipboardList, Receipt, Truck } from 'lucide-react';
import type { ReactElement } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { RecordPeopleGroup } from '#components/record-page/record-people';
import {
  partyLine,
  ShortCredit,
  ShortFacts,
  ShortItem,
  ShortMore,
  ShortParty,
  ShortTable,
  ShortTotals,
  shortTaxName,
  usePartyRecord,
} from '#components/short-form';
import {
  ViewFact,
  ViewProgress,
  type ViewStep,
} from '#components/short-form/view';
import { dayText } from '#lib/day-text';

import { today } from '../../accounting/invoices/draft.js';
import { textOf } from '../../catalogs/form-model.js';
import { numberOf, relatedDocuments } from '../../purchasing/model.js';
import { useMoney } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { ReturnSourceLink } from '../return/notice.js';
import { DELIVERY_PATH, ORDER_PATH } from '../selling/config.js';
import { useCreditStatus } from '../selling/credit-status.js';
import { daysSince } from '../selling/days.js';
import { useSalesDefaults } from '../selling/defaults.js';

type Line = Readonly<Record<string, unknown>> & { readonly id: string };

const linesOf = (page: RecordPageContextValue): Line[] =>
  (
    (page.bundle.record.lines as Record<string, Line[]> | undefined)?.items ??
    []
  ).map((line) => ({ ...line, id: textOf(line.id) }));

const refName = (
  page: RecordPageContextValue,
  catalog: string,
  id: unknown,
): string =>
  textOf(page.bundle.refs?.catalogs?.[catalog]?.[textOf(id)]?.name ?? '');

export function InvoiceViewLeft({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const record = page.bundle.record;
  const customerId = textOf(record.customer);
  const party = usePartyRecord('customer', customerId);
  const credit = useCreditStatus(customerId, textOf(record.id), true);
  const defaults = useSalesDefaults();
  const money = useMoney(textOf(record.currency), defaults.companyCurrency);
  const due = textOf(record.dueDate).slice(0, 10);
  const owed = numberOf(record.outstandingAmount) > 0;
  return (
    <>
      <ShortParty
        label={t('sales.screens.customer')}
        id={customerId}
        name={
          party?.name ??
          (refName(page, 'customer', customerId) || textOf(record.customerName))
        }
        sub={partyLine(party, (taxId) =>
          t('shortForms.frame.taxLine', { taxId }),
        )}
      >
        {credit && credit.limit > 0 ? (
          <ShortCredit
            label={t('shortForms.view.debt')}
            used={credit.outstanding}
            limit={credit.limit}
            money={money}
          />
        ) : null}
      </ShortParty>
      <ShortFacts>
        {record.isReturn === true && textOf(record.returnAgainst) ? (
          <ViewFact label={t('shortForms.view.returnFromInvoice')}>
            <ReturnSourceLink
              type='salesInvoice'
              id={textOf(record.returnAgainst)}
            />
          </ViewFact>
        ) : null}
        <ViewFact label={t('shortForms.view.invoiceDate')}>
          {dayText(textOf(record.postingDate))}
        </ViewFact>
        <ViewFact
          label={t('shortForms.view.dueDate')}
          aside={
            due && owed
              ? due < today()
                ? t('salesCollect.overdueDays', {
                    count: daysSince(due, today()),
                  })
                : t('shortForms.view.daysLeft', {
                    count: daysSince(today(), due),
                  })
              : undefined
          }
        >
          {due ? dayText(due) : ''}
        </ViewFact>
        <ViewFact label={t('sales.screens.delivery.warehouse')}>
          {refName(page, 'warehouse', record.setWarehouse)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.email')} secondary>
          {textOf(record.contactEmail)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.contact')} secondary>
          {refName(page, 'contact', record.contactPerson)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.address')} secondary>
          {textOf(record.shippingAddress)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.remarks')} secondary>
          {textOf(record.remarks)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.terms')} secondary>
          {refName(page, 'paymentTermsTemplate', record.paymentTermsTemplate)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.project')} secondary>
          {refName(page, 'project', record.project)}
        </ViewFact>
        <ShortMore />
      </ShortFacts>
      <RecordPeopleGroup />
    </>
  );
}

export function InvoiceViewMain({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const record = page.bundle.record;
  const defaults = useSalesDefaults();
  const money = useMoney(textOf(record.currency), defaults.companyCurrency);
  const uoms = useCatalogRows('uom');
  const lines = linesOf(page);
  const related = relatedDocuments(page.bundle).filter(
    (item) => !item.forbidden,
  );
  const order = related.find((item) => item.type === 'salesOrder');
  const note = related.find((item) => item.type === 'deliveryNote');
  const prices = lines.some((line) => line.rate !== undefined);
  const grand = numberOf(record.roundedTotal || record.grandTotal);
  const net = numberOf(record.netTotal);
  const due = numberOf(record.outstandingAmount);
  const collected = Math.max(grand - due, 0);
  const returned = record.isReturn === true;
  // A cancelled invoice owes nothing and nothing was collected on it: its total stands alone.
  const cancelled = textOf(record.status) === 'cancelled';
  const number = (value: unknown): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      returned ? Math.abs(numberOf(value)) : numberOf(value),
    );

  const steps: ViewStep[] = [];
  if (order?.id)
    steps.push({
      key: 'order',
      icon: <ClipboardList aria-hidden />,
      label: t('sales.screens.delivery.order'),
      link: {
        text: order.number ?? '',
        to: `${ORDER_PATH}/${encodeURIComponent(order.id)}`,
      },
      title: t('shortForms.view.ordered'),
      percent: 100,
      tone: 'done',
    });
  if (note?.id || record.updateStock === true)
    steps.push({
      key: 'delivery',
      icon: <Truck aria-hidden />,
      label: t('shortForms.view.delivery'),
      link: note?.id
        ? {
            text: note.number ?? '',
            to: `${DELIVERY_PATH}/${encodeURIComponent(note.id)}`,
          }
        : { text: t('shortForms.view.byInvoice'), tone: 'plain' },
      title: t('shortForms.view.wholeItems', { count: lines.length }),
      percent: 100,
      tone: 'done',
    });
  if (!returned && prices) {
    steps.push({
      key: 'invoice',
      icon: <Receipt aria-hidden />,
      label: t('shortForms.view.invoice'),
      link: { text: t('shortForms.view.thisInvoice'), tone: 'plain' },
      title: number(grand),
      percent: 100,
      tone: 'done',
    });
  }
  if (!returned && prices && !cancelled) {
    const paid = grand > 0 ? Math.round((collected / grand) * 100) : 0;
    steps.push({
      key: 'money',
      icon: <Banknote aria-hidden />,
      label: t('shortForms.view.money'),
      link:
        due <= 0
          ? { text: t('shortForms.view.collectedAll'), tone: 'plain' }
          : collected > 0
            ? undefined
            : { text: t('shortForms.view.notCollected'), tone: 'danger' },
      title: number(collected),
      aside:
        due > 0
          ? t('shortForms.view.rest', { amount: number(due) })
          : undefined,
      percent: paid,
      tone: paid >= 100 ? 'done' : paid > 0 ? 'part' : 'none',
    });
  }

  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({ key, header, role, width });
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('sales.screens.item'), role: 'name' },
    figure('qty', t('sales.screens.qty'), 'quantity', 'var(--col-qty,84px)'),
    figure('uom', t('sales.screens.unitColumn'), 'text', 'var(--col-uom,60px)'),
    ...(prices
      ? [
          figure(
            'rate',
            t('sales.screens.rate'),
            'amount',
            'var(--col-rate,108px)',
          ),
          figure(
            'discount',
            t('shortForms.view.discount'),
            'percent',
            'var(--col-discount,52px)',
          ),
          figure(
            'tax',
            t('shortForms.view.tax'),
            'text',
            'var(--col-tax-view,58px)',
          ),
          figure(
            'amount',
            t('sales.screens.amount'),
            'amount',
            'var(--col-amount,112px)',
          ),
        ]
      : []),
  ];
  const cell = (line: Line, column: DocLineColumn): ReactElement | string => {
    switch (column.key) {
      case 'item': {
        const code = textOf(line.itemCode);
        const label = refName(page, 'item', code) || textOf(line.itemName);
        return (
          <ShortItem
            itemCode={code}
            title={label}
            sub={
              textOf(line.description) === label ? '' : textOf(line.description)
            }
          >
            <span data-short-item-name>{label}</span>
          </ShortItem>
        );
      }
      case 'qty':
        return number(line.qty);
      case 'uom':
        return uoms.name(line.uom);
      case 'rate':
        return number(numberOf(line.priceListRate) || numberOf(line.rate));
      case 'discount':
        return numberOf(line.discountPercentage) > 0
          ? number(line.discountPercentage)
          : '';
      case 'tax':
        return shortTaxName(
          refName(page, 'itemTaxTemplate', line.itemTaxTemplate),
        );
      case 'amount':
        return number(line.amount);
      default:
        return '';
    }
  };

  return (
    <div data-slot='view-main'>
      <ViewProgress steps={steps} label={t('sales.screens.groups.progress')} />
      <ShortTable>
        <DocLines<Line>
          mode='view'
          short
          tableId='salesInvoice.view'
          rows={lines}
          columns={columns}
          renderCell={(row, column) => cell(row, column)}
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) =>
            refName(page, 'item', row.itemCode) || textOf(row.itemName)
          }
        />
      </ShortTable>
      {prices ? (
        <ShortTotals
          cells={[
            { key: 'net', label: t('shortForms.view.net'), value: number(net) },
            { key: 'tax', label: t('doc.vat'), value: number(grand - net) },
            !returned &&
              !cancelled && {
                key: 'grand',
                label: t('shortForms.view.total'),
                value: number(grand),
              },
            !returned &&
              !cancelled && {
                key: 'paid',
                label: t('shortForms.view.collected'),
                value: number(collected),
              },
          ]}
          total={
            returned
              ? {
                  key: 'grand',
                  label: t('shortForms.view.returnTotal'),
                  value: money(Math.abs(grand)),
                }
              : cancelled
                ? {
                    key: 'grand',
                    label: t('shortForms.view.total'),
                    value: money(grand),
                  }
                : {
                    key: 'due',
                    label: t('shortForms.view.due'),
                    value: money(due),
                  }
          }
        />
      ) : null}
    </div>
  );
}
