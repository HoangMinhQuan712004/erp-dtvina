import { useApiClient } from '@nocobase/app-client';
import { invoiceWord } from '#components/accounting-document/invoice-words';
import { moneyInWords } from '@erp2/accounting-calc';
import { useTranslation } from '@nocobase/i18n/client';
import { Info, Lock, Plus } from 'lucide-react';
import { createPortal } from 'react-dom';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import { Link } from 'react-router';

import { useAccountingControls } from '#components/accounting-document/frozen-controls';
import { frozenNotes } from '#components/accounting-document/frozen-notes';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocSection,
  DocumentFrame,
  LockedDate,
  type DocError,
  type DocLineColumn,
  useOpenRowControl,
} from '#components/document-form';
import { DatePicker } from '#components/date-picker';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { useBuyingReads, useSellingReads } from '#hooks/use-buying-reads';
import { useRateDateNote } from '#hooks/use-exchange-rate';

import { useFeatureOff, useTypeClosed } from '#lib/features';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { QUALITY_KEY } from '../../stock/quality/config.js';
import { useVoucherQuality } from '../../stock/quality/voucher-hook.js';
import {
  QualityBanner,
  QualityCell,
} from '../../stock/quality/voucher-quality.js';

import { useIsMobile } from '#hooks/use-mobile';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import {
  useDimensionDefaults,
  useDimensions,
} from '../dimensions/use-dimensions.js';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { CutText } from '#components/cut-text';
import { useCatalogLinks } from '../../catalogs/links.js';
import { BAND_FRAME, BAND_ROW } from '../band-grid.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { amountOf, plain } from './calc.js';
import { readText, useFieldKit, type FieldKit } from './doc-fields.js';
import { DocCurrencyProvider } from '#hooks/doc-currency';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useInvoiceEngine, useInvoiceSettings } from './engine.js';
import {
  checkConfigOf,
  hasSchedule,
  itemsSpec,
  taxesSpec,
  type InvoiceKind,
} from './kinds.js';
import { invoiceTotals, shownValue } from './totals.js';
import { useLinkTitles } from '../line-title.js';
import { goodsCost, isImportTaxed } from './import-form.js';
import { GoodsNotices } from '../../purchasing/invoice/goods.js';
import { InvoiceShort } from '../../purchasing/invoice/invoice-short.js';
import { usesShortInvoice } from '../../purchasing/invoice/invoice-short-model.js';
import {
  goodsCell,
  goodsColumns,
  nameBilledColumn,
  useInvoiceGoods,
} from '../../purchasing/invoice/goods-model.js';
import { PayNowGroup } from '../../purchasing/invoice/pay-now.js';
import { JournalPreview } from '../../sales/invoice/journal-preview.js';
import { SalePayNow } from '../../sales/invoice/pay-now.js';
import {
  SourcesFromAddress,
  TakeSources,
} from '../../purchasing/invoice/sources.js';
import {
  AdvanceRow,
  AdvanceHeld,
  EntriesPreview,
  PurchaseMoney,
} from '../../purchasing/invoice/side-groups.js';
import { OptionalField } from '../../purchasing/invoice/side-optional.js';
import { SourceFacts } from '../../purchasing/invoice/source-facts.js';
import { ChainFacts } from '../../sales/invoice/chain-facts.js';
import {
  CHAIN_PATHS,
  useChainHead,
  versionOf,
} from '../../sales/invoice/chain-head.js';
import { useDeliveryContext } from '../../sales/selling/use-delivery-context.js';
import { InvoiceNotices } from '../../sales/invoice/notices.js';
import { InvoiceShortSale } from '../../sales/invoice/short/invoice-short-sale.js';
import { usesShortSale } from '../../sales/invoice/short/model.js';
import { ShortSources } from '../../sales/invoice/short/source-dialog.js';
import {
  SalesSourcesFromAddress,
  TakeSalesSources,
} from '../../sales/invoice/sources.js';
import {
  CashWarning,
  LockedNote,
  NoTaxNote,
  SellerFacts,
  SellerField,
} from '../../purchasing/invoice/buying-list.js';
import {
  useBuyingListLock,
  useCashWarning,
} from '../../purchasing/invoice/buying-list-model.js';
import { usePaySources } from '../../purchasing/invoice/pay-sources.js';
import { OptionalRow } from '../../purchasing/optional-row.js';
import {
  CustomsSection,
  ImportSwitch,
  ImportTaxSection,
  StateTaxGroup,
} from './import-sections.js';

/**
 * On a phone a purchase invoice's head stands two to a row, the supplier on a row of its own (mock, 390). A long label
 * wraps, and the boxes of one row stay level.
 */
const PHONE_PAIRS =
  '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:items-end @max-[30rem]/band:[&>[data-band-wide]]:col-span-2 @max-[30rem]/band:[&_label]:whitespace-normal @max-[30rem]/band:[&_label_*]:whitespace-normal';

/** Five fields of a direct purchase stand in one row from 44rem, at 1024 as at 1440 (mock). */
const PURCHASE_ROW =
  '@min-[44rem]/band:items-end @min-[44rem]/band:[&>*]:min-w-28! @min-[44rem]/band:[&>*]:basis-28! @min-[44rem]/band:[&>[data-band-wide]]:min-w-48! @min-[44rem]/band:[&>[data-band-wide]]:basis-48!';

/**
 * A sales invoice in a pane of 30–44rem (a narrow drawer, a tablet): the customer on a row of its own, then the two dates
 * and the stock switch in one, so the switch never stands alone under the boxes (owner 2026-12-22).
 */
const SALE_ROW =
  '@min-[30rem]/band:@max-[44rem]/band:[&>[data-band-wide]]:basis-full! @min-[30rem]/band:@max-[44rem]/band:[&>*]:min-w-36! @min-[30rem]/band:@max-[44rem]/band:[&>*]:basis-36! @min-[30rem]/band:@max-[44rem]/band:[&>[data-slot=stock-switch]]:self-end';

/** The accounts of a purchase invoice are read through Mua hàng: a buyer has no access to the chart. */
const purchasingAccountPath = (catalog: string, id: string) =>
  catalog === 'account'
    ? `purchasing/accounts/${encodeURIComponent(id)}`
    : undefined;

/**
 * The invoice's form on the shared document frame (docs/design/accounting-ui.md "Làm lại 2", "Hoá đơn bán", "Hoá đơn mua"): the
 * kind picker and the head's grid, the item table edited in place, the totals card (a right column from 64rem of pane, under
 * the table below), the folds of what is used less (taxes, terms and advances, write-off, accounting, more), the save bar.
 * `places.ts` lists where every stage-1 field stands; `kinds.ts` says when each shows or is asked for; `engine.ts` works the
 * figures out after every change. The same component draws a new invoice and an edited draft.
 */

export interface InvoiceFormProps {
  readonly kind: InvoiceKind;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange: (
    draft: CatalogDraft,
    work: { readonly before: CatalogDraft },
  ) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  /** The saved invoice; empty for a new one (the advances come from the saved one). */
  readonly recordId?: string;
  /** The server's saved record, for what only it works out. */
  readonly saved?: Readonly<Record<string, unknown>>;
  readonly autoFocus?: string;
  /** Above the body: the credit strip, the due-date reminder. */
  readonly strip?: ReactNode;
  /** The bar at the foot. */
  readonly save: {
    readonly primary: {
      readonly label: string;
      readonly onSelect: () => void;
      readonly shortcut?: string;
      /** `outline` while the head holds the one bold button. */
      readonly variant?: 'outline';
    };
    readonly busy?: boolean;
    readonly edited: number;
    /** A saved draft shows the bar after the first change only (a phone's send step or an error keeps it). */
    readonly afterFirstEdit?: boolean;
    readonly onDiscard?: () => void;
    /** The page already binds Ctrl S (a record page does): the bar only writes the key. */
    readonly pageSaves?: boolean;
    /** On a phone a purchase draft's send step stands in the bar beside "Lưu nháp". */
    readonly send?: {
      readonly label: string;
      readonly onSelect: () => void;
      readonly disabled?: boolean;
    };
  };
  /** A failure the server gave in words (not at a cell). */
  readonly failure?: string;
  /**
   * The body of the record page's "Thanh toán" tab: the payment schedule and the advances are drawn into it (the form state stays
   * here). Without it (a create page has no tabs) they stand under the tax lines.
   */
  readonly paymentsNode?: HTMLElement | null;
}

/** The number of one delivery note, for the note column that shows when the rows come from several notes. */
function NoteNumber({ id }: { id: string }): ReactElement {
  const head = useChainHead('deliveryNote', id);
  return <>{head.number || '…'}</>;
}

function useMoney(): (value: number) => string {
  const { i18n } = useTranslation();
  const format = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }),
    [i18n.language],
  );
  return (value) => format.format(value);
}

/** "Trả hàng cho hoá đơn HDB-…": the invoice a return or a debit note is against, as a link (it is never typed in). */
export function AgainstValue({
  kind,
  id,
}: {
  readonly kind: InvoiceKind;
  readonly id: string;
}): ReactElement | null {
  const links = useCatalogLinks(kind.module);
  const original = useListData<{ data: { number?: string } }>(
    `documents/${kind.type}/records/${encodeURIComponent(id)}`,
    { active: Boolean(id) },
  );
  if (!id) return null;
  const number = original.data?.data.number ?? '';
  const path = links.recordPath(kind.type, id);
  return path && number ? (
    <Link
      to={path}
      className='inline-flex min-h-8 items-center text-sm font-medium underline underline-offset-4 pointer-coarse:min-h-11'
    >
      {number}
    </Link>
  ) : (
    <span className='inline-flex min-h-8 items-center text-sm font-medium'>
      {number}
    </span>
  );
}

/**
 * The width of the column the tables sit in. `DocLines` decides table or cards from the whole pane, but beside the totals
 * column (from 64rem of pane) the tables have 20rem less than that, so the form asks its own column: a table whose columns
 * cannot fit is drawn as cards instead of being cut at its right edge (`layoutFor`).
 */
function useColumnWidth(): {
  readonly attach: (node: HTMLElement | null) => void;
  readonly layoutFor: (need: number) => 'table' | 'card';
} {
  const [width, setWidth] = useState(0);
  const [node, setNode] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!node) return;
    const measure = (): void => setWidth(node.clientWidth);
    // A measurement of the DOM node, which is what an effect is for: the first read must land before paint.

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return {
    attach: setNode,
    // Not measured yet (a test, the first paint): the table, as `DocLines` itself would.
    layoutFor: (need) => (width === 0 || width >= need ? 'table' : 'card'),
  };
}

/** The links the form only reads (the party's territory and group): a new form holds their ids, never shown as a code. */
const READ_LINKS = ['territory', 'customerGroup', 'supplierGroup', 'company'];

/**
 * The names of the links a form holds as ids (a new invoice has no bundle of names): read once each, and added to the refs
 * the rest of the form reads. Until a name arrives the cell is left out (rule "no raw code"), never drawn as the id.
 */
