import { useApiClient } from '@nocobase/app-client';
import { useSendRefused } from '#components/approval/send-refused';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Trash2, Truck, Warehouse, TriangleAlert } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';
import { Link } from 'react-router';

import { BarcodeTag } from '#components/barcode-tag';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocLines,
  focusDocField,
  useOpenRowControl,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import type { DescribedField } from '#components/document-list';
import { ItemUnitSelect } from '#components/item-unit-select';
import { ScanInput } from '#components/scan-input';
import {
  SHORT_WIDTH,
  ShortChoices,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortNotices,
  ShortStock,
  ShortTable,
  ShortToolbar,
  ShortTotals,
  type ShortNotice,
} from '#components/short-form';
import { useLatest } from '#hooks/use-latest';
import { useTrailingBlank } from '#components/short-form/use-trailing-blank';
import { useListData } from '#hooks/use-list-data';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { BatchCell } from '../batch-cell.js';
import { useCatalogRows } from '../catalog-rows.js';
import { ExpiredLotsButton } from '../trace/expired-lots-button.js';
import { SerialCell } from '../trace/serial-cell.js';
import { useBatchTracked } from '../use-batch-tracked.js';
import { useSerialTracked } from '../use-serial-tracked.js';
import { ENTRY_KEY, ENTRY_PATH, type EntryPurpose } from '../voucher-config.js';
import type { EntryFieldsProps } from './fields.js';
import {
  carryHeadWarehouse,
  entryFigures,
  numberOf,
  round,
  stockQtyOf,
} from './model.js';
import { entryTypeFor, isTransit } from './short-model.js';
import { TakeRequests } from './take-requests.js';
import '../../catalogs/short-rows.css';
import { useEntryContext, type RowContext } from './use-entry-context.js';

/**
 * The stock entry of a project of short forms (de-bai-kho.md, mẫu mau-that/phieu-kho-*): the warehouses, the day and the
 * words at the left, the lines at the right, what it is worth under them. The same draft, saved the same way, as the full
 * form of `fields.tsx`; only how it is written differs.
 */

const qtyText = (value: number, language: string): string =>
  new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(value);

/** One row of the warehouse card: its picture, its label and the picker (or the words). */
export function WarehouseRow({
  tone,
  icon,
  label,
  required,
  field,
  error,
  children,
}: {
  readonly tone: string;
  readonly icon: ReactNode;
  readonly label: string;
  readonly required?: boolean;
  readonly field?: string;
  readonly error?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div data-doc-field={field} data-invalid={error ? true : undefined}>
      <div data-short-party-head>
        <span aria-hidden data-short-avatar className={tone}>
          {icon}
        </span>
        <div data-short-party-text>
          <span data-short-label>
            {label}
            {required ? <span data-short-star>{' *'}</span> : null}
          </span>
          <div data-short-party-name>{children}</div>
        </div>
      </div>
      {error ? <p data-short-error>{error}</p> : null}
    </div>
  );
}

