import { useFeatureOff } from '#lib/features';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Store } from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocSection,
  DocumentFrame,
  DocView,
  DOC_INVALID_CLASS,
  focusDocField,
  useOpenRowControl,
  type DocDetail,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { DatePicker } from '#components/date-picker';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  PropertyGroup,
  FigureRow,
  ReadRow,
} from '#components/record-frame/groups';
import { Button } from '#components/ui/button';
import { useLatest } from '#hooks/use-latest';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { QUALITY_KEY } from '../quality/config.js';
import { useVoucherQuality } from '../quality/voucher-hook.js';
import { QualityBanner, QualityCell } from '../quality/voucher-quality.js';
import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { today } from '../../accounting/invoices/draft.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { ENTRY_KEY, type EntryPurpose } from '../voucher-config.js';
import { BatchSuggestBox } from '../trace/batch-suggest.js';
import { ExpiredLotsButton } from '../trace/expired-lots-button.js';
import { SerialCell } from '../trace/serial-cell.js';
import { serialList } from '../trace/serial-list.js';
import { useSerialTracked } from '../use-serial-tracked.js';
import { BatchCell } from '../batch-cell.js';
import { ItemUnitSelect } from '#components/item-unit-select';
import { useBatchTracked } from '../use-batch-tracked.js';
import { useCatalogRows } from '../catalog-rows.js';
import {
  entryFigures,
  numberOf,
  round,
  rowAmount,
  stockQtyOf,
  shortRows,
  carryHeadWarehouse,
} from './model.js';
import { useEntryContext } from './use-entry-context.js';
import { ShortEntryFields } from './short.js';
import { BarcodeTag } from '#components/barcode-tag';
import { ScanInput } from '#components/scan-input';

export interface EntryFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the voucher is read only (approved, cancelled, or the person may not change it). */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly status: string;
  /** The saved voucher's id (its drafts of the same warehouse leave it out); none in the add form. */
  readonly recordId?: string;
  readonly bar?: {
    readonly onSave: () => void;
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    readonly pageSaves?: boolean;
    readonly primaryLabel?: string;
    /** "Xác nhận" of a new voucher, in the short form's foot. */
    readonly send?: {
      readonly label: string;
      readonly onSelect: () => void;
    };
  };
  /** The facts of an approved voucher's head (the source of a receipt, the transfer's chips). */
  readonly facts?: readonly DocMetaItem[];
  /** The note over the lines of a cancelled voucher. */
  readonly cancelledNote?: ReactNode;
  /** The time the draft's cost was worked out, for "Theo giá vốn lúc 10:42". */
  readonly editingStamp?: string;
}

const COLUMN_WIDTH = {
  stock: '5.5rem',
  qty: '10.25rem',
  rate: '9.5rem',
  amount: '7.5rem',
  cost: '6.5rem',
  received: '7rem',
} as const;

/** The figures of the voucher's row that the server wrote at confirmation (read only). */
const stored = (row: LineDraft, name: string): number =>
  numberOf(row.values[name]);

/**
 * The stock entry as one frame, for the add form, the draft and the read view alike (docs/design/kho-ui.md, mục 1; record-layout.md).
 * A draft's cells are live (no "Sửa" gate); the cost an issue is worth and the stock of the source warehouse come from ONE request for the
 * whole voucher. The server remains the only place a stock figure is worked out: what this screen shows before confirming is an estimate
 * and says so ("tạm", "Theo giá vốn lúc 10:42").
 */
export function EntryFields(props: EntryFieldsProps): ReactElement {
  // A project of short forms writes a draft in the shared frame (short.tsx); a confirmed voucher reads as before.
  const short = useFeatureOff('fullEntry');
  return short && props.onChange && props.status === 'draft' ? (
    <ShortEntryFields {...props} />
  ) : (
    <FullEntryFields {...props} />
  );
}

