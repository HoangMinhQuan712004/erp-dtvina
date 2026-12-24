import {
  CHAIN_PATHS,
  useChainHead,
  versionOf,
} from '../../sales/invoice/chain-head.js';
import {
  EINVOICE_MOMENTS,
  formatEinvoiceMoment,
} from '../../sales/invoice/einvoice-view.js';
import { invoiceWord } from '#components/accounting-document/invoice-words';
import { JournalPreview } from '../../sales/invoice/journal-preview.js';
import { PaymentNotice } from '../../sales/invoice/notices.js';
import { ReturnedNotice, ReturnOfNotice } from '../../sales/return/notice.js';
import { StatusBadge } from '#components/status-badge';
import { moneyInWords } from '@erp2/accounting-calc';
import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from 'cn';
import { Link } from 'react-router';
import { dayText } from '#lib/day-text';

import {
  allowCellDetails,
  AllowUpdateBar,
} from '#components/accounting-document/allow-on-submit';
import { AllowRow } from '#components/accounting-document/allow-row';
import { useAllowOnSubmit } from '#components/accounting-document/allow-on-submit-context';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocLines,
  DocMeta,
  DocSection,
  DocView,
  DocumentFrame,
  type DocDetail,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { useCatalogLinks } from '../../catalogs/links.js';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { amountOf } from './calc.js';
import { useListData } from '#hooks/use-list-data';
import { GoodsNotices } from '../../purchasing/invoice/goods.js';
import {
  goodsCell,
  goodsColumns,
  nameBilledColumn,
  useInvoiceGoods,
} from '../../purchasing/invoice/goods-model.js';
import { DueNote } from '../../purchasing/invoice/list-marks.js';
import {
  sourceName,
  usePaySources,
} from '../../purchasing/invoice/pay-sources.js';
import { today } from './draft.js';
import { AssetLink } from '../assets/asset-link.js';
import { readText } from './doc-fields.js';
import { checkConfigOf, type InvoiceKind } from './kinds.js';
import {
  PURCHASE_PLACES,
  SALES_PLACES,
  ROW_PLACES,
  type Cell,
} from './places.js';
import { cellUnit, itemDiffShown, plainDiffShown } from './row-rules.js';
import { chargeLines } from './charges-text.js';
import { DimensionsRead } from '../dimensions/dimensions-read.js';
import { lineDimensionDetails } from '../dimensions/line-dimension-details.js';
import { DimensionValueName } from '../dimensions/dimension-value-name.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { invoiceTotals, shownValue } from './totals.js';
import { goodsCost, IMPORT_HEAD_FIELDS, isImportTaxed } from './import-form.js';
import { ImportTaxSection, StateTaxGroup } from './import-sections.js';
import { useFeatureOff } from '#lib/features';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { QUALITY_KEY } from '../../stock/quality/config.js';
import { useVoucherQuality } from '../../stock/quality/voucher-hook.js';
import {
  QualityBanner,
  QualityCell,
} from '../../stock/quality/voucher-quality.js';

/**
 * An approved or cancelled invoice read on the document frame (docs/design/accounting-ui.md "Làm lại 2"): the meta of a paper
 * invoice, the item table with a click on a row for the rest of its cells, the totals card with what is still owed, and the
 * groups of what is used less, each drawn only when it holds something. Every field `places.ts` puts in a group is drawn
 * here once, when it has a value; nothing is written twice ("mỗi thông tin một lần").
 */

const FLAGS = new Set([
  'isReturn',
  'isDebitNote',
  'setPostingTime',
  'updateOutstandingForSelf',
]);

const ZERO_NOT_SHOWN: ReadonlySet<string> = new Set([
  'writeOffAmount',
  'paidAmount',
  'basePaidAmount',
  'baseWriteOffAmount',
]);