function useNamedLinks(
  description: DocumentTypeDescription,
  values: Readonly<Record<string, string>>,
  refs: CatalogRefs | undefined,
  names: readonly string[],
): CatalogRefs | undefined {
  const api = useApiClient();
  const [found, setFound] = useState<
    Record<string, Record<string, CatalogRefs[string][string]>>
  >({});
  const wanted = names
    .flatMap((name) => {
      const field = description.fields.find((item) => item.name === name);
      const value = values[name];
      return field?.type === 'catalog' &&
        field.catalog &&
        value &&
        !refs?.[field.catalog]?.[value] &&
        !found[field.catalog]?.[value]
        ? [`${field.catalog}/${value}`]
        : [];
    })
    .join(',');
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    for (const key of wanted.split(',')) {
      const at = key.indexOf('/');
      const catalog = key.slice(0, at);
      const id = key.slice(at + 1);
      void api
        .request<{ data: Record<string, unknown> }>({
          path: `documents/${catalog}/records/${encodeURIComponent(id)}`,
        })
        .then((answer) => {
          if (!live) return;
          const row = answer.data;
          const name = typeof row.name === 'string' ? row.name : '';
          if (!name) return;
          setFound((held) => ({
            ...held,
            [catalog]: {
              ...held[catalog],
              [id]: {
                code: typeof row.code === 'string' ? row.code : '',
                name,
                active: row.active !== false,
              },
            },
          }));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [wanted, api]);
  return useMemo(() => {
    if (!Object.keys(found).length) return refs;
    const merged: Record<
      string,
      Record<string, CatalogRefs[string][string]>
    > = {};
    for (const [catalog, rows] of Object.entries(refs ?? {}))
      merged[catalog] = { ...rows };
    for (const [catalog, rows] of Object.entries(found))
      merged[catalog] = { ...rows, ...merged[catalog] };
    return merged;
  }, [refs, found]);
}

const newTaxValues = (kind: InvoiceKind): Record<string, string> => {
  const made = taxesSpec(kind).newLine;
  return typeof made === 'object' ? { ...made } : {};
};

const rowKey = (): string =>
  `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function InvoiceForm({
  kind,
  description,
  draft,
  onChange,
  problems,
  refs: known,
  idPrefix,
  recordId,
  saved,
  autoFocus,
  strip,
  paymentsNode,
  save,
  failure,
}: InvoiceFormProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const refs = useNamedLinks(description, draft.values, known, READ_LINKS);
  const money = useMoney();
  const { settings, company } = useInvoiceSettings(kind);
  const booksOff = useFeatureOff('accounting');
  // A project that asks for the least (`fullEntry`, server/features/manifest.ts): the boxes it hides leave through the description;
  // what this form draws by itself asks here.
  const shortEntry = useFeatureOff('fullEntry');
  const vatLabel = shortEntry ? t('doc.vat') : undefined;
  const buyingReads = useBuyingReads();
  const sellingReads = useSellingReads();
  const viaBuying = kind.key === 'purchase' && buyingReads === 'purchasing';
  const viaSales = kind.key === 'sales' && sellingReads === 'sales';
  const engine = useInvoiceEngine({ kind, draft, onChange, settings, company });
  const controls = useAccountingControls();
  const values = draft.values;
  const parent = useMemo(
    () => ({
      ...values,
      discountsAndMargin: settings.enableDiscountsAndMargin ? 'true' : '',
      discountAccounting: settings.enableDiscountAccounting ? 'true' : '',
    }),
    [
      values,
      settings.enableDiscountsAndMargin,
      settings.enableDiscountAccounting,
    ],
  );
  // Bán hàng dot 6: how many places the company sells from (one place needs no question on the invoice).
  // With the switch "Địa điểm kinh doanh" off the type is closed and its path answers 404: it is not asked.
  const locationsClosed = useTypeClosed('businessLocation');
  const locations =
    useListData<{ data: { total?: number } }>(
      'documents/businessLocation/records?limit=1',
      { active: kind.key === 'sales' && !locationsClosed },
    ).data?.data.total ?? 0;
  // Bán hàng dot 6: a saved invoice says it (`taxMode`); a new one follows the company's method (the server sets `taxMode` from it on save).
  const plainTax =
    kind.key === 'sales' &&
    (values.taxMode === 'plain' ||
      (!values.taxMode && company.vatMethod === 'direct'));
  const kit = useFieldKit({
    kind,
    description,
    draft,
    onChange: engine.change,
    problems,
    refs,
    idPrefix,
    parent,
    autoFocus,
    latest: engine.latest,
  });
  const rateDate = useRateDateNote({
    // Nothing is asked until the person's right to the accounting routes is known.
    from:
      (kind.key === 'purchase' && buyingReads === 'pending') ||
      (kind.key === 'sales' && sellingReads === 'pending')
        ? undefined
        : values.currency,
    buying: viaBuying,
    selling: viaSales,
    to: COMPANY_CURRENCY,
    date: values.postingDate,
    value: values.conversionRate,
    forType: kind.type,
    side: kind.key === 'sales' ? 'forSelling' : 'forBuying',
  });
  const { active: dimensionList, enabled: dimensionsOn } = useDimensions();
  useDimensionDefaults({
    isNew: !recordId,
    values: kit.values,
    hasCell: (name) => Boolean(kit.field(name)),
    set: kit.set,
  });
  const { attach: attachColumn, layoutFor } = useColumnWidth();
  const rules = checkConfigOf(kind).lineRules ?? {};
  // Held outside the form: choosing a line or moving the panel does not draw the form (doc-lines.tsx, `OpenRowControl`).
  const openRow = useOpenRowControl();
  const [advanceBusy, setAdvanceBusy] = useState(false);
  const [advanceNote, setAdvanceNote] = useState<string>();
  const purchase = kind.key === 'purchase';
  // Imported goods: the customs declaration and the import taxes (nhap-khau.md 3).
  const imported = purchase && isImportTaxed(draft.values);
  const itemRows = useMemo(() => draft.lines.items ?? [], [draft.lines.items]);
  const taxRows = draft.lines.taxes ?? [];
  const goods = useInvoiceGoods(purchase ? recordId : undefined);
  // K57c: the quality inspection of the rows of a purchase invoice that brings goods in (none while the switch is off).
  const quality = useVoucherQuality(
    'purchaseInvoice',
    purchase ? recordId : undefined,
  );
  const mayInspect = useDocumentCan(QUALITY_KEY, 'create').can;
  // The tax row's panel is headed by its tax account, also one just picked on a draft (not in the form's refs yet).
  const taxTitle = useLinkTitles(
    refs,
    taxRows.map((row) => ({
      field: kit.lineField('taxes', 'accountHead'),
      value: row.values.accountHead,
    })),
    kind.key === 'purchase' ? purchasingAccountPath : undefined,
  );
  const wise = draft.lines.itemWiseTaxDetails ?? [];
  const scheduled = hasSchedule(kind, values);
  const language = i18n.language;

  // ---- The problems as the strip's links and the rows' lines.
  const errors = useMemo<DocError[]>(() => {
    const list: DocError[] = [];
    for (const [path, text] of Object.entries(problems)) {
      const line = /^lines\.(\w+)\.(\d+)\.(\w+)$/u.exec(path);
      if (line) {
        const [, table = '', index = '0', name = ''] = line;
        const row = (draft.lines[table] ?? [])[Number(index)];
        const field = description.lines
          .find((item) => item.key === table)
          ?.fields.find((item) => item.name === name);
        list.push({
          field: row ? row.key : path,
          label: `${t(`accountingInvoice.doc.rowOf.${table}`, {
            defaultValue: t('accountingInvoice.doc.row'),
            row: Number(index) + 1,
          })}: ${field ? t(field.title).toLocaleLowerCase(language) : name}, ${text}`,
          reveal: () => {
            if (table === 'items' && row) openRow.set(row.key);
          },
        });
        continue;
      }
      const field = kit.field(path);
      list.push({
        field: path,
        label:
          path === 'discountAmount'
            ? text
            : `${field ? t(field.title) : path}: ${text}`,
      });
    }
    return list;
  }, [problems, draft.lines, description.lines, kit, t, language, openRow]);

  const rowErrors = useMemo(() => {
    const result: Record<string, string> = {};
    for (const [path, text] of Object.entries(problems)) {
      const line = /^lines\.items\.(\d+)\./u.exec(path);
      const row = line ? itemRows[Number(line[1])] : undefined;
      if (row && !result[row.key]) result[row.key] = text;
    }
    return result;
  }, [problems, itemRows]);
  // Every problem of an item row (not only the first one `rowErrors` shows): a cell that turns red or clean is a change of the
  // row, and the row's last place matters to its quantity box (Tab in the last row adds a line).
  const itemProblems = useMemo(() => {
    const result: Record<number, string> = {};
    for (const [path, text] of Object.entries(problems)) {
      const line = /^lines\.items\.(\d+)\.(\w+)$/u.exec(path);
      if (line)
        result[Number(line[1])] =
          `${result[Number(line[1])] ?? ''}${line[2]}:${text}\u0001`;
    }
    return result;
  }, [problems]);
  const rowDep = (_row: unknown, index: number): string =>
    `${index === itemRows.length - 1}|${itemProblems[index] ?? ''}`;
  // The assets the lines hold, empty ones left out, so adding an empty line does not change it (a join over every line gave a
  // new text for each added line, and every old line drew again).
  const assetsHeld = itemRows
    .map((row) => row.values.asset ?? '')
    .filter(Boolean)
    .join('\u0001');

  const failed = (names: readonly string[]): boolean =>
    names.some((name) => Boolean(problems[name]));

  // ---- Kind picker: sales / return / debit note are one invoice with flags.
  // Application change (docs/design/mua-hang-ui.md 13): a fourth form of the purchase invoice, the buying list. It is offered
  // only while the item "Bảng kê thu mua" is on (the field then exists) and the invoice comes from no order or receipt.
  const buyingListOn =
    kind.key === 'purchase' && Boolean(kit.field('purchaseKind'));
  const buyingList = buyingListOn && values.purchaseKind === 'buyingList';
  const lock = useBuyingListLock(buyingList);
  const phoneView = useIsMobile();
  const cashAnswer = useCashWarning(recordId, saved?.version, buyingList);
  const cashWarned = cashAnswer.warned;
  const bankSources = usePaySources(buyingList);
  // While the choice exists, "Loại" stands in the head: a buying list is chosen there, as the mock shows.
  const kindInHead = (
    v: Readonly<Record<string, string | undefined>>,
  ): boolean =>
    buyingListOn &&
    !itemRows.some(
      (row) => row.values.purchaseOrderItem || row.values.purchaseReceiptItem,
    ) &&
    !v.returnAgainst;
  const fromDocuments = itemRows.some(
    (row) => row.values.purchaseOrderItem || row.values.purchaseReceiptItem,
  );
  const form: 'regular' | 'return' | 'debitNote' | 'buyingList' = buyingList
    ? 'buyingList'
    : values.isDebitNote === 'true'
      ? 'debitNote'
      : values.isReturn === 'true'
        ? 'return'
        : 'regular';
  const pickKind = (next: 'regular' | 'return' | 'debitNote' | 'buyingList') =>
    engine.change({
      ...draft,
      ...(next === 'buyingList'
        ? { lines: { ...draft.lines, taxes: [] } }
        : {}),
      values: {
        ...values,
        ...(buyingListOn
          ? { purchaseKind: next === 'buyingList' ? 'buyingList' : 'invoice' }
          : {}),
        // A buying list is paid at once, in cash unless the person says otherwise, and has no tax.
        ...(next === 'buyingList'
          ? {
              isPaid: 'true',
              paymentSource: values.paymentSource || 'cash',
              taxesAndCharges: '',
              taxCategory: '',
              billNo: '',
              billDate: '',
            }
          : {}),
        isReturn: next === 'return' ? 'true' : 'false',
        ...(kind.forms.includes('debitNote')
          ? { isDebitNote: next === 'debitNote' ? 'true' : 'false' }
          : {}),
        updateOutstandingForSelf:
          next === 'return' && values.returnAgainst ? 'true' : 'false',
      },
    });
  const kinds = [
    ...kind.forms.map((value) => ({
      value: value,
      label: t(
        value === 'regular'
          ? `accountingInvoice.doc.kinds.${kind.key}`
          : `accountingInvoice.doc.kinds.${value}`,
      ),
    })),
    ...(buyingListOn &&
    (buyingList || (!fromDocuments && !values.returnAgainst))
      ? [
          {
            value: 'buyingList',
            label: t('purchasingScreens.invoice.buyingList.kind'),
          },
        ]
      : []),
  ];

  // ---- The item table.
  const itemSpec = itemsSpec(kind);
  const addItem = (source?: LineDraft): void => {
    // Not the drawn draft: Enter commits the figure in the box and adds the line in the same key, before the form redraws.
    const now = engine.latest();
    const rows = now.lines.items ?? [];
    const start =
      typeof itemSpec.newLine === 'function'
        ? itemSpec.newLine(rows, parent)
        : (itemSpec.newLine ?? {});
    const row: LineDraft = source
      ? { key: rowKey(), values: { ...source.values } }
      : { key: rowKey(), values: { ...start } };
    engine.change({
      ...now,
      lines: { ...now.lines, items: [...rows, row] },
    });
  };
  // Kept between draws: `DocLines` compares it to tell whether an old line must be drawn again (`cellDeps`).
  const itemColumns = useMemo<DocLineColumn[]>(
    () => [
      {
        key: 'item',
        header: t('accountingInvoice.doc.columns.item'),
        role: 'name',
        // The name takes what the input columns leave at 1166px (coordinator 2026-12-08: a money input is never under 7rem, a unit never breaks inside a word), so 9rem here, not 13rem.
        width: 'minmax(9rem,1fr)',
        keepFloor: true,
        // A table too narrow for its columns scrolls sideways with the name kept in sight (coordinator 2026-12-21).
        defaultPinned: true,
      },
      {
        key: 'qty',
        required: true,
        header: t('accountingInvoice.doc.columns.qty'),
        // `rate`, not `quantity`: a card gives the quantity 5.5rem, too little for the number and its unit side by side.
        role: 'rate',
        // The number only in a table (owner 2026-12-19, record-layout rule 22b); the unit is the next column. A card has no
        // columns, so there the unit still follows the number in this cell.
        width: '6rem',
      },
      {
        key: 'uom',
        header: t('accountingInvoice.doc.columns.uom'),
        role: 'text',
        // A usual unit and the picker arrow on one line; a longer unit wraps inside 7.5rem, never inside a word. Not 9rem: at 1440 the idle 9rem left the name picker 69px (ui-audit rule 29).
        width: 'minmax(5.5rem,7.5rem)',
        cardHidden: true,
      },
      {
        key: 'rate',
        header: t('accountingInvoice.doc.columns.rate'),
        role: 'rate',
        // Room for a ten-figure price (13.791.000) in its box; the item's name takes what the other columns leave.
        width: '6rem',
      },
      {
        key: 'percent',
        header: t('accountingInvoice.doc.columns.percent'),
        role: 'percent',
        width: '4rem',
      },
      {
        key: 'amount',
        header: t('accountingInvoice.doc.columns.amount'),
        role: 'amount',
        width: 'minmax(var(--doc-money,5rem),max-content)',
      },
    ],
    [t],
  );
  // The receipt, the ordered price and what has not come stand between the item and its quantity.
  // Mock hoa-don-nhap: a sale has no "CK %" column of its own until a row carries a discount (the rate stays in the row's panel).
  const discounted = itemRows.some((row) =>
    amountOf(row.values.discountPercentage),
  );
  // Mock hoa-don-nhap / hoa-don-kiem-xuat: a sale made from a delivery note names it on each row; one that takes the goods out shows what
  // the warehouse holds beside the quantity.
  const noStock = useFeatureOff('stock');
  // One note for the whole invoice is already in the facts row under the title; the column appears only when rows come from several notes.
  const saleNoteColumn =
    !purchase &&
    new Set(itemRows.map((row) => row.values.deliveryNote).filter(Boolean))
      .size > 1;
  const saleOnHandColumn =
    !purchase && !noStock && values.updateStock === 'true';
  const onHand = useDeliveryContext({
    rows: itemRows,
    warehouse: values.setWarehouse ?? '',
    active: saleOnHandColumn,
  });
  const shownColumns = useMemo<DocLineColumn[]>(() => {
    const extra = goodsColumns(goods, t);
    const plain = discounted
      ? itemColumns
      : itemColumns.filter((column) => column.key !== 'percent');
    // K57c: "Kiểm chất lượng" stands right after the item's name.
    const own: DocLineColumn[] = quality
      ? [
          plain[0],
          {
            key: 'quality',
            header: t('stockQuality.voucher.column'),
            role: 'text',
            width: '11rem',
            card: 'full',
          },
          ...plain.slice(1),
        ]
      : [...plain];
    const sale: DocLineColumn[] = [
      ...(saleNoteColumn
        ? [
            {
              key: 'saleNote',
              header: t('sales.screens.invoice.columns.deliveryNote'),
              role: 'text' as const,
              width: '8.5rem',
              card: 'full' as const,
            },
          ]
        : []),
      ...(saleOnHandColumn
        ? [
            {
              key: 'saleOnHand',
              header: t('sales.screens.invoice.columns.onHand'),
              role: 'rate' as const,
              width: '6rem',
              cardHidden: true,
            },
          ]
        : []),
    ];
    if (sale.length) own.splice(1, 0, ...sale);
    if (!extra.length) return own;
    const [first, ...rest] = own;
    // What came and what did not stand after what the invoice says (mock): "Hoá đơn ghi", "Đã nhận", "Chưa về".
    const after = extra.filter(
      (column) => column.key === 'received' || column.key === 'missing',
    );
    const columns = [
      first,
      ...extra.filter((column) => !after.includes(column)),
      ...rest.flatMap((column) =>
        column.key === 'uom' ? [column, ...after] : [column],
      ),
    ];
    nameBilledColumn(columns, extra, t);
    return columns;
  }, [
    goods,
    itemColumns,
    discounted,
    t,
    quality,
    saleNoteColumn,
    saleOnHandColumn,
  ]);
  const itemHolds = (row: LineDraft, name: string): boolean => {
    const rule = rules.items?.depends?.[name];
    return !rule || kitHolds(rule, row.values, parent);
  };

  /**
   * The dimension and project cells of a line, in its panel (not columns of the table): a cell left empty says what it takes
   * from the head, as `get_gl_dict` does when the ledger line is made.
   */
  const dimensionDetails = (
    table: LineTable,
    row: LineDraft,
    index: number,
  ): DocDetail[] =>
    [
      ...kit.dimensions.map((item) =>
        kit.lineField(table, item.fieldname)
          ? kit.detail(table, row, item.fieldname, index, {
              label: item.label,
              group: t('accountingInvoice.doc.rowGroups.dimensions'),
              emptyText: values[item.fieldname]
                ? t('accounting.dimension.fold.fromHead')
                : undefined,
            })
          : null,
      ),
      kit.projectOn && kit.lineField(table, 'project')
        ? kit.detail(table, row, 'project', index, {
            group: t('accountingInvoice.doc.rowGroups.dimensions'),
          })
        : null,
    ].filter((item): item is DocDetail => item !== null);

  /** The cells of an item row's panel, typed ones first, as the rules let them show. */
  const itemDetails = (row: LineDraft, index: number): DocDetail[] => {
    // K57b: where the goods go, the serials and the dates of the batch they make, in a group of their own that stands after the
    // accounts and tax group; the switches Số sê-ri and Hạn dùng hide the last three while off.
    const lotNames =
      values.updateStock === 'true'
        ? [
            'warehouse',
            'batchNo',
            ...(kind.key === 'purchase'
              ? ['serialNo', 'manufacturingDate', 'expiryDate']
              : []),
          ]
        : [];
    const typed = [
      ...(discounted ? [] : ['discountPercentage']),
      'conversionFactor',
      'discountAmount',
      kind.itemAccount,
      'itemTaxTemplate',
      'costCenter',
      'marginType',
      'marginRateOrAmount',
      ...(kind.key === 'sales' && settings.enableDiscountAccounting
        ? ['discountAccount']
        : []),
      // Bán hàng dot 6: an invoice that states its tax plainly taxes each row by the group of its item's trade (Điều 12 khoản 2).
      ...(plainTax ? ['taxIndustryGroup'] : []),
      ...lotNames,
    ].filter((name) => itemHolds(row, name));
    // B20-3: where the card of a purchase row will stand and its category; the card a sale row sells.
    const assetNames = (
      kind.key === 'sales'
        ? ['asset']
        : ['assetLocation', 'assetCategory', 'wipCompositeAsset']
    ).filter((name) => itemHolds(row, name));
    // The deferred section: the switch, then (only while it is on, `depends_on`) the holding account and the service dates.
    const deferred =
      kind.key === 'sales'
        ? ['enableDeferredRevenue', 'deferredRevenueAccount']
        : ['enableDeferredExpense', 'deferredExpenseAccount'];
    const deferredNames = [
      ...deferred,
      'serviceStartDate',
      'serviceEndDate',
      'serviceStopDate',
    ].filter((name) => itemHolds(row, name));
    const diff = [
      'stockUom',
      'stockQty',
      'priceListRate',
      'rateWithMargin',
      'netRate',
      'netAmount',
      'itemGroup',
      'stockUomRate',
      'distributedDiscountAmount',
      ...(kind.key === 'sales'
        ? ['assetGrossValue', 'assetValueAfterDepreciation']
        : []),
    ];
    const group = (key: string): string =>
      t(`accountingInvoice.doc.rowGroups.${key}`);
    const found: (DocDetail | null)[] = [
      kit.detail('items', row, 'description', index, { wide: true }),
      ...typed.map((name) =>
        kit.detail('items', row, name, index, {
          group: group(lotNames.includes(name) ? 'lots' : 'accountsTax'),
        }),
      ),
      ...assetNames.map((name) =>
        kit.detail('items', row, name, index, {
          readOnly: name === 'assetCategory',
          group: group('asset'),
        }),
      ),
      ...deferredNames.map((name) =>
        kit.detail('items', row, name, index, {
          group: group(
            kind.key === 'sales' ? 'deferredRevenue' : 'deferredExpense',
          ),
        }),
      ),
      ...dimensionDetails('items', row, index),
      ...diff
        .filter((name) => itemDiffShown(name, row.values))
        .map((name) => kit.info('items', row, name)),
    ];
    return found.filter((item): item is DocDetail => item !== null);
  };

  // ---- Lines of the folds.
  const takeAdvances = async (): Promise<void> => {
    if (!recordId) return;
    setAdvanceBusy(true);
    setAdvanceNote(undefined);
    try {
      const { data } = await api.request<{ data: Advance[] }>({
        path: booksOff
          ? `${kind.key === 'sales' ? 'sales' : 'purchasing'}/invoices/${encodeURIComponent(recordId)}/advances`
          : `accounting/invoices/${kind.type}/${encodeURIComponent(recordId)}/advances`,
      });
      const taken = new Set(
        (draft.lines.advances ?? []).map(
          (row) => `${row.values.referenceType}:${row.values.referenceName}`,
        ),
      );
      let owed =
        amountOf(values.roundedTotal) ||
        amountOf(values.grandTotal) - amountOf(values.totalAdvance);
      const rows: LineDraft[] = [];
      for (const advance of data) {
        if (taken.has(`${advance.referenceType}:${advance.id}`)) continue;
        if (owed <= 0) break;
        const take = Math.min(advance.unallocatedAmount, owed);
        owed -= take;
        rows.push({
          key: `advance-${advance.id}`,
          values: {
            referenceType: advance.referenceType,
            referenceName: advance.id,
            referenceRow: advance.referenceRow ?? '',
            remarks: advance.number ?? advance.remarks ?? '',
            advanceAmount: plain(advance.unallocatedAmount),
            allocatedAmount: plain(take),
          },
        });
      }
      if (!rows.length) {
        setAdvanceNote(data.length ? 'allTaken' : 'none');
        return;
      }
      engine.commit({
        ...draft,
        lines: {
          ...draft.lines,
          advances: [...(draft.lines.advances ?? []), ...rows],
        },
      });
    } catch {
      setAdvanceNote('failed');
    } finally {
      setAdvanceBusy(false);
    }
  };

  const totals = invoiceTotals(kind, values, taxRows, {
    approved: false,
    view: false,
  });
  const printed = totals.total;
  const inWords =
    printed !== 0
      ? moneyInWords(Math.abs(printed), values.currency || 'VND')
      : '';
  const refusalText = engine.refusal
    ? t(`accountingInvoice.calcRefusal.${engine.refusal.code}`, {
        defaultValue: t('accountingInvoice.calcRefusal.default'),
        row: engine.refusal.row === null ? '' : engine.refusal.row + 1,
      })
    : undefined;

  const posting = frozenNotes(values.postingDate, controls)?.postingDate;
  const against = values.returnAgainst ?? '';
  const unlocked = values.setPostingTime === 'true';
  const discountTyped =
    amountOf(values.additionalDiscountPercentage) !== 0 ||
    amountOf(values.discountAmount) !== 0 ||
    values.isCashOrNonTradeDiscount === 'true';

  const kindControl = against ? (
    <div
      data-slot='kind-locked'
      id={`${idPrefix}-kind`}
      className='flex h-8 items-center justify-between gap-2 rounded-lg border border-input bg-muted px-2.5 text-sm text-foreground pointer-coarse:min-h-11'
    >
      <span className='min-w-0 truncate'>
        {kinds.find((option) => option.value === form)?.label}
      </span>
      <Lock aria-hidden className='size-3.5 shrink-0 text-muted-foreground' />
    </div>
  ) : (
    <ChoiceField
      id={`${idPrefix}-kind`}
      label={t('accountingInvoice.doc.kinds.label')}
      value={form}
      options={kinds}
      onChange={(next) =>
        pickKind(next as 'regular' | 'return' | 'debitNote' | 'buyingList')
      }
      clearable={false}
      compact
      className='w-full min-w-0'
    />
  );
  const kindField = (
    <div>
      <DocField
        name='isReturn'
        label={t('accountingInvoice.doc.kinds.label')}
        htmlFor={`${idPrefix}-kind`}
      >
        {kindControl}
      </DocField>
    </div>
  );

  // The required fields stand above the tabs in one row (record-layout.md rules 24, 32): the party, the posting date and the two
  // that name the party's own paper (the customer's purchase order, or the supplier's bill). Label above, framed input.
  const partyHint =
    values.taxId || values.addressDisplay
      ? [
          values.taxId
            ? t('accountingInvoice.partyTaxId', { taxId: values.taxId })
            : '',
          values.addressDisplay,
        ]
          .filter(Boolean)
          .join('. ')
      : undefined;
  // A purchase invoice made from an order or a receipt names them as text; a direct entry types its supplier.
  const sourced =
    purchase &&
    itemRows.some(
      (row) => row.values.purchaseOrderItem || row.values.purchaseReceiptItem,
    );
  const fromSources = Boolean(sourced && recordId && goods);
  const links = useCatalogLinks(kind.module);
  const headDate = (name: string, label: string) => (
    <div>
      {kit.head(name, { label: t(`purchasingScreens.invoice.side.${label}`) })}
    </div>
  );
  const postingField = (label: string) => (
    <DocField
      name='postingDate'
      label={label}
      required
      htmlFor={`${idPrefix}-postingDate`}
      error={problems.postingDate}
      hint={posting}
    >
      <LockedDate
        id={`${idPrefix}-postingDate`}
        label={label}
        value={values.postingDate ?? ''}
        onChange={(next) => kit.set('postingDate', next)}
        unlocked={unlocked}
        onUnlockedChange={(next) =>
          kit.set('setPostingTime', next ? 'true' : 'false')
        }
        time={values.postingTime}
        onTimeChange={(next) => kit.set('postingTime', next)}
        invalid={Boolean(problems.postingDate)}
      />
    </DocField>
  );
  const oneDate = purchase && !kit.field('billDate');
  const patchValues = (patch: Readonly<Record<string, string>>): void => {
    const now = engine.latest();
    engine.change({ ...now, values: { ...now.values, ...patch } });
  };
  // The paper is mostly older than today, so its day is typed straight away, with no padlock to open first.
  const openDay = (label: string) => (
    <DocField
      name='postingDate'
      label={label}
      required
      htmlFor={`${idPrefix}-postingDate`}
      error={problems.postingDate}
      hint={posting}
    >
      <DatePicker
        id={`${idPrefix}-postingDate`}
        label={label}
        value={values.postingDate ?? ''}
        onChange={(next) =>
          patchValues({ postingDate: next, setPostingTime: 'true' })
        }
        clearable={false}
        className='w-full min-w-0'
      />
    </DocField>
  );
  // The buying list's head (mock `bang-ke`): the seller, the kind, the day, the goods coming in at once and their warehouse; under
  // it the seller's address, identity number, phone and the place of buying. No supplier's bill, no due date.
  const listTop = (
    <div ref={attachColumn} data-slot='required-row' className={BAND_FRAME}>
      {lock.locked ? <LockedNote reason={lock.reason} /> : null}
      <div className={cn(BAND_ROW, PHONE_PAIRS, PURCHASE_ROW)}>
        <SellerField
          kit={kit}
          idPrefix={idPrefix}
          patch={patchValues}
          error={problems.sellerName}
        />
        {kindField}
        <div>
          {postingField(t('purchasingScreens.invoice.buyingList.buyDate'))}
        </div>
        <div>{kit.headSwitch('updateStock')}</div>
        {values.updateStock === 'true' ? (
          <div>{kit.head('setWarehouse')}</div>
        ) : null}
      </div>
      {/* On a phone the four fields of the seller go below the lines (below), so this row is for wider panes. */}
      {phoneView ? null : (
        <div
          data-slot='seller-facts'
          className={cn(BAND_ROW, PHONE_PAIRS, PURCHASE_ROW, 'mt-3')}
        >
          <SellerFacts kit={kit} />
        </div>
      )}
    </div>
  );
  // Bán hàng dot 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md 4.3): a sales invoice offers "Kiêm xuất kho" while the warehouse is on, for a
  // sale that is not a return and whose rows no delivery note delivered.
  const chainOrder =
    itemRows.find((row) => row.values.salesOrder)?.values.salesOrder ?? '';
  const chainNote =
    itemRows.find((row) => row.values.deliveryNote)?.values.deliveryNote ?? '';
  const takesStock =
    !purchase &&
    Boolean(kit.field('updateStock')) &&
    values.isReturn !== 'true' &&
    !chainNote;
  // Mock hoa-don-nhap: an invoice made from an order or a note opens with the facts row instead of the customer's box.
  // Thu tiền luôn: the money is taken when the invoice is approved, so there is no due day and no payment terms.
  const posOn =
    !purchase && values.isPos === 'true' && values.isReturn !== 'true';
  const chained = !purchase && Boolean(chainOrder || chainNote);
  const directTop = (
    // As many fields to a row as the band's width fits (rule 38, `../band-grid.ts`): each at least 12rem, the party 16rem; under
    // 30rem one field to a line (rule 34). The kind is a select of the row, as ERPNext's `is_return` / `is_debit_note`, never a
    // strip of its own. The fields stand in the order they are written, so Tab runs in that order.
    <div ref={attachColumn} data-slot='required-row' className={BAND_FRAME}>
      {chained ? (
        <div className='mb-3'>
          <ChainFacts
            customer={values.customer ?? ''}
            customerName={values.customerName ?? ''}
            order={chainOrder}
            note={chainNote}
          />
        </div>
      ) : null}
      <div
        className={cn(
          BAND_ROW,
          PHONE_PAIRS,
          PURCHASE_ROW,
          !purchase && SALE_ROW,
        )}
      >
        {purchase && !kindInHead(values) ? null : purchase ? kindField : null}
        {fromSources ? (
          <SourceFacts
            supplier={values[kind.partyName] ?? ''}
            supplierPath={links.recordPath('supplier', values.supplier ?? '')}
            goods={goods}
          />
        ) : chained ? null : (
          <>
            {/* The party's tax id and address stand on the label's line (right-aligned, one line, cut with a tooltip) so a party that
          has them does not make the row taller than the others (rule 37). */}
            <div
              data-band-wide
              className={cn(
                '@min-[30rem]/band:relative',
                '@min-[30rem]/band:[&_[data-slot=doc-field-sub]]:absolute @min-[30rem]/band:[&_[data-slot=doc-field-sub]]:top-0 @min-[30rem]/band:[&_[data-slot=doc-field-sub]]:right-0 @min-[30rem]/band:[&_[data-slot=doc-field-sub]]:max-w-[62%] @min-[30rem]/band:[&_[data-slot=doc-field-sub]]:leading-5',
              )}
            >
              {kit.head(kind.party, {
                clamp: 1,
                sub: partyHint ? (
                  <CutText text={partyHint} lines={1} />
                ) : undefined,
              })}
            </div>
          </>
        )}
        {purchase ? null : (
          <div>
            {(shortEntry ? openDay : postingField)(
              t('sales.screens.invoice.head.invoiceDate'),
            )}
          </div>
        )}
        {purchase ? (
          <>
            {headDate('billNo', 'billNo')}
            {/* One date on a short entry: the day of the invoice is the day it is entered under. */}
            {oneDate ? (
              <div>{openDay(t('purchasingScreens.invoice.side.billDate'))}</div>
            ) : (
              headDate('billDate', 'billDate')
            )}
            {sourced ? (
              <>
                {oneDate ? null : (
                  <div>
                    {postingField(
                      t(
                        `purchasingScreens.invoice.side.${booksOff ? 'docDate' : 'postingDate'}`,
                      ),
                    )}
                  </div>
                )}
                {values.isPaid === 'true'
                  ? null
                  : headDate('dueDate', 'dueDate')}
              </>
            ) : (
              <>
                <div>{kit.headSwitch('updateStock')}</div>
                {values.updateStock === 'true' ? (
                  <div>{kit.head('setWarehouse')}</div>
                ) : null}
              </>
            )}
          </>
        ) : (
          <>
            {/* Mock hoa-don-nhap: the day, the day it is due, the currency and the note; the purchase order of the customer is in "Khác". */}
            {posOn ? null : (
              <div>
                {kit.head('dueDate', {
                  label: t('sales.screens.invoice.head.dueDate'),
                  // The terms the customer brings: one term of so many days after the invoice day says so under the date.
                  ...(engine.terms.length === 1 &&
                  engine.terms[0].dueDateBasedOn === 'daysAfterInvoiceDate' &&
                  engine.terms[0].creditDays
                    ? {
                        hint: t('sales.screens.invoice.head.dueDateHint', {
                          days: engine.terms[0].creditDays,
                        }),
                      }
                    : {}),
                })}
              </div>
            )}
            {values.taxMode === 'plain' ? (
              <div data-slot='tax-mode'>
                <DocField
                  name='taxMode'
                  label={t('sales.screens.invoice.head.taxMode')}
                  hint={t('sales.screens.invoice.head.taxModeHint')}
                >
                  <div className='flex h-8 items-center rounded-lg border border-input bg-muted px-2.5 text-sm pointer-coarse:min-h-11'>
                    {t('sales.screens.invoice.taxModePlain')}
                  </div>
                </DocField>
              </div>
            ) : null}
            {/* Bán hàng dot 6: only a company with two or more places is asked where the sale is made; an empty cell takes the head office. */}
            {kit.field('businessLocation') &&
            (locations > 1 || values.businessLocation) ? (
              <div data-slot='business-location'>
                {kit.head('businessLocation', {
                  label: t('sales.screens.invoice.head.businessLocation'),
                  hint: t('sales.screens.invoice.head.businessLocationHint'),
                  // The full noun ("Chọn địa điểm kinh doanh") is cut at 768 (rule 22).
                  emptyText: t(
                    'sales.screens.invoice.head.businessLocationEmpty',
                  ),
                })}
              </div>
            ) : null}
            {/* No empty box in the row while foreign currencies are closed. */}
            {kit.field('currency') && kit.shown('currency') ? (
              <div>
                {kit.head('currency', {
                  label: t('sales.screens.invoice.head.currency'),
                })}
              </div>
            ) : null}
            {takesStock ? (
              <div data-slot='stock-switch'>
                {kit.headSwitch('updateStock')}
              </div>
            ) : null}
            {takesStock && values.updateStock === 'true' ? (
              <div>{kit.head('setWarehouse')}</div>
            ) : null}
            {chained ? (
              <div>
                {kit.head('remarks', {
                  label: t('sales.screens.invoice.head.note'),
                  oneLine: true,
                })}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );

  const headTop = buyingList ? listTop : directTop;

  const linesSection = (
    // The tab is named "Dòng hàng N" already, so the section repeats no title (rule 33); "Phím tắt" is a thin row at the right,
    // above the table.
    <div
      data-slot='doc-section'
      className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2'
    >
      {buyingList &&
      cashWarned &&
      values.isPaid === 'true' &&
      (!values.paymentSource || values.paymentSource === 'cash') ? (
        <CashWarning
          detail={cashAnswer.detail}
          money={money}
          bank={bankSources.find((source) => source.id !== 'cash')?.id}
          onBank={(source) => kit.set('paymentSource', source)}
        />
      ) : null}
      {purchase || !recordId ? null : (
        <InvoiceNotices
          id={recordId}
          postingDate={values.postingDate ?? ''}
          active
        />
      )}
      {purchase || values.taxMode !== 'plain' ? null : (
        <Alert data-slot='plain-tax-note'>
          <Info aria-hidden />
          <AlertTitle>{t('sales.screens.invoice.plainNote')}</AlertTitle>
        </Alert>
      )}
      {purchase ? (
        <ScanInput
          rows={itemRows}
          onRows={(next) =>
            engine.change({
              ...draft,
              lines: { ...draft.lines, items: next },
            })
          }
          fields={{
            item: 'itemCode',
            qty: 'qty',
            uom: 'uom',
            stockUom: 'stockUom',
            conversionFactor: 'conversionFactor',
            barcode: 'barcode',
            scanned: 'hasItemScanned',
          }}
        />
      ) : null}
      {quality ? (
        <QualityBanner
          quality={quality}
          names={(index) => itemRows[index]?.values.itemName ?? ''}
          onDrop={(index) =>
            engine.change({
              ...draft,
              lines: {
                ...draft.lines,
                items: itemRows.filter((_, at) => at !== index),
              },
            })
          }
        />
      ) : null}
      <DocLines<LineDraft & { readonly id: string }>
        layout={layoutFor(740)}
        mode='edit'
        rows={itemRows.map((row) => ({ ...row, id: row.key }))}
        columns={shownColumns}
        addLabel={t('accountingInvoice.doc.items.add')}
        openControl={openRow}
        rowLabel={(_row, index) =>
          t('accountingInvoice.doc.items.row', { row: index + 1 })
        }
        rowTitle={(row) => row.values.itemName || row.values.itemCode || ''}
        rowErrors={rowErrors}
        onAdd={() => addItem()}
        addExtra={
          !purchase && values.customer && values.isReturn !== 'true' ? (
            <TakeSalesSources
              customer={values.customer}
              draft={engine.latest}
              commit={engine.commit}
              change={engine.change}
            />
          ) : purchase && values.supplier && values.isReturn !== 'true' ? (
            <TakeSources
              supplier={values.supplier}
              draft={engine.latest}
              commit={engine.commit}
              change={engine.change}
            />
          ) : null
        }
        onDuplicate={(row) => addItem(row)}
        onRemove={(row) =>
          engine.change({
            ...draft,
            lines: {
              ...draft.lines,
              items: itemRows.filter((item) => item.key !== row.key),
            },
          })
        }
        renderCell={(row, column, index) => {
          const last = index === itemRows.length - 1;
          const chain = goodsCell(goods, column.key, row.key, language, t);
          if (chain !== undefined) return chain;
          if (column.key === 'quality')
            return quality ? (
              <QualityCell
                quality={quality}
                index={index}
                canCreate={mayInspect}
              />
            ) : null;
          if (column.key === 'item')
            // A line whose item is chosen shows its name as text (click to change it); only a new line shows the framed picker
            // (owner 2026-12-05, third review; record-layout.md rule 23).
            return (
              <span className='flex min-w-0 flex-col'>
                {kit.cell('items', row, 'itemCode', index, {
                  bare:
                    layoutFor(740) === 'table' && Boolean(row.values.itemCode),
                  // The whole name wraps in a table, whatever its length (ui-audit rule 29: a three-line clamp still cut a 40-letter name in
                  // the 11rem column of the 47rem pane); the row grows and the cells of the row start on its first line (rule 30).
                })}
                <BarcodeTag code={row.values.barcode} />
              </span>
            );
          if (column.key === 'saleNote')
            return row.values.deliveryNote ? (
              <Link
                to={`${CHAIN_PATHS.note}/${encodeURIComponent(row.values.deliveryNote)}`}
                className='relative text-13 text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5'
              >
                <NoteNumber id={row.values.deliveryNote} />
              </Link>
            ) : null;
          if (column.key === 'saleOnHand') {
            const held = onHand.get(row.key);
            return held?.warehouse ? (
              <span className='tabular-nums'>
                {money(
                  Math.floor(
                    (held.onHand /
                      (amountOf(row.values.conversionFactor) || 1)) *
                      1e6,
                  ) / 1e6,
                )}
              </span>
            ) : null;
          }
          if (column.key === 'uom')
            return (
              // `break-normal`: a unit never breaks inside a word ("[smo ke] Cái"; coordinator 2026-12-08).
              <span className='block w-full min-w-0 [&_*]:[overflow-wrap:normal]! [&_*]:break-normal!'>
                {kit.cell('items', row, 'uom', index, {
                  bare: true,
                  // A unit wraps in its box, it is not cut with "…" (rule 22).
                  clamp: 3,
                })}
              </span>
            );
          if (column.key === 'qty' && layoutFor(740) === 'table')
            return kit.cell('items', row, 'qty', index);
          if (column.key === 'qty')
            return (
              <span className='flex w-full min-w-0 items-center gap-1.5'>
                {/* A table's number box is a fixed size so the column's width is the unit's; a card's takes what is left. */}
                <span
                  className={cn(
                    'min-w-0',
                    layoutFor(740) === 'table'
                      ? // A purchase in hundreds of thousands of units still reads whole.
                        purchase
                        ? 'w-18 shrink-0'
                        : 'w-12 shrink-0'
                      : 'w-20 shrink-0',
                  )}
                >
                  {kit.cell('items', row, 'qty', index)}
                </span>
                {/* The unit box is as wide as its text, 3rem at least and 8rem at most, so the Số lượng column does not take room from the item's name (it gets the width first). A longer unit wraps to the lines it needs and is never cut with "…" (rule 22: only a card's line may cut a unit). */}
                <span
                  className={
                    layoutFor(740) === 'table'
                      ? // `break-normal` and a floor of its longest word: a unit never breaks inside a word ("[smo ke] Cái"; coordinator 2026-12-08).
                        'max-w-44 min-w-[5.5rem] shrink [&_*]:[overflow-wrap:normal]! [&_*]:break-normal!'
                      : 'min-w-0 flex-1'
                  }
                >
                  {kit.cell('items', row, 'uom', index, {
                    bare: layoutFor(740) === 'table',
                    // A unit wraps in its box (up to the lines a long name of one needs), it is not cut with "…" (rule 22).
                    clamp: 3,
                  })}
                </span>
              </span>
            );
          if (column.key === 'rate')
            return kit.cell('items', row, 'rate', index);
          if (column.key === 'percent')
            return kit.cell('items', row, 'discountPercentage', index, {
              last,
            });
          return (
            <span className='tabular-nums'>
              {row.values.amount ? money(amountOf(row.values.amount)) : ''}
            </span>
          );
        }}
        renderDetails={(row, index) => itemDetails(row, index)}
        // Rows are drawn again only when they change (adding a line drew every old one: 20 lines, 72 to 176 ms a click). What a
        // cell reads besides its row: the text and lists, the settings and head flags the rules look at, the head's
        // dimension values (a strip cell says "from the head"), the assets the other rows hold (an asset is picked once),
        // and the way to write, so an older cell never writes through an old function (the kit writes onto the newest draft).
        cellDeps={[
          t,
          language,
          kind,
          description,
          refs,
          engine.change,
          kit.dimensions,
          kit.projectOn,
          kit.dimensions
            .map((item) => values[item.fieldname] ?? '')
            .join('\u0001'),
          settings.enableDiscountAccounting,
          parent.discountAccounting,
          parent.discountsAndMargin,
          idPrefix,
          layoutFor(740),
          assetsHeld,
          goods,
          discounted,
          values.updateStock,
          quality,
        ]}
        rowDep={rowDep}
      />
      {!purchase && !recordId ? (
        <SalesSourcesFromAddress
          draft={engine.latest}
          commit={engine.commit}
          change={engine.change}
        />
      ) : null}
      {purchase && !recordId ? (
        <SourcesFromAddress
          draft={engine.latest}
          commit={engine.commit}
          change={engine.change}
        />
      ) : null}
      {buyingList && phoneView ? (
        // On a phone the seller's four fields stand below the lines (mock, 390), where the person has just typed the goods.
        <div
          data-slot='seller-facts-phone'
          className={cn(BAND_ROW, PHONE_PAIRS, 'mt-2')}
        >
          <SellerFacts kit={kit} />
        </div>
      ) : null}
    </div>
  );

  // B17: an amount of a foreign currency invoice carries its code, and under the total stands what it is in the company's currency
  // (`base_grand_total`, `base_rounded_total`; transaction.js shows both). A company currency invoice draws exactly as before.
  const foreignCode =
    values.currency && values.currency !== COMPANY_CURRENCY
      ? values.currency
      : undefined;
  const inCurrency = (text: string): string =>
    foreignCode ? `${text} ${foreignCode}` : text;
  const baseTotal =
    amountOf(values.baseRoundedTotal) || amountOf(values.baseGrandTotal);
  // "Tiền": the figures of the invoice, the one place its total is drawn (rule 17). The currency, the tax template and the extra
  // discount that change the figures are rows of this group, so a figure and what moves it stand together.
  // Mock hoa-don-nhap: the money card of a sale reads its figures first; the pickers and the extra discount follow them.
  const ratePicker = kit.head('conversionRate', {
    sub: t('accounting.invoiceFx.rateSub', {
      from: values.currency,
      to: COMPANY_CURRENCY,
    }),
    hint: rateDate,
    error: engine.rateMissing
      ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
      : undefined,
  });
  const addFirstTax = (): void =>
    engine.change({
      ...draft,
      lines: {
        ...draft.lines,
        taxes: [{ key: rowKey(), values: { ...newTaxValues(kind) } }],
      },
    });
  const totalsCard = (
    <div id='doc-totals' data-slot='doc-totals'>
      <PropertyGroup title={t('accountingInvoice.groupMoney')}>
        {foreignCode && baseTotal ? (
          <FigureRow
            label={t('accounting.invoiceFx.baseTotal')}
            value={`${money(baseTotal)} ${COMPANY_CURRENCY}`}
          />
        ) : null}
        {totals.lines.map((line) => (
          <FigureRow
            key={line.key}
            name={line.key}
            label={
              line.text
                ? line.label
                : invoiceWord(t, true, `totals.${line.label}`)
            }
            value={inCurrency(money(shownValue(line)))}
            tone={line.tone}
          />
        ))}
        {taxRows.length || shortEntry ? null : (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='-ml-2.5 justify-self-start pointer-coarse:min-h-11'
            onClick={addFirstTax}
          >
            <Plus aria-hidden />
            {t('accountingInvoice.taxesEditor.add')}
          </Button>
        )}
        <FigureRow
          big
          name='total'
          label={t(
            totals.head === 'payable'
              ? 'sales.screens.invoice.totals.receivable'
              : `accountingInvoice.doc.totalHead.${totals.head}`,
          )}
          value={inCurrency(money(totals.total))}
        />
        {totals.outstanding === undefined ? null : (
          <FigureRow
            big
            name='outstanding'
            label={t('sales.screens.invoice.totals.receivable')}
            value={inCurrency(money(totals.outstanding))}
          />
        )}
        {inWords ? (
          <p
            data-slot='doc-totals-words'
            className='text-[12px] leading-5 text-muted-foreground'
          >
            {t('doc.totals.words', { words: inWords })}
          </p>
        ) : null}
        {ratePicker}
      </PropertyGroup>
    </div>
  );

  const taxColumns: DocLineColumn[] = [
    ...(purchase
      ? [
          {
            key: 'addDeductTax',
            header: t('accountingInvoice.doc.columns.addDeduct'),
            role: 'text' as const,
            width: '7rem',
          },
          // B16 part 2 ([25] of the 01/GTGT): a purchase tax that may be deducted, on by default.
          {
            key: 'vatDeductible',
            header: t('accountingInvoice.doc.columns.vatDeductible'),
            role: 'text' as const,
            width: '7rem',
          },
        ]
      : []),
    {
      key: 'chargeType',
      header: t('accountingInvoice.doc.columns.chargeType'),
      // A select of a few words: as a `text` column it was raised to the name floor (13rem), and with the two figures the table
      // ran past the create page's 47rem pane, so "Tiền hàng" stood cut at the edge. A fixed 13rem track keeps the select whole and is
      // the first data column of the table, which the audit holds to at least 13rem (it is 13 + 12 + 5 + 6 + 6 = 42rem, inside 47rem).
      role: 'rate',
      width: '13rem',
    },
    {
      key: 'accountHead',
      header: t('accountingInvoice.doc.columns.account'),
      // `text`, not `name`: the first data column (the charge type, 13rem) already carries the table's name floor, and a second 13rem
      // column made the five columns 48rem, so in the create page's 47rem pane "Tiền hàng" stood cut at the edge (owner 2026-12-07).
      role: 'text',
      // The account takes the largest share of what the select, the rate and the two figures leave, so its name shows whole.
      width: 'minmax(11rem,4fr)',
      // In a card the account name ("33311 Thuế GTGT đầu ra") wrapped to two lines and left the row's inputs at unequal heights (ui-audit rule 23, 768/390): it gets a row of its own.
      card: 'full',
    },
    {
      key: 'rate',
      header: t('accountingInvoice.columns.taxRate'),
      role: 'percent',
      width: '5rem',
    },
    {
      key: 'taxAmount',
      header: t('accountingInvoice.doc.columns.taxAmount'),
      role: 'amount',
      width: 'minmax(6rem,1fr)',
    },
    {
      key: 'netAmount',
      header: t('accountingInvoice.doc.columns.netAmount'),
      role: 'amount',
      width: 'minmax(6rem,1fr)',
    },
    // A column whose field the server leaves out (the account, with Accounting off) is left out too.
  ].filter(
    (column) =>
      column.key !== 'accountHead' ||
      kit.lineField('taxes', 'accountHead') !== undefined,
  ) as DocLineColumn[];
  const taxHolds = (row: LineDraft, name: string): boolean => {
    const rule = rules.taxes?.depends?.[name];
    return !rule || kitHolds(rule, row.values, parent);
  };

  // Under the item lines, always open (record-layout.md rule 24: no fold in the body), and only once there is a tax row: "Thêm dòng
  // thuế" stands in "Tiền", the template pickers and the extra discount are rows of "Khác".
  const taxFold = !taxRows.length ? null : (
    <DocSection
      key='taxes'
      title={t('accountingInvoice.taxesTitle')}
      count={taxRows.length}
    >
      <div className='grid gap-4'>
        <DocLines<LineDraft & { readonly id: string }>
          layout={layoutFor(purchase ? 830 : 720)}
          mode='edit'
          rows={taxRows.map((row) => ({ ...row, id: row.key }))}
          columns={taxColumns}
          addLabel={t('accountingInvoice.taxesEditor.add')}
          onAdd={() =>
            engine.change({
              ...draft,
              lines: {
                ...draft.lines,
                taxes: [
                  ...taxRows,
                  {
                    key: rowKey(),
                    values: {
                      ...(typeof taxesSpec(kind).newLine === 'object'
                        ? taxesSpec(kind).newLine
                        : {}),
                    },
                  },
                ],
              },
            })
          }
          onRemove={(row) =>
            engine.change({
              ...draft,
              lines: {
                ...draft.lines,
                taxes: taxRows.filter((item) => item.key !== row.key),
              },
            })
          }
          rowLabel={(_row, index) =>
            t('accountingInvoice.doc.rowOf.taxes', { row: index + 1 })
          }
          rowTitle={(row) =>
            row.values.description ||
            taxTitle(
              kit.lineField('taxes', 'accountHead'),
              row.values.accountHead,
            )
          }
          renderCell={(row, column, index) => {
            if (column.key === 'netAmount' || column.key === 'taxAmount') {
              const editable =
                column.key === 'taxAmount' &&
                row.values.chargeType === 'actual';
              if (editable) return kit.cell('taxes', row, 'taxAmount', index);
              return (
                // A figure not worked out yet has no cell at all: a card would show its label over nothing.
                row.values[column.key] ? (
                  <span className='tabular-nums'>
                    {money(amountOf(row.values[column.key]))}
                  </span>
                ) : null
              );
            }
            return kit.cell('taxes', row, column.key, index, {
              label: column.header,
              // An account's name wraps to the lines it needs; it is not cut with "…" (rule 22).
              ...(column.key === 'accountHead' ? { clamp: 3 as const } : {}),
            });
          }}
          renderDetails={(row, index) =>
            [
              ...[
                'category',
                'rowId',
                'costCenter',
                'description',
                'includedInPrintRate',
                'dontRecomputeTax',
              ]
                .filter(
                  (name) => kit.lineField('taxes', name) && taxHolds(row, name),
                )
                .map((name) => kit.detail('taxes', row, name, index)),
              ...['total', 'taxAmountAfterDiscountAmount']
                .filter((name) => plainDiffShown(name, row.values))
                .map((name) => kit.info('taxes', row, name)),
            ].filter((item): item is DocDetail => item !== null)
          }
        />
        {wise.length ? (
          <DocSection
            title={t('accountingInvoice.itemWiseTitle')}
            count={wise.length}
          >
            <DocLines<LineDraft & { readonly id: string }>
              mode='view'
              rows={wise.map((row) => ({ ...row, id: row.key }))}
              columns={[
                {
                  key: 'itemRow',
                  header: t('accountingInvoice.doc.columns.itemRow'),
                  role: 'amount',
                  // A row number, not a name: 6rem reads the header whole and leaves the figures their room in a 37rem pane (1165px:
                  // "Tiền thuế" stood cut at 13rem).
                  width: '6rem',
                },
                {
                  key: 'taxRow',
                  header: t('accountingInvoice.doc.columns.taxRow'),
                  role: 'amount',
                  width: '6rem',
                },
                {
                  key: 'rate',
                  header: t('accountingInvoice.columns.taxRate'),
                  // `amount` role: a read-only percent cell of the `percent` role stood a few pixels above the figures of its row
                  // (rule 30); the amount role starts on the same text line as them.
                  role: 'amount',
                  width: '6rem',
                },
                {
                  key: 'taxableAmount',
                  header: t('accountingInvoice.doc.columns.taxable'),
                  role: 'amount',
                  // The two figures take what the three small columns leave: the last one stood cut at the table's edge in a
                  // 47rem pane (the create page), so "Tiền thuế" read as an empty column.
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
                ['taxableAmount', 'amount'].includes(column.key) ? (
                  money(amountOf(row.values[column.key]))
                ) : column.key === 'rate' ? (
                  <span className='block tabular-nums'>{`${row.values.rate ?? ''}%`}</span>
                ) : (
                  (row.values[column.key] ?? '')
                )
              }
            />
          </DocSection>
        ) : null}
      </div>
    </DocSection>
  );

  const scheduleColumns: DocLineColumn[] = [
    {
      key: 'paymentTerm',
      header: t('accountingInvoice.doc.columns.term'),
      role: 'name',
      width: 'minmax(9rem,1fr)',
    },
    {
      key: 'dueDate',
      header: t('accountingInvoice.columns.dueDate'),
      role: 'text',
      width: '10rem',
    },
    {
      key: 'invoicePortion',
      header: t('accountingInvoice.columns.portion'),
      role: 'percent',
      width: '5.5rem',
    },
    {
      key: 'paymentAmount',
      header: t('accountingInvoice.doc.columns.scheduleAmount'),
      role: 'rate',
      width: '9rem',
    },
  ];
  const scheduleRows = draft.lines.paymentSchedule ?? [];
  const advanceRows = draft.lines.advances ?? [];
  // The payment schedule and the advances: the "Thanh toán" tab (or, on a create page that has no tabs, under the tax lines).
  // The template, the deadline and the switches are the "Điều khoản" group of the property column.
  // A new invoice with nothing to say here (one term at most: its day is "Hạn thu" / "Hạn trả"; no advances) keeps the form short.
  // The saved draft has the whole tab.
  const emptyTerms =
    scheduleRows.length <= 1 &&
    !advanceRows.length &&
    (!purchase || !values.paymentTermsTemplate) &&
    !Object.keys(problems).some((path) =>
      path.startsWith('lines.paymentSchedule.'),
    );
  const termsFold = (
    <div key='terms' data-slot='invoice-payments' className='grid gap-4'>
      <div className='grid gap-4'>
        {scheduled ? (
          <>
            {engine.notice ? (
              <p
                role='status'
                className='flex items-center gap-1.5 text-[13px] text-muted-foreground'
              >
                <Info aria-hidden className='size-3.5 shrink-0' />
                {t(`accountingInvoice.notice.${engine.notice}`)}
              </p>
            ) : null}
            <DocLines<LineDraft & { readonly id: string }>
              layout={layoutFor(660)}
              mode='edit'
              rows={scheduleRows.map((row) => ({ ...row, id: row.key }))}
              columns={scheduleColumns}
              addLabel={t('accountingInvoice.scheduleEditor.add')}
              onAdd={() =>
                engine.change({
                  ...draft,
                  lines: {
                    ...draft.lines,
                    paymentSchedule: [
                      ...scheduleRows,
                      {
                        key: rowKey(),
                        values: {
                          discountType: 'percentage',
                          discountValidityBasedOn: 'daysAfterInvoiceDate',
                        },
                      },
                    ],
                  },
                })
              }
              onRemove={(row) =>
                engine.change({
                  ...draft,
                  lines: {
                    ...draft.lines,
                    paymentSchedule: scheduleRows.filter(
                      (item) => item.key !== row.key,
                    ),
                  },
                })
              }
              rowLabel={(_row, index) =>
                t('accountingInvoice.doc.rowOf.paymentSchedule', {
                  row: index + 1,
                })
              }
              renderCell={(row, column, index) =>
                ['paidAmount', 'outstanding'].includes(column.key) ? (
                  <span className='tabular-nums'>
                    {row.values[column.key]
                      ? money(amountOf(row.values[column.key]))
                      : ''}
                  </span>
                ) : (
                  kit.cell('paymentSchedule', row, column.key, index)
                )
              }
              renderDetails={(row, index) =>
                [
                  ...[
                    'modeOfPayment',
                    'description',
                    'discountType',
                    'discount',
                    'discountDate',
                    'dueDateBasedOn',
                    'creditDays',
                    'creditMonths',
                    'discountValidityBasedOn',
                    'discountValidity',
                  ]
                    .filter(
                      (name) =>
                        !rules.paymentSchedule?.depends?.[name] ||
                        kitHolds(
                          rules.paymentSchedule.depends[name],
                          row.values,
                          parent,
                        ),
                    )
                    .map((name) =>
                      kit.detail('paymentSchedule', row, name, index),
                    ),
                  ...['paidAmount', 'outstanding', 'discountedAmount']
                    .filter((name) => plainDiffShown(name, row.values))
                    .map((name) => kit.info('paymentSchedule', row, name)),
                ].filter((item): item is DocDetail => item !== null)
              }
            />
          </>
        ) : (
          <p className='text-[13px] text-muted-foreground'>
            {t(
              values.isReturn === 'true'
                ? 'accountingInvoice.noScheduleReturn'
                : 'accountingInvoice.noSchedulePaid',
            )}
          </p>
        )}
        <DocSection
          title={invoiceWord(t, !purchase, 'advancesTitle')}
          count={advanceRows.length}
          action={
            values.allocateAdvancesAutomatically === 'true' ? null : (
              <Button
                type='button'
                variant='secondary'
                size='sm'
                disabled={!recordId || advanceBusy}
                className='pointer-coarse:h-11'
                onClick={() => void takeAdvances()}
              >
                {invoiceWord(t, !purchase, 'takeAdvances')}
              </Button>
            )
          }
        >
          {advanceRows.length ? (
            <DocLines<LineDraft & { readonly id: string }>
              mode='edit'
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
                  role: 'rate',
                  width: '11rem',
                },
              ]}
              onRemove={(row) =>
                engine.change({
                  ...draft,
                  lines: {
                    ...draft.lines,
                    advances: advanceRows.filter(
                      (item) => item.key !== row.key,
                    ),
                  },
                })
              }
              rowLabel={(_row, index) =>
                t('accountingInvoice.doc.rowOf.advances', { row: index + 1 })
              }
              renderCell={(row, column, index) =>
                column.key === 'allocatedAmount' ? (
                  kit.cell('advances', row, 'allocatedAmount', index)
                ) : column.key === 'advanceAmount' ? (
                  <span className='tabular-nums'>
                    {money(amountOf(row.values.advanceAmount))}
                  </span>
                ) : (
                  (row.values.remarks ?? '')
                )
              }
              renderDetails={(row) =>
                row.values.referenceRow
                  ? [
                      {
                        key: 'referenceRow',
                        label: '',
                        kind: 'info',
                        value: t('accountingInvoice.doc.referenceRow', {
                          row: row.values.referenceRow,
                        }),
                      },
                    ]
                  : null
              }
            />
          ) : (
            <p className='text-[13px] text-muted-foreground'>
              {recordId
                ? advanceNote
                  ? t(`accountingInvoice.advanceNote.${advanceNote}`)
                  : t('accountingInvoice.takeAdvancesHint')
                : invoiceWord(t, !purchase, 'takeAdvancesSaveFirst')}
            </p>
          )}
        </DocSection>
      </div>
    </div>
  );

  // ---- The property column (record-layout.md rules 10-16, 24): titled groups, no fold. Only "In ấn" may close; a required field is
  // never inside it, and an error in it opens it (`forceOpen`).
  const dimensionNames = [
    ...dimensionList.map((item) => item.fieldname),
    ...(kit.field('project') && (dimensionsOn || values.project)
      ? ['project']
      : []),
  ];
  // A field few invoices fill: one row of the side column, the dashed box until it has a value.
  const row = (name: string, label?: string) => (
    <OptionalField
      kit={kit}
      name={name}
      refs={refs}
      problems={problems}
      label={label}
    />
  );
  // Bán hàng dot 0 and 3: the boxes of the electronic invoice, in the side column (mock "Hoá đơn điện tử"). The kind, the template code and
  // the series are typed on the draft; the number, the tax authority's code and the times only after the invoice is approved.
  const einvoiceNames = [
    'einvoiceKind',
    'einvoiceTemplateCode',
    'einvoiceSeries',
  ] as const;
  const einvoiceGroup =
    purchase || !kit.field('einvoiceKind') ? null : (
      <PropertyGroup
        key='einvoice'
        title={t('sales.screens.invoice.einvoice.title')}
        forceOpen={failed(einvoiceNames)}
      >
        {einvoiceNames.map((name) => (
          <div key={name} className='contents'>
            {row(name)}
          </div>
        ))}
        <p className='text-12 text-muted-foreground'>
          {t('sales.screens.invoice.einvoice.draftNote')}
        </p>
      </PropertyGroup>
    );
  // Neither paid at once nor on terms: no title over nothing.
  const termsGroup =
    !kit.field('isPos') && !kit.field('paymentTermsTemplate') ? null : (
      <PropertyGroup
        key='terms'
        title={t('sales.screens.invoice.groups.payment')}
      >
        <SalePayNow
          kit={kit}
          draft={engine.latest}
          onChange={engine.change}
          idPrefix={idPrefix}
          total={totals.total}
        />
        {posOn ? null : kit.head('paymentTermsTemplate')}
      </PropertyGroup>
    );
  const otherShown = readsOf(kit, otherReads(kind), refs, saved);
  const contactShown = readsOf(kit, contactReads(kind), refs, saved);
  const contactGroup = (
    <PropertyGroup
      key='contact'
      title={t('accountingInvoice.groupContact')}
      empty={!contactShown.length}
    >
      <MoreReads kit={kit} refs={refs} shown={contactShown} />
    </PropertyGroup>
  );

  // ---- The column of a purchase invoice (mock `hoa-don`): money, then paying, the books, and one row for each field
  // few invoices fill. Nothing folds.
  const againstRow = against ? (
    <DocField
      name='returnAgainst'
      label={t(
        kit.field('returnAgainst')?.title ?? 'accountingInvoice.returnAgainst',
      )}
    >
      <AgainstValue kind={kind} id={against} />
    </DocField>
  ) : null;
  // A return has its own screen, so a short entry does not ask what kind of invoice this is.
  const kindRow =
    kit.field('isReturn') && !kindInHead(values) && !shortEntry ? (
      <OptionalRow
        name='isReturn'
        label={t('accountingInvoice.doc.kinds.label')}
        hint={t('purchasingScreens.invoice.side.pick')}
        value={
          form === 'regular'
            ? ''
            : (kinds.find((option) => option.value === form)?.label ?? '')
        }
        control={
          <ChoiceField
            id={`${idPrefix}-kind`}
            label={t('accountingInvoice.doc.kinds.label')}
            value={form}
            options={kinds}
            onChange={(next) =>
              pickKind(
                next as 'regular' | 'return' | 'debitNote' | 'buyingList',
              )
            }
            clearable={false}
            compact
            className='w-full min-w-0'
          />
        }
        opened={Boolean(against)}
      />
    ) : null;
  // ---- "Khác" of a sale: what a seller fills now and then, each a row with a dashed box until it has a value, as on the quotation
  // and the order beside it (owner 2026-12-22: "không ưng và khó dùng quá"). What few invoices ever touch waits in a closed group.
  const saleRare = [
    'disableRoundedTotal',
    kind.priceListField,
    'allocateAdvancesAutomatically',
    'onlyIncludeAllocatedPayments',
    'ignoreDefaultPaymentTermsTemplate',
    'letterHead',
    'tcName',
    'terms',
    ...(booksOff
      ? []
      : ['againstIncomeAccount', 'useCompanyRoundoffCostCenter', 'isOpening']),
  ];
  const saleSide = purchase ? null : (
    <>
      <PropertyGroup key='other' title={t('accountingInvoice.groupOther')}>
        {row(
          'additionalDiscountPercentage',
          t('accountingInvoice.doc.discount.percent'),
        )}
        {row('discountAmount', t('accountingInvoice.doc.discount.amount'))}
        {discountTyped ? row('applyDiscountOn') : null}
        {discountTyped ? row('isCashOrNonTradeDiscount') : null}
        {/* Asked for as soon as discounts are booked on their own account, so never in the closed group. */}
        {booksOff ? null : row('additionalDiscountAccount')}
        {row('taxCategory')}
        {row('taxesAndCharges', vatLabel)}
        {row('poNo')}
        {values.poNo || values.poDate ? row('poDate') : null}
        {chained ? null : row('remarks')}
        {against ? kindField : null}
        {againstRow}
        {against && form === 'return' ? row('updateOutstandingForSelf') : null}
        {booksOff ? null : (
          <>
            {kit.head(kind.accountField)}
            {kit.head('costCenter')}
            {dimensionList.map((item) => (
              <div key={item.fieldname} className='contents'>
                {kit.head(item.fieldname, { label: item.label })}
              </div>
            ))}
            {dimensionNames.includes('project') ? kit.head('project') : null}
          </>
        )}
        <MoreReads kit={kit} refs={refs} shown={otherShown} />
      </PropertyGroup>
      {shortEntry ? null : (
        <PropertyGroup
          key='rare'
          title={t('sales.screens.invoice.groups.rare')}
          rare
          defaultOpen={Boolean(values.tcName) || form === 'debitNote'}
          forceOpen={failed(saleRare)}
        >
          {against ? null : kindRow}
          {saleRare.map((name) => (
            <OptionalField
              key={name}
              kit={kit}
              name={name}
              refs={refs}
              problems={problems}
            />
          ))}
        </PropertyGroup>
      )}
    </>
  );
  const sideDue =
    sourced || values.isPaid === 'true' ? null : headDate('dueDate', 'dueDate');
  const purchaseSide = !purchase ? null : (
    <>
      <PayNowGroup
        kit={kit}
        draft={engine.latest}
        onChange={engine.change}
        idPrefix={idPrefix}
        total={totals.total}
      >
        {buyingList ? null : sideDue}
        {booksOff && !sourced && !buyingList && !oneDate
          ? postingField(t('purchasingScreens.invoice.side.docDate'))
          : null}
      </PayNowGroup>
      {buyingList ? (
        <>
          <PropertyGroup
            title={t('purchasingScreens.invoice.buyingList.people')}
          >
            {kit.head('buyerName')}
            {kit.head('signerName')}
            {row('remarks')}
          </PropertyGroup>
        </>
      ) : null}
      {booksOff ? null : (
        <PropertyGroup title={t('accountingInvoice.accountingTitle')}>
          {kit.head(kind.accountField, {
            label: t('purchasingScreens.invoice.side.payable'),
          })}
          {kit.head('costCenter', {
            label: t('purchasingScreens.invoice.side.costCenter'),
          })}
          {sourced || buyingList || oneDate
            ? null
            : postingField(t('purchasingScreens.invoice.side.postingDate'))}
        </PropertyGroup>
      )}
      <EntriesPreview
        path={
          // Not asked while a shortage has no answer: approving would be refused.
          recordId &&
          !booksOff &&
          goods &&
          !goods.lines.some(
            (line) => Number(line.missingQty) > 0 && !line.missingHandling,
          )
            ? `purchasing/invoices/${encodeURIComponent(recordId)}/preview?v=${String((saved?.version as number | string | undefined) ?? '')}`
            : ''
        }
      />
      <PropertyGroup
        title={t('purchasingScreens.invoice.side.other')}
        empty={buyingList}
      >
        {foreignCode || buyingList ? null : row('currency')}
        {buyingList ? null : row('taxCategory')}
        {buyingList ? null : row('taxesAndCharges', vatLabel)}
        {row(
          'additionalDiscountPercentage',
          t('accountingInvoice.doc.discount.percent'),
        )}
        {row('discountAmount', t('accountingInvoice.doc.discount.amount'))}
        {discountTyped ? row('applyDiscountOn') : null}
        {discountTyped ? row('isCashOrNonTradeDiscount') : null}
        {row('disableRoundedTotal')}
        {kindRow}
        <ImportSwitch
          kit={kit}
          draft={engine.latest}
          onChange={engine.change}
        />
        {row(kind.priceListField)}
        {againstRow}
        {against && form === 'return' ? row('updateOutstandingForSelf') : null}
        {row('allocateAdvancesAutomatically')}
        {row('onlyIncludeAllocatedPayments')}
        {row('ignoreDefaultPaymentTermsTemplate')}
        {row('onHold')}
        {values.onHold === 'true' ? row('releaseDate') : null}
        {values.onHold === 'true' ? row('holdComment') : null}
        {booksOff ? null : (
          <>
            {row('againstExpenseAccount')}
            {row('additionalDiscountAccount')}
            {dimensionList.map((item) => (
              <OptionalField
                key={item.fieldname}
                kit={kit}
                name={item.fieldname}
                refs={refs}
                problems={problems}
                label={item.label}
              />
            ))}
            {dimensionNames.includes('project') ? row('project') : null}
            {imported ? (
              <FigureRow
                name='goodsCost'
                label={t('accountingInvoice.import.cost')}
                value={money(goodsCost(draft))}
              />
            ) : null}
            {row('useCompanyRoundoffCostCenter')}
            {row('isOpening')}
            {row('writeOffAmount')}
            {row('writeOffAccount')}
            {row('writeOffCostCenter')}
          </>
        )}
        {row('letterHead')}
        {row('tcName')}
        {row('terms')}
        <MoreReads kit={kit} refs={refs} shown={otherShown} />
        {row('remarks')}
      </PropertyGroup>
    </>
  );
  const purchaseMoney = !purchase ? null : (
    <PurchaseMoney
      kit={kit}
      totals={totals}
      money={money}
      goods={amountOf(values.total)}
      foreignCode={foreignCode}
      baseTotal={baseTotal}
      rateDate={rateDate}
      rateMissing={Boolean(engine.rateMissing)}
      onAddTax={
        taxRows.length || buyingList || shortEntry ? undefined : addFirstTax
      }
      buyingList={buyingList}
      advance={
        buyingList ? null : (
          <AdvanceRow
            rows={advanceRows}
            draft={engine.latest}
            onCommit={engine.commit}
            path={
              recordId && values.isReturn !== 'true' && values.isPaid !== 'true'
                ? booksOff
                  ? `${(kind.key as string) === 'sales' ? 'sales' : 'purchasing'}/invoices/${encodeURIComponent(recordId)}/advances`
                  : `accounting/invoices/${kind.type}/${encodeURIComponent(recordId)}/advances`
                : ''
            }
            total={totals.total}
            idPrefix={idPrefix}
          />
        )
      }
    >
      {imported ? <StateTaxGroup draft={draft} /> : null}
      {buyingList ? <NoTaxNote /> : null}
    </PurchaseMoney>
  );

  // The head's one-line summary of the band while it is scrolled away (rule 38): the party, the dates and the total with its
  // currency; no kind, code or state (the head has them).
  const summaryDay = (value: string | undefined): string => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  };
  const summaryTotal =
    amountOf(values.roundedTotal) || amountOf(values.grandTotal);
  const summary = [
    values[kind.partyName] ?? '',
    summaryDay(values.postingDate),
    // The due date shows only when it differs from the posting date, and carries its "hạn" label (the one dated item with a
    // label: two equal dates side by side cannot be told apart; coordinator 2026-12-08).
    summaryDay(values.dueDate) !== summaryDay(values.postingDate) &&
    summaryDay(values.dueDate)
      ? t('accountingInvoice.doc.bar.dueShort', {
          date: summaryDay(values.dueDate),
        })
      : '',
    summaryTotal
      ? `${money(summaryTotal)} ${values.currency || COMPANY_CURRENCY}`
      : '',
  ].filter(Boolean);

  // And the sales invoice (`sales/invoice/short/`); a return and a price reduction keep this screen.
  if (!purchase && shortEntry && usesShortSale(values))
    return (
      <DocCurrencyProvider currency={values.currency}>
        <InvoiceShortSale
          kit={kit}
          refs={refs}
          idPrefix={idPrefix}
          recordId={recordId}
          problems={problems}
          engine={engine}
          draft={draft}
          precision={foreignCode ? 2 : 0}
          money={money}
          strip={
            <>
              {strip}
              {refusalText ? (
                <Alert
                  variant='destructive'
                  data-slot='calc-refusal'
                  className='mb-4'
                >
                  <AlertTitle>{refusalText}</AlertTitle>
                </Alert>
              ) : null}
              {failure ? (
                <Alert variant='destructive' className='mb-4'>
                  <AlertTitle>{failure}</AlertTitle>
                </Alert>
              ) : null}
              <DocErrorStrip errors={errors} />
            </>
          }
          partyHint={partyHint}
          takesStock={takesStock}
          paidAtOnce={posOn}
          locations={locations}
          postingNote={posting}
          openRow={openRow}
          errors={errors}
          rowErrors={rowErrors}
          rowDep={rowDep}
          cellDeps={[
            t,
            language,
            kind,
            description,
            refs,
            engine.change,
            kit.dimensions,
            kit.projectOn,
            parent.discountsAndMargin,
            idPrefix,
            assetsHeld,
          ]}
          itemHolds={itemHolds}
          itemDetails={itemDetails}
          addItem={addItem}
          takeSources={
            values.customer ? (
              <ShortSources
                customer={values.customer}
                draft={engine.latest}
                commit={engine.commit}
                change={engine.change}
              />
            ) : null
          }
          fromAddress={
            recordId ? null : (
              <SalesSourcesFromAddress
                draft={engine.latest}
                commit={engine.commit}
                change={engine.change}
              />
            )
          }
          totals={totals}
          baseTotal={baseTotal}
          foreignCode={foreignCode}
          rate={foreignCode ? ratePicker : null}
          books={
            booksOff ? null : (
              <>
                <PropertyGroup title={t('accountingInvoice.accountingTitle')}>
                  {kit.head(kind.accountField)}
                  {kit.head('costCenter')}
                  {dimensionList.map((item) => (
                    <div key={item.fieldname} className='contents'>
                      {kit.head(item.fieldname, { label: item.label })}
                    </div>
                  ))}
                  {dimensionNames.includes('project')
                    ? kit.head('project')
                    : null}
                </PropertyGroup>
                {recordId ? (
                  <JournalPreview
                    id={recordId}
                    version={versionOf(saved?.updatedAt)}
                  />
                ) : null}
              </>
            )
          }
          save={save}
          showBar={
            !save.afterFirstEdit ||
            save.edited !== 0 ||
            errors.length !== 0 ||
            Boolean(save.send)
          }
        />
      </DocCurrencyProvider>
    );

  // What was paid to the supplier ahead: read by the saved invoice, or by its supplier and orders before that.
  const supplierAdvancePath =
                values.isPaid === 'true'
                  ? ''
                  : recordId
                    ? booksOff
                      ? `purchasing/invoices/${encodeURIComponent(recordId)}/advances`
                      : `accounting/invoices/${kind.type}/${encodeURIComponent(recordId)}/advances`
                    : values.supplier
                      ? `purchasing/supplierAdvances?${new URLSearchParams({
                          supplier: values.supplier,
                          orders: [
                            ...new Set(
                              (draft.lines.items ?? []).flatMap(
                                (row) => row.values.purchaseOrder || [],
                              ),
                            ),
                          ].join(','),
                        }).toString()}`
                      : '';

  // A project of short forms draws the purchase invoice its own way (`purchasing/invoice/invoice-short.tsx`); a return, a
  // debit note and a buying list keep this screen.
  if (purchase && shortEntry && usesShortInvoice(values))
    return (
      <DocCurrencyProvider currency={values.currency}>
        <InvoiceShort
          editable={Boolean(onChange)}
          kit={kit}
          refs={refs}
          idPrefix={idPrefix}
          recordId={recordId}
          problems={problems}
          engine={engine}
          draft={draft}
          summary={summary}
          precision={foreignCode ? 2 : 0}
          money={money}
          strip={
            <>
              {strip}
              {refusalText ? (
                <Alert
                  variant='destructive'
                  data-slot='calc-refusal'
                  className='mb-4'
                >
                  <AlertTitle>{refusalText}</AlertTitle>
                </Alert>
              ) : null}
              {failure ? (
                <Alert variant='destructive' className='mb-4'>
                  <AlertTitle>{failure}</AlertTitle>
                </Alert>
              ) : null}
              <DocErrorStrip errors={errors} />
            </>
          }
          notices={
            goods && recordId ? (
              <div className='empty:hidden'>
                <GoodsNotices
                  goods={goods}
                  recordId={recordId}
                  draft={draft}
                  onChange={(next) => engine.change(next)}
                  nameOf={(id) =>
                    itemRows.find((row) => row.key === id)?.values.itemName ??
                    ''
                  }
                  unitOf={(id) => {
                    const uom = itemRows.find((row) => row.key === id)?.values
                      .uom;
                    return refs?.uom?.[uom ?? '']?.name ?? uom ?? '';
                  }}
                />
              </div>
            ) : null
          }
          quality={
            quality ? (
              <QualityBanner
                quality={quality}
                names={(index) => itemRows[index]?.values.itemName ?? ''}
                onDrop={(index) =>
                  engine.change({
                    ...draft,
                    lines: {
                      ...draft.lines,
                      items: itemRows.filter((_, at) => at !== index),
                    },
                  })
                }
              />
            ) : null
          }
          qualityCell={
            quality
              ? (index) => (
                  <QualityCell
                    quality={quality}
                    index={index}
                    canCreate={mayInspect}
                  />
                )
              : undefined
          }
          goods={goods}
          partyHint={partyHint}
          kindControl={kindInHead(values) ? kindControl : null}
          fromSources={fromSources}
          supplierPath={links.recordPath('supplier', values.supplier ?? '')}
          sourced={sourced}
          postingNote={posting}
          openRow={openRow}
          errors={errors}
          rowErrors={rowErrors}
          rowDep={rowDep}
          cellDeps={[
            t,
            language,
            kind,
            description,
            refs,
            engine.change,
            kit.dimensions,
            kit.projectOn,
            parent.discountsAndMargin,
            idPrefix,
            assetsHeld,
            goods,
            quality,
          ]}
          itemHolds={itemHolds}
          itemDetails={itemDetails}
          addItem={addItem}
          takeSources={
            values.supplier ? (
              <TakeSources
                supplier={values.supplier}
                draft={engine.latest}
                commit={engine.commit}
                change={engine.change}
              />
            ) : null
          }
          fromAddress={
            recordId ? null : (
              <SourcesFromAddress
                draft={engine.latest}
                commit={engine.commit}
                change={engine.change}
              />
            )
          }
          totals={totals}
          advanceNote={<AdvanceHeld path={supplierAdvancePath} />}
          advancePath={supplierAdvancePath}
          advanceAuto={
            !recordId && values.allocateAdvancesAutomatically === 'true'
          }
          advance={
            <AdvanceRow
              rows={advanceRows}
              draft={engine.latest}
              onCommit={engine.commit}
              path={supplierAdvancePath}
              auto={
                !recordId && values.allocateAdvancesAutomatically === 'true'
              }
              total={totals.total}
              idPrefix={idPrefix}
            />
          }
          foreignCode={foreignCode}
          baseTotal={baseTotal}
          rateNote={
            foreignCode
              ? [
                  t('accounting.invoiceFx.rateSub', {
                    from: foreignCode,
                    to: COMPANY_CURRENCY,
                  }),
                  rateDate,
                ]
                  .filter(Boolean)
                  .join(', ')
              : undefined
          }
          rateError={
            foreignCode && engine.rateMissing
              ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
              : undefined
          }
          discountTyped={discountTyped}
          books={
            booksOff ? null : (
              <>
                <PropertyGroup title={t('accountingInvoice.accountingTitle')}>
                  {kit.head(kind.accountField, {
                    label: t('purchasingScreens.invoice.side.payable'),
                  })}
                  {kit.head('costCenter', {
                    label: t('purchasingScreens.invoice.side.costCenter'),
                  })}
                  {dimensionList.map((item) => (
                    <OptionalField
                      key={item.fieldname}
                      kit={kit}
                      name={item.fieldname}
                      refs={refs}
                      problems={problems}
                      label={item.label}
                    />
                  ))}
                  {dimensionNames.includes('project') ? row('project') : null}
                  {row('againstExpenseAccount')}
                  {row('additionalDiscountAccount')}
                  {row('useCompanyRoundoffCostCenter')}
                  {row('isOpening')}
                  {row('writeOffAmount')}
                  {row('writeOffAccount')}
                  {row('writeOffCostCenter')}
                </PropertyGroup>
                <EntriesPreview
                  path={
                    recordId &&
                    goods &&
                    !goods.lines.some(
                      (line) =>
                        Number(line.missingQty) > 0 && !line.missingHandling,
                    )
                      ? `purchasing/invoices/${encodeURIComponent(recordId)}/preview?v=${String((saved?.version as number | string | undefined) ?? '')}`
                      : ''
                  }
                />
              </>
            )
          }
          save={save}
          showBar={
            !save.afterFirstEdit ||
            save.edited !== 0 ||
            errors.length !== 0 ||
            Boolean(save.send)
          }
        />
      </DocCurrencyProvider>
    );

  return (
    <DocCurrencyProvider currency={values.currency}>
      <DocumentFrame
        summary={summary}
        totalsWide
        afterAside
        strip={
          <>
            {strip}
            {goods && recordId ? (
              <div className='mb-4 empty:hidden'>
                <GoodsNotices
                  goods={goods}
                  recordId={recordId}
                  draft={draft}
                  onChange={(next) => engine.change(next)}
                  nameOf={(id) =>
                    itemRows.find((row) => row.key === id)?.values.itemName ??
                    ''
                  }
                  unitOf={(id) => {
                    const uom = itemRows.find((row) => row.key === id)?.values
                      .uom;
                    return refs?.uom?.[uom ?? '']?.name ?? uom ?? '';
                  }}
                />
              </div>
            ) : null}
            {refusalText ? (
              <Alert
                variant='destructive'
                data-slot='calc-refusal'
                className='mb-4'
              >
                <AlertTitle>{refusalText}</AlertTitle>
              </Alert>
            ) : null}
            {failure ? (
              <Alert variant='destructive' className='mb-4'>
                <AlertTitle>{failure}</AlertTitle>
              </Alert>
            ) : null}
            <DocErrorStrip errors={errors} />
          </>
        }
        placement='page'
        top={headTop}
        lines={
          <>
            {linesSection}
            {imported ? (
              <>
                <CustomsSection kit={kit} />
                <ImportTaxSection
                  draft={draft}
                  kit={kit}
                  layout={layoutFor(740)}
                  problems={problems}
                  cellDeps={[t, language, kind, engine.change, layoutFor(740)]}
                />
              </>
            ) : null}
            {taxFold}
            {paymentsNode || emptyTerms ? null : termsFold}
            {paymentsNode ? createPortal(termsFold, paymentsNode) : null}
          </>
        }
        totals={purchaseMoney ?? totalsCard}
        after={
          purchase ? (
            <>
              {purchaseSide}
              {contactGroup}
            </>
          ) : (
            <>
              {termsGroup}
              {einvoiceGroup}
              {recordId && !booksOff ? (
                <JournalPreview
                  id={recordId}
                  version={versionOf(saved?.updatedAt)}
                />
              ) : null}
              {saleSide}
              {contactGroup}
            </>
          )
        }
        bar={
          save.afterFirstEdit &&
          save.edited === 0 &&
          errors.length === 0 &&
          !save.send ? undefined : (
            <DocBar
              total={{
                label: t(
                  !purchase && totals.head === 'payable'
                    ? 'sales.screens.invoice.totals.receivable'
                    : `accountingInvoice.doc.totalHead.${totals.head}`,
                ),
                value: inCurrency(money(totals.total)),
                onClick: () =>
                  document
                    .getElementById('doc-totals')
                    ?.scrollIntoView({ block: 'center' }),
              }}
              summary={
                <span className='hidden text-sm text-muted-foreground @min-[40rem]/doc:inline'>
                  {t('accountingInvoice.doc.bar.summary', {
                    count: itemRows.length,
                  })}
                </span>
              }
              edited={save.edited}
              errors={errors.length}
              onNextError={() => {
                const first = errors[0];
                if (first) focusFirst(first);
              }}
              onDiscard={save.onDiscard}
              shortcuts={!save.pageSaves}
              discardOnPhone
              send={save.send}
              primary={
                lock.locked ? { ...save.primary, disabled: true } : save.primary
              }
              busy={save.busy}
            />
          )
        }
      />
    </DocCurrencyProvider>
  );
}

import { focusDocField, type DocDetail } from '#components/document-form';
import { BarcodeTag } from '#components/barcode-tag';
import { ScanInput } from '#components/scan-input';
import { itemDiffShown, plainDiffShown, type LineTable } from './row-rules.js';
import { holds, type Rule } from '../../catalogs/conditions.js';

function focusFirst(error: DocError): void {
  focusDocField(error.field, error.reveal);
}

/** A rule against a row and the invoice around it. */
function kitHolds(
  rule: Rule,
  values: Readonly<Record<string, string>>,
  parent: Readonly<Record<string, string>>,
): boolean {
  return holds(rule, { values, parent }, true);
}

/** The advances a payment can give this invoice. */
interface Advance {
  readonly referenceType: 'paymentEntry' | 'journalEntry';
  readonly referenceRow: string | null;
  readonly id: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly remarks: string | null;
  readonly unallocatedAmount: number;
}

/**
 * What the party and the company lent the invoice, read-only: rows of the "Khác" and "Liên hệ" groups of the property column
 * (label left, value right; an address takes the whole row under its label, rule 16). Only what holds something is drawn; the
 * party's own cells are the cells above. `names` says which fields (`OTHER_READS`, `CONTACT_READS`, the print group's `language`).
 */
const LONG_READS: ReadonlySet<string> = new Set([
  'addressDisplay',
  'companyAddressDisplay',
  'billingAddressDisplay',
]);
const otherReads = (kind: InvoiceKind): readonly string[] =>
  kind.key === 'sales'
    ? ['company', 'territory', 'customerGroup', 'companyTaxId']
    : ['company', 'supplierGroup'];
const contactReads = (kind: InvoiceKind): readonly string[] =>
  kind.key === 'sales'
    ? [
        'addressDisplay',
        'contactDisplay',
        'contactMobile',
        'contactEmail',
        'companyAddressDisplay',
      ]
    : [
        'addressDisplay',
        'contactDisplay',
        'contactMobile',
        'contactEmail',
        'billingAddressDisplay',
      ];

/** The fields of `names` that hold a value to read; a group with none is not drawn (rule 18). */
function readsOf(
  kit: FieldKit,
  names: readonly string[],
  refs: CatalogRefs | undefined,
  saved: Readonly<Record<string, unknown>> | undefined,
): {
  name: string;
  field: NonNullable<ReturnType<FieldKit['field']>>;
  value: string;
}[] {
  return names.flatMap((name) => {
    const field = kit.field(name);
    const value =
      kit.values[name] ||
      (typeof saved?.[name] === 'string' ? saved[name] : '');
    // A link whose name this form does not hold (a new invoice has only the id) is left out rather than drawn as a code.
    const unnamed =
      field?.type === 'catalog' &&
      field.catalog !== undefined &&
      !refs?.[field.catalog]?.[value];
    return field && value && !unnamed ? [{ name, field, value }] : [];
  });
}

function MoreReads({
  kit,
  refs,
  shown,
}: {
  readonly kit: FieldKit;
  readonly refs?: CatalogRefs;
  readonly shown: ReturnType<typeof readsOf>;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  void kit;
  if (!shown.length) return null;
  return (
    <div data-slot='invoice-reads' className='contents'>
      {shown.map(({ name, field, value }) => (
        <ReadRow
          key={name}
          name={name}
          label={t(field.title)}
          long={LONG_READS.has(name)}
        >
          {readText(field, value, undefined, i18n.language, t, refs)}
        </ReadRow>
      ))}
    </div>
  );
}