function FullEntryFields({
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
  editingStamp,
}: EntryFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  // Kế toán off: nothing of the accounts, cost centres or the books (tat-phan-he-kiem-ke 2.3, 2.4).
  const noAccounting = useFeatureOff('accounting');
  const language = i18n.language;
  const editing = Boolean(onChange);
  const values = draft.values;
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  // K57c: what the quality inspection says of each row (nothing while the switch is off or the entry is not inspected).
  const quality = useVoucherQuality('stockEntry', recordId);
  const mayInspect = useDocumentCan(QUALITY_KEY, 'create').can;
  const costs = useMemo(() => draft.lines.additionalCosts ?? [], [draft.lines]);
  const types = useCatalogRows('stockEntryType');
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const type = types.byId.get(values.stockEntryType ?? '');
  const batchItems = useBatchTracked(
    items.map((row) => row.values.itemCode ?? ''),
  );
  const showBatch =
    batchItems.size > 0 || items.some((row) => Boolean(row.values.batchNo));
  const serialItems = useSerialTracked(
    items.map((row) => row.values.itemCode ?? ''),
  );
  const showSerial =
    serialItems.size > 0 || items.some((row) => Boolean(row.values.serialNo));
  const purpose =
    (type?.purpose as EntryPurpose | undefined) ??
    (values.purpose as EntryPurpose | undefined) ??
    'materialIssue';
  // The purpose is said under the type only when the type's name does not already say it.
  const purposeName = t(`stockVouchers.options.purpose.${purpose}`);
  const typeName = typeof type?.name === 'string' ? type.name : '';
  const purposeHint =
    purposeName.trim().toLocaleLowerCase() ===
    typeName.trim().toLocaleLowerCase()
      ? undefined
      : purposeName;
  const [openedAt] = useState(() =>
    new Date().toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }),
  );
  const twoStep = type?.addToTransit === true || values.addToTransit === 'true';
  const receipt = Boolean(values.outgoingStockEntry);
  const openRow = useOpenRowControl();
  const draftNow = useLatest(draft);

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const lineFields = useMemo(
    () => description.lines.find((line) => line.key === 'items')?.fields ?? [],
    [description],
  );
  const costFields = useMemo(
    () =>
      description.lines.find((line) => line.key === 'additionalCosts')
        ?.fields ?? [],
    [description],
  );
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  const money = (value: number | string): string =>
    formatAmount(String(value || 0), language);
  /** A rate shows to two places (the company's money precision), never the raw 52333.073048. */
  const rate2 = (value: number): string => money(Math.round(value * 100) / 100);

  const live = editing && status === 'draft';
  const context = useEntryContext({
    rows: items,
    warehouse: values.fromWarehouse ?? '',
    excludeId: recordId,
    active: live && purpose !== 'materialReceipt',
  });
  // A line that names a lot is worth the lot's own price and is short against the lot's stock, not the warehouse's (K1c; the server
  // does the same when confirming). The lot's figures come from its cell as soon as it is chosen.
  const [lots, setLots] = useState<
    Readonly<
      Record<string, { readonly qty: number; readonly unitCost: number } | null>
    >
  >({});
  const settleLot = useCallback(
    (
      rowKey: string,
      lot: { readonly qty: number; readonly unitCost: number } | null,
    ): void => {
      setLots((held) => {
        const was = held[rowKey] ?? null;
        return was?.qty === lot?.qty && was?.unitCost === lot?.unitCost
          ? held
          : { ...held, [rowKey]: lot };
      });
    },
    [],
  );
  const byRow = useMemo(() => {
    const merged = new Map(context.byRow);
    let before = new Map<string, number>();
    for (const row of items) {
      const lot = row.values.batchNo ? lots[row.key] : null;
      const found = merged.get(row.key);
      if (!lot || !found) continue;
      const slot = `${row.values.itemCode ?? ''}\u0000${row.values.sWarehouse || values.fromWarehouse || ''}\u0000${row.values.batchNo ?? ''}`;
      const used = before.get(slot) ?? 0;
      const qty = stockQtyOf(row);
      before = new Map(before).set(slot, used + qty);
      merged.set(row.key, {
        ...found,
        onHand: lot.qty,
        estimatedRate: lot.unitCost,
        provisional: false,
        byBatch: true,
        shortBy: Math.max(0, Math.round((used + qty - lot.qty) * 1000) / 1000),
      });
    }
    return merged;
  }, [context.byRow, items, lots, values.fromWarehouse]);
  const lotLines = items.filter((row) => byRow.get(row.key)?.byBatch).length;
  const figures = entryFigures(items, costs, purpose, byRow);
  const short = shortRows(items, purpose, byRow);
  const shortKeys = new Set(short.map((row) => row.key));

  // ---- Changes ---------------------------------------------------------------------------------------------------
  const commit = (next: CatalogDraft): void => onChange?.(next);
  const set = (name: string, value: string): void =>
    commit({ ...draftNow(), values: { ...draftNow().values, [name]: value } });
  const setRows = (
    key: 'items' | 'additionalCosts',
    next: readonly LineDraft[],
  ): void => {
    const now = draftNow();
    commit({ ...now, lines: { ...now.lines, [key]: next } });
  };
  const patchRow = (
    key: 'items' | 'additionalCosts',
    rowKey: string,
    change: (held: Readonly<Record<string, string>>) => Record<string, string>,
  ): void =>
    setRows(
      key,
      (draftNow().lines[key] ?? []).map((row) =>
        row.key === rowKey ? { ...row, values: change(row.values) } : row,
      ),
    );
  const addRow = (): void =>
    setRows('items', [
      ...items,
      { key: `new-line-${Date.now()}-${items.length}`, values: {} },
    ]);

  /** Choosing an item: the unit the quantity is counted in comes with it (the server fills the rest at saving). */
  const pickItem = (row: LineDraft, id: string): void => {
    patchRow('items', row.key, (held) => ({ ...held, itemCode: id }));
    if (!id) return;
    void api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/item/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        const found = (draftNow().lines.items ?? []).find(
          (item) => item.key === row.key,
        );
        if (found?.values.itemCode !== id) return;
        patchRow('items', row.key, (held) => ({
          ...held,
          stockUom: textOf(data.uom),
          uom: textOf(data.uom),
          conversionFactor: '1',
          itemGroup: textOf(data.itemGroup),
        }));
      })
      .catch(() => undefined);
  };

  // ---- Cells ---------------------------------------------------------------------------------------------------------
  const unitOf = (row: LineDraft): string =>
    uoms.name(row.values.uom || row.values.stockUom);
  const stockUnitOf = (row: LineDraft): string =>
    uoms.name(row.values.stockUom || row.values.uom);
  const converted = (row: LineDraft): boolean =>
    Boolean(row.values.uom) &&
    Boolean(row.values.stockUom) &&
    row.values.uom !== row.values.stockUom;
  /** Under a quantity written in another unit: what it is in the stock unit ("240 chai"). */
  const stockLine = (row: LineDraft): ReactNode =>
    converted(row) && numberOf(row.values.qty) ? (
      <span
        data-slot='stock-qty'
        className='text-12 text-muted-foreground tabular-nums'
      >
        {money(stockQtyOf(row))} {stockUnitOf(row)}
      </span>
    ) : null;
  const unitControl = (row: LineDraft, id: string): ReactNode => (
    <ItemUnitSelect
      id={id}
      itemId={row.values.itemCode || undefined}
      value={row.values.uom ?? ''}
      label={t('catalogs.fields.uom')}
      // A receipt of a transfer in transit keeps the unit the goods left in.
      disabled={Boolean(row.values.steDetail)}
      onChange={(next, factor) =>
        patchRow('items', row.key, (held) => ({
          ...held,
          uom: next,
          conversionFactor: String(factor ?? 1),
        }))
      }
      className='w-[5.5rem] shrink-0 gap-1 px-2 text-left pointer-coarse:h-11'
    />
  );
  const cellError = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];

  /** What the lines above a line already take from each lot of the same item and warehouse, for the list's "còn N sau dòng k". */
  const takenBefore = (
    index: number,
  ): ReadonlyMap<string, { readonly qty: number; readonly line: number }> => {
    const me = items[index];
    const taken = new Map<string, { qty: number; line: number }>();
    const here = me?.values.sWarehouse || values.fromWarehouse || '';
    items.slice(0, index).forEach((row, at) => {
      if (!row.values.batchNo || row.values.itemCode !== me?.values.itemCode)
        return;
      if ((row.values.sWarehouse || values.fromWarehouse || '') !== here)
        return;
      const held = taken.get(row.values.batchNo);
      taken.set(row.values.batchNo, {
        qty: (held?.qty ?? 0) + stockQtyOf(row),
        line: at + 1,
      });
    });
    return taken;
  };

  const stockCell = (row: LineDraft): ReactNode => {
    if (!row.values.itemCode) return '';
    if (!live) {
      const held = stored(row, 'actualQty');
      return row.values.actualQty ? (
        <span className='tabular-nums'>{money(held)}</span>
      ) : (
        ''
      );
    }
    const found = byRow.get(row.key);
    if (!found)
      return (
        <span className='text-muted-foreground'>
          {context.loading ? '' : '-'}
        </span>
      );
    if (found.shortBy > 0)
      return (
        <span className='flex flex-col items-end leading-tight' data-short=''>
          <span className='font-medium text-destructive tabular-nums'>
            {money(found.onHand)}
          </span>
          <span className='text-12 text-destructive'>
            {t('stockScreens.entry.lines.short', {
              count: money(found.shortBy),
            })}
          </span>
        </span>
      );
    if (found.byBatch)
      return (
        <span className='flex flex-col items-end leading-tight'>
          <span className='tabular-nums'>{money(found.onHand)}</span>
          <span className='text-12 text-muted-foreground'>
            {t('stockScreens.entry.batch.left')}
          </span>
        </span>
      );
    return <span className='tabular-nums'>{money(found.onHand)}</span>;
  };

  const rateCell = (row: LineDraft): ReactNode => {
    if (!row.values.itemCode) return '';
    if (purpose === 'materialReceipt') return null;
    if (live) {
      const found = byRow.get(row.key);
      if (!found) return '';
      return (
        <span
          className='tabular-nums'
          title={
            found.provisional
              ? t('stockScreens.entry.lines.provisional')
              : undefined
          }
        >
          {rate2(found.estimatedRate)}
        </span>
      );
    }
    return (
      <span className='tabular-nums'>
        {rate2(stored(row, 'valuationRate'))}
      </span>
    );
  };

  const amountCell = (row: LineDraft): ReactNode => {
    if (!row.values.itemCode)
      return (
        <span className='text-muted-foreground'>
          {t('stockScreens.entry.lines.notCalculated')}
        </span>
      );
    if (!live)
      return (
        <span className='font-medium tabular-nums'>
          {money(Math.round(stored(row, 'amount')))}
        </span>
      );
    const value = rowAmount(row, purpose, byRow.get(row.key));
    return (
      <span className='font-semibold tabular-nums'>
        {money(Math.round(value))}
      </span>
    );
  };

  const receivedCell = (row: LineDraft): ReactNode => {
    const sent = numberOf(row.values.qty);
    const got = stored(row, 'transferredQty');
    const at = warehouses.name(values.toWarehouse);
    if (!sent) return '';
    return got >= sent ? (
      <span className='font-medium text-tone-green-foreground'>
        {t('stockScreens.entry.lines.receivedFull')}
      </span>
    ) : got > 0 ? (
      <span className='font-medium text-tone-amber-foreground tabular-nums'>
        {money(got)} / {money(sent)}
        {at ? <span className='sr-only'> {at}</span> : null}
      </span>
    ) : (
      <span className='text-muted-foreground'>
        {t('stockScreens.entry.lines.notReceived')}
      </span>
    );
  };

  /** Every cell of a row starts on the same line: a text cell takes the 32 px of an input and centres in it (rule 30). */
  const cellBox = (key: string, node: ReactNode): ReactNode =>
    key === 'item' ? (
      live ? (
        <div className='min-w-0'>{node}</div>
      ) : (
        <div className='min-w-0 pt-1.5 pointer-coarse:pt-3'>{node}</div>
      )
    ) : (
      <div className='flex min-h-8 w-full items-center justify-end in-data-[card-role]:justify-start pointer-coarse:min-h-11'>
        {node}
      </div>
    );

  const renderCell = (
    row: LineDraft & { readonly id: string },
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    switch (column.key) {
      case 'quality':
        return quality ? (
          <QualityCell quality={quality} index={index} canCreate={mayInspect} />
        ) : null;
      case 'item': {
        const field = lineField('itemCode');
        if (!field) return null;
        const name = refs?.item?.[row.values.itemCode ?? '']?.name;
        const elsewhere =
          purpose !== 'materialReceipt' &&
          row.values.sWarehouse &&
          row.values.sWarehouse !== values.fromWarehouse
            ? warehouses.name(row.values.sWarehouse)
            : '';
        const tag = elsewhere ? (
          <span className='mt-1 inline-flex w-fit items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-12 text-muted-foreground'>
            <Store className='size-3' aria-hidden />
            {elsewhere}
          </span>
        ) : null;
        if (!live)
          return (
            <span className='flex min-w-0 flex-col'>
              <span className='break-words'>
                {name ?? row.values.itemName ?? ''}
              </span>
              <BarcodeTag code={row.values.barcode} />
              {tag}
            </span>
          );
        return (
          <span className='flex min-w-0 flex-col'>
            <DocControl
              docType={ENTRY_KEY}
              field={field}
              line='items'
              id={id}
              label={t(field.title)}
              value={row.values.itemCode ?? ''}
              onChange={(next) => pickItem(row, next)}
              head={row.values}
              refs={refs}
              invalid={Boolean(cellError(index, 'itemCode'))}
              clearable={false}
              bare
              placeholder={t('stockScreens.entry.lines.pickItem')}
            />
            <BarcodeTag code={row.values.barcode} />
            {tag}
          </span>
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
        const receives =
          purpose === 'materialReceipt' ||
          (!row.values.sWarehouse && Boolean(row.values.tWarehouse));
        if (!live)
          return (
            <span className='block w-full text-left'>
              {row.values.batchNo ?? ''}
            </span>
          );
        return (
          <BatchCell
            id={id}
            itemCode={code}
            warehouse={
              (receives ? row.values.tWarehouse : row.values.sWarehouse) ||
              values.fromWarehouse ||
              values.toWarehouse ||
              ''
            }
            value={row.values.batchNo ?? ''}
            onChange={(next) =>
              patchRow('items', row.key, (held) => ({ ...held, batchNo: next }))
            }
            canCreate={receives}
            invalid={Boolean(cellError(index, 'batchNo'))}
            label={t('stockScreens.entry.batch.label')}
            unit={stockUnitOf(row)}
            taken={takenBefore(index)}
            onResolve={(lot) => settleLot(row.key, lot)}
          />
        );
      }
      case 'serial': {
        const code = row.values.itemCode ?? '';
        if (!code || !serialItems.has(code))
          return (
            <span className='block w-full text-left text-muted-foreground'>
              {row.values.serialNo ? serialList(row.values.serialNo).length : '-'}
            </span>
          );
        const receives =
          purpose === 'materialReceipt' ||
          (!row.values.sWarehouse && Boolean(row.values.tWarehouse));
        return (
          <SerialCell
            itemCode={code}
            warehouse={
              (receives ? row.values.tWarehouse : row.values.sWarehouse) ||
              values.fromWarehouse ||
              values.toWarehouse ||
              ''
            }
            qty={numberOf(row.values.qty)}
            value={row.values.serialNo ?? ''}
            onChange={(next) =>
              patchRow('items', row.key, (held) => ({ ...held, serialNo: next }))
            }
            receives={receives}
            invalid={Boolean(cellError(index, 'serialNo'))}
            editable={live}
          />
        );
      }
      case 'stock':
        return stockCell(row);
      case 'qty':
        return live ? (
          <NumberCell
            id={id}
            value={row.values.qty ?? ''}
            onChange={(next) =>
              patchRow('items', row.key, (held) => ({ ...held, qty: next }))
            }
            unit='number'
            label={t('stockVouchers.stockEntryItem.fields.qty')}
            invalid={
              shortKeys.has(row.key) || Boolean(cellError(index, 'qty'))
            }
            className='w-14 min-w-0 in-data-[layout=card]:w-auto in-data-[layout=card]:flex-1 pointer-coarse:h-11'
          />
        ) : (
          <span className='tabular-nums'>{money(numberOf(row.values.qty))}</span>
        );
      // Owner 2026-12-19 (record-layout.md 22b): the unit is its own column, the conversion hint sits under it.
      case 'uom':
        return (
          <span className='flex flex-col items-start leading-tight'>
            {live ? (
              unitControl(row, `${id}-unit`)
            ) : (
              <span className='text-muted-foreground'>{unitOf(row)}</span>
            )}
            {stockLine(row)}
          </span>
        );
      case 'basicRate':
        return live ? (
          <NumberCell
            id={id}
            value={row.values.basicRate ?? ''}
            onChange={(next) =>
              patchRow('items', row.key, (held) => ({
                ...held,
                basicRate: next,
              }))
            }
            unit='money'
            label={t('stockVouchers.stockEntryItem.fields.basicRate')}
            invalid={Boolean(cellError(index, 'basicRate'))}
            className='pointer-coarse:h-11'
          />
        ) : (
          <span className='tabular-nums'>
            {money(stored(row, 'basicRate'))}
          </span>
        );
      case 'rate':
        return rateCell(row);
      case 'cost': {
        const share = live ? figures.share(row) : stored(row, 'additionalCost');
        return share ? (
          <span className='tabular-nums'>{money(share)}</span>
        ) : (
          <span className='text-muted-foreground'>-</span>
        );
      }
      case 'amount':
        return amountCell(row);
      case 'received':
        return receivedCell(row);
      default:
        return null;
    }
  };

  // Without "Giá mua, giá vốn" the description carries no money field: no money column, block or total is drawn.
  const showCost = !!lineField('basicRate');
  const allColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('stockScreens.entry.lines.item'),
      role: 'name',
      // The name keeps its room whatever else is on (owner 2026-12-19, rule 22): a table too wide for the drawer scrolls sideways, the
      // name is never squeezed to one word a line.
      width: 'minmax(13rem,1fr)',
    },
    ...(quality
      ? [
          {
            key: 'quality',
            header: t('stockQuality.voucher.column'),
            role: 'text' as const,
            width: '11rem',
            card: 'full' as const,
          },
        ]
      : []),
    ...(showBatch
      ? [
          {
            key: 'batch',
            header: t('stockScreens.entry.batch.label'),
            role: 'text' as const,
            width: '8.75rem',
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
            width: '6.5rem',
            card: 'full' as const,
          },
        ]
      : []),
    ...(purpose !== 'materialReceipt' && live
      ? [
          {
            key: 'stock',
            header: t('stockScreens.entry.lines.stock'),
            role: 'quantity' as const,
            width: showBatch || showSerial ? '4.5rem' : COLUMN_WIDTH.stock,
            card: 'pair' as const,
          },
        ]
      : []),
    {
      key: 'qty',
      header: t('stockVouchers.stockEntryItem.fields.qty'),
      role: 'quantity',
      width: showBatch || showSerial ? '5.5rem' : '6rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'uom',
      header: t('k57b.unitColumn'),
      role: 'text' as const,
      width: live ? '6.5rem' : '4.5rem',
      card: 'pair' as const,
    },
    ...(twoStep && !receipt && !live
      ? [
          {
            key: 'received',
            header: t('stockScreens.entry.lines.receivedAt', {
              warehouse: warehouses.name(values.toWarehouse),
            }),
            role: 'text' as const,
            width: COLUMN_WIDTH.received,
            wrapHeader: true,
          },
        ]
      : []),
    ...(purpose === 'materialReceipt'
      ? [
          {
            key: 'basicRate',
            header: t('stockScreens.entry.lines.receiptRate'),
            role: 'rate' as const,
            width: '9rem',
            wrapHeader: true,
            card: 'pair' as const,
          },
          // Nothing to share out, no column: it would read "-" on every line and take the room of the item's name.
          ...(costs.length
            ? [
                {
                  key: 'cost',
                  header: t('stockScreens.entry.lines.cost'),
                  role: 'amount' as const,
                  width: COLUMN_WIDTH.cost,
                  card: 'pair' as const,
                },
              ]
            : []),
        ]
      : [
          {
            key: 'rate',
            header: t('stockScreens.entry.lines.rate'),
            role: 'rate' as const,
            width: showBatch || showSerial ? '7rem' : COLUMN_WIDTH.rate,
            card: 'pair' as const,
          },
        ]),
    {
      key: 'amount',
      header: t('stockScreens.entry.lines.amount'),
      role: 'amount',
      width: showBatch || showSerial ? '6.5rem' : COLUMN_WIDTH.amount,
      card: 'pair',
    },
  ];
  const columns = showCost
    ? allColumns
    : allColumns.filter(
        (column) => !['basicRate', 'cost', 'rate', 'amount'].includes(column.key),
      );

  // ---- The detail of a line (docs/design/kho-ui.md, mục 1, bước 6; line-details.md) --------------------------------------
  const details = (row: LineDraft, index: number): DocDetail[] => {
    const found: DocDetail[] = [];
    const typed = (name: string, group: string): void => {
      const field = lineField(name);
      if (!field) return;
      const id = fieldId(idPrefix, `items-${index}-${name}`);
      const error = cellError(index, name);
      found.push({
        key: name,
        label: t(field.title),
        kind: 'edit',
        group,
        node: (
          <DocField label={t(field.title)} error={error} htmlFor={id}>
            <DocControl
              docType={ENTRY_KEY}
              field={field}
              line='items'
              id={id}
              label={t(field.title)}
              value={row.values[name] ?? ''}
              onChange={(next) =>
                patchRow('items', row.key, (held) => ({
                  ...held,
                  [name]: next,
                }))
              }
              head={row.values}
              refs={refs}
              invalid={Boolean(error)}
              clearable
            />
          </DocField>
        ),
      });
    };
    const found1 = byRow.get(row.key);
    if (editing) {
      if (purpose !== 'materialReceipt')
        typed('sWarehouse', t('stockScreens.entry.details.editable'));
      if (purpose !== 'materialIssue' && !twoStep)
        typed('tWarehouse', t('stockScreens.entry.details.editable'));
      const qtyId = fieldId(idPrefix, `items-${index}-qty-detail`);
      const shortHere = short.find((item) => item.key === row.key);
      found.push({
        key: 'qty',
        label: t('stockVouchers.stockEntryItem.fields.qty'),
        kind: 'edit',
        group: t('stockScreens.entry.details.editable'),
        node: (
          <DocField
            label={t('stockVouchers.stockEntryItem.fields.qty')}
            error={
              shortHere
                ? t('stockScreens.entry.details.onlyHas', {
                    warehouse: warehouses.name(shortHere.warehouse),
                    qty: money(shortHere.onHand),
                    unit: stockUnitOf(row),
                  })
                : cellError(index, 'qty')
            }
            htmlFor={qtyId}
          >
            <span className='flex items-center gap-1.5'>
              <NumberCell
                id={qtyId}
                value={row.values.qty ?? ''}
                onChange={(next) =>
                  patchRow('items', row.key, (held) => ({ ...held, qty: next }))
                }
                unit='number'
                label={t('stockVouchers.stockEntryItem.fields.qty')}
                invalid={Boolean(shortHere)}
              />
              {unitControl(row, `${qtyId}-unit`)}
            </span>
            {stockLine(row)}
          </DocField>
        ),
      });
      typed('expenseAccount', t('stockScreens.entry.details.editable'));
      typed('costCenter', t('stockScreens.entry.details.editable'));
    }
    if (purpose !== 'materialReceipt' && found1?.otherWarehouses.length)
      found.push({
        key: 'otherWarehouses',
        label: t('stockScreens.entry.details.otherWarehouses'),
        kind: 'info',
        value: (
          <ul className='grid gap-1'>
            {found1.otherWarehouses.map((other) => (
              <li key={other.warehouse} className='flex justify-between gap-3'>
                <span>{warehouses.name(other.warehouse)}</span>
                <span className='tabular-nums'>
                  {money(other.qty)} {stockUnitOf(row)}
                </span>
              </li>
            ))}
          </ul>
        ),
      });
    return found;
  };

  // ---- Errors ----------------------------------------------------------------------------------------------------------
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = items[Number(line[1])];
      return {
        field: row?.key ?? path,
        label: t('stockScreens.entry.errors.row', {
          row: Number(line[1]) + 1,
          field: lineField(line[2]) ? t(lineField(line[2])!.title) : line[2],
          message,
        }),
        reveal: () => {
          if (row) openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });

  const shortBanner =
    live && short.length ? (
      <div
        role='alert'
        data-slot='stock-short'
        className='flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-2.5'
      >
        <CircleAlert
          className='mt-0.5 size-4 shrink-0 text-destructive'
          aria-hidden
        />
        <div className='min-w-0 flex-1 text-13'>
          <p className='font-semibold'>
            {t('stockScreens.entry.short.title', {
              count: short.length,
              row: short[0].index + 1,
            })}
          </p>
          <p className='text-muted-foreground'>
            {t('stockScreens.entry.short.text')}
          </p>
        </div>
        <Button
          type='button'
          variant='secondary'
          size='sm'
          className='shrink-0 pointer-coarse:h-11'
          onClick={() => openRow.set(short[0].key)}
        >
          {t('stockScreens.entry.short.open', { row: short[0].index + 1 })}
        </Button>
      </div>
    ) : null;

  // ---- The band of a draft, the facts of a voucher in view -----------------------------------------------------------------
  const cell = (
    name: string,
    options: { readonly required?: boolean; readonly wide?: boolean } = {},
  ): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    const error = problems[name];
    return (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={options.required}
        error={error}
        htmlFor={id}
        hint={name === 'stockEntryType' ? purposeHint : undefined}
      >
        <div className='min-w-0 [&>*]:max-w-full'>
          {name === 'stockEntryType' ? (
            // The entry types are a short list the person picks from; they have no catalog page of their own in the app (yet),
            // so the shared catalog picker has no module to take its icon and tone from. A plain list does the job.
            <Select
              items={types.rows.map((row) => ({
                value: row.id,
                label: typeof row.name === 'string' ? row.name : '',
              }))}
              value={values.stockEntryType || null}
              onValueChange={(next) =>
                set('stockEntryType', next ? String(next) : '')
              }
            >
              <SelectTrigger
                id={id}
                className='w-full min-w-0 pointer-coarse:h-11'
                aria-label={label(name)}
                aria-invalid={Boolean(error)}
              >
                <SelectValue placeholder={label(name)} />
              </SelectTrigger>
              <SelectContent>
                {types.rows.map((row) => (
                  <SelectItem key={row.id} value={row.id}>
                    {typeof row.name === 'string' ? row.name : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <DocControl
              docType={ENTRY_KEY}
              field={field}
              id={id}
              label={label(name)}
              value={values[name] ?? ''}
              onChange={(next) =>
                name === 'fromWarehouse' || name === 'toWarehouse'
                  ? commit(carryHeadWarehouse(draftNow(), name, next))
                  : set(name, next)
              }
              head={values}
              refs={refs}
              invalid={Boolean(error)}
              describedBy={error ? `${id}-error` : undefined}
              clearable={!options.required}
              oneLine={name === 'remarks'}
              className='w-full min-w-0'
            />
          )}
        </div>
      </DocField>
    );
  };
  const isToday = values.postingDate === today();
  const dateCell = (
    <DocField
      key='postingDate'
      name='postingDate'
      label={label('postingDate')}
      required
      error={problems.postingDate}
      hint={isToday ? t('stockScreens.entry.today') : undefined}
      htmlFor={fieldId(idPrefix, 'postingDate')}
    >
      <DatePicker
        id={fieldId(idPrefix, 'postingDate')}
        label={label('postingDate')}
        value={values.postingDate ?? ''}
        onChange={(next) => {
          set('postingDate', next);
          set('setPostingTime', next && next !== today() ? 'true' : '');
        }}
        clearable={false}
        className={cn(
          'w-full min-w-0',
          problems.postingDate && DOC_INVALID_CLASS,
        )}
      />
    </DocField>
  );

  const top = live ? (
    <div data-slot='stock-entry-fields' className='grid min-w-0 gap-3'>
      <div data-slot='required-row' className={BAND_FRAME}>
        <div className={BAND_ROW}>
          {cell('stockEntryType', { required: true })}
          {purpose !== 'materialReceipt'
            ? cell('fromWarehouse', { required: !values.outgoingStockEntry })
            : null}
          {purpose !== 'materialIssue'
            ? cell('toWarehouse', {
                required:
                  purpose === 'materialTransfer' ||
                  purpose === 'materialReceipt',
              })
            : null}
          {dateCell}
          {cell('inspectionRequired')}
          {cell('remarks')}
        </div>
      </div>
    </div>
  ) : (
    <div data-slot='stock-entry-fields' className='min-w-0'>
      <DocView
        facts
        cancelled={status === 'cancelled' ? cancelledNote : undefined}
        meta={facts ?? []}
      />
    </div>
  );

  // ---- Right column ----------------------------------------------------------------------------------------------------------
  const amountWord =
    purpose === 'materialReceipt'
      ? t('stockScreens.entry.value.receipt')
      : purpose === 'materialTransfer'
        ? t('stockScreens.entry.value.transfer')
        : t('stockScreens.entry.value.issue');
  const savedTotal = numberOf(values.totalAmount);
  const totalShown = live ? figures.total : savedTotal;
  const done = numberOf(values.perTransferred);
  const progress =
    twoStep && status === 'approved' ? Math.min(100, Math.max(0, done)) : null;
  const money1 = (value: number): string =>
    `${money(Math.round(value))} ${t('stockScreens.currency')}`;
  const valueGroup = !showCost ? null : (
    <PropertyGroup title={t('stockScreens.entry.groups.value')}>
      <FigureRow
        big
        name='total'
        label={amountWord}
        value={money1(totalShown)}
      />
      {purpose === 'materialReceipt' &&
      (live ? figures.costs > 0 : numberOf(values.totalAdditionalCosts) > 0) ? (
        <>
          <FigureRow
            name='lines'
            label={t('stockScreens.entry.value.goods')}
            value={money1(
              live
                ? figures.lines
                : savedTotal - numberOf(values.totalAdditionalCosts),
            )}
          />
          <FigureRow
            name='costs'
            label={t('stockScreens.entry.value.costs')}
            value={money1(
              live ? figures.costs : numberOf(values.totalAdditionalCosts),
            )}
          />
        </>
      ) : null}
      {live && purpose !== 'materialReceipt' && lotLines < items.length ? (
        <p className='text-12 leading-5 text-muted-foreground'>
          {t('stockScreens.entry.value.estimate', {
            time: editingStamp ?? openedAt,
          })}
        </p>
      ) : null}
      {live && purpose !== 'materialReceipt' && lotLines > 0 ? (
        <p
          className='text-12 leading-5 text-muted-foreground'
          data-slot='by-batch-note'
        >
          {t('stockScreens.entry.value.byBatch', { count: lotLines })}
        </p>
      ) : null}
      {progress !== null ? (
        <div data-slot='transit-progress' className='grid gap-1'>
          <FigureRow
            name='received'
            label={t('stockScreens.entry.value.received')}
            value={`${money(done)}%`}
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
          {progress < 100 ? (
            <FigureRow
              name='onTheRoad'
              label={t('stockScreens.entry.value.onTheRoad')}
              value={money1(round(savedTotal * (1 - progress / 100)))}
            />
          ) : null}
        </div>
      ) : null}
    </PropertyGroup>
  );

  const accountId = fieldId(idPrefix, 'expenseAccount');
  const lineAccount =
    items.find((row) => row.values.expenseAccount)?.values.expenseAccount ?? '';
  const accountField = lineField('expenseAccount');
  const setAllAccounts = (next: string): void =>
    setRows(
      'items',
      (draftNow().lines.items ?? []).map((row) => ({
        ...row,
        values: { ...row.values, expenseAccount: next },
      })),
    );
  const group = noAccounting ? null : (
    <PropertyGroup title={t('stockScreens.entry.groups.accounting')}>
      {live && accountField && purpose !== 'materialTransfer' ? (
        <DocField
          label={t('stockScreens.entry.accounting.counterAccount')}
          htmlFor={accountId}
        >
          <DocControl
            docType={ENTRY_KEY}
            field={accountField}
            line='items'
            id={accountId}
            label={t('stockScreens.entry.accounting.counterAccount')}
            value={lineAccount || textOf(type?.expenseAccount)}
            onChange={setAllAccounts}
            head={values}
            refs={refs}
            clearable
          />
        </DocField>
      ) : purpose !== 'materialTransfer' ? (
        <ReadRow label={t('stockScreens.entry.accounting.counterAccount')}>
          {refs?.account?.[lineAccount || textOf(type?.expenseAccount)]?.name ??
            ''}
        </ReadRow>
      ) : null}
      {live ? (
        <>
          {cell('costCenter')}
          {cell('project')}
        </>
      ) : (
        <>
          {values.costCenter ? (
            <ReadRow label={label('costCenter')}>
              {refs?.costCenter?.[values.costCenter]?.name ?? ''}
            </ReadRow>
          ) : null}
          {values.project ? (
            <ReadRow label={label('project')}>
              {refs?.project?.[values.project]?.name ?? ''}
            </ReadRow>
          ) : null}
        </>
      )}
      <ReadRow label={t('stockScreens.entry.accounting.stockAccount')}>
        {t('stockScreens.entry.accounting.byItem')}
      </ReadRow>
      <p className='text-12 leading-5 text-muted-foreground'>
        {t('stockScreens.entry.accounting.hint')}
      </p>
      {purpose === 'materialReceipt' && live ? (
        <DocField label={label('isOpening')}>
          {/* The field's label says what it is; the box carries the name for a screen reader, its row is the touch target. */}
          <label className='flex min-h-8 items-center pointer-coarse:min-h-11'>
            <input
              type='checkbox'
              aria-label={label('isOpening')}
              checked={values.isOpening === 'true'}
              onChange={(event) =>
                set('isOpening', event.target.checked ? 'true' : '')
              }
            />
          </label>
        </DocField>
      ) : null}
    </PropertyGroup>
  );

  // ---- The lines ---------------------------------------------------------------------------------------------------------
  const linesSection = (
    <>
      {shortBanner}
      {/* Above the lines, as the mock lo-han-dung-xuat has it (owner 2026-12-19): what the box says is read before the table. */}
      {live && purpose !== 'materialReceipt' ? (
        <BatchSuggestBox
          rows={items}
          warehouse={values.fromWarehouse ?? ''}
          itemField='itemCode'
          qtyField='qty'
          batchField='batchNo'
          onRows={(next) => setRows('items', next)}
        />
      ) : null}
      <DocSection
        title={t('stockScreens.entry.lines.title')}
        count={items.length}
      >
        <div data-slot='stock-entry-lines' className='min-w-0'>
          {live && purpose !== 'materialReceipt' ? (
            <div className='mb-3 flex flex-col gap-3'>
              {type?.isDisposal === true || type?.isDisposal === 'true' ? (
                <ExpiredLotsButton
                  rows={items}
                  warehouse={values.fromWarehouse ?? ''}
                  fields={{
                    item: 'itemCode',
                    qty: 'qty',
                    batch: 'batchNo',
                    warehouse: 'sWarehouse',
                    uom: 'uom',
                    stockUom: 'stockUom',
                    factor: 'conversionFactor',
                  }}
                  onRows={(next) => setRows('items', next)}
                />
              ) : null}
            </div>
          ) : null}
          {live ? (
            <div className='mb-3'>
              <ScanInput
                rows={items}
                onRows={(next) => setRows('items', next)}
                fields={{
                  item: 'itemCode',
                  qty: 'qty',
                  uom: 'uom',
                  stockUom: 'stockUom',
                  conversionFactor: 'conversionFactor',
                  warehouse: purpose === 'materialReceipt' ? 'tWarehouse' : 'sWarehouse',
                  batch: 'batchNo',
                  barcode: 'barcode',
                  scanned: 'hasItemScanned',
                }}
                warehouse={
                  (purpose === 'materialReceipt'
                    ? values.toWarehouse
                    : values.fromWarehouse)
                    ? {
                        id:
                          (purpose === 'materialReceipt'
                            ? values.toWarehouse
                            : values.fromWarehouse) ?? '',
                        name: warehouses.name(
                          (purpose === 'materialReceipt'
                            ? values.toWarehouse
                            : values.fromWarehouse) ?? '',
                        ),
                      }
                    : undefined
                }
                onWarehouse={(id) =>
                  set(
                    purpose === 'materialReceipt' ? 'toWarehouse' : 'fromWarehouse',
                    id,
                  )
                }
              />
            </div>
          ) : null}
          {quality ? (
            <QualityBanner
              quality={quality}
              names={(index) => items[index]?.values.itemName ?? ''}
              onDrop={
                live
                  ? (index) => setRows('items', items.filter((_, at) => at !== index))
                  : undefined
              }
            />
          ) : null}
          <DocLines<LineDraft & { readonly id: string }>
            mode={live ? 'edit' : 'view'}
            rows={items.map((row) => ({ ...row, id: row.key }))}
            columns={columns}
            renderCell={(row, column, index) =>
              cellBox(column.key, renderCell(row, column, index))
            }
            renderDetails={(row, index) => details(row, index)}
            cellDeps={[
              t,
              language,
              refs,
              live,
              purpose,
              byRow,
              lots,
              problems,
              figures.lines,
              figures.costs,
              warehouses.rows,
              uoms.rows,
              receipt,
              twoStep,
              quality,
            ]}
            addLabel={live ? t('stockScreens.entry.lines.add') : undefined}
            onAdd={live ? addRow : undefined}
            onRemove={
              live
                ? (row) =>
                    setRows(
                      'items',
                      items.filter((item) => item.key !== row.id),
                    )
                : undefined
            }
            openControl={openRow}
            rowLabel={(_row, index) =>
              t('stockScreens.entry.lines.rowLabel', { number: index + 1 })
            }
            rowTitle={(row) =>
              refs?.item?.[row.values.itemCode ?? '']?.name ??
              row.values.itemName ??
              ''
            }
          />
        </div>
      </DocSection>
      {showCost && purpose === 'materialReceipt' && (live || costs.length) ? (
        <DocSection
          title={t('stockScreens.entry.costs.title')}
          count={costs.length}
        >
          <DocLines<LineDraft & { readonly id: string }>
            mode={live ? 'edit' : 'view'}
            rows={costs.map((row) => ({ ...row, id: row.key }))}
            columns={[
              {
                key: 'description',
                header: t('stockVouchers.stockEntryCost.fields.description'),
                role: 'name',
                width: 'minmax(0,1.4fr)',
              },
              ...(noAccounting
                ? []
                : [
                    {
                      key: 'expenseAccount',
                      header: t(
                        'stockVouchers.stockEntryCost.fields.expenseAccount',
                      ),
                      role: 'text' as const,
                      width: 'minmax(0,1fr)',
                    },
                  ]),
              {
                key: 'amount',
                header: t('stockVouchers.stockEntryCost.fields.amount'),
                role: 'amount',
                width: COLUMN_WIDTH.amount,
                required: true,
              },
            ]}
            renderCell={(row, column, index) => {
              const field = costFields.find((item) => item.name === column.key);
              if (!field) return null;
              const id = fieldId(idPrefix, `costs-${index}-${column.key}`);
              if (!live)
                return (
                  <div
                    className={cn(
                      'flex min-h-8 w-full items-center pointer-coarse:min-h-11',
                      column.key === 'amount' && 'justify-end',
                    )}
                  >
                    {column.key === 'amount' ? (
                      <span className='tabular-nums'>
                        {money(numberOf(row.values.amount))}
                      </span>
                    ) : column.key === 'expenseAccount' ? (
                      (refs?.account?.[row.values.expenseAccount ?? '']?.name ??
                      '')
                    ) : (
                      (row.values[column.key] ?? '')
                    )}
                  </div>
                );
              return column.key === 'amount' ? (
                <NumberCell
                  id={id}
                  value={row.values.amount ?? ''}
                  onChange={(next) =>
                    patchRow('additionalCosts', row.key, (held) => ({
                      ...held,
                      amount: next,
                    }))
                  }
                  unit='money'
                  label={t(field.title)}
                  invalid={Boolean(
                    problems[`lines.additionalCosts.${index}.amount`],
                  )}
                />
              ) : (
                <DocControl
                  docType={ENTRY_KEY}
                  field={field}
                  line='additionalCosts'
                  id={id}
                  label={t(field.title)}
                  value={row.values[column.key] ?? ''}
                  onChange={(next) =>
                    patchRow('additionalCosts', row.key, (held) => ({
                      ...held,
                      [column.key]: next,
                    }))
                  }
                  head={row.values}
                  refs={refs}
                  invalid={Boolean(
                    problems[`lines.additionalCosts.${index}.${column.key}`],
                  )}
                  bare
                  oneLine
                />
              );
            }}
            cellDeps={[t, language, refs, live, problems, noAccounting]}
            addLabel={live ? t('stockScreens.entry.costs.add') : undefined}
            onAdd={
              live
                ? () =>
                    setRows('additionalCosts', [
                      ...costs,
                      {
                        key: `new-cost-${Date.now()}-${costs.length}`,
                        values: {},
                      },
                    ])
                : undefined
            }
            onRemove={
              live
                ? (row) =>
                    setRows(
                      'additionalCosts',
                      costs.filter((item) => item.key !== row.id),
                    )
                : undefined
            }
            rowLabel={(_row, index) =>
              t('stockScreens.entry.costs.rowLabel', { number: index + 1 })
            }
          />
        </DocSection>
      ) : null}
    </>
  );

  const barNode = bar ? (
    <DocBar
      shortcuts={!bar.pageSaves}
      edited={bar.edited}
      errors={errors.length}
      onNextError={() => {
        const first = errors[0];
        if (first) focusDocField(first.field, first.reveal);
      }}
      onDiscard={bar.onDiscard}
      busy={bar.busy}
      summary={
        items.length > 0
          ? t('stockScreens.entry.lines.count', { count: items.length })
          : undefined
      }
      primary={{
        label: bar.primaryLabel ?? t('stockScreens.entry.save'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  const summary = [
    type ? textOf(type.name) : '',
    values.postingDate ? dayText(values.postingDate) : '',
    totalShown ? money1(totalShown) : '',
  ].filter(Boolean);

  return (
    <DocumentFrame
      summary={summary}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={linesSection}
      totals={valueGroup}
      totalsWide
      placement='page'
      after={group}
      bar={barNode}
    />
  );
}
