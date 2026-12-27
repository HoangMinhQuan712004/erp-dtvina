import { useFeatureOff } from '#lib/features';
import { BarcodeTag } from '#components/barcode-tag';
import { ScanInput } from '#components/scan-input';
import { Switch } from '#components/ui/switch';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, ClipboardList, Search } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  type ClipboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocSection,
  DocumentFrame,
  DocView,
  focusDocField,
  useOpenRowControl,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { DatePicker } from '#components/date-picker';
import { TimeInput } from '#components/time-input';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  FigureRow,
  PropertyGroup,
  ReadRow,
} from '#components/record-frame/groups';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useListData } from '#hooks/use-list-data';
import { useLatest } from '#hooks/use-latest';
import { dayText } from '#lib/day-text';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { BatchCell } from '../batch-cell.js';
import { useBatchTracked } from '../use-batch-tracked.js';
import { useSerialTracked } from '../use-serial-tracked.js';
import { SerialCell } from '../trace/serial-cell.js';
import { serialList } from '../trace/serial-list.js';
import { useCatalogRows } from '../catalog-rows.js';
import { COUNT_KEY, DRAFT_ENTRIES_PATH } from '../voucher-config.js';
import { FetchDialog, type FetchAnswer } from './fetch-dialog.js';
import {
  figuresOf,
  keeps,
  mergeFetched,
  numberOf,
  parsePasted,
  totalsOf,
  type CountFilter,
} from './model.js';
import { ShortCountFields } from './short.js';

interface ResolvedRow {
  readonly itemCode: string | null;
  readonly itemName: string | null;
  readonly stockUom: string | null;
  readonly warehouse: string | null;
}

export interface CountFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  readonly recordId?: string;
  readonly bar?: {
    readonly onSave: () => void;
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    readonly pageSaves?: boolean;
    readonly send?: {
      readonly label: ReactNode;
      readonly onSelect: () => void;
    };
  };
  readonly facts?: readonly DocMetaItem[];
  readonly cancelledNote?: ReactNode;
  /** The count itself came from the add form with no warehouse yet: the fetch opens at once. */
  readonly openFetch?: boolean;
}

/** The short form stands in for a draft being typed where the company runs the short edition. */
export function CountFields(props: CountFieldsProps): ReactElement {
  const short = useFeatureOff('fullEntry');
  return short && props.onChange && props.status === 'draft' ? (
    <ShortCountFields {...props} />
  ) : (
    <FullCountFields {...props} />
  );
}

const PURPOSES = ['stockReconciliation', 'openingStock'] as const;

interface Company {
  readonly inventoryAccountingMethod?: string;
}

const money = (value: number, language: string): string =>
  formatAmount(String(value), language);
const signed = (value: number, language: string): string =>
  value > 0 ? `+${money(value, language)}` : money(value, language);
/** Amounts of money are whole dong; the quantities and the rates keep their decimals. */
const cash = (value: number, language: string): string =>
  money(Math.round(value), language);
const signedCash = (value: number, language: string): string =>
  signed(Math.round(value), language);

/** "15/12/2026 17:00" from the posting date and time of the form. */
const timeOf = (draft: CatalogDraft): string =>
  (draft.values.postingTime ?? '').slice(0, 5);

/**
 * The stock count (Kiểm kê) and the opening stock as one frame (docs/design/kho-ui.md, mục 2): the count typed straight in the table,
 * the difference and its entries worked out as the person types, the progress of the counting, and the two accounts of the shortage
 * and the surplus. The ledger and the posting remain the server's; what shows before confirming is the same figure the server derives.
 */
function FullCountFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  status,
  recordId,
  bar,
  facts,
  cancelledNote,
  openFetch,
}: CountFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  // Kế toán off: no accounts, no entries (tat-phan-he-kiem-ke 2.5).
  const noAccounting = useFeatureOff('accounting');
  const api = useApiClient();
  const language = i18n.language;
  const values = draft.values;
  const rows = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const live = Boolean(onChange) && status === 'draft';
  // K57a: in scan mode the book figure is worked out when the count is confirmed, not shown (mock ma-vach.html, kiem-ke).
  const scanOff = useFeatureOff('itemBarcodes');
  const scanMode = !scanOff && values.scanMode === 'true';
  const opening = values.purpose === 'openingStock';
  const warehouses = useCatalogRows('warehouse');
  const batchItems = useBatchTracked(
    rows.map((row) => row.values.itemCode ?? ''),
  );
  const showBatch =
    batchItems.size > 0 || rows.some((row) => Boolean(row.values.batchNo));
  // K57b: a serial item is counted by the numbers that are missing or in surplus (server/stock/count.ts), so the cell names as many as the difference.
  const serialItems = useSerialTracked(
    rows.map((row) => row.values.itemCode ?? ''),
  );
  const showSerial =
    serialItems.size > 0 || rows.some((row) => Boolean(row.values.serialNo));
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  const draftNow = useLatest(draft);
  const company = useListData<{ data: Company }>('accounting/company', {
    remember: true,
  });
  const periodic = company.data?.data.inventoryAccountingMethod === 'periodic';
  const [filter, setFilter] = useState<CountFilter>('all');
  const [query, setQuery] = useState('');
  const [fetching, setFetching] = useState(Boolean(openFetch));
  const [drafts, setDrafts] = useState<FetchAnswer['drafts']>([]);

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () => description.lines.find((line) => line.key === 'items')?.fields ?? [],
    [description],
  );
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);

  const commit = (next: CatalogDraft): void => onChange?.(next);
  const set = (name: string, value: string): void => {
    const now = draftNow();
    // An opening stock: the warehouse of the head fills the lines that have none ("Chọn để điền mọi dòng").
    const fill =
      name === 'setWarehouse' && now.values.purpose === 'openingStock' && value;
    commit({
      ...now,
      values: { ...now.values, [name]: value },
      lines: fill
        ? {
            ...now.lines,
            items: (now.lines.items ?? []).map((row) =>
              row.values.warehouse
                ? row
                : { ...row, values: { ...row.values, warehouse: value } },
            ),
          }
        : now.lines,
    });
  };
  const setRows = (next: readonly LineDraft[]): void => {
    const now = draftNow();
    commit({ ...now, lines: { ...now.lines, items: next } });
  };
  const [pasteNote, setPasteNote] = useState('');
  /** Ctrl V of rows copied from a sheet onto an opening stock: the rows are placed by the server and added (one request). */
  const onPaste = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (!live || !opening) return;
    const pasted = parsePasted(
      event.clipboardData.getData('text/plain'),
      values.setWarehouse ?? '',
    );
    if (!pasted) return;
    event.preventDefault();
    void api
      .request<{ data: { rows: readonly ResolvedRow[] } }>({
        path: 'stock/reconciliations/resolve',
        method: 'POST',
        json: {
          rows: pasted.slice(0, 500).map((row) => ({
            item: row.item,
            warehouse: row.warehouse || null,
          })),
        },
      })
      .then(({ data }) => {
        const added: LineDraft[] = [];
        let missed = 0;
        data.rows.forEach((placed, index) => {
          const source = pasted[index];
          if (!placed.itemCode || !placed.warehouse) {
            missed += 1;
            return;
          }
          added.push({
            key: `pasted-${Date.now()}-${index}`,
            values: {
              itemCode: placed.itemCode,
              itemName: placed.itemName ?? '',
              warehouse: placed.warehouse,
              stockUom: placed.stockUom ?? '',
              qty: source.qty === undefined ? '' : String(source.qty),
              valuationRate:
                source.rate === undefined ? '' : String(source.rate),
            },
          });
        });
        const now = draftNow();
        const kept = (now.lines.items ?? []).filter(
          (row) => row.values.itemCode || row.values.qty,
        );
        commit({ ...now, lines: { ...now.lines, items: [...kept, ...added] } });
        setPasteNote(
          t('stockScreens.count.opening.pasted', {
            count: added.length,
            missed,
          }),
        );
      })
      .catch(() => setPasteNote(t('stockScreens.count.opening.pasteFailed')));
  };
  const patchRow = (key: string, name: string, value: string): void =>
    setRows(
      (draftNow().lines.items ?? []).map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, [name]: value } }
          : row,
      ),
    );

  const totals = totalsOf(rows);
  const warehouse = values.setWarehouse ?? '';
  const firstItem = rows.find((row) => row.values.itemCode)?.values.itemCode;

  // The other drafts that touch the warehouse: their stock is not in the books yet (kho-ui.md, mục 2, bước 3). A saved count asks the
  // server with one item (the answer lists the drafts of the warehouse whatever the items); a fetch brings the same list at once.
  useEffect(() => {
    if (!live || !warehouse || !firstItem) return;
    let current = true;
    void api
      .request<{ data: FetchAnswer }>({
        path: 'stock/reconciliations/fetch',
        method: 'POST',
        json: { warehouse, items: [firstItem] },
      })
      .then(({ data }) => {
        if (current) setDrafts(data.drafts);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, live, warehouse, firstItem]);
  const others = drafts.filter((item) => item.id !== recordId);
  // At most two numbers in the sentence; the button opens the whole list.
  const numberList = others.map((item) => item.number ?? '').filter(Boolean);
  const draftNumbers =
    numberList.length > 2
      ? t('stockScreens.count.drafts.more', {
          numbers: numberList.slice(0, 2).join(' / '),
          count: numberList.length - 2,
        })
      : numberList.join(' / ');

  // ---- The table ---------------------------------------------------------------------------------------------------------
  const unitOf = (row: LineDraft): string => uoms.name(row.values.stockUom);
  const nameOf = (row: LineDraft): string =>
    row.values.itemName || refs?.item?.[row.values.itemCode ?? '']?.name || '';
  const shownRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        keeps(row, filter) &&
        (!needle || (row.values.itemName ?? '').toLowerCase().includes(needle)),
    );
  }, [rows, filter, query]);
  const shownForView =
    live || opening
      ? shownRows
      : rows.filter((row) => {
          const state = figuresOf(row).state;
          return state === 'over' || state === 'short';
        });
  const dropped = live || opening ? 0 : rows.length - shownForView.length;
  const indexOf = (key: string): number =>
    rows.findIndex((row) => row.key === key);

  /** An opening stock picks its items in the table: the item and its unit (one read of the item). */
  const pickItem = (key: string, id: string): void => {
    patchRow(key, 'itemCode', id);
    if (!id) return;
    void api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/item/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        const found = (draftNow().lines.items ?? []).find(
          (item) => item.key === key,
        );
        if (found?.values.itemCode !== id) return;
        const unit = typeof data.uom === 'string' ? data.uom : '';
        const name = typeof data.name === 'string' ? data.name : '';
        setRows(
          (draftNow().lines.items ?? []).map((row) =>
            row.key === key
              ? {
                  ...row,
                  values: { ...row.values, stockUom: unit, itemName: name },
                }
              : row,
          ),
        );
      })
      .catch(() => undefined);
  };

  const cellBox = (key: string, node: ReactNode): ReactNode =>
    key === 'item' ? (
      <div className='min-w-0 pt-1.5 pointer-coarse:pt-3'>{node}</div>
    ) : (
      <div className='flex min-h-8 w-full items-center justify-end in-data-[card-role]:justify-start pointer-coarse:min-h-11'>
        {node}
      </div>
    );

  const renderCell = (
    row: LineDraft & { readonly id: string },
    column: DocLineColumn,
  ): ReactNode => {
    const figures = figuresOf(row);
    const at = indexOf(row.key);
    const id = fieldId(idPrefix, `items-${at}-${column.key}`);
    const openingField = (name: string): DescribedField | undefined =>
      lineField(name);
    switch (column.key) {
      case 'item': {
        const field = openingField('itemCode');
        // A scanned row names its item itself: the picker would show nothing for an item its option list has not loaded.
        const picked =
          opening && live && field && !(row.values.barcode && nameOf(row)) ? (
            <DocControl
              docType={COUNT_KEY}
              field={field}
              line='items'
              id={id}
              label={t(field.title)}
              value={row.values.itemCode ?? ''}
              onChange={(next) => pickItem(row.key, next)}
              head={row.values}
              refs={refs}
              invalid={Boolean(problems[`lines.items.${at}.itemCode`])}
              clearable={false}
              bare
              placeholder={t('stockScreens.count.lines.pickItem')}
            />
          ) : (
            <span className='break-words'>{nameOf(row)}</span>
          );
        return row.values.barcode ? (
          <span className='flex min-w-0 flex-col'>
            {picked}
            <BarcodeTag code={row.values.barcode} />
          </span>
        ) : (
          picked
        );
      }
      case 'batch': {
        const code = row.values.itemCode ?? '';
        if (!code || !batchItems.has(code))
          return (
            <span className='block w-full text-left text-muted-foreground'>
              {row.values.batchNo ? row.values.batchNo : '-'}
            </span>
          );
        return live ? (
          <BatchCell
            id={id}
            itemCode={code}
            warehouse={row.values.warehouse || values.setWarehouse || ''}
            value={row.values.batchNo ?? ''}
            onChange={(next) => patchRow(row.key, 'batchNo', next)}
            canCreate={opening}
            invalid={Boolean(problems[`lines.items.${at}.batchNo`])}
            label={t('stockScreens.entry.batch.label')}
          />
        ) : (
          <span className='block w-full text-left'>
            {row.values.batchNo ?? ''}
          </span>
        );
      }
      case 'serial': {
        const code = row.values.itemCode ?? '';
        if (!code || !serialItems.has(code))
          return row.values.serialNo ? (
            <span className='tabular-nums'>
              {serialList(row.values.serialNo).length}
            </span>
          ) : (
            <span className='text-muted-foreground'>-</span>
          );
        const surplus = opening || figures.diffQty > 0;
        const asked = opening
          ? Number(row.values.qty ?? 0)
          : Math.abs(figures.diffQty);
        return (
          <SerialCell
            itemCode={code}
            warehouse={row.values.warehouse || values.setWarehouse || ''}
            qty={asked}
            value={row.values.serialNo ?? ''}
            onChange={(next) => patchRow(row.key, 'serialNo', next)}
            receives={surplus}
            invalid={Boolean(problems[`lines.items.${at}.serialNo`])}
            editable={live && asked > 0}
          />
        );
      }
      case 'openWarehouse': {
        const field = openingField('warehouse');
        return live && field ? (
          <DocControl
            docType={COUNT_KEY}
            field={field}
            line='items'
            id={id}
            label={t(field.title)}
            value={row.values.warehouse ?? ''}
            onChange={(next) => patchRow(row.key, 'warehouse', next)}
            head={row.values}
            refs={refs}
            invalid={Boolean(problems[`lines.items.${at}.itemCode`])}
            clearable={false}
            clamp={1}
          />
        ) : (
          <span className='w-full text-left'>
            {warehouses.name(row.values.warehouse)}
          </span>
        );
      }
      case 'openQty':
        return live ? (
          <span className='flex items-center gap-1.5'>
            <NumberCell
              id={id}
              value={row.values.qty ?? ''}
              onChange={(next) => patchRow(row.key, 'qty', next)}
              unit='number'
              label={t('stockScreens.count.lines.openQty')}
              invalid={Boolean(problems[`lines.items.${at}.qty`])}
              className='pointer-coarse:h-11'
            />
          </span>
        ) : (
          <span className='tabular-nums'>
            {money(numberOf(row.values.qty), language)}
          </span>
        );
      // Owner 2026-12-19 (record-layout.md 22b): the unit is a column of its own, never inside a quantity.
      case 'uom':
        return <span className='text-muted-foreground'>{unitOf(row)}</span>;
      case 'openRate':
        return live ? (
          <NumberCell
            id={id}
            value={row.values.valuationRate ?? ''}
            onChange={(next) => patchRow(row.key, 'valuationRate', next)}
            unit='money'
            label={t('stockScreens.count.lines.openRate')}
            invalid={Boolean(problems[`lines.items.${at}.valuationRate`])}
            className='pointer-coarse:h-11'
          />
        ) : (
          <span className='tabular-nums'>
            {money(numberOf(row.values.valuationRate), language)}
          </span>
        );
      case 'openAmount':
        return (
          <span className='font-medium tabular-nums'>
            {cash(
              numberOf(row.values.qty) * numberOf(row.values.valuationRate),
              language,
            )}
          </span>
        );
      case 'book':
        return scanMode ? (
          <span className='text-muted-foreground'>
            {t('k57.scan.bookOnConfirm')}
          </span>
        ) : (
          <span className='tabular-nums'>{money(figures.book, language)}</span>
        );
      case 'counted':
        return live ? (
          <NumberCell
            id={id}
            value={row.values.qty ?? ''}
            onChange={(next) => patchRow(row.key, 'qty', next)}
            unit='number'
            label={t('stockScreens.count.lines.counted')}
            placeholder={t('stockScreens.count.lines.notCounted')}
            invalid={Boolean(problems[`lines.items.${at}.qty`])}
            className='pointer-coarse:h-11'
          />
        ) : figures.counted === null ? (
          <span className='text-muted-foreground'>
            {t('stockScreens.count.lines.notCounted')}
          </span>
        ) : (
          <span className='tabular-nums'>
            {money(figures.counted, language)}
          </span>
        );
      case 'diff':
        return scanMode ? (
          <span className='text-muted-foreground'>
            {t('k57.scan.notCalculated')}
          </span>
        ) : figures.state === 'uncounted' ? (
          <span className='text-muted-foreground'>
            {t('stockScreens.count.lines.keep')}
          </span>
        ) : figures.state === 'match' ? (
          <span className='text-muted-foreground'>
            {t('stockScreens.count.lines.match')}
          </span>
        ) : (
          <span className='font-medium tabular-nums'>
            {signed(figures.diffQty, language)}
          </span>
        );
      case 'rate':
        return (
          <span className='tabular-nums'>
            {money(Math.round(figures.rate * 100) / 100, language)}
          </span>
        );
      case 'diffValue':
        return figures.state === 'uncounted' ||
          figures.diffValue === 0 ? null : (
          <span className='font-medium tabular-nums'>
            {signedCash(figures.diffValue, language)}
          </span>
        );
      default:
        return null;
    }
  };
  const openingColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('stockScreens.entry.lines.item'),
      role: 'name',
      width: 'minmax(11rem,1fr)',
      keepFloor: true,
    },
    ...(showBatch
      ? [
          {
            key: 'batch',
            header: t('stockScreens.entry.batch.label'),
            role: 'text' as const,
            width: '9rem',
            card: 'full' as const,
          },
        ]
      : []),
    ...(showSerial
      ? [
          {
            key: 'serial',
            header: t('k57b.serialCell.header'),
            role: 'text' as const,
            width: '9rem',
            card: 'full' as const,
          },
        ]
      : []),
    {
      key: 'openWarehouse',
      header: t('stockScreens.count.lines.openWarehouse'),
      role: 'text',
      width: 'minmax(7.5rem,9rem)',
      required: true,
      card: 'full',
    },
    {
      key: 'openQty',
      header: t('stockScreens.count.lines.openQty'),
      role: 'quantity',
      width: '5.5rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'uom',
      header: t('k57b.unitColumn'),
      role: 'text',
      width: '4.5rem',
      card: 'pair',
    },
    {
      key: 'openRate',
      header: t('stockScreens.count.lines.openRate'),
      role: 'rate',
      width: '6rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'openAmount',
      header: t('stockScreens.count.lines.openAmount'),
      role: 'rate',
      width: '6.5rem',
      card: 'pair',
    },
  ];
  const countColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('stockScreens.entry.lines.item'),
      role: 'name',
      // The name keeps its room (owner 2026-12-19, rule 22); a table too wide for the drawer scrolls sideways.
      width: 'minmax(13rem,1fr)',
    },
    ...(showBatch
      ? [
          {
            key: 'batch',
            header: t('stockScreens.entry.batch.label'),
            role: 'text' as const,
            width: '6.75rem',
            card: 'full' as const,
          },
        ]
      : []),
    ...(showSerial
      ? [
          {
            key: 'serial',
            header: t('k57b.serialCell.header'),
            role: 'text' as const,
            width: '6.75rem',
            card: 'full' as const,
          },
        ]
      : []),
    {
      key: 'uom',
      header: t('k57b.unitColumn'),
      role: 'text',
      width: '4rem',
      card: 'pair',
    },
    {
      key: 'book',
      header: t('stockScreens.count.lines.book'),
      role: 'quantity',
      width: '5rem',
      card: 'pair',
    },
    {
      key: 'counted',
      header: t('stockScreens.count.lines.counted'),
      role: 'quantity',
      width: '5.5rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'diff',
      header: t('stockScreens.count.lines.diff'),
      role: 'quantity',
      width: '5rem',
      card: 'pair',
    },
    {
      key: 'rate',
      header: t('stockScreens.count.lines.rate'),
      role: 'rate',
      width: '6.5rem',
      card: 'pair',
    },
    {
      key: 'diffValue',
      header: t('stockScreens.count.lines.diffValue'),
      role: 'amount',
      width: '9rem',
      card: 'pair',
    },
  ];
  // Without "Giá mua, giá vốn" the description carries no money field: no money column or figure is drawn.
  const showCost = !!lineField('valuationRate');
  const columns = (opening ? openingColumns : countColumns).filter(
    (column) =>
      showCost ||
      !['openRate', 'openAmount', 'rate', 'diffValue'].includes(column.key),
  );

  const details = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    if (opening) return found;
    const figures = figuresOf(row);
    if (live) {
      const field = lineField('valuationRate');
      if (field) {
        const id = fieldId(idPrefix, `items-${index}-rate-detail`);
        found.push({
          key: 'valuationRate',
          label: t('stockScreens.count.lines.newRate'),
          kind: 'edit',
          node: (
            <DocField
              label={t('stockScreens.count.lines.newRate')}
              hint={t('stockScreens.count.lines.newRateHint')}
              htmlFor={id}
            >
              <NumberCell
                id={id}
                value={row.values.valuationRate ?? ''}
                onChange={(next) => patchRow(row.key, 'valuationRate', next)}
                unit='money'
                label={t('stockScreens.count.lines.newRate')}
                placeholder={money(
                  Math.round(figures.rate * 100) / 100,
                  language,
                )}
              />
            </DocField>
          ),
        });
      }
    }
    if (row.values.warehouse && row.values.warehouse !== warehouse)
      found.push({
        key: 'warehouse',
        label: t('stockVouchers.stockReconciliationItem.fields.warehouse'),
        kind: 'info',
        value: warehouses.name(row.values.warehouse),
      });
    return found;
  };

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = rows[Number(line[1])];
      return {
        field: row?.key ?? path,
        label: t('stockScreens.count.errors.row', {
          row: Number(line[1]) + 1,
          item: row ? nameOf(row) : '',
          message,
        }),
        reveal: () => {
          if (row) {
            setFilter('all');
            setQuery('');
            openRow.set(row.key);
          }
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });
  const rowErrors: Record<string, string> = {};
  for (const [path, message] of Object.entries(problems)) {
    const line = /^lines\.items\.(\d+)\./u.exec(path);
    const row = line ? rows[Number(line[1])] : undefined;
    if (row) rowErrors[row.key] = message;
  }

  // ---- The band --------------------------------------------------------------------------------------------------------------
  const cell = (
    name: string,
    options: { readonly required?: boolean; readonly hint?: string } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    return (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={options.required}
        error={problems[name]}
        // The band is one row (rule 37): what the field means is the label's "i", not a line under it.
        info={options.hint}
        htmlFor={id}
      >
        <div className='min-w-0 [&>*]:max-w-full'>
          {name === 'purpose' ? (
            <Select
              items={PURPOSES.map((value) => ({
                value,
                label: t(`stockVouchers.options.purpose.${value}`),
              }))}
              value={values.purpose || null}
              onValueChange={(next) => set('purpose', next ? String(next) : '')}
            >
              <SelectTrigger
                id={id}
                className='w-full min-w-0 pointer-coarse:h-11'
                aria-label={label(name)}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PURPOSES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`stockVouchers.options.purpose.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <DocControl
              docType={COUNT_KEY}
              field={field}
              id={id}
              label={label(name)}
              value={values[name] ?? ''}
              onChange={(next) => set(name, next)}
              head={values}
              refs={refs}
              invalid={Boolean(problems[name])}
              clearable={!options.required}
              oneLine={name === 'remarks'}
              className='w-full min-w-0'
            />
          )}
        </div>
      </DocField>
    );
  };
  const timeCell = (
    <DocField
      key='postingDate'
      name='postingDate'
      label={t('stockScreens.count.fields.countedAt')}
      required
      error={problems.postingDate}
      info={t('stockScreens.count.fields.countedAtHint')}
      htmlFor={fieldId(idPrefix, 'postingDate')}
    >
      {/* One field: the day and the hour in one frame ("30/11/2026 23:59"), the hour in 24 hours. */}
      <div className='flex min-w-0 items-center overflow-hidden rounded-lg border border-input focus-within:ring-2 focus-within:ring-ring/50 [&_button]:rounded-none [&_button]:border-0 [&_input]:rounded-none [&_input]:border-0 [&_input]:shadow-none [&_input]:focus-visible:ring-0'>
        <DatePicker
          id={fieldId(idPrefix, 'postingDate')}
          label={label('postingDate')}
          value={values.postingDate ?? ''}
          onChange={(next) =>
            commit({
              ...draftNow(),
              values: {
                ...draftNow().values,
                postingDate: next,
                setPostingTime: 'true',
              },
            })
          }
          clearable={false}
          className='min-w-0 flex-1'
        />
        <TimeInput
          label={label('postingTime')}
          value={timeOf(draft)}
          onChange={(next) =>
            commit({
              ...draftNow(),
              values: {
                ...draftNow().values,
                postingTime: next,
                setPostingTime: 'true',
              },
            })
          }
        />
      </div>
    </DocField>
  );

  const top = live ? (
    <div data-slot='stock-count-fields' className='grid min-w-0 gap-3'>
      <div data-slot='required-row' className={BAND_FRAME}>
        <div className={BAND_ROW}>
          {cell('purpose', { required: true })}
          {cell(
            'setWarehouse',
            opening
              ? { hint: t('stockScreens.count.fields.warehouseFillHint') }
              : {
                  required: true,
                  hint: t('stockScreens.count.fields.warehouseHint'),
                },
          )}
          {timeCell}
          {cell('remarks')}
        </div>
      </div>
    </div>
  ) : (
    <div data-slot='stock-count-fields' className='min-w-0'>
      <DocView
        facts
        cancelled={status === 'cancelled' ? cancelledNote : undefined}
        meta={facts ?? []}
      />
    </div>
  );

  // ---- The banner of drafts, the toolbar of the table ---------------------------------------------------------------------
  const banner =
    live && others.length ? (
      <div
        role='alert'
        data-slot='stock-count-drafts'
        className='flex items-start gap-3 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2.5'
      >
        <CircleAlert
          className='mt-0.5 size-4 shrink-0 text-(--status-warning)'
          aria-hidden
        />
        <div className='min-w-0 flex-1 text-13'>
          <p className='font-semibold'>
            {t('stockScreens.count.drafts.title', {
              count: others.length,
              warehouse: warehouses.name(warehouse),
            })}
          </p>
          <p className='text-muted-foreground'>
            {t('stockScreens.count.drafts.text', {
              numbers: draftNumbers,
            })}
          </p>
        </div>
        <Button
          type='button'
          variant='secondary'
          size='sm'
          className='shrink-0 pointer-coarse:h-11'
          nativeButton={false}
          render={<Link to={DRAFT_ENTRIES_PATH} />}
        >
          {t('stockScreens.count.drafts.open', { count: others.length })}
        </Button>
      </div>
    ) : null;

  const chip = (value: CountFilter, count: number): ReactElement => (
    <button
      key={value}
      type='button'
      aria-pressed={filter === value}
      onClick={() => setFilter(value)}
      className={cn(
        'inline-flex h-8 items-center gap-1 rounded-md px-3 text-13 pointer-coarse:h-11',
        filter === value
          ? 'bg-primary/10 font-medium text-primary'
          : 'bg-muted text-muted-foreground hover:text-foreground',
      )}
    >
      {t(`stockScreens.count.filters.${value}`)} {count}
    </button>
  );
  // K57a: "Chế độ quét" counts by scanning: the lines are not loaded with the book figure and each scan adds one (kho-ui-k57.md, mục 2c).
  const scanBox =
    live && !opening && !scanOff ? (
      <div className='flex flex-col gap-2'>
        <label className='flex items-center gap-2 text-sm'>
          <Switch
            checked={scanMode}
            onCheckedChange={(on) => set('scanMode', on ? 'true' : 'false')}
          />
          {t('k57.scan.mode')}
        </label>
        <ScanInput
          rows={rows}
          onRows={setRows}
          inStockUnit
          fields={{
            item: 'itemCode',
            qty: 'qty',
            uom: 'stockUom',
            stockUom: 'stockUom',
            warehouse: 'warehouse',
            batch: 'batchNo',
            barcode: 'barcode',
            scanned: 'hasItemScanned',
          }}
          warehouse={
            warehouse
              ? { id: warehouse, name: warehouses.name(warehouse) }
              : undefined
          }
          onWarehouse={(id) => set('setWarehouse', id)}
          // The row names its item, so it reads right before the picker has loaded that item.
          newLine={(match): Record<string, string> =>
            match.itemName ? { itemName: match.itemName } : {}
          }
          note={scanMode ? t('k57.scan.modeNote') : undefined}
        />
      </div>
    ) : null;
  const toolbar =
    live && !opening ? (
      <div
        data-slot='stock-count-toolbar'
        className='flex flex-wrap items-center gap-2'
      >
        <div
          role='group'
          aria-label={t('stockScreens.count.filters.label')}
          className='flex flex-wrap items-center gap-2'
        >
          {chip('all', totals.total)}
          {chip('uncounted', totals.uncounted)}
          {chip('differing', totals.differing)}
          {chip('match', totals.match)}
        </div>
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          <div className='relative'>
            <Search
              className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
              aria-hidden
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('stockScreens.count.filters.search')}
              aria-label={t('stockScreens.count.filters.search')}
              className='w-56 pl-8 pointer-coarse:h-11'
            />
          </div>
          {scanMode ? null : (
            <Button
              type='button'
              variant='secondary'
              size='sm'
              className='pointer-coarse:h-11'
              onClick={() => setFetching(true)}
            >
              <ClipboardList data-icon='inline-start' />
              {t('stockScreens.count.fetch.button')}
            </Button>
          )}
        </div>
      </div>
    ) : null;

  const droppedNote =
    dropped > 0 ? (
      <p
        role='status'
        className='rounded-lg border bg-muted/40 px-3 py-2 text-13 text-muted-foreground'
      >
        {t('stockScreens.count.view.dropped', { count: dropped })}
      </p>
    ) : null;

  const linesSection = (
    <>
      {banner}
      <DocSection
        title={t('stockScreens.count.lines.title')}
        count={totals.total || rows.length}
        action={
          live && opening ? (
            <span className='text-12 text-muted-foreground'>
              {t('stockScreens.count.opening.pasteHint')}
            </span>
          ) : undefined
        }
      >
        <div className='grid min-w-0 gap-3' onPaste={onPaste}>
          {pasteNote ? (
            <p role='status' className='text-13 text-muted-foreground'>
              {pasteNote}
            </p>
          ) : null}
          {scanBox}
          {toolbar}
          {droppedNote}
          <DocLines<LineDraft & { readonly id: string }>
            mode={live ? 'edit' : 'view'}
            rows={shownForView.map((row) => ({ ...row, id: row.key }))}
            columns={columns}
            cardMainKey='diff'
            renderCell={(row, column) =>
              cellBox(column.key, renderCell(row, column))
            }
            renderDetails={(row, index) =>
              details(row, indexOf(row.key) >= 0 ? indexOf(row.key) : index)
            }
            cellDeps={[t, language, refs, live, problems, uoms.rows]}
            onRemove={
              live
                ? (row) => setRows(rows.filter((item) => item.key !== row.id))
                : undefined
            }
            rowErrors={rowErrors}
            addLabel={
              live && opening ? t('stockScreens.count.lines.addRow') : undefined
            }
            onAdd={
              live && opening
                ? () =>
                    setRows([
                      ...rows,
                      {
                        key: `new-open-${Date.now()}-${rows.length}`,
                        values: { warehouse: warehouse },
                      },
                    ])
                : undefined
            }
            openControl={openRow}
            rowLabel={(row) => nameOf(row)}
            rowTitle={(row) => nameOf(row)}
          />
          {live && !rows.length ? (
            <p className='text-13 text-muted-foreground'>
              {t(
                opening
                  ? 'stockScreens.count.lines.emptyOpening'
                  : 'stockScreens.count.lines.empty',
              )}
            </p>
          ) : null}
        </div>
      </DocSection>
    </>
  );

  // ---- Right column -----------------------------------------------------------------------------------------------------------
  const sum = (value: number): string =>
    `${cash(value, language)} ${t('stockScreens.currency')}`;
  const accountOf = (id: string): string => {
    const found = refs?.account?.[id];
    return found ? [found.number, found.name].filter(Boolean).join(' ') : '';
  };
  const shortage = values.shortageAccount
    ? accountOf(values.shortageAccount).split(' ')[0]
    : '1381';
  const surplus = values.surplusAccount
    ? accountOf(values.surplusAccount).split(' ')[0]
    : '3381';
  const progress = totals.total
    ? Math.round((totals.counted / totals.total) * 100)
    : 0;
  const differenceGroup = !showCost ? null : (
    <PropertyGroup title={t('stockScreens.count.groups.difference')}>
      {opening ? (
        <FigureRow
          big
          name='total'
          label={t('stockScreens.count.opening.value')}
          value={sum(
            rows.reduce(
              (total, row) =>
                total +
                numberOf(row.values.qty) *
                  (numberOf(row.values.valuationRate) || figuresOf(row).rate),
              0,
            ),
          )}
        />
      ) : (
        <>
          <FigureRow
            name='over'
            label={t('stockScreens.count.difference.over', {
              count: totals.over.lines,
            })}
            value={<span>{signedCash(totals.over.value, language)}</span>}
          />
          <FigureRow
            name='short'
            label={t('stockScreens.count.difference.short', {
              count: totals.short.lines,
            })}
            value={<span>{signedCash(-totals.short.value, language)}</span>}
          />
          <FigureRow
            big
            name='net'
            // The figure keeps the plain colour (components.md, the ui-audit's coloured-number check); the shortage or surplus is a
            // coloured word beside the label.
            label={
              <>
                {t('stockScreens.count.difference.net')}
                {totals.net !== 0 ? (
                  <span
                    data-slot='count-net-state'
                    className={cn(
                      'ml-2 text-xs font-semibold',
                      totals.net < 0
                        ? 'text-destructive'
                        : 'text-tone-amber-foreground',
                    )}
                  >
                    {t(
                      totals.net < 0
                        ? 'stockScreens.count.difference.statusShort'
                        : 'stockScreens.count.difference.statusOver',
                    )}
                  </span>
                ) : null}
              </>
            }
            value={
              <span>
                {signedCash(totals.net, language)} {t('stockScreens.currency')}
              </span>
            }
          />
        </>
      )}
      {!opening && !periodic && !noAccounting ? (
        <div data-slot='count-entries' className='grid gap-1 pt-2'>
          <h4 className='text-xs font-semibold text-muted-foreground'>
            {t('stockScreens.count.groups.entries')}
          </h4>
          <FigureRow
            name='entryShort'
            label={t('stockScreens.count.entries.short', { account: shortage })}
            value={cash(totals.short.value, language)}
          />
          <FigureRow
            name='entryOver'
            label={t('stockScreens.count.entries.over', { account: surplus })}
            value={cash(totals.over.value, language)}
          />
        </div>
      ) : null}
    </PropertyGroup>
  );

  const progressGroup = !opening ? (
    <PropertyGroup title={t('stockScreens.count.groups.progress')}>
      <FigureRow
        name='counted'
        label={t('stockScreens.count.progress.counted')}
        value={t('stockScreens.count.progress.of', {
          counted: totals.counted,
          total: totals.total,
        })}
      />
      <div
        className='h-1.5 overflow-hidden rounded-full bg-muted'
        role='progressbar'
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={cn(
            'h-full rounded-full',
            progress >= 100 ? 'bg-bar-ok' : 'bg-bar-partial',
          )}
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className='text-12 leading-5 text-muted-foreground'>
        {t('stockScreens.count.progress.hint')}
      </p>
    </PropertyGroup>
  ) : null;

  const accountField = (
    name: 'shortageAccount' | 'surplusAccount' | 'expenseAccount',
    title: string,
  ): ReactNode => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    return live ? (
      <DocField label={title} error={problems[name]} htmlFor={id}>
        <DocControl
          docType={COUNT_KEY}
          field={field}
          id={id}
          label={title}
          value={values[name] ?? ''}
          onChange={(next) => set(name, next)}
          head={values}
          refs={refs}
          invalid={Boolean(problems[name])}
          clearable
          clamp={2}
        />
      </DocField>
    ) : values[name] ? (
      <ReadRow label={title}>{accountOf(values[name])}</ReadRow>
    ) : null;
  };
  const accountingGroup = noAccounting ? null : (
    <PropertyGroup title={t('stockScreens.count.groups.accounting')}>
      {periodic && !opening ? (
        <p className='text-13 leading-5 text-muted-foreground'>
          {t('stockScreens.count.accounting.periodic')}
        </p>
      ) : opening ? (
        accountField(
          'expenseAccount',
          t('stockScreens.count.accounting.openingAccount'),
        )
      ) : (
        <>
          {accountField(
            'shortageAccount',
            t('stockScreens.count.accounting.shortage'),
          )}
          {accountField(
            'surplusAccount',
            t('stockScreens.count.accounting.surplus'),
          )}
          <p className='text-12 leading-5 text-muted-foreground'>
            {t('stockScreens.count.accounting.hint')}
          </p>
        </>
      )}
      {live ? (
        cell('costCenter')
      ) : values.costCenter ? (
        <ReadRow label={label('costCenter')}>
          {refs?.costCenter?.[values.costCenter]?.name ?? ''}
        </ReadRow>
      ) : null}
    </PropertyGroup>
  );

  const barNode = bar ? (
    <DocBar
      shortcuts={!bar.pageSaves}
      summary={
        opening
          ? t('stockScreens.count.lines.count', { count: totals.total })
          : t('stockScreens.count.progress.bar', {
              counted: totals.counted,
              total: totals.total,
            })
      }
      edited={bar.edited}
      errors={errors.length}
      onNextError={() => {
        const first = errors[0];
        if (first) focusDocField(first.field, first.reveal);
      }}
      onDiscard={bar.onDiscard}
      busy={bar.busy}
      primary={{
        label: t('stockScreens.entry.save'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  const onFetched = (chosen: string, answer: FetchAnswer): void => {
    const now = draftNow();
    const merged = mergeFetched(now.lines.items ?? [], answer.rows);
    setDrafts(answer.drafts);
    commit({
      values: { ...now.values, setWarehouse: chosen },
      lines: { ...now.lines, items: merged.rows },
    });
    setFetching(false);
  };

  const summary = [
    values.purpose ? t(`stockVouchers.options.purpose.${values.purpose}`) : '',
    warehouses.name(warehouse),
    values.postingDate
      ? `${dayText(values.postingDate)} ${timeOf(draft)}`.trim()
      : '',
  ].filter(Boolean);

  return (
    <>
      <DocumentFrame
        summary={summary}
        strip={live ? <DocErrorStrip errors={errors} /> : null}
        top={top}
        lines={linesSection}
        totals={
          <>
            {differenceGroup}
            {progressGroup}
            {accountingGroup}
          </>
        }
        totalsWide
        placement='page'
        bar={barNode}
      />
      {live && fetching ? (
        <FetchDialog
          open
          warehouse={warehouse}
          held={(fetched) =>
            fetched.filter((row) =>
              rows.some(
                (item) =>
                  item.values.itemCode === row.itemCode &&
                  item.values.warehouse === row.warehouse &&
                  (item.values.qty ?? '') !== '',
              ),
            ).length
          }
          onClose={() => setFetching(false)}
          onFetched={onFetched}
        />
      ) : null}
    </>
  );
}