export function ShortEntryFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  recordId,
  bar,
}: EntryFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const refused = useSendRefused();
  const shortMark = String(
    t('docs.errors.ACCOUNTING_STOCK_NEGATIVE', { detail: '§' }),
  ).split('§')[0];
  const language = i18n.language;
  const api = useApiClient();
  const values = draft.values;
  const items = useMemo(() => draft.lines.items ?? [], [draft.lines]);
  const costs = useMemo(() => draft.lines.additionalCosts ?? [], [draft.lines]);
  const types = useCatalogRows('stockEntryType');
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const type = types.byId.get(values.stockEntryType ?? '');
  const purpose =
    (type?.purpose as EntryPurpose | undefined) ??
    (values.purpose as EntryPurpose | undefined) ??
    'materialIssue';
  const transit = isTransit(type);
  const disposal = type?.isDisposal === true || type?.isDisposal === 'true';
  const outgoing = values.outgoingStockEntry ?? '';
  const receiving =
    Boolean(outgoing) || items.some((row) => row.values.steDetail);
  const batchItems = useBatchTracked(
    items.map((row) => row.values.itemCode ?? ''),
  );
  const serialItems = useSerialTracked(
    items.map((row) => row.values.itemCode ?? ''),
  );
  const showBatch =
    batchItems.size > 0 || items.some((row) => Boolean(row.values.batchNo));
  const showSerial =
    serialItems.size > 0 || items.some((row) => Boolean(row.values.serialNo));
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
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  // Without "Giá mua, giá vốn" the description carries no money field: no money column or total is drawn.
  const priced = Boolean(lineField('basicRate'));
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), language);

  const context = useEntryContext({
    rows: items,
    warehouse:
      (purpose === 'materialReceipt'
        ? values.toWarehouse
        : values.fromWarehouse) ?? '',
    excludeId: recordId,
    active: true,
  });

  // A line that names a lot is worth the lot's own price and is short against the lot's stock.
  const [lots, setLots] = useState<
    Readonly<
      Record<string, { readonly qty: number; readonly unitCost: number } | null>
    >
  >({});
  const settleLot = useCallback(
    (
      key: string,
      lot: { readonly qty: number; readonly unitCost: number } | null,
    ): void => {
      setLots((held) => {
        const was = held[key] ?? null;
        return was?.qty === lot?.qty && was?.unitCost === lot?.unitCost
          ? held
          : { ...held, [key]: lot };
      });
    },
    [],
  );
  const byRow = useMemo(() => {
    const merged = new Map<string, RowContext>(context.byRow);
    const used = new Map<string, number>();
    for (const row of items) {
      const found = merged.get(row.key);
      if (!found || purpose === 'materialReceipt') continue;
      const lot = row.values.batchNo ? lots[row.key] : null;
      const slot = [
        row.values.itemCode,
        row.values.sWarehouse || values.fromWarehouse,
        lot ? row.values.batchNo : '',
      ].join('|');
      const taken = (used.get(slot) ?? 0) + stockQtyOf(row);
      used.set(slot, taken);
      const onHand = lot ? lot.qty : found.onHand;
      merged.set(row.key, {
        ...found,
        onHand,
        estimatedRate: lot ? lot.unitCost : found.estimatedRate,
        // Lines of the same item, warehouse and lot take from the same stock.
        shortBy: Math.max(0, round(taken - onHand)),
      });
    }
    return merged;
  }, [context.byRow, items, lots, purpose, values.fromWarehouse]);

  // ---- Changes ------------------------------------------------------------------------------------------------------
  const commit = (next: CatalogDraft): void => onChange?.(next);
  const set = (name: string, value: string): void =>
    commit({ ...draftNow(), values: { ...draftNow().values, [name]: value } });
  const setLines = (
    key: 'items' | 'additionalCosts',
    next: readonly LineDraft[],
  ): void => {
    const now = draftNow();
    commit({ ...now, lines: { ...now.lines, [key]: next } });
  };
  const patchRow = (
    key: string,
    change: (held: Readonly<Record<string, string>>) => Record<string, string>,
  ): void =>
    setLines(
      'items',
      (draftNow().lines.items ?? []).map((row) =>
        row.key === key ? { ...row, values: change(row.values) } : row,
      ),
    );
  const newKey = (): string =>
    `new-line-${Date.now()}-${draftNow().lines.items?.length ?? 0}`;
  const addRow = (): void =>
    setLines('items', [
      ...(draftNow().lines.items ?? []),
      { key: newKey(), values: {} },
    ]);

  const pickItem = (key: string, id: string): void => {
    patchRow(key, (held) => ({
      ...held,
      itemCode: id,
      batchNo: '',
      serialNo: '',
      basicRate: '',
      description: '',
    }));
    if (!id) return;
    void api
      .request<{ data: Record<string, unknown> }>({
        path: `documents/item/records/${encodeURIComponent(id)}`,
      })
      .then(({ data }) => {
        const found = (draftNow().lines.items ?? []).find(
          (row) => row.key === key,
        );
        if (found?.values.itemCode !== id) return;
        patchRow(key, (held) => ({
          ...held,
          itemName: textOf(data.name),
          stockUom: textOf(data.uom),
          uom: textOf(data.uom),
          conversionFactor: '1',
        }));
      })
      .catch(() => undefined);
  };

  /** A receipt opens its price on the cost now; a figure the person typed is never written over. */
  const filled = useRef(new Set<string>());
  useEffect(() => {
    if (recordId || purpose !== 'materialReceipt' || !priced) return;
    for (const row of items) {
      const found = context.byRow.get(row.key);
      const code = row.values.itemCode ?? '';
      if (!found || !code || found.itemCode !== code) continue;
      const mark = `${row.key}|${code}`;
      if (filled.current.has(mark) || !(found.estimatedRate > 0)) continue;
      filled.current.add(mark);
      if (!row.values.basicRate)
        patchRow(row.key, (held) => ({
          ...held,
          basicRate: String(Math.round(found.estimatedRate * 100) / 100),
        }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- runs as an answer arrives
  }, [context.byRow]);

  // "Đang đi đường": what each line of the transfer still waits for, read from the transfer itself.
  const sent = useListData<{
    data: { items: readonly Record<string, unknown>[] };
  }>(`stock/entries/${encodeURIComponent(outgoing)}/receive-draft`, {
    active: Boolean(outgoing),
  });
  const waiting = new Map(
    (sent.data?.data.items ?? []).map((line) => [
      textOf(line.steDetail),
      Number(line.qty),
    ]),
  );

  // ---- Words ------------------------------------------------------------------------------------------------------
  const unitName = (row: LineDraft): string =>
    uoms.name(row.values.uom || row.values.stockUom);
  const factor = (row: LineDraft): number =>
    numberOf(row.values.conversionFactor) || 1;
  const converted = (row: LineDraft): boolean =>
    Boolean(
      row.values.uom &&
      row.values.stockUom &&
      row.values.uom !== row.values.stockUom,
    );
  const catalog = useCatalogRows('item');
  const itemName = (row: LineDraft): string =>
    textOf(refs?.item?.[row.values.itemCode ?? '']?.name) ||
    row.values.itemName ||
    catalog.name(row.values.itemCode);
  // The warehouse the goods left, on the transfer they are received from (the draft itself takes them out of transit).
  const source = useListData<{ data: Record<string, unknown> }>(
    `documents/${ENTRY_KEY}/records/${encodeURIComponent(outgoing)}`,
    { active: Boolean(outgoing) },
  );
  const figures = entryFigures(items, costs, purpose, byRow);
  const own = purpose === 'materialReceipt' ? 'tWarehouse' : 'sWarehouse';
  const rateOf = (row: LineDraft): number =>
    purpose === 'materialReceipt'
      ? numberOf(row.values.basicRate)
      : (byRow.get(row.key)?.estimatedRate ??
        numberOf(row.values.valuationRate));
  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.items.${index}.${name}`];

  // ---- Shortages ----------------------------------------------------------------------------------------------------
  const shortages: ShortNotice[] =
    // A receipt of goods on the road takes no more than what is on the road; no other warehouse can make up for it.
    purpose === 'materialReceipt' || receiving
      ? []
      : items.flatMap((row): ShortNotice[] => {
          const found = byRow.get(row.key);
          if (!found || found.shortBy <= 0 || !row.values.itemCode) return [];
          const unit = uoms.name(row.values.stockUom || row.values.uom);
          const need = stockQtyOf(row);
          const here = Math.max(0, round(need - found.shortBy));
          const lacking = found.shortBy;
          const others = [...found.otherWarehouses]
            .filter((one) => warehouses.byId.has(one.warehouse) && one.qty > 0)
            .sort((a, b) => b.qty - a.qty);
          const rich = others.find((one) => one.qty >= lacking - 1e-9);
          const whole = others.find((one) => one.qty >= need - 1e-9);
          const amount = (value: number): string =>
            `${qtyText(value, language)} ${unit}`;
          return [
            {
              key: row.key,
              tone: 'danger',
              slot: 'stock-short',
              title: (
                <>
                  <TriangleAlert
                    aria-hidden
                    className='mr-1.5 inline size-4 align-[-2px]'
                  />
                  {t('stockShort.short.title', {
                    item: itemName(row),
                    qty: amount(lacking),
                  })}
                </>
              ),
              text: rich
                ? t('stockShort.short.other', {
                    warehouse: warehouses.name(rich.warehouse),
                    qty: amount(rich.qty),
                  })
                : undefined,
              actions: (
                <>
                  {here > 0 ? (
                    <NoticeButton
                      onClick={() =>
                        patchRow(row.key, (held) => ({
                          ...held,
                          qty: String(round(here / factor(row))),
                        }))
                      }
                    >
                      {t(
                        purpose === 'materialTransfer'
                          ? 'stockShort.short.takeMove'
                          : 'stockShort.short.take',
                        { qty: amount(here) },
                      )}
                    </NoticeButton>
                  ) : null}
                  {rich && here > 0 ? (
                    <NoticeButton
                      onClick={() => {
                        const rows = draftNow().lines.items ?? [];
                        const at = rows.findIndex((one) => one.key === row.key);
                        const kept = {
                          ...row,
                          values: {
                            ...row.values,
                            qty: String(round(here / factor(row))),
                          },
                        };
                        const more = {
                          key: newKey(),
                          values: {
                            ...row.values,
                            qty: String(round(lacking / factor(row))),
                            sWarehouse: rich.warehouse,
                            batchNo: '',
                            serialNo: '',
                          },
                        };
                        setLines('items', [
                          ...rows.slice(0, at),
                          kept,
                          more,
                          ...rows.slice(at + 1),
                        ]);
                      }}
                    >
                      {t('stockShort.short.more', { qty: amount(lacking) })}
                    </NoticeButton>
                  ) : null}
                  {whole ? (
                    <NoticeButton
                      onClick={() =>
                        patchRow(row.key, (held) => ({
                          ...held,
                          sWarehouse: whole.warehouse,
                          batchNo: '',
                        }))
                      }
                    >
                      {t(
                        purpose === 'materialTransfer'
                          ? 'stockShort.short.allMove'
                          : 'stockShort.short.all',
                        {
                          qty: amount(need),
                          warehouse: warehouses.name(whole.warehouse),
                        },
                      )}
                    </NoticeButton>
                  ) : null}
                </>
              ),
            },
          ];
        });

  const overRoad: ShortNotice[] = receiving
    ? items.flatMap((row): ShortNotice[] => {
        const left = waiting.get(row.values.steDetail ?? '');
        if (left === undefined || round(numberOf(row.values.qty) - left) <= 0)
          return [];
        const amount = `${qtyText(left, language)} ${uoms.name(row.values.uom || row.values.stockUom)}`;
        return [
          {
            key: `road-${row.key}`,
            tone: 'danger',
            slot: 'stock-over-road',
            title: `${itemName(row)}: ${t('stockShort.short.onRoad', { qty: amount })}`,
            actions: (
              <NoticeButton
                onClick={() =>
                  patchRow(row.key, (held) => ({ ...held, qty: String(left) }))
                }
              >
                {t('stockShort.short.receive', { qty: amount })}
              </NoticeButton>
            ),
          },
        ];
      })
    : [];

  // ---- Cells ------------------------------------------------------------------------------------------------------
  const warehouseCell = (
    row: LineDraft,
    name: 'sWarehouse' | 'tWarehouse',
    head: string,
    id: string,
    label: string,
  ): ReactNode => {
    const field = lineField(name);
    if (!field || !row.values.itemCode) return null;
    return (
      <DocControl
        docType={ENTRY_KEY}
        field={field}
        line='items'
        id={id}
        label={label}
        value={
          row.values[name] === values[head] ? '' : (row.values[name] ?? '')
        }
        onChange={(next) =>
          patchRow(row.key, (held) => ({ ...held, [name]: next }))
        }
        head={row.values}
        refs={refs}
        clearable
        clamp={2}
        className='w-full min-w-0'
        placeholder={t('stockShort.followHead')}
      />
    );
  };

  const renderCell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    const code = row.values.itemCode ?? '';
    switch (column.key) {
      case 'item': {
        const field = lineField('itemCode');
        if (!field) return null;
        const sub =
          converted(row) && numberOf(row.values.qty)
            ? t(
                priced && purpose === 'materialReceipt'
                  ? 'stockShort.converted'
                  : 'stockShort.convertedPlain',
                {
                  qty: qtyText(stockQtyOf(row), language),
                  unit: uoms.name(row.values.stockUom),
                },
              )
            : undefined;
        return (
          <ShortItem
            itemCode={code}
            title={itemName(row)}
            sub={sub}
            description={row.values.description ?? ''}
            descriptionLabel={t('catalogs.fields.description')}
            onDescription={
              receiving
                ? undefined
                : (value) =>
                    patchRow(row.key, (held) => ({
                      ...held,
                      description: value,
                    }))
            }
          >
            {receiving ? (
              <span data-short-item-name>{itemName(row)}</span>
            ) : (
              <DocControl
                docType={ENTRY_KEY}
                field={field}
                line='items'
                id={id}
                label={t(field.title)}
                value={code}
                onChange={(next) => pickItem(row.key, next)}
                head={row.values}
                refs={refs}
                invalid={Boolean(errorOf(index, 'itemCode'))}
                clearable={false}
                bare
                placeholder={t('stockScreens.entry.lines.pickItem')}
              />
            )}
            <BarcodeTag code={row.values.barcode} />
          </ShortItem>
        );
      }
      case 'inTransit': {
        const left = waiting.get(row.values.steDetail ?? '');
        return left === undefined ? null : (
          <span className='tabular-nums'>{qtyText(left, language)}</span>
        );
      }
      case 'after': {
        const left = waiting.get(row.values.steDetail ?? '');
        if (left === undefined) return null;
        const rest = round(left - numberOf(row.values.qty));
        return rest > 0 ? (
          <span className='font-medium text-tone-amber-foreground tabular-nums'>
            {t('stockShort.rest', { qty: qtyText(rest, language) })}
          </span>
        ) : rest < 0 ? (
          <span className='font-medium text-destructive tabular-nums'>
            {t('stockShort.over', { qty: qtyText(-rest, language) })}
          </span>
        ) : (
          <span className='font-medium text-tone-green-foreground'>
            {t('stockShort.full')}
          </span>
        );
      }
      case 'qty':
        return (
          <NumberCell
            id={id}
            value={row.values.qty ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, qty: next }))
            }
            unit='number'
            label={column.header}
            invalid={
              Boolean(errorOf(index, 'qty')) ||
              (purpose !== 'materialReceipt' &&
                (byRow.get(row.key)?.shortBy ?? 0) > 0)
            }
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        );
      case 'uom':
        if (!code) return null;
        return receiving ? (
          <span className='text-muted-foreground'>{unitName(row)}</span>
        ) : (
          <ItemUnitSelect
            id={id}
            itemId={code}
            value={row.values.uom ?? ''}
            label={t('catalogs.fields.uom')}
            onChange={(next, rate) =>
              patchRow(row.key, (held) => ({
                ...held,
                uom: next,
                conversionFactor: String(rate ?? 1),
              }))
            }
            className='w-full gap-1 px-2 pointer-coarse:h-11'
          />
        );
      case 'stock': {
        const found = byRow.get(row.key);
        if (!code || !found) return null;
        const size = factor(row);
        return (
          <ShortStock
            onHand={round(found.onHand / size)}
            qty={numberOf(row.values.qty)}
            short={round(found.shortBy / size)}
          />
        );
      }
      case 'basicRate':
        return code ? (
          <NumberCell
            id={id}
            value={row.values.basicRate ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, basicRate: next }))
            }
            unit='money'
            label={column.header}
            invalid={Boolean(errorOf(index, 'basicRate'))}
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        ) : null;
      case 'amount': {
        if (!code) return null;
        // Rates are per stock unit.
        const rate = rateOf(row);
        return (
          <span className='flex flex-col items-end leading-tight tabular-nums'>
            <b>{money(stockQtyOf(row) * rate)}</b>
            {purpose !== 'materialReceipt' && rate > 0 ? (
              <span className='text-12 text-muted-foreground'>
                {t('stockShort.cost', { rate: money(rate) })}
              </span>
            ) : null}
          </span>
        );
      }
      case 'batch': {
        if (!code || !batchItems.has(code))
          return (
            <span className='text-muted-foreground'>{row.values.batchNo}</span>
          );
        if (receiving) return <span>{row.values.batchNo}</span>;
        const receives = purpose === 'materialReceipt';
        return (
          <BatchCell
            id={id}
            itemCode={code}
            warehouse={
              row.values[own] ||
              values[receives ? 'toWarehouse' : 'fromWarehouse'] ||
              ''
            }
            value={row.values.batchNo ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, batchNo: next }))
            }
            canCreate={receives}
            invalid={Boolean(errorOf(index, 'batchNo'))}
            label={t('stockScreens.entry.batch.label')}
            unit={uoms.name(row.values.stockUom)}
            taken={new Map()}
            onResolve={(lot) => settleLot(row.key, lot)}
            placeholder={t('stockShort.autoLot')}
          />
        );
      }
      case 'mfgDate':
      case 'expDate': {
        if (!code || !batchItems.has(code)) return null;
        const name =
          column.key === 'mfgDate' ? 'manufacturingDate' : 'expiryDate';
        return (
          <DatePicker
            id={id}
            label={column.header}
            value={row.values[name] ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, [name]: next }))
            }
            typable
            className='w-full min-w-0'
          />
        );
      }
      case 'serial': {
        if (!code || !serialItems.has(code)) return null;
        const receives = purpose === 'materialReceipt';
        return (
          <SerialCell
            itemCode={code}
            warehouse={
              row.values[own] ||
              values[receives ? 'toWarehouse' : 'fromWarehouse'] ||
              ''
            }
            qty={numberOf(row.values.qty)}
            value={row.values.serialNo ?? ''}
            onChange={(next) =>
              patchRow(row.key, (held) => ({ ...held, serialNo: next }))
            }
            receives={receives}
            invalid={Boolean(errorOf(index, 'serialNo'))}
            editable
          />
        );
      }
      case 'sWarehouse':
        return warehouseCell(
          row,
          'sWarehouse',
          'fromWarehouse',
          id,
          column.header,
        );
      case 'tWarehouse':
        return warehouseCell(
          row,
          'tWarehouse',
          'toWarehouse',
          id,
          column.header,
        );
      default:
        return null;
    }
  };

  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });
  const lotColumns = showBatch
    ? [
        column(
          'batch',
          t(
            purpose === 'materialReceipt'
              ? 'stockShort.lotNo'
              : 'stockShort.lot',
          ),
          'text',
          'var(--col-lot,208px)',
        ),
      ]
    : [];
  const serialColumns = showSerial
    ? [column('serial', t('k57b.serialCell.header'), 'text', SHORT_WIDTH.own)]
    : [];
  const columns: DocLineColumn[] = [
    column('item', t('stockScreens.entry.lines.item'), 'name'),
    ...(receiving
      ? [
          column(
            'inTransit',
            t('stockShort.inTransit'),
            'quantity',
            SHORT_WIDTH.noteQty,
          ),
        ]
      : []),
    column(
      'qty',
      t(
        receiving
          ? 'stockShort.receiveNow'
          : 'stockVouchers.stockEntryItem.fields.qty',
      ),
      'quantity',
      receiving ? SHORT_WIDTH.noteQty : SHORT_WIDTH.qty,
    ),
    column('uom', t('k57b.unitColumn'), 'text', SHORT_WIDTH.uom),
    ...(receiving
      ? [column('after', t('stockShort.after'), 'text', SHORT_WIDTH.after)]
      : purpose === 'materialReceipt'
        ? [
            ...(priced
              ? [
                  column(
                    'basicRate',
                    t('stockShort.rate'),
                    'rate',
                    SHORT_WIDTH.rate,
                  ),
                  column(
                    'amount',
                    t('stockScreens.entry.lines.amount'),
                    'amount',
                    SHORT_WIDTH.amount,
                  ),
                ]
              : []),
          ]
        : [
            column(
              'stock',
              t(
                purpose === 'materialIssue'
                  ? 'stockShort.afterIssue'
                  : 'stockShort.sourceStock',
              ),
              'text',
              SHORT_WIDTH.stockAfter,
            ),
          ]),
    ...lotColumns,
    ...(purpose === 'materialReceipt' && showBatch
      ? [
          column('mfgDate', t('stockShort.mfg'), 'text', SHORT_WIDTH.own),
          column('expDate', t('stockShort.exp'), 'text', SHORT_WIDTH.own),
        ]
      : []),
    ...serialColumns,
    ...(receiving
      ? [
          column(
            'tWarehouse',
            t('stockShort.ownWarehouse'),
            'text',
            SHORT_WIDTH.own,
          ),
        ]
      : purpose === 'materialReceipt'
        ? [
            column(
              'tWarehouse',
              t('stockShort.ownWarehouse'),
              'text',
              SHORT_WIDTH.own,
            ),
          ]
        : purpose === 'materialIssue'
          ? [
              column(
                'sWarehouse',
                t('stockShort.ownWarehouse'),
                'text',
                SHORT_WIDTH.own,
              ),
            ]
          : [
              column(
                'sWarehouse',
                t('stockShort.ownSource'),
                'text',
                SHORT_WIDTH.own,
              ),
              ...(transit
                ? []
                : [
                    column(
                      'tWarehouse',
                      t('stockShort.ownTarget'),
                      'text',
                      SHORT_WIDTH.own,
                    ),
                  ]),
            ]),
    ...(priced && (receiving || purpose !== 'materialReceipt')
      ? [
          column(
            'amount',
            t(
              // What leaves the store is counted at cost, not sold.
              purpose === 'materialIssue'
                ? 'stockShort.costValue'
                : 'stockScreens.entry.lines.amount',
            ),
            'amount',
            SHORT_WIDTH.amount,
          ),
        ]
      : []),
  ];

  // ---- Errors -------------------------------------------------------------------------------------------------------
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
      };
    }
    const found = byName.get(path);
    return {
      field: path,
      label: found ? `${t(found.title)}: ${message}` : message,
    };
  });

  const picked = items.filter((row) => row.values.itemCode);
  const setHead = (
    name: 'fromWarehouse' | 'toWarehouse',
    value: string,
  ): void => commit(carryHeadWarehouse(draftNow(), name, value));
  const headPicker = (
    name: 'fromWarehouse' | 'toWarehouse',
    label: string,
  ): ReactNode => {
    const field = byName.get(name);
    if (!field) return null;
    return (
      <DocControl
        docType={ENTRY_KEY}
        field={field}
        id={fieldId(idPrefix, name)}
        label={label}
        value={values[name] ?? ''}
        onChange={(next) => setHead(name, next)}
        head={values}
        refs={refs}
        invalid={Boolean(problems[name])}
        clearable={false}
        clamp={2}
        bare
        placeholder={t('stockShort.pickWarehouse')}
        className='w-full min-w-0'
      />
    );
  };
  const changeType = (more: {
    readonly transit?: boolean;
    readonly disposal?: boolean;
  }): void => {
    const next = entryTypeFor(types.rows, purpose, {
      transit: more.transit ?? transit,
      disposal: more.disposal ?? disposal,
    });
    if (next) set('stockEntryType', next);
  };
  const green = 'bg-tone-green-surface text-tone-green-foreground';
  const orange = 'bg-tone-orange-surface text-tone-orange-foreground';
  const quiet = 'bg-muted text-muted-foreground';
  const house = <Warehouse />;

  const card = (
    <section data-short-party>
      <div className='grid gap-3'>
        {purpose === 'materialReceipt' ? (
          <WarehouseRow
            tone={quiet}
            icon={<Truck />}
            label={t('stockShort.from')}
          >
            <span data-short-party-plain>{t('stockShort.outside')}</span>
          </WarehouseRow>
        ) : (
          <WarehouseRow
            tone={orange}
            icon={house}
            label={t(receiving ? 'stockShort.goesFrom' : 'stockShort.takeFrom')}
            field='fromWarehouse'
            error={problems.fromWarehouse}
          >
            {receiving ? (
              <span data-short-party-plain>
                {warehouses.name(
                  source.data?.data.fromWarehouse ?? values.fromWarehouse,
                )}
              </span>
            ) : (
              headPicker('fromWarehouse', t('stockShort.takeFrom'))
            )}
          </WarehouseRow>
        )}
        {purpose === 'materialIssue' ? null : (
          <WarehouseRow
            tone={green}
            icon={house}
            label={t(
              receiving
                ? 'stockShort.receiveInto'
                : purpose === 'materialReceipt'
                  ? 'stockShort.into'
                  : 'stockShort.to',
            )}
            field='toWarehouse'
            error={problems.toWarehouse}
          >
            {headPicker('toWarehouse', t('stockShort.to'))}
          </WarehouseRow>
        )}
      </div>
      {receiving || purpose === 'materialReceipt' ? null : (
        <div data-short-party-extra>
          {purpose === 'materialIssue' ? (
            <ShortChoices
              label={t('stockShort.useFor')}
              value={disposal ? 'disposal' : 'use'}
              options={[
                { value: 'use', label: t('stockShort.use') },
                {
                  value: 'disposal',
                  label: t('stockShort.disposal'),
                  disabled: !entryTypeFor(types.rows, purpose, {
                    disposal: true,
                    transit: false,
                  }),
                },
              ]}
              onChange={(next) => changeType({ disposal: next === 'disposal' })}
            />
          ) : (
            <ShortChoices
              label={t('stockShort.how')}
              value={transit ? 'transit' : 'now'}
              options={[
                { value: 'now', label: t('stockShort.receiveStraight') },
                {
                  value: 'transit',
                  label: t('stockShort.onRoad'),
                  disabled: !entryTypeFor(types.rows, purpose, {
                    transit: true,
                    disposal: false,
                  }),
                },
              ]}
              onChange={(next) => changeType({ transit: next === 'transit' })}
            />
          )}
        </div>
      )}
    </section>
  );

  const remarks = byName.get('remarks');
  const left = (
    <>
      {card}
      <ShortFacts>
        {outgoing && source.data ? (
          <ShortFact
            name='outgoingStockEntry'
            label={t('stockShort.receivedFrom')}
          >
            <Link
              to={`${ENTRY_PATH}/${encodeURIComponent(outgoing)}`}
              className='font-medium text-primary tabular-nums hover:underline'
            >
              {textOf(source.data.data.number)}
            </Link>
          </ShortFact>
        ) : null}
        <ShortFact
          name='postingDate'
          label={t('stockShort.date')}
          required
          htmlFor={fieldId(idPrefix, 'postingDate')}
          error={problems.postingDate}
        >
          <DatePicker
            id={fieldId(idPrefix, 'postingDate')}
            label={t('stockShort.date')}
            value={values.postingDate ?? ''}
            onChange={(next) => {
              commit({
                ...draftNow(),
                values: {
                  ...draftNow().values,
                  postingDate: next,
                  setPostingTime: 'true',
                },
              });
            }}
            clearable={false}
            className={cn('w-full min-w-0')}
          />
        </ShortFact>
        {remarks ? (
          <ShortFact
            name='remarks'
            label={t('stockShort.view.note')}
            htmlFor={fieldId(idPrefix, 'remarks')}
          >
            <input
              id={fieldId(idPrefix, 'remarks')}
              value={values.remarks ?? ''}
              placeholder={t('stockShort.note')}
              onChange={(event) => set('remarks', event.target.value)}
            />
          </ShortFact>
        ) : null}
      </ShortFacts>
      {purpose === 'materialReceipt' && priced ? (
        <ShortFacts>
          <div data-short-fact className='!grid-cols-1'>
            <span data-short-info-label>{t('stockShort.costs')}</span>
          </div>
          {costs.map((row) => (
            <div
              key={row.key}
              data-short-fact
              className='!grid-cols-[minmax(0,1fr)_7rem_2.75rem] !gap-1.5'
            >
              <input
                aria-label={t(
                  'stockVouchers.stockEntryCost.fields.description',
                )}
                value={row.values.description ?? ''}
                placeholder={t('stockShort.costHint')}
                className='min-w-0 bg-transparent'
                onChange={(event) =>
                  setLines(
                    'additionalCosts',
                    costs.map((one) =>
                      one.key === row.key
                        ? {
                            ...one,
                            values: {
                              ...one.values,
                              description: event.target.value,
                            },
                          }
                        : one,
                    ),
                  )
                }
              />
              <NumberCell
                id={fieldId(idPrefix, `cost-${row.key}`)}
                value={row.values.amount ?? ''}
                unit='money'
                label={t('stockVouchers.stockEntryCost.fields.amount')}
                onChange={(next) =>
                  setLines(
                    'additionalCosts',
                    costs.map((one) =>
                      one.key === row.key
                        ? { ...one, values: { ...one.values, amount: next } }
                        : one,
                    ),
                  )
                }
              />
              <button
                type='button'
                aria-label={t('stockShort.removeCost')}
                className='grid size-11 place-content-center text-muted-foreground'
                onClick={() =>
                  setLines(
                    'additionalCosts',
                    costs.filter((one) => one.key !== row.key),
                  )
                }
              >
                <Trash2 className='size-4' />
              </button>
            </div>
          ))}
          <button
            type='button'
            className='flex min-h-11 w-full items-center gap-2 border-t px-3.5 text-14 font-semibold text-primary'
            onClick={() =>
              setLines('additionalCosts', [
                ...costs,
                { key: `new-cost-${Date.now()}-${costs.length}`, values: {} },
              ])
            }
          >
            <Plus className='size-4' />
            {t('stockShort.addCost')}
          </button>
        </ShortFacts>
      ) : null}
    </>
  );

  const scan = receiving ? null : (
    <div className='empty:hidden [&_input]:h-11'>
      <ScanInput
        rows={items}
        onRows={(next) => setLines('items', next)}
        fields={{
          item: 'itemCode',
          qty: 'qty',
          uom: 'uom',
          stockUom: 'stockUom',
          conversionFactor: 'conversionFactor',
          warehouse: own,
          batch: 'batchNo',
          barcode: 'barcode',
          scanned: 'hasItemScanned',
        }}
        warehouse={
          (
            purpose === 'materialReceipt'
              ? values.toWarehouse
              : values.fromWarehouse
          )
            ? {
                id:
                  purpose === 'materialReceipt'
                    ? values.toWarehouse
                    : values.fromWarehouse,
                name: warehouses.name(
                  purpose === 'materialReceipt'
                    ? values.toWarehouse
                    : values.fromWarehouse,
                ),
              }
            : undefined
        }
        hideWarehouse
        onWarehouse={(id) =>
          setHead(
            purpose === 'materialReceipt' ? 'toWarehouse' : 'fromWarehouse',
            id,
          )
        }
      />
    </div>
  );

  useTrailingBlank(
    !receiving,
    items.length ? (items[items.length - 1].values.itemCode ?? '') : undefined,
    items.length,
    addRow,
  );

  const total = (value: number): string =>
    `${money(value)} ${t('stockScreens.currency')}`;
  return (
    <ShortForm
      className='short-stock-entry'
      strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
      left={left}
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field, first.reveal);
            }}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send}
            sendInline
            busy={bar.busy}
            primary={{
              label: bar.primaryLabel ?? t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      <ShortToolbar
        title={t(
          receiving
            ? 'stockShort.lines.receive'
            : `stockShort.lines.${purpose}`,
        )}
        count={t('shortForms.frame.items', {
          count: new Set(picked.map((row) => row.values.itemCode)).size,
        })}
      >
        {scan}
        {!receiving &&
        onChange &&
        (purpose === 'materialIssue' || purpose === 'materialTransfer') ? (
          <TakeRequests purpose={purpose} draft={draft} onChange={commit} />
        ) : null}
        {disposal && purpose === 'materialIssue' ? (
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
            onRows={(next) => setLines('items', next)}
          />
        ) : null}
      </ShortToolbar>
      {/* Not said twice: a refusal that already lists what is short stands alone (#314). */}
      <ShortNotices
        items={[
          ...(refused &&
          errors.some((one) => String(one.label).includes(shortMark))
            ? []
            : shortages),
          ...overRoad,
        ]}
      />
      <div data-slot='stock-entry-lines' className='contents'>
        <ShortTable>
          <DocLines<LineDraft & { readonly id: string }>
            mode='edit'
            short
            tableId={`stock.entryLines.${receiving ? 'receive' : purpose}`}
            rows={items.map((row) => ({ ...row, id: row.key }))}
            columns={columns}
            renderCell={renderCell}
            cardSub={(row) => {
              const found = byRow.get(row.key);
              if (receiving || purpose === 'materialReceipt' || !found)
                return null;
              const size = factor(row);
              const have = qtyText(round(found.onHand / size), language);
              const short = round(found.shortBy / size);
              return short > 0
                ? {
                    tone: 'danger',
                    text: t('stockShort.cardShort', {
                      have,
                      qty: qtyText(short, language),
                    }),
                  }
                : {
                    text: t('stockShort.cardLeft', {
                      have,
                      qty: qtyText(
                        round(found.onHand / size - numberOf(row.values.qty)),
                        language,
                      ),
                    }),
                  };
            }}
            enterFlow={
              !receiving
                ? {
                    item: 'item',
                    stops:
                      purpose === 'materialReceipt'
                        ? ['qty', 'basicRate']
                        : ['qty'],
                    picked: (row) => row.values.itemCode ?? '',
                  }
                : undefined
            }
            cellDeps={[
              t,
              language,
              refs,
              purpose,
              transit,
              byRow,
              lots,
              problems,
              warehouses.rows,
              uoms.rows,
              batchItems,
              serialItems,
              waiting.size,
              values.fromWarehouse,
              values.toWarehouse,
              catalog.rows,
            ]}
            addLabel={
              !receiving ? t('stockScreens.entry.lines.add') : undefined
            }
            onAdd={!receiving ? addRow : undefined}
            onRemove={(row) =>
              setLines(
                'items',
                items.filter((one) => one.key !== row.id),
              )
            }
            openControl={openRow}
            rowLabel={(_row, index) =>
              t('stockScreens.entry.lines.rowLabel', { number: index + 1 })
            }
            rowTitle={(row) => itemName(row)}
          />
        </ShortTable>
      </div>
      {priced ? (
        <ShortTotals
          cells={[
            purpose === 'materialReceipt' && figures.costs > 0
              ? {
                  key: 'lines',
                  label: t('stockShort.goods'),
                  value: money(figures.lines),
                }
              : null,
            purpose === 'materialReceipt' && figures.costs > 0
              ? {
                  key: 'costs',
                  label: t('stockShort.costs'),
                  value: money(figures.costs),
                }
              : null,
          ]}
          total={{
            key: 'total',
            label: t(
              receiving
                ? 'stockShort.total.receive'
                : `stockShort.total.${purpose}`,
            ),
            value: total(figures.total),
          }}
        />
      ) : null}
    </ShortForm>
  );
}

function NoticeButton({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <button
      type='button'
      className='min-h-8 rounded-lg border bg-card px-3 text-13 font-semibold pointer-coarse:min-h-11'
      onClick={onClick}
    >
      {children}
    </button>
  );
}
