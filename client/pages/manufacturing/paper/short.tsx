/**
 * Xuất nguyên liệu, xuất thêm, trả về kho and ghi tiêu hao, the short form (sx-moi-xuat, sx-moi-tra-tieu-hao): the order and the
 * warehouses at the left; a scan box, what has been picked and the lines at the right. Only the lines ticked are written.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ScanBarcode, Warehouse } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { ItemThumb } from '#components/item-photo';
import { cn } from '#lib/utils';
import { ScanCamera } from '#components/scan-camera';
import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocLines,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import {
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
} from '#components/short-form';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { newLineKey, numberOf } from '../../purchasing/model.js';
import { useRecordReader } from '../../purchasing/shared-hooks.js';
import { useIsMobile } from '#hooks/use-mobile';
import { BatchCell } from '../../stock/batch-cell.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { WarehouseRow } from '../../stock/entry/short.js';
import { useBatchTracked } from '../../stock/use-batch-tracked.js';
import type { PaperFieldsProps } from './fields.js';
import { followHeadWarehouse, TRANSFER_KEY } from './model.js';
import { itemsLabel } from '../work-order/model.js';

interface Material {
  readonly itemId: string;
  readonly pending: number;
  readonly required: number;
  readonly transferred: number;
  readonly consumed: number;
  readonly returned: number;
  readonly onHand: number;
}

export function PaperShortForm({
  type,
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  orderNumber,
  orderPicker,
  bar,
}: PaperFieldsProps & { readonly orderPicker?: ReactNode }): ReactElement {
  const { t, i18n } = useTranslation();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingShort.paper.${key}`, options);
  const record = useRecordReader();
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const warehouses = useCatalogRows('warehouse');
  const noStock = useFeatureOff('stock');
  const values = draft.values;
  const rows = draft.lines.items ?? [];
  const orderId = values.workOrderId ?? '';
  const isReturn =
    values.isReturn === 'true' ||
    values.isReturn === (true as unknown as string);
  const consumption = type !== TRANSFER_KEY;
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1000) / 1000), i18n.language);
  const overview = useListData<{ data: { materials: readonly Material[] } }>(
    `manufacturing/workOrders/${encodeURIComponent(orderId)}/overview`,
    { active: orderId !== '' },
  ).data?.data;
  const materials = new Map(
    (overview?.materials ?? []).map((row) => [row.itemId, row]),
  );
  // A return comes out of the workshop, and so does what is used up once material was issued to the order: the store is said, not
  // chosen (#298, #299). A draft that already names another store keeps its box, to be put right.
  const stays = isReturn || consumption;
  const defaults = useListData<{
    data: {
      values?: { fromWarehouseId?: string | null };
      /** Of a return: what the workshop still holds, by item and `item|lot`, in the stock unit. */
      workshopStock?: Readonly<Record<string, number>>;
    };
  }>(
    `manufacturing/workOrders/${encodeURIComponent(orderId)}/paperDefaults?kind=${isReturn ? 'return' : 'consumption'}`,
    { active: stays && orderId !== '' },
  );
  const workshop = defaults.data?.data.values?.fromWarehouseId ?? '';
  const elsewhere =
    workshop !== '' &&
    [
      values.fromWarehouseId,
      ...rows.map((row) => row.values.sourceWarehouseId),
    ].some((store) => store && store !== workshop);
  // Until the order is read the store is only said, so the box never changes into a text under the pointer.
  const storeFixed =
    stays &&
    orderId !== '' &&
    !defaults.error &&
    !elsewhere &&
    (isReturn ||
      !overview ||
      !defaults.data ||
      overview.materials.some((row) => row.transferred > 0));
  const batchItems = useBatchTracked(
    rows.map((row) => row.values.itemId ?? ''),
  );
  const [scan, setScan] = useState('');
  const [unknown, setUnknown] = useState<string>();
  const [nothing, setNothing] = useState(false);
  const [lotsAsked, setLotsAsked] = useState(false);

  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
  const lineFields =
    description.lines.find((line) => line.key === 'items')?.fields ?? [];
  const itemField = lineFields.find((field) => field.name === 'itemId');

  const setRows = (next: readonly LineDraft[]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, items: next } });
  const patch = (key: string, change: Record<string, string>): void => {
    setNothing(false);
    setRows(
      rows.map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, ...change } }
          : row,
      ),
    );
  };
  const named = rows.filter((row) => row.values.itemId);
  // A return and a consumption write every line they name (mock `sx-moi-tra-tieu-hao`): only an issue is ticked off.
  const tickless = consumption || isReturn;
  const phone = useIsMobile();
  const picked = tickless
    ? named
    : named.filter((row) => row.values.picked === '1');

  const pickItem = (key: string, id: string): void => {
    const taken: Record<string, string> = {
      itemId: id,
      batchNo: '',
      picked: id ? '1' : '',
    };
    patch(key, taken);
    if (!id) return;
    void record('item', id).then((found) => {
      if (!found) return;
      onChange?.({
        ...draft,
        lines: {
          ...draft.lines,
          items: rows.map((row) =>
            row.key === key
              ? {
                  ...row,
                  values: {
                    ...row.values,
                    ...taken,
                    itemName: textOf(found.name),
                    uomId: textOf(found.uom),
                    conversionFactor: '1',
                    sourceWarehouseId: values.fromWarehouseId ?? '',
                    ...(consumption
                      ? {}
                      : { targetWarehouseId: values.toWarehouseId ?? '' }),
                  },
                }
              : row,
          ),
        },
      });
    });
  };
  const addRow = (): void =>
    setRows([...rows, { key: newLineKey(rows.length), values: {} }]);

  // A scanned or typed code: the line of that item is ticked and jumped to; an item outside the order is asked about.
  const found = (typed: string): void => {
    const q = typed.trim().toLocaleLowerCase('vi');
    if (!q) return;
    const matches = (id: string, name: string): boolean => {
      const item = items.byId.get(id) as Record<string, unknown> | undefined;
      return (
        textOf(item?.code).toLocaleLowerCase('vi') === q ||
        textOf(item?.barcode).toLocaleLowerCase('vi') === q ||
        (items.name(id) || name).toLocaleLowerCase('vi').includes(q)
      );
    };
    const index = rows.findIndex(
      (row) =>
        row.values.itemId &&
        matches(row.values.itemId, row.values.itemName ?? ''),
    );
    setScan('');
    if (index >= 0) {
      patch(rows[index].key, { picked: '1' });
      setUnknown(undefined);
      setTimeout(
        () =>
          document
            .getElementById(fieldId(idPrefix, `items-${index}-qty`))
            ?.focus(),
        30,
      );
      return;
    }
    // A material of the order that has no line yet is taken at once; another item is asked about.
    const ordered = items.rows.find(
      (item) => materials.has(item.id) && matches(item.id, ''),
    );
    if (ordered) {
      addOutside(ordered.id);
      return;
    }
    const outside = items.rows.find((item) => matches(item.id, ''));
    setUnknown(outside ? outside.id : '');
  };
  const addOutside = (id: string): void => {
    const key = newLineKey(rows.length);
    const row: LineDraft = {
      key,
      values: { itemId: id, itemName: items.name(id), picked: '1' },
    };
    setUnknown(undefined);
    void record('item', id).then((item) => {
      setRows([
        ...rows,
        {
          ...row,
          values: {
            ...row.values,
            uomId: textOf(item?.uom),
            conversionFactor: '1',
            sourceWarehouseId: values.fromWarehouseId ?? '',
            ...(consumption
              ? {}
              : { targetWarehouseId: values.toWarehouseId ?? '' }),
          },
        },
      ]);
    });
  };

  // Confirming asks for the batch of every line that needs one, on the line itself.
  const unlotted = picked.filter(
    (row) => batchItems.has(row.values.itemId ?? '') && !row.values.batchNo,
  );
  // The server refuses a missing batch without saying the line: the lines without one are the lines it means.
  const lotRefusals = Object.keys(problems).filter((path) =>
    /^(?:batchNo|entries\.\d+\.batchNo)$/u.test(path),
  );
  const serverNoLot = lotRefusals.length > 0 && unlotted.length > 0;
  const noLot = new Set(
    lotsAsked || serverNoLot ? unlotted.map((row) => row.key) : [],
  );
  const errors: DocError[] = [
    // "Nothing ticked" leads to the first box to tick.
    ...(nothing
      ? [{ field: named[0]?.key ?? 'items', label: text('nothing') }]
      : []),
    ...[...noLot].map((key) => ({
      field: `lot-${key}`,
      label: `${items.name(
        rows.find((row) => row.key === key)?.values.itemId ?? '',
      )}: ${text('pickLot')}`,
    })),
    ...Object.entries(problems)
      .filter(([path]) => !serverNoLot || !lotRefusals.includes(path))
      .map(([path, message]) => {
        const line = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
        // The lines sent are the ticked ones, so a line's number is counted among them.
        const row = line ? picked[Number(line[1])] : undefined;
        const field = byName.get(path);
        return {
          field:
            row?.key ?? (path === 'items' ? (named[0]?.key ?? path) : path),
          label: line
            ? `${items.name(row?.values.itemId ?? '')}: ${message}`
            : field
              ? `${t(field.title)}: ${message}`
              : message,
        };
      }),
  ];
  const guard = (run: () => void) => (): void => {
    if (!picked.length) setNothing(true);
    else run();
  };
  const confirm = (run: () => void): (() => void) =>
    guard(() => {
      if (!unlotted.length) {
        run();
        return;
      }
      setLotsAsked(true);
      focusDocField(`lot-${unlotted[0].key}`);
    });

  // The head names what the lines say when nobody filled it: a saved draft keeps its stores on its lines.
  const headStore = (name: string, rowField: string) => {
    const stores = [
      ...new Set(rows.map((row) => row.values[rowField] ?? '').filter(Boolean)),
    ];
    return values[name]
      ? { value: values[name], many: false }
      : {
          value: stores.length === 1 ? stores[0] : '',
          many: stores.length > 1,
        };
  };
  const warehouse = (name: string, label: string, tone: string): ReactNode => {
    const field = byName.get(name);
    const rowField =
      name === 'fromWarehouseId' ? 'sourceWarehouseId' : 'targetWarehouseId';
    const shown = headStore(name, rowField);
    return field && !noStock ? (
      <WarehouseRow
        tone={tone}
        icon={<Warehouse />}
        label={label}
        field={name}
        error={problems[name]}
      >
        {name === 'fromWarehouseId' && storeFixed && shown.value ? (
          <span data-short-party-plain>{warehouses.name(shown.value)}</span>
        ) : (
          <DocControl
            docType={type}
            field={field}
            id={fieldId(idPrefix, name)}
            label={label}
            value={shown.value}
            onChange={(next) =>
              onChange?.(
                followHeadWarehouse(draft, 'items', name, rowField, next),
              )
            }
            head={values}
            refs={refs}
            invalid={Boolean(problems[name])}
            clearable={false}
            bare
            clamp={2}
            // Lines of several stores are no box left to fill (#300): one bold line says it, and it can still be changed.
            placeholder={
              shown.many
                ? text(isReturn ? 'whereTaken' : 'manyStores')
                : undefined
            }
            className={cn(
              'w-full min-w-0',
              shown.many &&
                '[&_[data-slot=catalog-picker]_span]:font-semibold [&_[data-slot=catalog-picker]_span]:text-foreground',
            )}
          />
        )}
      </WarehouseRow>
    ) : null;
  };

  // The stock the line takes from: the order's figure for that item.
  // One material may stand on several lines, a batch each: what the order says of it is written once, on its first line.
  const firstOfItem = (row: LineDraft): boolean =>
    rows.find((other) => other.values.itemId === row.values.itemId)?.key ===
    row.key;
  // What all the lines of a material take, the ticked ones once any of them is.
  const takenOfItem = (itemId: string): number => {
    const same = rows.filter((row) => row.values.itemId === itemId);
    const sent = same.filter((row) => picked.includes(row));
    return (sent.length ? sent : same).reduce(
      (sum, row) =>
        sum +
        numberOf(row.values.qty) * (numberOf(row.values.conversionFactor) || 1),
      0,
    );
  };
  // Of a return: what the line's material (of its lot) still has in the workshop, and whether the lines take more.
  const lying = (
    row: LineDraft,
  ): { qty: number; over: boolean } | undefined => {
    const held = defaults.data?.data.workshopStock;
    const item = row.values.itemId ?? '';
    if (!isReturn || !held || held[item] === undefined) return undefined;
    const lot = row.values.batchNo ?? '';
    const qty = lot ? (held[`${item}|${lot}`] ?? 0) : held[item];
    const taken = named
      .filter(
        (one) =>
          one.values.itemId === item && (!lot || one.values.batchNo === lot),
      )
      .reduce(
        (sum, one) =>
          sum +
          numberOf(one.values.qty) *
            (numberOf(one.values.conversionFactor) || 1),
        0,
      );
    return { qty, over: taken > qty + 1e-9 };
  };
  const stockNote = (
    row: LineDraft,
  ): { readonly words: string; readonly over: boolean } | undefined => {
    if (!row.values.batchNo && !firstOfItem(row)) return undefined;
    const found = lying(row);
    const held = materials.get(row.values.itemId ?? '');
    if (!found || !held) return undefined;
    const left = held.transferred - held.consumed - held.returned;
    if (found.qty >= left - 1e-9 && !found.over) return undefined;
    return {
      words:
        found.qty > 1e-9
          ? text('workshopLeft', { qty: figure(found.qty) })
          : text('workshopNone'),
      over: found.over,
    };
  };
  const after = (row: LineDraft): ReactNode => {
    const held = materials.get(row.values.itemId ?? '');
    if (!held || !row.values.itemId || !firstOfItem(row)) return null;
    const qty = takenOfItem(row.values.itemId);
    // What can be given back or used is what was issued and not yet used or returned.
    const have =
      isReturn || consumption
        ? Math.min(
            Math.max(held.transferred - held.consumed - held.returned, 0),
            (isReturn
              ? defaults.data?.data.workshopStock?.[row.values.itemId]
              : undefined) ?? Infinity,
          )
        : held.onHand;
    const over = qty > have + 1e-9;
    const top = Math.max(qty, have);
    return (
      <span data-mfg-after data-short={over || undefined}>
        <span className='flex justify-between gap-2'>
          <span
            className='truncate text-muted-foreground'
            title={text(isReturn || consumption ? 'held' : 'stock', {
              qty: figure(have),
            })}
          >
            {text(isReturn || consumption ? 'held' : 'stock', {
              qty: figure(have),
            })}
          </span>
          <b className='shrink-0 whitespace-nowrap'>
            {over
              ? text('lack', { qty: figure(qty - have) })
              : text('left', { qty: figure(have - qty) })}
          </b>
        </span>
        <i aria-hidden>
          <i
            style={{
              width: `${top > 0 ? (Math.min(qty, have) / top) * 100 : 0}%`,
            }}
          />
        </i>
      </span>
    );
  };

  // A material split over two batches is one material: every count is of materials, not of lines.
  const materialCount = (list: readonly LineDraft[]): number =>
    new Set(list.map((row) => row.values.itemId)).size;
  const namedCount = materialCount(named);
  const unpicked = named.filter((row) => !picked.includes(row));
  const pickedCount = namedCount - materialCount(unpicked);

  const lotColumn =
    !phone &&
    rows.some((row) => row.values.itemId && batchItems.has(row.values.itemId));

  const columns: DocLineColumn[] = [
    ...(tickless
      ? []
      : [
          {
            key: 'tick',
            header: '',
            role: 'text' as const,
            width: '3rem',
            // A phone ticks beside the name on the card (mock `sx-moi-dt-cac-form`), not in the line's sheet.
            cardHidden: true,
          },
        ]),
    {
      key: 'item',
      header: text('material'),
      role: 'name',
      width: 'minmax(12rem,1fr)',
      keepFloor: true,
    },
    // How far the order has gone with the item: what was used of what went out, or what was written against the BOM.
    ...(tickless
      ? [
          {
            key: 'used',
            header: text(isReturn ? 'usedOfIssued' : 'byStandard'),
            role: 'text' as const,
            width: '18rem',
          },
        ]
      : []),
    ...(consumption && !isReturn
      ? []
      : [
          {
            key: 'need',
            header: text(isReturn ? 'surplus' : 'need'),
            role: 'quantity' as const,
            width: SHORT_WIDTH.qty,
          },
        ]),
    {
      key: 'qty',
      header: text(isReturn ? 'giveQty' : consumption ? 'useQty' : 'qty'),
      role: 'quantity',
      // "Dùng lần này" is longer than the other two headings.
      width: consumption && !isReturn ? '8rem' : SHORT_WIDTH.qty,
      required: true,
    },
    { key: 'uom', header: text('uom'), role: 'text', width: SHORT_WIDTH.uom },
    // A batch is its own column wherever there is a table; only the phone's card keeps it under the name.
    ...(lotColumn
      ? [
          {
            key: 'lot',
            header: text('lotColumn'),
            role: 'text' as const,
            width: '12rem',
          },
        ]
      : []),
    ...(noStock || tickless
      ? []
      : [
          {
            key: 'after',
            header: text('after'),
            role: 'text' as const,
            width: '18rem',
          },
        ]),
  ];

  const lotPicker = (row: LineDraft, id: string): ReactNode => {
    if (!row.values.itemId || !batchItems.has(row.values.itemId)) return null;
    const refused =
      noLot.has(row.key) ||
      Boolean(problems[`lines.items.${picked.indexOf(row)}.batchNo`]);
    return (
      <span
        data-doc-field={`lot-${row.key}`}
        className={`flex w-full min-w-0 flex-col text-12 [&_[aria-invalid=true]_span]:text-destructive ${phone ? 'pl-12' : ''}`}
      >
        <span className='flex min-w-0 items-center gap-2'>
          {phone ? (
            <span className='w-4 shrink-0 text-muted-foreground'>
              {text('lot')}
            </span>
          ) : null}
          <BatchCell
            id={`${id}-lot`}
            itemCode={row.values.itemId}
            warehouse={
              row.values.sourceWarehouseId ?? values.fromWarehouseId ?? ''
            }
            value={row.values.batchNo ?? ''}
            onChange={(next) => patch(row.key, { batchNo: next })}
            canCreate={false}
            invalid={refused}
            label={text('lot')}
            // A lot holds its quantity in the item's own unit, whatever unit the line is written in.
            unit={uoms.name(
              textOf(items.byId.get(row.values.itemId)?.uom) ||
                (row.values.uomId ?? ''),
            )}
          />
        </span>
      </span>
    );
  };

  const tickBox = (row: LineDraft): ReactNode =>
    row.values.itemId ? (
      <label className='flex min-h-11 w-full items-center justify-center'>
        <Checkbox
          aria-label={text('tick', {
            item: items.name(row.values.itemId),
          })}
          checked={row.values.picked === '1'}
          onCheckedChange={(next) =>
            patch(row.key, { picked: next ? '1' : '' })
          }
        />
      </label>
    ) : null;

  const cell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    const held = materials.get(row.values.itemId ?? '');
    switch (column.key) {
      case 'tick':
        return tickBox(row);
      case 'item': {
        const note = stockNote(row);
        return (
          <span className='flex min-w-0 items-start gap-1'>
            {phone && !tickless ? (
              // Ticking a line is not opening it.
              <span
                className='w-9 shrink-0'
                onClick={(event) => event.stopPropagation()}
              >
                {tickBox(row)}
              </span>
            ) : null}
            <span className='flex min-w-0 flex-1 flex-col'>
              <ShortItem
                itemCode={row.values.itemId ?? ''}
                title={items.name(row.values.itemId ?? '')}
                sub={note?.words}
                subTone={note?.over ? 'danger' : undefined}
              >
                {itemField ? (
                  <DocControl
                    docType={type}
                    field={itemField}
                    line='items'
                    id={id}
                    label={text('material')}
                    value={row.values.itemId ?? ''}
                    onChange={(next) => pickItem(row.key, next)}
                    head={row.values}
                    refs={refs}
                    invalid={false}
                    clearable={false}
                    bare
                    placeholder={text('pick')}
                    className='w-full min-w-0'
                  />
                ) : null}
              </ShortItem>
              {phone ? lotPicker(row, id) : null}
            </span>
          </span>
        );
      }
      case 'lot':
        return lotPicker(row, id);
      case 'used': {
        if (!held || !firstOfItem(row)) return null;
        const whole = isReturn ? held.transferred : held.required;
        const done = held.consumed;
        return (
          <span data-mfg-after>
            <span className='flex justify-between gap-2'>
              <span
                className='truncate text-muted-foreground'
                title={text(isReturn ? 'issuedQty' : 'standardQty', {
                  qty: figure(whole),
                })}
              >
                {text(isReturn ? 'issuedQty' : 'standardQty', {
                  qty: figure(whole),
                })}
              </span>
              <span className='shrink-0 whitespace-nowrap'>
                {text(isReturn ? 'usedQty' : 'writtenQty', {
                  qty: figure(done),
                })}
              </span>
            </span>
            <i aria-hidden>
              <i
                style={{
                  width: `${whole > 0 ? (Math.min(done, whole) / whole) * 100 : 0}%`,
                }}
              />
            </i>
          </span>
        );
      }
      case 'need':
        return held && firstOfItem(row) ? (
          <span className='tabular-nums'>
            {figure(
              isReturn || consumption
                ? Math.max(held.transferred - held.consumed - held.returned, 0)
                : held.pending,
            )}
          </span>
        ) : null;
      case 'qty':
        return (
          <NumberCell
            id={id}
            value={row.values.qty ?? ''}
            // Typing a quantity is picking the line.
            onChange={(next) => patch(row.key, { qty: next, picked: '1' })}
            unit='number'
            label={text('qty')}
            invalid={Boolean(lying(row)?.over)}
            className='w-full min-w-0 pointer-coarse:h-11'
          />
        );
      case 'uom':
        return row.values.itemId ? (
          <ItemUnitSelect
            id={id}
            itemId={row.values.itemId}
            value={row.values.uomId ?? ''}
            label={text('uom')}
            onChange={(next, factor) =>
              patch(row.key, {
                uomId: next,
                conversionFactor: String(factor ?? 1),
              })
            }
            className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
          />
        ) : null;
      case 'after':
        return after(row);
      default:
        return null;
    }
  };

  const postingDate = byName.has('postingDate');
  return (
    <ShortForm
      className='mfg-short mfg-paper'
      strip={<DocErrorStrip errors={errors} />}
      left={
        <>
          <OrderCard orderId={orderId}>
            <span data-short-label>
              {text('order')}
              <span data-short-star>{'\u00a0*'}</span>
            </span>
            {orderPicker ?? <b>{orderNumber}</b>}
          </OrderCard>
          {noStock || (consumption && !isReturn) ? null : (
            <section data-short-party>
              <div className='grid gap-3'>
                {warehouse(
                  'fromWarehouseId',
                  text(isReturn ? 'returnFrom' : 'from'),
                  'bg-tone-orange-surface text-tone-orange-foreground',
                )}
                {type === TRANSFER_KEY
                  ? warehouse(
                      'toWarehouseId',
                      text(isReturn ? 'returnTo' : 'to'),
                      'bg-tone-green-surface text-tone-green-foreground',
                    )
                  : null}
              </div>
            </section>
          )}
          <ShortFacts>
            {consumption &&
            !isReturn &&
            !noStock &&
            byName.get('fromWarehouseId') ? (
              <ShortFact
                name='fromWarehouseId'
                label={text('useFrom')}
                error={problems.fromWarehouseId}
              >
                {storeFixed &&
                headStore('fromWarehouseId', 'sourceWarehouseId').value ? (
                  <span data-short-party-plain>
                    {warehouses.name(
                      headStore('fromWarehouseId', 'sourceWarehouseId').value,
                    )}
                  </span>
                ) : (
                  <DocControl
                    docType={type}
                    field={byName.get('fromWarehouseId')!}
                    id={fieldId(idPrefix, 'fromWarehouseId')}
                    label={text('useFrom')}
                    value={
                      headStore('fromWarehouseId', 'sourceWarehouseId').value
                    }
                    onChange={(next) =>
                      onChange?.(
                        followHeadWarehouse(
                          draft,
                          'items',
                          'fromWarehouseId',
                          'sourceWarehouseId',
                          next,
                        ),
                      )
                    }
                    head={values}
                    refs={refs}
                    invalid={Boolean(problems.fromWarehouseId)}
                    clearable={false}
                    bare
                    clamp={2}
                    className='w-full min-w-0'
                  />
                )}
              </ShortFact>
            ) : null}
            {postingDate ? (
              <ShortFact name='postingDate' label={text('date')}>
                <DatePicker
                  id={fieldId(idPrefix, 'postingDate')}
                  label={text('date')}
                  value={values.postingDate ?? ''}
                  onChange={(next) =>
                    onChange?.({
                      ...draft,
                      values: { ...values, postingDate: next },
                    })
                  }
                  clearable={false}
                  className='w-full min-w-0 border-0 bg-transparent px-0 shadow-none'
                />
              </ShortFact>
            ) : null}
            {byName.has('remarks') ? (
              <ShortFact name='remarks' label={text('note')}>
                <Input
                  value={values.remarks ?? ''}
                  placeholder={text('noteHint')}
                  aria-label={text('note')}
                  onChange={(event) =>
                    onChange?.({
                      ...draft,
                      values: { ...values, remarks: event.target.value },
                    })
                  }
                />
              </ShortFact>
            ) : null}
          </ShortFacts>
        </>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send}
            guardSend={(run) => confirm(run)()}
            sendInline
            busy={bar.busy}
            primary={{
              label: text('saveDraft'),
              shortcut: 'Ctrl S',
              // A draft may be saved with nothing ticked: it keeps every line (#308).
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      {isReturn ? null : (
        <form
          data-mfg-scan
          onSubmit={(event) => {
            event.preventDefault();
            found(scan);
          }}
        >
          <ScanBarcode aria-hidden />
          <input
            value={scan}
            onChange={(event) => setScan(event.target.value)}
            aria-label={text('scan')}
            placeholder={text('scan')}
            enterKeyHint='search'
          />
          {/* On a touch screen the shared camera frame reads the code. */}
          <ScanCamera onCode={found} label={t('shortForms.frame.scanButton')} />
        </form>
      )}
      {unknown !== undefined ? (
        <p className='flex flex-wrap items-center gap-3 text-sm' role='alert'>
          {unknown ? (
            <>
              <span>{text('outside', { item: items.name(unknown) })}</span>
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='px-3 pointer-coarse:h-11'
                onClick={() => addOutside(unknown)}
              >
                {text('outsideAdd')}
              </Button>
            </>
          ) : (
            <span className='text-destructive'>{text('notFound')}</span>
          )}
        </p>
      ) : null}
      {tickless ? (
        <ShortToolbar
          title={text(isReturn ? 'surplusTitle' : 'useTitle')}
          count={
            isReturn ? text('surplusCount', { count: namedCount }) : undefined
          }
        />
      ) : (
        <ShortToolbar
          title={text('picked', { done: pickedCount, count: namedCount })}
          tabs={
            <span data-mfg-progress aria-hidden>
              <i
                style={{
                  width: `${namedCount ? (pickedCount / namedCount) * 100 : 0}%`,
                }}
              />
            </span>
          }
        >
          <Button
            type='button'
            variant='outline'
            className='px-3 pointer-coarse:h-11'
            disabled={!named.length}
            onClick={() => {
              setNothing(false);
              setRows(
                rows.map((row) =>
                  row.values.itemId
                    ? { ...row, values: { ...row.values, picked: '1' } }
                    : row,
                ),
              );
            }}
          >
            {text('all')}
          </Button>
        </ShortToolbar>
      )}
      <ShortTable>
        <DocLines<LineDraft & { readonly id: string }>
          mode='edit'
          short
          shortCardColumns={['qty', 'uom', tickless ? 'used' : 'after']}
          tableId={`documents.${type}.items`}
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={cell}
          cellDeps={[
            phone,
            t,
            i18n.language,
            refs,
            items.rows,
            uoms.rows,
            overview,
            batchItems,
            values.fromWarehouseId,
            rows,
          ]}
          addLabel={text('add')}
          onAdd={isReturn ? undefined : addRow}
          onRemove={(row) =>
            setRows(rows.filter((held) => held.key !== row.id))
          }
          rowLabel={(_row, index) => text('row', { number: index + 1 })}
          rowTitle={(row) => items.name(row.values.itemId ?? '')}
        />
      </ShortTable>
    </ShortForm>
  );
}

/** The order the paper is for, in one card: the picture of what it makes, the choice, what and how many. */
function OrderCard({
  orderId,
  children,
}: {
  readonly orderId: string;
  readonly children: ReactNode;
}): ReactElement {
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const { t, i18n } = useTranslation();
  const order = useListData<{ data: Record<string, unknown> }>(
    `documents/workOrder/records/${encodeURIComponent(orderId)}`,
    { active: orderId !== '' },
  ).data?.data;
  const itemId = textOf(order?.itemId);
  const picture = items.byId.get(itemId)?.imageFileId;
  return (
    <div data-mfg-order data-doc-field='workOrderId'>
      {order ? (
        <ItemThumb
          itemId={itemId}
          fileId={typeof picture === 'string' ? picture : null}
          size={64}
        />
      ) : null}
      <div className='grid min-w-0 flex-1 gap-1'>
        {children}
        {order ? (
          <span className='text-13 text-muted-foreground'>
            {`${items.name(itemId) || itemsLabel(order.itemName, t)}, ${formatAmount(textOf(order.qty), i18n.language)} ${uoms.name(textOf(order.uomId))}`}
          </span>
        ) : null}
      </div>
    </div>
  );
}