export function InvoiceView({
  kind,
  description,
  draft,
  record,
  refs,
  status,
  strip,
  bar,
  paymentsNode,
}: {
  readonly kind: InvoiceKind;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly record: Readonly<Record<string, unknown>>;
  readonly refs?: CatalogRefs;
  readonly status: string;
  readonly strip?: ReactNode;
  readonly bar?: ReactNode;
  /** The body of the record page's "Thanh toán" tab: the schedule and the advances are drawn into it. */
  readonly paymentsNode?: HTMLElement | null;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const noGroups = useFeatureOff('itemGroup');
  const booksOff = useFeatureOff('accounting');
  const language = i18n.language;
  const values = draft.values;
  const places = kind.key === 'sales' ? SALES_PLACES : PURCHASE_PLACES;
  const itemPlaces =
    kind.key === 'sales' ? ROW_PLACES.salesItems : ROW_PLACES.purchaseItems;
  const taxPlaces =
    kind.key === 'sales' ? ROW_PLACES.salesTaxes : ROW_PLACES.purchaseTaxes;
  const allow = useAllowOnSubmit();
  const { active: dimensions } = useDimensions();
  const cancelled = status === 'cancelled';
  const approved = status === 'approved';
  const moneyFormat = useMemo(
    () => new Intl.NumberFormat(language, { maximumFractionDigits: 6 }),
    [language],
  );
  const money = (value: number): string => moneyFormat.format(value);
  const goods = useInvoiceGoods(
    kind.key === 'purchase' ? String(record.id) : undefined,
  );
  const quality = useVoucherQuality(
    'purchaseInvoice',
    kind.key === 'purchase' ? String(record.id) : undefined,
  );
  const mayInspect = useDocumentCan(QUALITY_KEY, 'create').can;
  const sources = usePaySources(
    kind.key === 'purchase' && values.isPaid === 'true',
  );
  // B17: an amount of a foreign currency invoice carries its code; the company's amount stands under the total.
  const foreignCode =
    values.currency && values.currency !== COMPANY_CURRENCY
      ? values.currency
      : undefined;
  const inCurrency = (text: string): string =>
    foreignCode ? `${text} ${foreignCode}` : text;
  const field = (name: string) =>
    description.fields.find((item) => item.name === name);
  const lineField = (table: string, name: string) =>
    description.lines
      .find((item) => item.key === table)
      ?.fields.find((item) => item.name === name);
  /** "Cách tính thuế và phí": one sentence per line of the server's list, never the raw string. */
  const chargesSentences = (raw: string): ReactNode => {
    const lines = chargeLines(raw, language);
    return lines.length ? (
      <span className='grid gap-0.5'>
        {lines.map((line) => (
          <span key={`${line.item}/${line.tax}`}>
            {t('accountingInvoice.doc.chargesLine', { ...line })}
          </span>
        ))}
      </span>
    ) : (
      ''
    );
  };
  const text = (name: string): string => {
    const found = field(name);
    return readText(found, values[name] ?? '', undefined, language, t, refs);
  };
  const rules = checkConfigOf(kind);
  void rules;

  const links = useCatalogLinks(kind.module);
  const against = values.returnAgainst ?? '';
  const original = useListData<{ data: { number?: string } }>(
    `documents/${kind.type}/records/${encodeURIComponent(against)}`,
    { active: Boolean(against) },
  );
  const againstPath = against
    ? links.recordPath(kind.type, against)
    : undefined;

  const itemRows = draft.lines.items ?? [];
  const taxRows = draft.lines.taxes ?? [];
  const wise = draft.lines.itemWiseTaxDetails ?? [];
  const scheduleRows = draft.lines.paymentSchedule ?? [];
  const advanceRows = draft.lines.advances ?? [];

  const overdue =
    approved &&
    Number(record.outstandingAmount ?? 0) > 0 &&
    Boolean(values.dueDate) &&
    values.dueDate < today();

  // The metas of every group: the fields the places name, each when it has a value, none that another cell already says.
  const metaOf = (
    names: readonly Cell[],
    skip: ReadonlySet<string> = new Set(),
  ): DocMetaItem[] =>
    names.flatMap(([name, surface]) => {
      // An editable field of an approved invoice stands in the head meta, as an input (Frappe's `allow_on_submit`).
      if (allow?.spec.head.some((item) => item.key === name)) return [];
      if (surface === 's' || skip.has(name) || FLAGS.has(name)) return [];
      if (noGroups && name === 'itemGroup') return [];
      const found = field(name);
      if (!found) return [];
      // A zero that only restates "nothing" is not drawn (rule 18): ERPNext shows the write-off and the paid amount only when set.
      if (
        ZERO_NOT_SHOWN.has(name) &&
        !Number(String(values[name] ?? '').replace(/[^\d.-]/gu, ''))
      )
        return [];
      const value =
        found.type === 'boolean'
          ? values[name] === 'true'
            ? t('accountingInvoice.doc.yes')
            : ''
          : name === 'otherChargesCalculation'
            ? chargesSentences(values[name] ?? '')
            : text(name);
      return value
        ? [
            {
              key: name,
              label: t(found.title),
              value,
              span: name === 'otherChargesCalculation' ? 4 : undefined,
            },
          ]
        : [];
    });
  const imported = kind.key === 'purchase' && isImportTaxed(values);
  const taken = new Set([
    // The customs declaration is two facts of the head; its payment stands with the State's taxes.
    ...IMPORT_HEAD_FIELDS,
    kind.party,
    kind.partyName,
    'taxId',
    'addressDisplay',
    'postingDate',
    'postingTime',
    'dueDate',
    'returnAgainst',
    'status',
    'billNo',
    'billDate',
    // Paid at once: the totals card already says how much ("Đã trả ngay").
    ...(values.isPaid === 'true' ? ['paidAmount'] : []),
    // A purchase invoice lists what was filled, not the switches: the paid amount and the goods speak for themselves.
    ...(kind.key === 'purchase' ? ['isPaid', 'updateStock'] : []),
    ...(kind.key === 'purchase' && values.currency === COMPANY_CURRENCY
      ? ['currency']
      : []),
    // The rate is told once, as "1 USD = 25.000 VND", by the cell above.
    'conversionRate',
    // A buying list tells its seller, place and signers once, in the cells beside the date (not again from the places).
    'sellerAddress',
    'sellerIdNumber',
    'sellerPhone',
    'buyingPlace',
    'buyerName',
    'signerName',
  ]);
  const saleOrderHead = useChainHead(
    'salesOrder',
    kind.key === 'sales' ? (values.salesOrder ?? '') : '',
  );
  const returnSummary = useListData<{
    data: { notes?: readonly { id: string; number: string | null }[] };
  }>(
    `sales/returns/summary?type=salesInvoice&id=${encodeURIComponent(typeof record.id === 'string' ? record.id : '')}`,
    {
      active:
        kind.key === 'sales' && record.isReturn === true && Boolean(record.id),
    },
  );
  const saleNoteHead = useChainHead(
    'deliveryNote',
    kind.key === 'sales' ? (values.deliveryNote ?? '') : '',
  );
  const partyName = text(kind.partyName) || text(kind.party) || '';
  const headMeta: DocMetaItem[] = [
    {
      key: 'party',
      label: t(field(kind.party)?.title ?? 'accountingInvoice.columns.party'),
      value: partyName,
      strong: true,
      span: 2,
      sub:
        [
          values.taxId
            ? t('accountingInvoice.partyTaxId', { taxId: values.taxId })
            : '',
          values.addressDisplay ?? '',
        ]
          .filter(Boolean)
          .join('. ') || undefined,
    },
    ...(kind.key === 'purchase'
      ? ([
          {
            key: 'billNo',
            label: t('purchasingScreens.invoice.side.billNo'),
            value: text('billNo'),
          },
          {
            key: 'billDate',
            label: t('purchasingScreens.invoice.side.billDate'),
            value: text('billDate'),
          },
        ] satisfies DocMetaItem[])
      : []),
    ...(foreignCode && amountOf(values.conversionRate)
      ? ([
          {
            key: 'conversionRate',
            label: t(field('conversionRate')?.title ?? ''),
            value: `1 ${foreignCode} = ${money(amountOf(values.conversionRate))} ${COMPANY_CURRENCY}`,
          },
        ] satisfies DocMetaItem[])
      : []),
    {
      key: 'postingDate',
      label:
        kind.key === 'purchase'
          ? t(
              `purchasingScreens.invoice.side.${booksOff ? 'docDate' : 'postingDate'}`,
            )
          : kind.key === 'sales'
            ? t('sales.screens.invoice.head.invoiceDate')
            : t(field('postingDate')?.title ?? ''),
      value: [
        text('postingDate'),
        values.setPostingTime === 'true' ? values.postingTime : '',
      ]
        .filter(Boolean)
        .join(' '),
    },
    // A buying list names its seller (address, identity number, phone) and the place it was bought at beside the date, and the two
    // people who made and signed it with the rest (mock `bang-ke`).
    ...(values.purchaseKind === 'buyingList'
      ? (
          [
            'sellerAddress',
            'sellerIdNumber',
            'sellerPhone',
            'buyingPlace',
            'buyerName',
            'signerName',
          ] as const
        ).flatMap((name): DocMetaItem[] => {
          const found = field(name);
          const value = text(name);
          return found && value
            ? [{ key: name, label: t(found.title), value }]
            : [];
        })
      : []),
    ...(imported
      ? ([
          {
            key: 'customs',
            label: t('accountingInvoice.import.declaration'),
            value: values.customsDeclarationNo
              ? t('accountingInvoice.import.declarationValue', {
                  number: values.customsDeclarationNo,
                  date: text('customsDeclarationDate'),
                })
              : '',
          },
          {
            key: 'customsRate',
            label: t(field('customsExchangeRate')?.title ?? ''),
            value:
              foreignCode && amountOf(values.customsExchangeRate)
                ? money(amountOf(values.customsExchangeRate))
                : '',
          },
        ] satisfies DocMetaItem[])
      : []),
    {
      key: 'dueDate',
      label: t(field('dueDate')?.title ?? ''),
      value: text('dueDate'),
      tone: overdue ? 'danger' : undefined,
    },
    {
      key: 'returnAgainst',
      label: t(field('returnAgainst')?.title ?? ''),
      value: against ? (
        againstPath && original.data?.data.number ? (
          <Link
            to={againstPath}
            // Under a finger the hit area grows to 44px without moving the text.
            className='relative text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-4'
          >
            {original.data.data.number}
          </Link>
        ) : (
          (original.data?.data.number ?? '')
        )
      ) : (
        ''
      ),
    },
    ...metaOf(places.head ?? [], taken),
    ...metaOf(places.paid ?? [], taken).map((item) => {
      if (item.key !== 'paymentSource') return item;
      const source = sources.find((one) => one.id === values.paymentSource);
      return source
        ? {
            ...item,
            value: sourceName(source, t('purchasingScreens.invoice.pay.cash')),
          }
        : item;
    }),
  ];
  // The facts line holds the party and the dates that name the document; every other head field is a row of a group.
  const FACT_KEYS = [
    'party',
    'billNo',
    'billDate',
    'conversionRate',
    'postingDate',
    'returnAgainst',
    'customs',
    'customsRate',
    'sellerAddress',
    'sellerIdNumber',
    'sellerPhone',
    'buyingPlace',
  ];
  // The receipts and orders the rows name stand among the facts, each a link to its page.
  const chain = (key: 'receipt' | 'order', path: string): DocMetaItem[] => {
    const found = new Map(
      (goods?.lines ?? []).flatMap((line) =>
        line[key] ? [[line[key].id, line[key].number] as const] : [],
      ),
    );
    return found.size
      ? [
          {
            key,
            label: t(`purchasingScreens.invoice.facts.${key}`),
            value: (
              <span className='inline-flex flex-wrap gap-x-2'>
                {[...found].map(([id, number]) => (
                  <Link
                    key={id}
                    to={`${path}/${encodeURIComponent(id)}`}
                    className='relative text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-4'
                  >
                    {number}
                  </Link>
                ))}
              </span>
            ),
          },
        ]
      : [];
  };
  const link = (path: string, id: string, number: string): ReactElement => (
    <Link
      to={`${path}/${encodeURIComponent(id)}`}
      className='relative text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-4'
    >
      {number || '…'}
    </Link>
  );
  // Mock hoa-don-da-thu: a sale made from an order or a delivery note says so among the facts, with the day the goods left.
  const saleOrder = kind.key === 'sales' ? (values.salesOrder ?? '') : '';
  const saleNote = kind.key === 'sales' ? (values.deliveryNote ?? '') : '';
  // A return invoice points to the return note that brings the goods back, not to the note it returns (mock: "Phiếu trả hàng").
  const returnNote = returnSummary.data?.data.notes?.[0];
  const saleChain: DocMetaItem[] = [
    ...(kind.key === 'sales' && record.isReturn === true && returnNote
      ? ([
          {
            key: 'saleReturnNote',
            label: t('sales.returns.handling.returnNote'),
            value: link(CHAIN_PATHS.note, returnNote.id, returnNote.number ?? ''),
          },
        ] satisfies DocMetaItem[])
      : saleNote && !(kind.key === 'sales' && record.isReturn === true)
      ? ([
          {
            key: 'saleNote',
            label: t('sales.screens.invoice.chain.note'),
            value: link(CHAIN_PATHS.note, saleNote, saleNoteHead.number),
          },
          ...(saleNoteHead.date
            ? [
                {
                  key: 'saleNoteDate',
                  label: t('sales.screens.invoice.chain.deliveredOn'),
                  value: dayText(saleNoteHead.date),
                },
              ]
            : []),
        ] satisfies DocMetaItem[])
      : []),
    ...(saleOrder
      ? ([
          {
            key: 'saleOrder',
            label: t('sales.screens.invoice.chain.order'),
            value: link(CHAIN_PATHS.order, saleOrder, saleOrderHead.number),
          },
        ] satisfies DocMetaItem[])
      : []),
  ];
  const facts = [
    ...headMeta.filter((item) => FACT_KEYS.includes(item.key)),
    ...saleChain,
    ...chain('receipt', '/purchasing/purchase-receipts'),
    ...chain('order', '/purchasing/purchase-orders'),
  ];
  // Where the money of a purchase paid at once came from stands with the payment.
  const paidFrom =
    kind.key === 'purchase'
      ? headMeta.filter((item) => item.key === 'paymentSource')
      : [];
  const restHead = headMeta.filter(
    (item) =>
      !FACT_KEYS.includes(item.key) &&
      item.key !== 'dueDate' &&
      !paidFrom.includes(item),
  );

  // ---- The item table: seven things a person compares; the rest opens under the row.
  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('accountingInvoice.doc.columns.item'),
      role: 'name',
      // A table too narrow for its columns scrolls sideways with the name kept in sight (coordinator 2026-12-21).
      defaultPinned: true,
    },
    {
      key: 'qty',
      header: t('accountingInvoice.doc.columns.qty'),
      role: 'quantity',
      width: '6rem',
    },
    // The unit has its own column (owner 2026-12-19, record-layout rule 22b); a card says it after the number.
    {
      key: 'uom',
      header: t('accountingInvoice.doc.columns.uom'),
      role: 'text',
      width: 'minmax(4rem,9rem)',
      cardHidden: true,
    },
    {
      key: 'rate',
      header: t('accountingInvoice.doc.columns.rate'),
      role: 'rate',
      width: '8rem',
    },
    {
      key: 'percent',
      header: t('accountingInvoice.doc.columns.percent'),
      role: 'percent',
      width: '5rem',
    },
    {
      key: 'amount',
      header: t('accountingInvoice.doc.columns.amount'),
      role: 'amount',
    },
  ];
  // An invoice (a sale too, mock hoa-don-da-thu) with no discount anywhere shows no column of zeros.
  if (!itemRows.some((row) => amountOf(row.values.discountPercentage)))
    columns.splice(
      columns.findIndex((column) => column.key === 'percent'),
      1,
    );
  const chainColumns = goodsColumns(goods, t);
  // What came and what did not stand after what the invoice says, as in the form.
  const arrived = chainColumns.filter(
    (column) => column.key === 'received' || column.key === 'missing',
  );
  columns.splice(3, 0, ...arrived);
  columns.splice(
    1,
    0,
    ...chainColumns.filter((column) => !arrived.includes(column)),
  );
  nameBilledColumn(columns, chainColumns, t);
  if (quality)
    columns.splice(1, 0, {
      key: 'quality',
      header: t('stockQuality.voucher.column'),
      role: 'text',
      // Shrinks with the pane (a table of seven columns in 780px cut its amount at 1440).
      width: 'minmax(7rem,11rem)',
      card: 'full',
    });
  const cellText = (
    table: 'items' | 'taxes' | 'paymentSchedule' | 'advances',
    row: LineDraft,
    name: string,
  ): string =>
    readText(
      lineField(table, name),
      row.values[name] ?? '',
      cellUnit(table, name, row.values),
      language,
      t,
      refs,
    );
  /** The heading of an editable column: the table's own, the cost centre's where the table does not name it. */
  const columnLabel =
    (table: 'items' | 'taxes') =>
    (column: string): string =>
      t(
        lineField(table, column)?.title ??
          'accountingInvoice.doc.afterApproval.costCenter',
      );
  const stripNames = [
    ...(itemPlaces.strip ?? []),
    ...(itemPlaces.stripDiff ?? []),
  ];
  const readCells = (
    table: 'items' | 'taxes' | 'paymentSchedule',
    row: LineDraft,
    cells: readonly Cell[],
    diff: (name: string, values: Readonly<Record<string, string>>) => boolean,
  ): DocDetail[] => {
    const items = cells.flatMap(([name, surface]): DocMetaItem[] => {
      if (surface === 's') return [];
      const found = lineField(table, name);
      // B20-3: a sold card is named by its number and opens its page (never the id the row holds).
      if (
        table === 'items' &&
        (name === 'asset' || name === 'wipCompositeAsset') &&
        row.values[name]
      )
        return [
          {
            key: name,
            label: t(found?.title ?? 'accounting.assetScreen.title'),
            value: <AssetLink id={row.values[name] ?? ''} />,
          },
        ];
      const value = cellText(table, row, name);
      if (!found || !value || value === 'false') return [];
      if ((surface === 'd' || surface === 'r') && !diff(name, row.values))
        return [];
      return [{ key: name, label: t(found.title), value }];
    });
    return items.map((item): DocDetail => ({
      key: item.key,
      label: typeof item.label === 'string' ? item.label : '',
      kind: 'info',
      value: item.value,
    }));
  };

  /** What an approved invoice's after-approval cells read as text for a person who may not change it. */
  const readAllowed =
    (table: 'items' | 'taxes', row: LineDraft) =>
    (column: string): ReactNode => {
      const cell = allow?.spec.lines[table]?.find(
        (item) => item.key === column,
      );
      if (cell?.kind !== 'extra') return cellText(table, row, column);
      return column === 'project' ? (
        (refs?.project?.[row.values.project ?? '']?.name ??
          row.values.project ??
          '')
      ) : (
        <DimensionValueName
          fieldname={column}
          voucherType={kind.type}
          value={row.values[column] ?? ''}
        />
      );
    };

  const linesSection = (
    <div data-slot='doc-section' className='grid min-w-0 gap-2'>
      {quality ? (
        <QualityBanner
          quality={quality}
          names={(index) => itemRows[index]?.values.itemName ?? ''}
        />
      ) : null}
      <DocLines<LineDraft & { readonly id: string }>
        mode='view'
        rows={itemRows.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        rowLabel={(_row, index) =>
          t('accountingInvoice.doc.items.row', { row: index + 1 })
        }
        rowTitle={(row) =>
          cellText('items', row, 'itemName') ||
          cellText('items', row, 'itemCode')
        }
        renderCell={(row, column, index, surface) => {
          if (column.key === 'quality')
            return quality ? (
              <QualityCell
                quality={quality}
                index={index}
                canCreate={mayInspect}
              />
            ) : null;
          const chain = goodsCell(goods, column.key, row.id, language, t);
          // On the row's first line, beside the arrow and the figures written as plain text.
          if (chain !== undefined)
            return surface === 'table' ? (
              <div className='min-w-0 pt-1.5 leading-5 pointer-coarse:pt-3'>
                {chain}
              </div>
            ) : (
              chain
            );
          if (column.key === 'item')
            return (
              <span
                className={cn(
                  'min-w-0 break-words',
                  surface === 'table' && 'pt-1.5 pointer-coarse:pt-3',
                )}
              >
                {cellText('items', row, 'itemName') ||
                  cellText('items', row, 'itemCode')}
              </span>
            );
          if (column.key === 'uom') return cellText('items', row, 'uom');
          if (column.key === 'qty' && surface === 'table')
            return cellText('items', row, 'qty');
          if (column.key === 'qty')
            return [
              cellText('items', row, 'qty'),
              cellText('items', row, 'uom'),
            ]
              .filter(Boolean)
              .join(' ');
          if (column.key === 'rate') return cellText('items', row, 'rate');
          if (column.key === 'percent')
            return cellText('items', row, 'discountPercentage');
          return cellText('items', row, 'amount');
        }}
        renderDetails={(row) => [
          ...readCells(
            'items',
            row,
            stripNames.filter(
              ([name]) =>
                ![
                  'itemCode',
                  'itemName',
                  'qty',
                  'uom',
                  'rate',
                  'discountPercentage',
                  'amount',
                ].includes(name),
            ),
            (name, rowValues) => itemDiffShown(name, rowValues),
          ),
          ...allowCellDetails(
            allow,
            'items',
            { id: row.id, values: row.values },
            columnLabel('items'),
            readAllowed('items', row),
          ),
          // An approved invoice edits them in the panel's after-approval group (allow_on_submit); the reading stands in
          // for any other state.
          ...(allow?.spec.lines.items?.some((cell) => cell.kind === 'extra')
            ? []
            : lineDimensionDetails(
                row.values,
                kind.type,
                refs?.project?.[row.values.project ?? '']?.name,
                dimensions,
                t,
              )),
        ]}
        onDiscardRow={(row) => allow?.discardRow('items', row.id)}
        detailsLocked={Boolean(allow) && !allow?.canUpdate}
      />
    </div>
  );

  const view = invoiceTotals(kind, values, taxRows, {
    approved,
    view: true,
    waiting: goods?.notOwed,
  });
  const printed = view.total;
  const baseTotal =
    amountOf(values.baseRoundedTotal) || amountOf(values.baseGrandTotal);
  const MONEY_KEYS = ['total', 'netTotal', 'discount', 'taxes', 'rounding'];
  const lineLabel = (line: (typeof view.lines)[number]): string =>
    line.text
      ? line.label
      : invoiceWord(t, kind.key === 'sales', `totals.${line.label}`);
  const dueDate = values.dueDate ?? '';
  const outstandingNow = Number(record.outstandingAmount ?? 0);
  const daysPast = overdue
    ? Math.max(
        1,
        Math.round(
          (Date.parse(today()) - Date.parse(dueDate.slice(0, 10))) / 86_400_000,
        ),
      )
    : 0;
  // "Tiền" and "Thanh toán" stand first in the property column (rules 10-13, 17): each figure once, the progress a thin bar under
  // its row, a deadline past is red and says how many days (the head chip says "Quá hạn" only once).
  const paymentLines = view.lines.filter(
    (line) => !MONEY_KEYS.includes(line.key),
  );
  // Nothing taken off a purchase invoice yet: its total and what is left are one figure.
  const owesAll =
    kind.key === 'purchase' &&
    !paymentLines.length &&
    view.outstanding === printed &&
    printed !== 0;
  // A bảng kê (list of goods bought from people with no invoice) has one figure: what is paid to the seller.
  const isBuyingList =
    kind.key === 'purchase' && values.purchaseKind === 'buyingList';
  // A return invoice of a sale (Bán hàng dot 4): the credit is taken off a debt or paid back, so its figure is not "Còn phải thu"
  // (mock hoa-don-hoa-don-tra: "Trừ vào nợ" / "Hoàn lại", and a group "Hoàn hay trừ" that says which).
  const saleReturn = kind.key === 'sales' && record.isReturn === true;
  const offsetOriginal = saleReturn && record.updateOutstandingForSelf === false;
  const refunded = saleReturn && !offsetOriginal && approved && outstandingNow >= 0;
  const returnHandling = offsetOriginal
    ? 'offset'
    : refunded
      ? 'refunded'
      : 'next';
  const totalsCard = (
    <div id='doc-totals' data-slot='doc-totals'>
      <>
        <PropertyGroup title={t('accountingInvoice.groupMoney')}>
          {foreignCode && baseTotal ? (
            <FigureRow
              label={t(
                imported
                  ? 'accountingInvoice.import.baseAmount'
                  : 'accounting.invoiceFx.baseTotal',
              )}
              value={
                imported
                  ? money(baseTotal)
                  : `${money(baseTotal)} ${COMPANY_CURRENCY}`
              }
            />
          ) : null}
          {kind.key === 'purchase' &&
          !isBuyingList &&
          !view.lines.some((line) => line.key === 'total') ? (
            <FigureRow
              name='goods'
              label={t('purchasingScreens.invoice.side.goods')}
              value={inCurrency(money(amountOf(values.total)))}
            />
          ) : null}
          {view.lines
            .filter(
              (line) =>
                !isBuyingList &&
                MONEY_KEYS.includes(line.key) &&
                !(kind.key === 'purchase' && line.key === 'netTotal'),
            )
            .map((line) => (
              <FigureRow
                key={line.key}
                name={line.key}
                label={lineLabel(line)}
                value={inCurrency(money(shownValue(line)))}
                tone={line.tone}
              />
            ))}
          {isBuyingList ? (
            <FigureRow
              big
              name='grandTotal'
              label={t('purchasingScreens.invoice.buyingList.payTo')}
              value={inCurrency(money(printed))}
            />
          ) : owesAll ? (
            <FigureRow
              big
              name='outstanding'
              label={t('purchasingScreens.invoice.side.owed')}
              value={inCurrency(money(printed))}
            />
          ) : (
            <FigureRow
              big
              name='grandTotal'
              label={t(
                imported
                  ? 'accountingInvoice.import.payable'
                  : saleReturn
                    ? refunded
                      ? 'sales.returns.handling.headRefund'
                      : 'sales.returns.handling.headDeduct'
                    : kind.key === 'sales' && view.head === 'payable'
                      ? 'sales.screens.invoice.totals.receivable'
                    : `accountingInvoice.doc.totalHead.${view.head}`,
              )}
              value={inCurrency(money(printed))}
            />
          )}
          {kind.key === 'purchase' ? null : (
            <p
              data-slot='doc-totals-words'
              className='text-[12px] leading-5 text-muted-foreground'
            >
              {t('doc.totals.words', {
                words: moneyInWords(
                  Math.abs(printed),
                  values.currency || 'VND',
                ),
              })}
            </p>
          )}
        </PropertyGroup>
      </>
      {saleReturn && approved ? (
        <PropertyGroup title={t('sales.returns.handling.title')}>
          <ReadRow name='returnHandling' label={t('sales.returns.handling.how')}>
            {t(`sales.returns.handling.${returnHandling}`)}
          </ReadRow>
          {returnHandling === 'next' ? (
            <p className='text-12 text-muted-foreground'>
              {t('sales.returns.handling.hint')}
            </p>
          ) : null}
        </PropertyGroup>
      ) : null}
      {imported ? (
        <StateTaxGroup draft={draft}>
          {['importVatPaidDate', 'importTaxReceiptNo'].map((name) =>
            allow?.spec.head.some((item) => item.key === name) ? (
              <AllowRow key={name} name={name} read={() => text(name)} />
            ) : values[name] ? (
              <ReadRow
                key={name}
                name={name}
                label={t(field(name)?.title ?? '')}
              >
                {text(name)}
              </ReadRow>
            ) : null,
          )}
        </StateTaxGroup>
      ) : null}
      <PropertyGroup
        title={t('accountingInvoice.groupPaid')}
        empty={
          saleReturn ||
          (!paymentLines.length &&
            !paidFrom.length &&
            view.outstanding === undefined &&
            !(dueDate && outstandingNow > 0))
        }
      >
        {paymentLines.map((line) => (
          <FigureRow
            key={line.key}
            name={line.key}
            label={lineLabel(line)}
            value={inCurrency(money(shownValue(line)))}
            tone={line.tone}
          />
        ))}
        {paidFrom.map((item) => (
          <ReadRow key={item.key} name={item.key} label={item.label}>
            {item.value}
          </ReadRow>
        ))}
        {view.progress === undefined ? null : (
          <div
            role='progressbar'
            aria-label={t('accountingInvoice.doc.progressPaid', {
              percent: Math.round(view.progress * 100),
            })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.progress * 100)}
            className='h-1.5 overflow-hidden rounded-full bg-muted'
          >
            <div
              className={cn(
                'h-full rounded-full',
                overdue ? 'bg-bar-late' : 'bg-bar-partial',
              )}
              style={{ width: `${view.progress * 100}%` }}
            />
          </div>
        )}
        {view.outstanding === undefined || owesAll || isBuyingList ? null : (
          <FigureRow
            big
            name='outstanding'
            label={t(
              kind.key === 'purchase'
                ? 'purchasingScreens.invoice.side.owed'
                : kind.key === 'sales'
                  ? 'sales.screens.invoice.totals.receivable'
                  : 'accountingInvoice.totals.outstanding',
            )}
            value={inCurrency(money(view.outstanding))}
          />
        )}
        {dueDate && outstandingNow > 0 ? (
          <ReadRow
            name='dueDate'
            label={
              kind.key === 'purchase'
                ? t('purchasingScreens.invoice.side.dueDate')
                : kind.key === 'sales'
                  ? t('sales.screens.invoice.head.dueDate')
                  : t(
                      field('dueDate')?.title ??
                        'accountingInvoice.columns.dueDate',
                    )
            }
          >
            <span className={cn(overdue && 'text-destructive')}>
              {text('dueDate')}
            </span>
            {kind.key === 'purchase' ? (
              <DueNote record={record} />
            ) : overdue ? (
              <span className='block text-[12px] font-normal text-destructive'>
                {t('accountingInvoice.overdueDays', { count: daysPast })}
              </span>
            ) : null}
          </ReadRow>
        ) : null}
      </PropertyGroup>
    </div>
  );

  // ---- The groups after the lines: each drawn only when it holds something.
  const taxColumns: DocLineColumn[] = [
    {
      key: 'description',
      // With Kế toán off the server leaves the account out, and the column is what the row says it is.
      header: lineField('taxes', 'accountHead')
        ? t('accountingInvoice.doc.columns.account')
        : t(lineField('taxes', 'description')?.title ?? ''),
      role: 'name',
    },
    {
      key: 'rate',
      header: t('accountingInvoice.columns.taxRate'),
      role: 'percent',
      width: '5.5rem',
    },
    {
      key: 'taxAmount',
      header: t('accountingInvoice.doc.columns.taxAmount'),
      role: 'amount',
      width: 'minmax(8rem,10rem)',
    },
    {
      key: 'netAmount',
      header: t('accountingInvoice.doc.columns.netAmount'),
      role: 'amount',
      width: 'minmax(8rem,10rem)',
    },
  ];
  const taxFold = taxRows.length ? (
    <DocSection
      key='taxes'
      title={t('accountingInvoice.taxesTitle')}
      count={taxRows.length}
    >
      <div className='grid gap-3'>
        <DocMeta items={metaOf(places.taxes ?? [])} />
        <DocLines<LineDraft & { readonly id: string }>
          mode='view'
          rows={taxRows.map((row) => ({ ...row, id: row.key }))}
          columns={taxColumns}
          rowTitle={(row) =>
            row.values.description || cellText('taxes', row, 'accountHead')
          }
          renderCell={(row, column) =>
            column.key === 'description'
              ? row.values.description || cellText('taxes', row, 'accountHead')
              : cellText('taxes', row, column.key)
          }
          renderDetails={(row) => [
            ...allowCellDetails(
              allow,
              'taxes',
              { id: row.id, values: row.values },
              columnLabel('taxes'),
              readAllowed('taxes', row),
            ),
            // A purchase tax that goes to the cost, not to [25]: said only when it departs from the default (on).
            ...(row.values.vatDeductible === 'false'
              ? [
                  {
                    key: 'vatDeductible',
                    label: t('accountingInvoice.doc.columns.vatDeductible'),
                    kind: 'info' as const,
                    value: t('accountingInvoice.doc.notDeductible'),
                  },
                ]
              : []),
            ...readCells(
              'taxes',
              row,
              [
                ...(taxPlaces.strip ?? []),
                ...(taxPlaces.stripDiff ?? []),
              ].filter(
                ([name]) =>
                  ![
                    'description',
                    'rate',
                    'taxAmount',
                    'netAmount',
                    'accountHead',
                  ].includes(name),
              ),
              (name, rowValues) => plainDiffShown(name, rowValues),
            ),
          ]}
          onDiscardRow={(row) => allow?.discardRow('taxes', row.id)}
          detailsLocked={Boolean(allow) && !allow?.canUpdate}
        />
        {wise.length && !booksOff ? (
          <DocLines<LineDraft & { readonly id: string }>
            mode='view'
            rows={wise.map((row) => ({ ...row, id: row.key }))}
            columns={[
              {
                key: 'itemRow',
                header: t('accountingInvoice.doc.columns.itemRow'),
                role: 'text',
                width: '5rem',
              },
              {
                key: 'taxRow',
                header: t('accountingInvoice.doc.columns.taxRow'),
                role: 'text',
                width: '5rem',
              },
              {
                key: 'rate',
                header: t('accountingInvoice.columns.taxRate'),
                role: 'percent',
                width: '4.5rem',
              },
              // The two figures share what is left, so the header strip runs to the table's edge like every other table.
              {
                key: 'taxableAmount',
                header: t('accountingInvoice.doc.columns.taxable'),
                role: 'amount',
                width: 'minmax(7rem,1fr)',
              },
              {
                key: 'amount',
                header: t('accountingInvoice.columns.taxAmount'),
                role: 'amount',
                width: 'minmax(7rem,1fr)',
              },
            ]}
            renderCell={(row, column) =>
              ['taxableAmount', 'amount'].includes(column.key)
                ? money(amountOf(row.values[column.key]))
                : column.key === 'rate'
                  ? `${row.values.rate ?? ''}%`
                  : (row.values[column.key] ?? '')
            }
          />
        ) : null}
      </div>
    </DocSection>
  ) : null;

  const termsMeta = metaOf(places.terms ?? []);
  // One term is the template's name and the due date the head already says; a table of one row only repeats them. From two
  // terms the table says what each one is due and for how much. A column no row fills is left out.
  const scheduleShown = scheduleRows.length > 1;
  const scheduleColumns = (
    [
      {
        key: 'paymentTerm',
        header: t('accountingInvoice.doc.columns.term'),
        role: 'name',
      },
      {
        key: 'dueDate',
        header: t('accountingInvoice.columns.dueDate'),
        role: 'text',
        width: '8rem',
      },
      {
        key: 'invoicePortion',
        header: t('accountingInvoice.columns.portion'),
        role: 'percent',
        width: '6rem',
      },
      {
        key: 'paymentAmount',
        header: t('accountingInvoice.doc.columns.scheduleAmount'),
        role: 'amount',
      },
      {
        key: 'outstanding',
        header: t('accountingInvoice.doc.columns.left'),
        role: 'amount',
      },
    ] satisfies DocLineColumn[]
  ).filter(
    (column) =>
      column.key !== 'paymentTerm' ||
      scheduleRows.some((row) =>
        cellText('paymentSchedule', row, 'paymentTerm'),
      ),
  );
  // The schedule and the advances are the "Thanh toán" tab's (the template, the switches and the figures stand in the groups).
  const termsFold =
    scheduleShown || advanceRows.length ? (
      <div key='terms' data-slot='invoice-payments' className='grid gap-6'>
        <div className='grid gap-6'>
          {scheduleShown ? (
            <DocSection
              title={t('accountingInvoice.scheduleTitle')}
              count={scheduleRows.length}
            >
              <DocLines<LineDraft & { readonly id: string }>
                mode='view'
                rows={scheduleRows.map((row) => ({ ...row, id: row.key }))}
                columns={scheduleColumns}
                renderCell={(row, column) =>
                  cellText('paymentSchedule', row, column.key)
                }
                renderDetails={(row) =>
                  readCells(
                    'paymentSchedule',
                    row,
                    ROW_PLACES.schedule.strip ?? [],
                    (name, rowValues) => plainDiffShown(name, rowValues),
                  )
                }
              />
            </DocSection>
          ) : null}
          {advanceRows.length ? (
            <DocSection
              title={invoiceWord(t, kind.key === 'sales', 'advancesTitle')}
              count={advanceRows.length}
            >
              <DocLines<LineDraft & { readonly id: string }>
                mode='view'
                rows={advanceRows.map((row) => ({ ...row, id: row.key }))}
                columns={[
                  {
                    key: 'remarks',
                    header: t('accountingInvoice.columns.advanceVoucher'),
                    role: 'name',
                  },
                  {
                    key: 'advanceAmount',
                    header: t('accountingInvoice.doc.columns.advanceAmount'),
                    role: 'amount',
                  },
                  {
                    key: 'allocatedAmount',
                    header: t('accountingInvoice.doc.columns.allocated'),
                    role: 'amount',
                  },
                ]}
                renderCell={(row, column) =>
                  column.key === 'remarks'
                    ? (row.values.remarks ?? '')
                    : cellText('advances', row, column.key)
                }
              />
            </DocSection>
          ) : null}
        </div>
      </div>
    ) : null;

  // ---- The groups of the property column (rules 10-16, 18, 24): each drawn only when it holds something; no fold in the body.
  // The fields ERPNext lets a person change after approval (`allow_on_submit`) stand in their group as inputs; one that is still
  // empty is a dashed box with a hint (rule 15) that turns into the input when it is clicked.
  const ALLOW_GROUP: Readonly<Record<string, 'accounting' | 'other'>> = {
    costCenter: 'accounting',
    additionalDiscountAccount: 'accounting',
    cashBankAccount: 'accounting',
    writeOffAccount: 'accounting',
  };
  const allowRows = (group: 'accounting' | 'other'): ReactElement[] =>
    (allow?.spec.head ?? [])
      .filter(
        (item) =>
          // The payment of the import taxes stands in "Nộp Nhà nước", and only on an invoice that has them.
          !(IMPORT_HEAD_FIELDS as readonly string[]).includes(item.key) &&
          (ALLOW_GROUP[item.key] ??
            (item.kind === 'extra' ? 'accounting' : 'other')) === group,
      )
      .map((item) => (
        <AllowRow
          key={item.key}
          name={item.key}
          hideEmpty={booksOff}
          label={
            kind.key === 'purchase' && item.key === 'costCenter'
              ? t('purchasingScreens.invoice.side.costCenter')
              : undefined
          }
          read={() => text(item.key)}
        />
      ));
  const rowsOf = (
    items: readonly DocMetaItem[],
    wrapLabel = false,
  ): ReactNode =>
    items.map((item) => (
      <ReadRow
        key={item.key}
        name={item.key}
        label={item.label}
        wrapLabel={wrapLabel}
        long={
          item.span === 4 ||
          item.key.endsWith('AddressDisplay') ||
          item.key === 'addressDisplay'
        }
      >
        {item.key === 'einvoiceStatus' && values.einvoiceStatus === 'issued' ? (
          <StatusBadge tone='success'>{item.value}</StatusBadge>
        ) : (
          item.value
        )}
        {item.sub ? (
          <span className='block text-[12px] font-normal text-muted-foreground'>
            {item.sub}
          </span>
        ) : null}
      </ReadRow>
    ));
  const CONTACT = new Set([
    'addressDisplay',
    'contactDisplay',
    'contactMobile',
    'contactEmail',
    'companyAddressDisplay',
    'billingAddressDisplay',
  ]);
  const moreItems = metaOf(places.more ?? [], taken);
  const contactItems = moreItems.filter((item) => CONTACT.has(item.key));
  // A buying list's two people (who made it, who signs for the company) stand in their own "Người" group after the payment, as in
  // the form, and both are always named: an empty signer reads "chưa có" instead of the row going missing.
  const PEOPLE = new Set(['buyerName', 'signerName']);
  const otherItems = [
    ...restHead,
    ...moreItems.filter((item) => !CONTACT.has(item.key)),
    ...metaOf(places.hold ?? [], taken),
  ].filter((item) => !(isBuyingList && PEOPLE.has(item.key)));
  // Which advances are taken is how the invoice was built, not something a buyer reads afterwards.
  const ADVANCE_SWITCHES = new Set([
    'allocateAdvancesAutomatically',
    'onlyIncludeAllocatedPayments',
  ]);
  const termsItems = (
    kind.key === 'purchase'
      ? termsMeta.filter((item) => !ADVANCE_SWITCHES.has(item.key))
      : termsMeta
  ).map((item) =>
    item.key === 'paymentTermsTemplate'
      ? {
          ...item,
          value: (
            <span className='inline-flex items-center justify-end gap-1.5'>
              <span className='inline-flex items-center gap-1 text-[12px] font-normal text-muted-foreground'>
                <Lock aria-hidden className='size-3' />
                {t('accountingInvoice.lockedApproved')}
              </span>
              {item.value}
            </span>
          ),
        }
      : item,
  );
  const dimensionsReading = allow?.spec.head.some(
    (cell) => cell.kind === 'extra',
  ) ? null : (
    <DimensionsRead
      values={draft.values}
      voucherType={kind.type}
      projectName={refs?.project?.[draft.values.project ?? '']?.name}
      render={(items) => <>{rowsOf(items)}</>}
    />
  );
  const purchase = kind.key === 'purchase';
  const booked = [
    ...metaOf(places.accounting ?? [], taken),
    ...metaOf(places.writeOff ?? [], taken),
  ].map((item) =>
    purchase && item.key === 'creditTo'
      ? { ...item, label: t('purchasingScreens.invoice.side.payable') }
      : purchase && item.key === 'costCenter'
        ? { ...item, label: t('purchasingScreens.invoice.side.costCenter') }
        : item,
  );
  // A purchase invoice's remarks are no entry of the books: they stand with "Khác", also with Kế toán off.
  const accountingItems = booked.filter(
    (item) => !purchase || item.key !== 'remarks',
  );
  const remarksItems = booked.filter(
    (item) => purchase && item.key === 'remarks',
  );
  const printItems = metaOf(places.print ?? [], taken);
  // Bán hàng dot 0 and 3: the electronic invoice of an approved sales invoice, in the side column (mock "Hoá đơn điện tử").
  // Mock: one line a fact, label left and value right, the short names of the mock and the moments as "dd/MM/yyyy HH:mm".
  const einvoiceItems = metaOf(places.einvoice ?? [], taken).map((item) => {
    const short = t(`sales.screens.invoice.einvoice.labels.${item.key}`, {
      defaultValue: '',
    });
    return {
      ...item,
      label: short || item.label,
      value:
        EINVOICE_MOMENTS.has(item.key) && typeof item.value === 'string'
        ? formatEinvoiceMoment(item.value)
        : item.value,
    };
  });
  // An account for a write-off or a cash payment that there is none of is not asked for.
  const idle = new Set(
    purchase
      ? [
          ...(Number(values.writeOffAmount) ? [] : ['writeOffAccount']),
          ...(values.isPaid === 'true' ? [] : ['cashBankAccount']),
        ]
      : [],
  );
  // On a purchase invoice the column lists what was filled: no empty "Chọn…" box (`sua-mh2d-1.md` A), except the cost
  // centre, the project and the dimensions, which ERPNext lets a person fill after approval.
  const fillable = new Set(
    allow?.canUpdate
      ? (allow.spec.head ?? [])
          .filter((item) => item.kind === 'extra' || item.key === 'costCenter')
          .map((item) => item.key)
      : [],
  );
  const filled = (name: string): boolean =>
    Boolean(values[name]) && values[name] !== 'false';
  const shownRows = (rows: ReactElement[]): ReactElement[] =>
    rows.filter(
      (row) =>
        !idle.has(String(row.key)) &&
        (!purchase || filled(String(row.key)) || fillable.has(String(row.key))),
    );
  const accountingAllow = shownRows(allowRows('accounting'));
  const groups = (
    <>
      <PropertyGroup
        title={t('sales.screens.invoice.einvoice.title')}
        empty={purchase || !einvoiceItems.length}
      >
        {rowsOf(einvoiceItems, true)}
        <p className='text-12 text-muted-foreground'>
          {t('sales.screens.invoice.einvoice.viewNote')}
        </p>
      </PropertyGroup>
      {purchase || booksOff || cancelled ? null : (
        <JournalPreview
          id={String(record.id)}
          version={versionOf(record.updatedAt)}
          posted
        />
      )}
      <PropertyGroup
        title={t('accountingInvoice.groupTerms')}
        empty={!termsItems.length}
      >
        {rowsOf(termsItems)}
      </PropertyGroup>
      <PropertyGroup
        title={t('accountingInvoice.accountingTitle')}
        empty={
          booksOff ||
          !purchase ||
          (!accountingItems.length &&
            !accountingAllow.length &&
            !draft.values.project &&
            !imported)
        }
      >
        {imported ? (
          <FigureRow
            name='goodsCost'
            label={t('accountingInvoice.import.cost')}
            value={money(goodsCost(draft))}
          />
        ) : null}
        {rowsOf(accountingItems)}
        {accountingAllow}
        {dimensionsReading}
      </PropertyGroup>
      <PropertyGroup
        title={t('accountingInvoice.printTitle')}
        rare={!purchase}
        empty={!printItems.length}
      >
        {rowsOf(printItems)}
      </PropertyGroup>
      <PropertyGroup
        title={t('accountingInvoice.groupOther')}
        empty={
          !otherItems.length &&
          !remarksItems.length &&
          (purchase ? !shownRows(allowRows('other')).length : !allow) &&
          (purchase ||
            booksOff ||
            (!accountingItems.length &&
              !accountingAllow.length &&
              !draft.values.project))
        }
      >
        {rowsOf(otherItems)}
        {rowsOf(remarksItems)}
        {shownRows(allowRows('other'))}
        {/* Mock hoa-don-*: a sale has no "Kế toán" group; its rows stand here. */}
        {purchase || booksOff ? null : (
          <>
            {rowsOf(accountingItems)}
            {accountingAllow}
            {dimensionsReading}
          </>
        )}
      </PropertyGroup>
      <PropertyGroup
        title={t('accountingInvoice.groupContact')}
        empty={!contactItems.length}
      >
        {rowsOf(contactItems)}
      </PropertyGroup>
    </>
  );

  return (
    <DocumentFrame
      totalsWide
      placement='page'
      strip={
        <>
          {strip}
          {goods ? (
            <div className='mb-4 empty:hidden'>
              <GoodsNotices
                goods={goods}
                recordId={String(record.id)}
                draft={draft}
                nameOf={(id) =>
                  itemRows.find((row) => row.key === id)?.values.itemName ?? ''
                }
                unitOf={(id) => {
                  const uom = itemRows.find((row) => row.key === id)?.values
                    .uom;
                  return refs?.uom?.[uom ?? '']?.name ?? uom ?? '';
                }}
              />
            </div>
          ) : null}
        </>
      }
      top={
        <DocView
          facts
          cancelled={
            cancelled
              ? t(
                  booksOff
                    ? 'accountingInvoice.doc.cancelledNoBooks'
                    : 'accountingInvoice.doc.cancelled',
                )
              : undefined
          }
          meta={facts}
        />
      }
      lines={
        <>
          {/* Bán hàng dot 4: what the return returns, or what came back of this invoice. */}
          {purchase ? null : record.isReturn === true && record.returnAgainst ? (
            <ReturnOfNotice
              type='salesInvoice'
              id={String(record.id)}
              record={record}
            />
          ) : Number(record.progressReturned) > 0 ? (
            <ReturnedNotice
              type='salesInvoice'
              id={String(record.id)}
              percent={Number(record.progressReturned)}
            />
          ) : null}
          {purchase || cancelled ? null : (
            <div className='mb-4 empty:hidden'>
              <PaymentNotice
                id={String(record.id)}
                version={versionOf(record.updatedAt)}
              />
            </div>
          )}
          {linesSection}
          {imported ? <ImportTaxSection draft={draft} /> : null}
          {taxFold}
          {paymentsNode ? null : termsFold}
          {paymentsNode ? createPortal(termsFold, paymentsNode) : null}
        </>
      }
      totals={totalsCard}
      after={groups}
      bar={bar ?? <AllowUpdateBar />}
    />
  );
}
