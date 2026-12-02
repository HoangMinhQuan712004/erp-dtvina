import { useApiClient } from '@nocobase/app-client';
import { moneyInWords } from '@erp2/accounting-calc';
import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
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
  DocFold,
  DocGrid,
  DocKindPicker,
  DocLines,
  DocSection,
  DocShortcuts,
  DocTotals,
  DocumentFrame,
  LockedDate,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { DimensionsFold } from '../dimensions/dimensions-fold.js';
import { useDimensionDefaults } from '../dimensions/use-dimensions.js';
import { useCatalogLinks } from '../../catalogs/links.js';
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
    };
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    /** The page already binds Ctrl S (a record page does): the bar only writes the key. */
    readonly pageSaves?: boolean;
  };
  /** A failure the server gave in words (not at a cell). */
  readonly failure?: string;
}

function useMoney(): (value: number) => string {
  const { i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 6,
  });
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
    // eslint-disable-next-line @eslint-react/set-state-in-effect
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
const READ_LINKS = [
  'territory',
  'customerGroup',
  'supplierGroup',
  'company',
  // The print language the invoice took from its party (a Language record, read-only in the print section).
  'language',
];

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

const rowKey = (): string =>
  `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** The cells of a fold that hold something, as the one line it shows while shut ("Phải thu 131, Trung tâm chi phí Chính"). */
function summaryOf(
  kit: FieldKit,
  names: readonly string[],
  refs: CatalogRefs | undefined,
  language: string,
  t: (key: string) => string,
): string {
  const parts = names.flatMap((name) => {
    const field = kit.field(name);
    const value = kit.values[name] ?? '';
    if (!field || !value || value === 'false' || !kit.shown(name)) return [];
    // A link whose name is not known here (a new form holds only the id) says nothing rather than a code.
    if (
      field.type === 'catalog' &&
      field.catalog &&
      !refs?.[field.catalog]?.[value]
    )
      return [];
    const text = readText(field, value, undefined, language, t, refs);
    return text ? [text] : [];
  });
  const shown = parts.slice(0, 3).join(', ');
  return parts.length > 3 ? `${shown} +${parts.length - 3}` : shown;
}

const filled = (
  values: Readonly<Record<string, string>>,
  names: readonly string[],
) => names.some((name) => Boolean(values[name]) && values[name] !== 'false');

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
  save,
  failure,
}: InvoiceFormProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const refs = useNamedLinks(description, draft.values, known, READ_LINKS);
  const money = useMoney();
  const { settings, company } = useInvoiceSettings();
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
  useDimensionDefaults({
    isNew: !recordId,
    values: kit.values,
    hasCell: (name) => Boolean(kit.field(name)),
    set: kit.set,
  });
  const { attach: attachColumn, layoutFor } = useColumnWidth();
  const rules = checkConfigOf(kind).lineRules ?? {};
  const [open, setOpen] = useState<string | null>(null);
  const [advanceBusy, setAdvanceBusy] = useState(false);
  const [advanceNote, setAdvanceNote] = useState<string>();
  const purchase = kind.key === 'purchase';
  const itemRows = useMemo(() => draft.lines.items ?? [], [draft.lines.items]);
  const taxRows = draft.lines.taxes ?? [];
  const wise = draft.lines.itemWiseTaxDetails ?? [];
  const scheduled = hasSchedule(kind, values);
  const language = i18n.language;
  const tr = (key: string) => t(key);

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
            if (table === 'items' && row) setOpen(row.key);
          },
        });
        continue;
      }
      const field = kit.field(path);
      list.push({
        field: path,
        label: `${field ? t(field.title) : path}: ${text}`,
      });
    }
    return list;
  }, [problems, draft.lines, description.lines, kit, t, language]);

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
  const lineFailed = (table: string): boolean =>
    Object.keys(problems).some((path) => path.startsWith(`lines.${table}.`));

  // ---- Kind picker: sales / return / debit note are one invoice with flags.
  const form: 'regular' | 'return' | 'debitNote' =
    values.isDebitNote === 'true'
      ? 'debitNote'
      : values.isReturn === 'true'
        ? 'return'
        : 'regular';
  const pickKind = (next: 'regular' | 'return' | 'debitNote') =>
    engine.change({
      ...draft,
      values: {
        ...values,
        isReturn: next === 'return' ? 'true' : 'false',
        ...(kind.forms.includes('debitNote')
          ? { isDebitNote: next === 'debitNote' ? 'true' : 'false' }
          : {}),
        updateOutstandingForSelf:
          next === 'return' && values.returnAgainst ? 'true' : 'false',
      },
    });
  const kinds = kind.forms.map((value) => ({
    value,
    label: t(
      value === 'regular'
        ? `accountingInvoice.doc.kinds.${kind.key}`
        : `accountingInvoice.doc.kinds.${value}`,
    ),
  }));

  // ---- The item table.
  const itemSpec = itemsSpec(kind);
  const addItem = (source?: LineDraft): void => {
    const start =
      typeof itemSpec.newLine === 'function'
        ? itemSpec.newLine(itemRows, parent)
        : (itemSpec.newLine ?? {});
    const row: LineDraft = source
      ? { key: rowKey(), values: { ...source.values } }
      : { key: rowKey(), values: { ...start } };
    engine.change({
      ...draft,
      lines: { ...draft.lines, items: [...itemRows, row] },
    });
  };
  // Kept between draws: `DocLines` compares it to tell whether an old line must be drawn again (`cellDeps`).
  const itemColumns = useMemo<DocLineColumn[]>(
    () => [
      {
        key: 'item',
        header: t('accountingInvoice.doc.columns.item'),
        role: 'name',
        width: 'minmax(9rem,1fr)',
      },
      {
        key: 'qty',
        header: t('accountingInvoice.doc.columns.qty'),
        // `rate`, not `quantity`: a card gives the quantity 5.5rem, too little for the number and its unit side by side.
        role: 'rate',
        // The quantity and its unit share the cell: a unit box of 4.25rem and a number of five digits; the rest goes to the item.
        width: '9rem',
      },
      {
        key: 'rate',
        header: t('accountingInvoice.doc.columns.rate'),
        role: 'rate',
        // Room for a ten-figure price (13.791.000) in its box; the item's name takes what the other columns leave.
        width: '8rem',
      },
      {
        key: 'percent',
        header: t('accountingInvoice.doc.columns.percent'),
        role: 'percent',
        width: '4.25rem',
      },
      {
        key: 'amount',
        header: t('accountingInvoice.doc.columns.amount'),
        role: 'amount',
        width: 'minmax(7rem,max-content)',
      },
    ],
    [t],
  );
  const itemHolds = (row: LineDraft, name: string): boolean => {
    const rule = rules.items?.depends?.[name];
    return !rule || kitHolds(rule, row.values, parent);
  };

  /**
   * The dimension and project cells of a line, in the strip under it (not columns of the table): a cell left empty says what it
   * takes from the head, as `get_gl_dict` does when the ledger line is made.
   */
  const dimensionStrip = (
    table: LineTable,
    row: LineDraft,
    index: number,
  ): ReactNode => (
    <>
      {kit.dimensions.map((item) => {
        const name = item.fieldname;
        if (!kit.lineField(table, name)) return null;
        return kit.stripCell(table, row, name, index, {
          label: item.label,
          emptyText: values[name]
            ? t('accounting.dimension.fold.fromHead')
            : undefined,
        });
      })}
      {kit.projectOn && kit.lineField(table, 'project')
        ? kit.stripCell(table, row, 'project', index)
        : null}
    </>
  );

  /** The cells of the strip under an item row, typed ones first, as the rules let them show. */
  const itemStrip = (row: LineDraft, index: number): ReactNode => {
    const typed = [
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
    return (
      <>
        <div className='col-span-full'>
          {kit.stripCell('items', row, 'description', index, { span: 4 })}
        </div>
        {typed.map((name) =>
          kit.stripCell('items', row, name, index, {
            span: name === kind.itemAccount ? 2 : 1,
          }),
        )}
        {assetNames.map((name) =>
          kit.stripCell('items', row, name, index, {
            span: 2,
            readOnly: name === 'assetCategory',
          }),
        )}
        {deferredNames.map((name) =>
          kit.stripCell('items', row, name, index, {
            span: name === deferred[1] ? 2 : 1,
          }),
        )}
        {dimensionStrip('items', row, index)}
        <ItemDiffs kit={kit} row={row} names={diff} refs={refs} />
      </>
    );
  };

  // ---- Lines of the folds.
  const takeAdvances = async (): Promise<void> => {
    if (!recordId) return;
    setAdvanceBusy(true);
    setAdvanceNote(undefined);
    try {
      const { data } = await api.request<{ data: Advance[] }>({
        path: `accounting/invoices/${kind.type}/${encodeURIComponent(recordId)}/advances`,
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
    printed !== 0 || itemRows.length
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

  const headTop = (
    <div ref={attachColumn} className='grid gap-4'>
      <DocKindPicker
        label={t('accountingInvoice.doc.kinds.label')}
        value={form}
        onChange={pickKind}
        disabled={Boolean(against)}
        options={kinds}
      />
      <DocGrid>
        {kit.head(kind.party, {
          span: 2,
          sub:
            values.taxId || values.addressDisplay
              ? [
                  values.taxId
                    ? t('accountingInvoice.partyTaxId', { taxId: values.taxId })
                    : '',
                  values.addressDisplay,
                ]
                  .filter(Boolean)
                  .join('. ')
              : undefined,
        })}
        {purchase ? kit.head('billNo') : null}
        {purchase ? kit.head('billDate') : null}
        <DocField
          name='postingDate'
          label={t(
            kit.field('postingDate')?.title ??
              'accountingInvoice.columns.postingDate',
          )}
          required
          htmlFor={`${idPrefix}-postingDate`}
          error={problems.postingDate}
          hint={posting}
        >
          <LockedDate
            id={`${idPrefix}-postingDate`}
            label={t(
              kit.field('postingDate')?.title ??
                'accountingInvoice.columns.postingDate',
            )}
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
        {kit.head('dueDate')}
        {kit.head('currency')}
        {kit.head('conversionRate', {
          sub: t('accounting.invoiceFx.rateSub', {
            from: values.currency,
            to: COMPANY_CURRENCY,
          }),
          error: engine.rateMissing
            ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
            : undefined,
        })}
        {against ? (
          <DocField
            name='returnAgainst'
            label={t(
              kit.field('returnAgainst')?.title ??
                'accountingInvoice.returnAgainst',
            )}
            span={2}
          >
            <AgainstValue kind={kind} id={against} />
          </DocField>
        ) : null}
        {against && form === 'return'
          ? kit.headSwitch('updateOutstandingForSelf', { span: 2 })
          : null}
        {purchase ? kit.headSwitch('isPaid') : null}
        {purchase ? kit.headSwitch('isImport') : null}
      </DocGrid>
      {purchase && values.isPaid === 'true' ? (
        <div
          data-slot='invoice-paid'
          className='rounded-xl border bg-muted/40 p-3'
        >
          <DocGrid>
            {kit.head('modeOfPayment')}
            {kit.head('cashBankAccount', { span: 2 })}
            {kit.head('paidAmount')}
            {kit.head('clearanceDate')}
          </DocGrid>
        </div>
      ) : null}
    </div>
  );

  const linesSection = (
    <DocSection
      title={t('accountingInvoice.doc.items.title')}
      count={itemRows.length}
      action={<DocShortcuts />}
    >
      <DocLines<LineDraft & { readonly id: string }>
        layout={layoutFor(740)}
        mode='edit'
        rows={itemRows.map((row) => ({ ...row, id: row.key }))}
        columns={itemColumns}
        addLabel={t('accountingInvoice.doc.items.add')}
        openRowId={open}
        onOpenRowChange={setOpen}
        rowLabel={(_row, index) =>
          t('accountingInvoice.doc.items.row', { row: index + 1 })
        }
        rowErrors={rowErrors}
        onAdd={() => addItem()}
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
          if (column.key === 'item')
            return kit.cell('items', row, 'itemCode', index);
          if (column.key === 'qty')
            return (
              <span className='flex w-full min-w-0 items-center gap-1.5'>
                <span className='min-w-0 flex-1'>
                  {kit.cell('items', row, 'qty', index)}
                </span>
                {/* A card has room for a whole unit ("Thùng", "Hộp"); a table cell keeps the box small for the item's name. */}
                <span
                  className={cn(
                    'shrink-0',
                    layoutFor(740) === 'table' ? 'w-[4.25rem]' : 'w-[6.5rem]',
                  )}
                >
                  {kit.cell('items', row, 'uom', index, {
                    bare: layoutFor(740) === 'table',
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
        renderExpansion={(row, index) => itemStrip(row, index)}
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
        ]}
        rowDep={rowDep}
      />
    </DocSection>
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
  const totalsCard = (
    <DocTotals
      label={t(`accountingInvoice.doc.totalHead.${totals.head}`)}
      total={inCurrency(money(totals.total))}
      lines={[
        ...(foreignCode && baseTotal
          ? [
              {
                key: 'baseTotal',
                label: t('accounting.invoiceFx.baseTotal'),
                value: `${money(baseTotal)} ${COMPANY_CURRENCY}`,
              },
            ]
          : []),
        ...totals.lines.map((line) => ({
          key: line.key,
          label: line.text
            ? line.label
            : t(`accountingInvoice.totals.${line.label}`),
          value: inCurrency(money(shownValue(line))),
          tone: line.tone,
        })),
      ]}
      outstanding={
        totals.outstanding === undefined
          ? undefined
          : {
              label: t('accountingInvoice.totals.outstanding'),
              value: inCurrency(money(totals.outstanding)),
            }
      }
      extra={
        <div
          className='grid grid-cols-1 gap-3 [&>*]:col-span-1!'
          data-slot='invoice-discount'
        >
          <p className='text-xs font-medium text-secondary-foreground'>
            {t('accountingInvoice.doc.discount.title')}
          </p>
          <div className='grid gap-3'>
            <DocField
              name='additionalDiscountPercentage'
              label={t('accountingInvoice.doc.discount.percent')}
              htmlFor={`${idPrefix}-additionalDiscountPercentage`}
              error={problems.additionalDiscountPercentage}
            >
              {kit.headControl('additionalDiscountPercentage')}
            </DocField>
            <DocField
              name='discountAmount'
              label={t('accountingInvoice.doc.discount.amount')}
              htmlFor={`${idPrefix}-discountAmount`}
              error={problems.discountAmount}
            >
              {kit.headControl('discountAmount')}
            </DocField>
          </div>
          {discountTyped ? (
            <div className='grid gap-3'>
              {kit.head('applyDiscountOn')}
              {kit.headSwitch('isCashOrNonTradeDiscount', { span: 4 })}
            </div>
          ) : null}
          {kit.head('additionalDiscountAccount')}
          {kit.headSwitch('disableRoundedTotal', { span: 4 })}
        </div>
      }
      words={inWords || undefined}
    />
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
      role: 'text',
      width: '9rem',
    },
    {
      key: 'accountHead',
      header: t('accountingInvoice.doc.columns.account'),
      role: 'name',
      width: 'minmax(9rem,1fr)',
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
    },
    {
      key: 'netAmount',
      header: t('accountingInvoice.doc.columns.netAmount'),
      role: 'amount',
    },
  ];
  const taxHolds = (row: LineDraft, name: string): boolean => {
    const rule = rules.taxes?.depends?.[name];
    return !rule || kitHolds(rule, row.values, parent);
  };

  const taxFold = (
    <DocFold
      key='taxes'
      title={t('accountingInvoice.taxesTitle')}
      summary={summaryOf(
        kit,
        ['taxCategory', 'taxesAndCharges'],
        refs,
        language,
        tr,
      )}
      defaultOpen={taxRows.length > 0 || Boolean(values.taxesAndCharges)}
      forceOpen={
        failed(['taxCategory', 'taxesAndCharges']) || lineFailed('taxes')
      }
    >
      <div className='grid gap-4'>
        <DocGrid>
          {kit.head('taxCategory', { span: 2 })}
          {kit.head('taxesAndCharges', { span: 2 })}
        </DocGrid>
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
          renderCell={(row, column, index) => {
            if (column.key === 'netAmount' || column.key === 'taxAmount') {
              const editable =
                column.key === 'taxAmount' &&
                row.values.chargeType === 'actual';
              if (editable) return kit.cell('taxes', row, 'taxAmount', index);
              return (
                <span className='tabular-nums'>
                  {row.values[column.key]
                    ? money(amountOf(row.values[column.key]))
                    : ''}
                </span>
              );
            }
            return kit.cell('taxes', row, column.key, index, {
              label: column.header,
            });
          }}
          renderExpansion={(row, index) => (
            <>
              {[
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
                .map((name) => kit.stripCell('taxes', row, name, index))}
              {['total', 'taxAmountAfterDiscountAmount'].map((name) =>
                plainDiff(kit, 'taxes', row, name, refs),
              )}
            </>
          )}
        />
        {wise.length ? (
          <DocFold
            title={t('accountingInvoice.itemWiseTitle')}
            defaultOpen={false}
          >
            <DocLines<LineDraft & { readonly id: string }>
              mode='view'
              rows={wise.map((row) => ({ ...row, id: row.key }))}
              columns={[
                {
                  key: 'itemRow',
                  header: t('accountingInvoice.doc.columns.itemRow'),
                  role: 'text',
                  width: '6rem',
                },
                {
                  key: 'taxRow',
                  header: t('accountingInvoice.doc.columns.taxRow'),
                  role: 'text',
                  width: '6rem',
                },
                {
                  key: 'rate',
                  header: t('accountingInvoice.columns.taxRate'),
                  role: 'percent',
                  width: '6rem',
                },
                {
                  key: 'taxableAmount',
                  header: t('accountingInvoice.doc.columns.taxable'),
                  role: 'amount',
                },
                {
                  key: 'amount',
                  header: t('accountingInvoice.columns.taxAmount'),
                  role: 'amount',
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
          </DocFold>
        ) : null}
      </div>
    </DocFold>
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
  const termsFold = (
    <DocFold
      key='terms'
      title={t('accountingInvoice.doc.terms.title')}
      summary={summaryOf(kit, ['paymentTermsTemplate'], refs, language, tr)}
      defaultOpen={
        advanceRows.length > 0 ||
        // A template the party brought in stays shut on a new invoice: its name is on the fold, the rows are the template's.
        (Boolean(recordId) && Boolean(values.paymentTermsTemplate))
      }
      forceOpen={
        failed(['paymentTermsTemplate']) ||
        lineFailed('paymentSchedule') ||
        lineFailed('advances')
      }
    >
      <div className='grid gap-4'>
        {scheduled ? (
          <>
            <DocGrid>{kit.head('paymentTermsTemplate', { span: 2 })}</DocGrid>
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
              renderExpansion={(row, index) => (
                <>
                  {[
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
                      kit.stripCell('paymentSchedule', row, name, index),
                    )}
                  {['paidAmount', 'outstanding', 'discountedAmount'].map(
                    (name) =>
                      plainDiff(kit, 'paymentSchedule', row, name, refs),
                  )}
                </>
              )}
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
        <DocGrid>
          {kit.headSwitch('allocateAdvancesAutomatically', { span: 2 })}
          {kit.headSwitch('onlyIncludeAllocatedPayments', { span: 2 })}
          {kit.headSwitch('ignoreDefaultPaymentTermsTemplate', { span: 2 })}
        </DocGrid>
        <DocSection
          title={t('accountingInvoice.advancesTitle')}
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
                {t('accountingInvoice.takeAdvances')}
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
              renderExpansion={(row) =>
                row.values.referenceRow ? (
                  <p className='col-span-full text-[12.5px] text-muted-foreground'>
                    {t('accountingInvoice.doc.referenceRow', {
                      row: row.values.referenceRow,
                    })}
                  </p>
                ) : null
              }
            />
          ) : (
            <p className='text-[13px] text-muted-foreground'>
              {recordId
                ? advanceNote
                  ? t(`accountingInvoice.advanceNote.${advanceNote}`)
                  : t('accountingInvoice.takeAdvancesHint')
                : t('accountingInvoice.takeAdvancesSaveFirst')}
            </p>
          )}
        </DocSection>
      </div>
    </DocFold>
  );

  const writeOffNames = [
    'writeOffAmount',
    'writeOffAccount',
    'writeOffCostCenter',
  ];
  const writeOffFold = purchase ? (
    <DocFold
      key='writeOff'
      title={t('accountingInvoice.writeOffTitle')}
      summary={summaryOf(kit, writeOffNames, refs, language, tr)}
      defaultOpen={filled(values, writeOffNames)}
      forceOpen={failed(writeOffNames)}
    >
      <DocGrid>
        {kit.head('writeOffAmount')}
        {kit.head('writeOffAccount', { span: 2 })}
        {kit.head('writeOffCostCenter')}
      </DocGrid>
    </DocFold>
  ) : null;

  const accountNames = [
    kind.accountField,
    'costCenter',
    'useCompanyRoundoffCostCenter',
    'remarks',
    'isOpening',
    purchase ? 'againstExpenseAccount' : 'againstIncomeAccount',
  ];
  const accountingFold = (
    <DocFold
      key='accounting'
      title={t('accountingInvoice.accountingTitle')}
      summary={summaryOf(
        kit,
        [kind.accountField, 'costCenter'],
        refs,
        language,
        tr,
      )}
      defaultOpen={!values[kind.accountField]}
      forceOpen={failed(accountNames)}
    >
      <div className='grid gap-4'>
        <DocGrid>
          {kit.head(kind.accountField, { span: 2 })}
          {kit.head('costCenter', { span: 2 })}
          {kit.head(
            purchase ? 'againstExpenseAccount' : 'againstIncomeAccount',
            { span: 2 },
          )}
          {kit.headSwitch('useCompanyRoundoffCostCenter', { span: 2 })}
          {kit.headSwitch('isOpening', { span: 2 })}
        </DocGrid>
        <DocGrid>{kit.head('remarks', { span: 4 })}</DocGrid>
      </div>
    </DocFold>
  );

  const moreNames = purchase
    ? ['buyingPriceList', 'supplierGroup']
    : ['poNo', 'poDate', 'sellingPriceList', 'territory', 'customerGroup'];
  const moreFold = (
    <DocFold
      key='more'
      title={t('accountingInvoice.moreTitle')}
      summary={summaryOf(kit, moreNames, refs, language, tr)}
      defaultOpen={!values[kind.priceListField]}
      forceOpen={failed([...moreNames, kind.priceListField])}
    >
      <div className='grid gap-4'>
        <DocGrid>
          {purchase ? null : kit.head('poNo')}
          {purchase ? null : kit.head('poDate')}
          {kit.head(kind.priceListField, { span: 2 })}
        </DocGrid>
        <MoreReads kit={kit} kind={kind} refs={refs} saved={saved} />
      </div>
    </DocFold>
  );

  // ERPNext's "Print Settings" and "Terms and Conditions" sections (sales_invoice.json, purchase_invoice.json): the letter head, the
  // print heading, the language, the grouping of equal items, and the terms chosen and their text.
  const printNames = [
    'letterHead',
    'selectPrintHeading',
    'groupSameItems',
    'tcName',
  ];
  const printFold = (
    <DocFold
      key='print'
      title={t('accountingInvoice.printTitle')}
      summary={summaryOf(kit, printNames, refs, language, tr)}
      defaultOpen={Boolean(values.tcName)}
      forceOpen={failed([...printNames, 'terms'])}
    >
      <div className='grid gap-4'>
        <DocGrid>
          {kit.head('letterHead', { span: 2 })}
          {kit.head('selectPrintHeading', { span: 2 })}
          {kit.headSwitch('groupSameItems', { span: 2 })}
        </DocGrid>
        {/* `language` sits after `select_print_heading` in field_order (sales_invoice.json 209, purchase_invoice.json 183): read only,
            the party's (`fetch_from: customer.language`). */}
        <MoreReads
          kit={kit}
          kind={kind}
          refs={refs}
          saved={saved}
          only={['language']}
        />
        <DocGrid>
          {kit.head('tcName', { span: 2 })}
          {kit.head('terms', { span: 4 })}
        </DocGrid>
      </div>
    </DocFold>
  );

  return (
    <DocCurrencyProvider currency={values.currency}>
      <DocumentFrame
        totalsWide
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
        top={headTop}
        lines={linesSection}
        totals={totalsCard}
        after={
          <>
            {taxFold}
            {termsFold}
            {writeOffFold}
            {accountingFold}
            <DimensionsFold
              dimensions={kit.dimensions}
              hasProject={Boolean(kit.field('project'))}
              values={values}
              cell={(name, extra) => kit.head(name, extra)}
              failed={failed}
            />
            {moreFold}
            {printFold}
          </>
        }
        bar={
          <DocBar
            total={{
              label: t(`accountingInvoice.doc.totalHead.${totals.head}`),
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
            primary={save.primary}
            busy={save.busy}
          />
        }
      />
    </DocCurrencyProvider>
  );
}

import { focusDocField } from '#components/document-form';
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

/** The read-only cells of an item row's strip: each drawn only when it holds something that differs from its source. */
function ItemDiffs({
  kit,
  row,
  names,
  refs,
}: {
  readonly kit: FieldKit;
  readonly row: LineDraft;
  readonly names: readonly string[];
  readonly refs?: CatalogRefs;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const shown = names.filter((name) => itemDiffShown(name, row.values));
  // A catalog value the page holds no name for (a new draft's item group) is read once; the cell is empty until then, never the id.
  const unknown = shown.flatMap((name) => {
    const field = kit.lineField('items', name);
    const value = row.values[name] ?? '';
    return field?.type === 'catalog' &&
      field.catalog &&
      value &&
      !refs?.[field.catalog]?.[value]
      ? [{ type: field.catalog, id: value }]
      : [];
  });
  const found = useRecordTexts(unknown);
  const named: CatalogRefs = Object.fromEntries(
    [
      ...new Set([
        ...Object.keys(refs ?? {}),
        ...unknown.map((item) => item.type),
      ]),
    ].map((type) => [
      type,
      {
        ...(refs?.[type] ?? {}),
        ...Object.fromEntries(
          unknown
            .filter((item) => item.type === type)
            .map((item) => [
              item.id,
              { name: found.get(`${type}:${item.id}`) ?? '' },
            ]),
        ),
      },
    ]),
  ) as CatalogRefs;
  if (!shown.length) return null;
  return (
    <>
      {shown.map((name) => {
        const field = kit.lineField('items', name);
        if (!field) return null;
        return (
          <DocField
            key={name}
            label={t(field.title)}
            htmlFor={`diff-${row.key}-${name}`}
          >
            <p
              id={`diff-${row.key}-${name}`}
              className='min-h-8 text-sm leading-8 tabular-nums'
            >
              {readText(
                field,
                row.values[name] ?? '',
                cellUnit('items', name, row.values),
                i18n.language,
                t,
                named,
              )}
            </p>
          </DocField>
        );
      })}
    </>
  );
}

import { useRecordTexts } from '../deferred/use-record-texts.js';
import {
  itemDiffShown,
  plainDiffShown,
  cellUnit,
  type LineTable,
} from './row-rules.js';

/** One read-only cell of a tax or schedule row's strip, drawn when it holds something. */
function plainDiff(
  kit: FieldKit,
  table: LineTable,
  row: LineDraft,
  name: string,
  refs?: CatalogRefs,
): ReactNode {
  if (!plainDiffShown(name, row.values)) return null;
  const field = kit.lineField(table, name);
  if (!field) return null;
  return (
    <PlainDiff
      key={name}
      field={field}
      value={row.values[name] ?? ''}
      unit={cellUnit(table, name, row.values)}
      refs={refs}
    />
  );
}

function PlainDiff({
  field,
  value,
  unit,
  refs,
}: {
  readonly field: NonNullable<ReturnType<FieldKit['lineField']>>;
  readonly value: string;
  readonly unit: ReturnType<typeof cellUnit>;
  readonly refs?: CatalogRefs;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <DocField label={t(field.title)}>
      <p className='min-h-8 text-sm leading-8 tabular-nums'>
        {readText(field, value, unit, i18n.language, t, refs)}
      </p>
    </DocField>
  );
}

/**
 * What the party and the company lent the invoice, read-only, in the "Thông tin thêm" fold: the contact, the territory, the
 * company's address and tax number. Only what holds something is drawn; the party's own cells are the cells above.
 */
function MoreReads({
  kit,
  kind,
  refs,
  saved,
  only,
}: {
  readonly kit: FieldKit;
  readonly kind: InvoiceKind;
  readonly refs?: CatalogRefs;
  readonly saved?: Readonly<Record<string, unknown>>;
  /** Draw only these read-only fields (the print section's `language`), instead of the "Thông tin thêm" ones. */
  readonly only?: readonly string[];
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const names = only
    ? only
    : kind.key === 'sales'
      ? [
          'company',
          'contactDisplay',
          'contactMobile',
          'contactEmail',
          'territory',
          'customerGroup',
          'companyAddressDisplay',
          'companyTaxId',
        ]
      : [
          'company',
          'addressDisplay',
          'contactDisplay',
          'contactMobile',
          'contactEmail',
          'supplierGroup',
          'billingAddressDisplay',
        ];
  const shown = names.flatMap((name) => {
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
  if (!shown.length) return null;
  return (
    <dl
      data-slot='invoice-reads'
      className='grid grid-cols-2 gap-x-4 gap-y-3 @min-[40rem]/doc:grid-cols-4'
    >
      {shown.map(({ name, field, value }) => (
        <div key={name} className='min-w-0'>
          <dt className='text-xs text-muted-foreground'>{t(field.title)}</dt>
          <dd className='text-sm break-words whitespace-pre-line'>
            {readText(field, value, undefined, i18n.language, t, refs)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
