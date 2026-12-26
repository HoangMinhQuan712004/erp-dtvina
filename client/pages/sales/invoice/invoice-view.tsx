/**
 * The view of a confirmed sales invoice in a project of short forms (`de-bai-man-xem.md`, mock `mau-that/xem-hoa-don-ban`).
 * The invoice's record drawer (`accounting/invoices/record-drawer.tsx`) puts both into `RecordPage`.
 */
import { useReturnedOff } from '#hooks/use-returned-off';
import { useTranslation } from '@nocobase/i18n/client';
import { Banknote, ClipboardList, Receipt, Truck } from 'lucide-react';
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { useListData } from '#hooks/use-list-data';
import { savedLineTax } from '#lib/line-tax';
import { documentDiscount } from '#components/short-form/document-discount';
import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { RecordPeopleGroup } from '#components/record-page/record-people';
import {
  partyLine,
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
import { documentTax } from '../selling/document-tax.js';
import { CustomerDebt, PartySub } from '../selling/view-bits.js';
import { ReturnMade } from './return-made.js';
import { useHeads } from './short/use-heads.js';
import { daysSince } from '../selling/days.js';
import { useSalesDefaults } from '../selling/defaults.js';

type Line = Readonly<Record<string, unknown>> & { readonly id: string };

const linesOf = (page: RecordPageContextValue): Line[] =>
  (
    (page.bundle.record.lines as Record<string, Line[]> | undefined)?.items ??
    []
  ).map((line) => ({ ...line, id: textOf(line.id) }));

const idsOf = (lines: readonly Line[], field: string): string[] => [
  ...new Set(lines.map((line) => textOf(line[field])).filter(Boolean)),
];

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
  const credit = useCreditStatus(
    customerId,
    textOf(record.id),
    linesOf(page).some((line) => line.rate !== undefined),
    true,
  );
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
        to={
          party
            ? `/sales/customers/${encodeURIComponent(customerId)}`
            : undefined
        }
        // A return says what is left to pay once it is counted, in place of the tax code.
        sub={
          record.isReturn === true && credit ? (
            t('shortForms.view.stillOwes', { amount: money(credit.owed) })
          ) : (
            <PartySub
              wide={partyLine(party, (taxId) =>
                t('shortForms.frame.taxLine', { taxId }),
              )}
              credit={credit}
            />
          )
        }
      >
        {credit && record.isReturn !== true ? (
          <CustomerDebt credit={credit} />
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
          {textOf(record.contactEmail) ? (
            <span
              className='block min-w-0 [overflow-wrap:anywhere]'
              title={textOf(record.contactEmail)}
            >
              {textOf(record.contactEmail)}
            </span>
          ) : null}
        </ViewFact>
        <ViewFact label={t('shortForms.view.contact')} secondary>
          {refName(page, 'contact', record.contactPerson)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.address')} secondary>
          {textOf(record.shippingAddress)}
        </ViewFact>
        <ViewFact
          label={t('shortForms.view.remarks')}
          empty={t('shortForms.view.noRemarks')}
          secondary
        >
          {textOf(record.remarks)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.terms')} secondary>
          {refName(page, 'paymentTermsTemplate', record.paymentTermsTemplate)}
        </ViewFact>
        <ViewFact label={t('shortForms.view.project')} secondary>
          {refName(page, 'project', record.project)}
        </ViewFact>
        <ShortMore title={t('shortForms.view.infoInvoice')} />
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
  // A return shows the note that brought the goods back, not the one they left with.
  const note = (
    record.isReturn === true
      ? page.bundle.related.descendants.filter((item) => !item.forbidden)
      : related
  ).find((item) => item.type === 'deliveryNote');
  const prices = lines.some((line) => line.rate !== undefined);
  // Every order and note the rows bill, not the first of each.
  const orderIds = idsOf(lines, 'salesOrder');
  const orderHeads = useHeads(
    'salesOrder',
    orderIds.length > 1 ? orderIds : [],
  );
  const noteIds = idsOf(lines, 'deliveryNote');
  const noteHeads = useHeads(
    'deliveryNote',
    record.isReturn !== true && noteIds.length > 1 ? noteIds : [],
  );
  const takenBack = useListData<{
    data: { lines?: { items?: unknown[] } };
  }>(`documents/deliveryNote/records/${encodeURIComponent(note?.id ?? '')}`, {
    active: record.isReturn === true && Boolean(note?.id),
  }).data?.data.lines?.items;
  const grand = numberOf(record.roundedTotal || record.grandTotal);
  const net = numberOf(record.netTotal);
  const discount = documentDiscount({
    total: record.total,
    netTotal: net,
    discountAmount: record.discountAmount,
    percent: record.additionalDiscountPercentage,
    taxes: (record.lines as { taxes?: { includedInPrintRate?: unknown }[] })
      ?.taxes,
  });
  const due = numberOf(record.outstandingAmount);
  const returned = record.isReturn === true;
  // What returned goods took off the debt was not collected from anybody (#263).
  const returnedOff = useReturnedOff(
    'salesInvoice',
    returned ? '' : textOf(record.id),
  );
  const collected = Math.max(grand - due - returnedOff, 0);
  // A cancelled invoice owes nothing and nothing was collected on it: its total stands alone.
  const cancelled = textOf(record.status) === 'cancelled';
  const number = (value: unknown): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      returned ? Math.abs(numberOf(value)) : numberOf(value),
    );

  const steps: ViewStep[] = [];
  const linksTo = (path: string, heads: typeof orderHeads): ReactNode =>
    heads.map((head, index) => (
      <Fragment key={head.id}>
        {index ? ', ' : ''}
        <Link
          to={`${path}/${encodeURIComponent(head.id)}`}
          className='text-primary hover:underline'
        >
          {head.number || '…'}
        </Link>
      </Fragment>
    ));
  if (order?.id)
    steps.push({
      key: 'order',
      icon: <ClipboardList aria-hidden />,
      label: t('sales.screens.delivery.order'),
      link:
        orderHeads.length > 1
          ? {
              text: linksTo(ORDER_PATH, orderHeads),
              tone: 'plain',
              short: orderHeads.length,
            }
          : {
              text: order.number ?? '',
              to: `${ORDER_PATH}/${encodeURIComponent(order.id)}`,
              short: 1,
            },
      title: t('shortForms.view.ordered'),
      percent: 100,
      tone: 'done',
    });
  // What a note took out, of all the rows; an invoice that takes the goods out itself, and a return, count their own.
  const returnedGoods = record.isReturn === true;
  const delivered =
    returnedGoods || record.updateStock === true
      ? lines.length
      : lines.filter((line) => textOf(line.deliveryNote)).length;
  const whole = delivered >= lines.length;
  if (note?.id || record.updateStock === true)
    steps.push({
      key: 'delivery',
      icon: <Truck aria-hidden />,
      label: t('shortForms.view.delivery'),
      link:
        noteHeads.length > 1
          ? {
              text: linksTo(DELIVERY_PATH, noteHeads),
              tone: 'plain',
              short: noteHeads.length,
            }
          : note?.id
            ? {
                text: note.number ?? '',
                to: `${DELIVERY_PATH}/${encodeURIComponent(note.id)}`,
              }
            : { text: t('shortForms.view.byInvoice'), tone: 'plain' },
      title: whole
        ? t('shortForms.view.wholeItems', {
            count: returnedGoods
              ? (takenBack?.length ?? lines.length)
              : lines.length,
          })
        : t('shortForms.view.partLines', {
            done: delivered,
            total: lines.length,
          }),
      percent: whole ? 100 : Math.round((delivered / lines.length) * 100),
      tone: whole ? 'done' : 'part',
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
        due <= 0 && returnedOff > 0
          ? undefined
          : due <= 0
            ? { text: t('shortForms.view.collectedAll'), tone: 'plain' }
            : collected > 0
              ? undefined
              : { text: t('shortForms.view.notCollected'), tone: 'danger' },
      title: number(collected),
      aside:
        [
          returnedOff > 0
            ? t('shortForms.view.returnedOffAmount', {
                amount: number(returnedOff),
              })
            : '',
          due > 0 ? t('shortForms.view.rest', { amount: number(due) }) : '',
        ]
          .filter(Boolean)
          .join(', ') || undefined,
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
  // The tax of each line, as the books worked it out (rows are counted from 1).
  const lineTaxes =
    (record.lines as Record<string, Record<string, unknown>[]> | undefined)
      ?.itemWiseTaxDetails ?? [];
  const taxOf = (line: Line): number => {
    const row = String(lines.indexOf(line) + 1);
    return lineTaxes
      .filter((detail) => textOf(detail.itemRow) === row)
      .reduce((sum, detail) => sum + numberOf(detail.amount), 0);
  };
  const noTax = t('shortForms.view.noTax');
  const tax = documentTax(page, number, noTax);
  // A line that shows its tax by name ("Không chịu thuế GTGT") needs the wide column (#282).
  const wordedTax = lines.some(
    (line, index) =>
      textOf(line.itemTaxTemplate) !== '' &&
      savedLineTax(
        page.bundle.record,
        index,
        refName(page, 'itemTaxTemplate', line.itemTaxTemplate),
        true,
      ).rate === null,
  );
  const taxWidth =
    wordedTax ||
    (tax === noTax && lines.every((line) => !textOf(line.itemTaxTemplate)))
      ? 'var(--col-tax-view,136px)'
      : 'var(--col-tax-view,66px)';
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
          figure('tax', t('shortForms.view.tax'), 'text', taxWidth),
          ...(lineTaxes.length
            ? [
                figure(
                  'taxAmount',
                  t('shortForms.view.taxAmount'),
                  'amount',
                  'var(--col-tax-amount,100px)',
                ),
              ]
            : []),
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
        return <b className='font-bold'>{number(line.qty)}</b>;
      case 'uom':
        return uoms.name(line.uom);
      case 'rate':
        return (
          <span className='font-normal'>
            {number(
              numberOf(line.discountPercentage) > 0
                ? numberOf(line.priceListRate) || numberOf(line.rate)
                : numberOf(line.rate),
            )}
          </span>
        );
      case 'discount':
        return numberOf(line.discountPercentage) > 0
          ? number(line.discountPercentage)
          : '';
      case 'tax': {
        const name = refName(page, 'itemTaxTemplate', line.itemTaxTemplate);
        const { rate } = savedLineTax(
          page.bundle.record,
          lines.indexOf(line),
          name,
          textOf(line.itemTaxTemplate) !== '',
        );
        return rate === null ? shortTaxName(name) || tax : `${number(rate)}%`;
      }
      case 'taxAmount':
        return <span className='font-normal'>{number(taxOf(line))}</span>;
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
      {returned && prices && !cancelled ? <ReturnMade page={page} /> : null}
      {prices ? (
        <ShortTotals
          cells={[
            {
              key: 'net',
              label: t('shortForms.view.net'),
              value: number(discount ? discount.goods : net),
            },
            discount && {
              key: 'discount',
              label: discount.percent
                ? `${t(record.applyDiscountOn === 'netTotal' ? 'shortForms.frame.docDiscount' : 'shortForms.frame.docDiscountAfterTax')} ${discount.percent.toLocaleString('vi-VN')}%`
                : t(
                    record.applyDiscountOn === 'netTotal'
                      ? 'shortForms.frame.docDiscount'
                      : 'shortForms.frame.docDiscountAfterTax',
                  ),
              value: number(-discount.off),
            },
            { key: 'tax', label: t('doc.vat'), value: number(grand - net) },
            !returned &&
              !cancelled && {
                key: 'grand',
                label: t('shortForms.view.total'),
                value: number(grand),
              },
            !returned &&
              !cancelled &&
              returnedOff > 0 && {
                key: 'returned',
                label: t('shortForms.view.returnedOff'),
                value: number(returnedOff),
              },
            !returned &&
              !cancelled && {
                key: 'paid',
                label: t('shortForms.view.collected'),
                value: number(collected),
              },
          ]}
          middle={
            returned && !cancelled ? (
              <>
                <span data-short-total-label>
                  {t('shortForms.view.wayBack')}
                </span>
                <b>
                  {t(
                    record.updateOutstandingForSelf === false
                      ? 'shortForms.view.wayDeduct'
                      : due < 0
                        ? 'shortForms.view.wayRefund'
                        : 'shortForms.view.wayDone',
                  )}
                </b>
              </>
            ) : undefined
          }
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
