import { useTranslation } from '@nocobase/i18n/client';
import { Info } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';

import { cn } from 'cn';
import { ChoiceCombobox } from '#components/choice-combobox';
import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocumentFrame,
  DocView,
  focusDocField,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { PropertyGroup } from '#components/record-frame/groups';
import { RecordRefLink } from '#components/record-ref-link';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { upToWhole } from '../whole.js';
import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { useNoMoney } from '../price-group.js';
import {
  dayText,
  daysLate,
  hasStarted,
  isLate,
  WORK_ORDER_KEY,
} from './model.js';
import { ProgressBar } from './parts.js';
import { isMultiRecord } from './multi-model.js';
import { WorkOrderMultiDraft } from './multi-draft.js';
import { WorkOrderShortForm } from './short.js';

export type WorkOrderPart = 'materials' | 'operations' | 'all';

type Row = Record<string, unknown>;

/** What a new order would hold (`GET /api/manufacturing/workOrders/preview`): the materials with their stock, and the operations. */
interface Preview {
  readonly bomId: string;
  readonly uomId: string;
  readonly materials: readonly {
    readonly itemId: string;
    readonly itemName: string;
    readonly requiredQty: number;
    readonly uomId: string;
    readonly operationId: string | null;
    readonly onHand: number;
    readonly short: number;
  }[];
  readonly operations: readonly {
    readonly sequence: number;
    readonly operationId: string;
    readonly workstationId: string;
    readonly timeInMins: number;
  }[];
}

export interface WorkOrderFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the order is read only (it is approved, or the viewer may not edit). */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly part: WorkOrderPart;
  /** The stored record, for the progress and the figures of an order that is not a draft. */
  readonly record?: Row;
  /** The saved order, when the form is of one. */
  readonly orderId?: string;
  /** Saves the draft, then asks to buy what it is short of (all, or the items named). */
  readonly onBuy?: (items?: readonly string[]) => void;
  readonly bar?: {
    readonly onSave: () => void;
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    readonly pageSaves?: boolean;
    readonly send?: {
      readonly label: ReactNode;
      readonly disabled?: boolean;
      readonly onSelect: () => void;
    };
  };
}

/** "2 giờ 15 phút" from minutes. */
function duration(
  minutes: number,
  text: (key: string, options?: Record<string, unknown>) => string,
): string {
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return [
    hours > 0 ? text('hours', { count: hours }) : '',
    rest > 0 || hours === 0 ? text('minutes', { count: rest }) : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** One read row of the right column: label left, value right, on one line (mock lenh-*); the value wraps by itself only when the column is really too narrow. */
function OneLine({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-slot='one-line-row'
      className='flex min-w-0 items-baseline justify-between gap-3 text-[13px]'
    >
      <span className='shrink-0 text-muted-foreground'>{label}</span>
      <span className='min-w-0 text-right break-words text-foreground'>
        {children}
      </span>
    </div>
  );
}

/**
 * Lệnh sản xuất being written or read (mockups/san-xuat/lenh-nhap.html, lenh-dang-lam.html): the head and the materials in one tab, the
 * operations in the other, the plan, the warehouses and the cost in the frame's right column. The rows are the BOM's, scaled to the
 * quantity: the server builds them, so a draft shows what the BOM would give (the preview) and a saved order shows its own rows.
 * Money (a rate, a cost) shows only with Kế toán on and the information group "Giá và chi phí" (`useNoMoney`).
 */
/** With the full entry off a new or draft order is the short form (`short.tsx`); every other case is the screen below. */
export function WorkOrderFields(props: WorkOrderFieldsProps): ReactElement {
  const short = useFeatureOff('fullEntry');
  // A draft of several items has its own screen, in either edition: the form below holds one item.
  if (
    props.onChange &&
    props.part !== 'operations' &&
    props.record &&
    isMultiRecord(props.record)
  )
    return <WorkOrderMultiDraft {...props} />;
  return short && props.onChange && props.part !== 'operations' ? (
    <WorkOrderShortForm {...props} />
  ) : (
    <WorkOrderFullFields {...props} />
  );
}

function WorkOrderFullFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  part,
  record,
  bar,
}: WorkOrderFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const noMoney = useNoMoney(description, 'totalOperatingCost');
  const noStock = useFeatureOff('stock');
  const uoms = useCatalogRows('uom');
  const live = Boolean(onChange);
  const saved = record !== undefined;
  const values = draft.values;
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.workOrder.${key}`, options);
  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const fieldTitle = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const named = (
    catalog: string,
    id: string | undefined,
    fallback = '',
  ): string => textOf(refs?.[catalog]?.[id ?? '']?.name ?? fallback);
  const figure = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value) * 1e6) / 1e6), language);
  const money = (value: number | string): string =>
    formatAmount(String(Math.round(numberOf(value))), language);
  const set = (patch: Record<string, string>): void =>
    onChange?.({ ...draft, values: { ...values, ...patch } });

  const qty = numberOf(values.qty);
  const status = textOf(record?.status);
  const started = record ? hasStarted(record) : false;

  // The preview of a new or draft order: the materials with their stock -----------------------------------------------
  const wanted = live && !!values.itemId && qty > 0 && status !== 'approved';
  const query = new URLSearchParams({
    ...(values.itemId ? { itemId: values.itemId } : {}),
    ...(values.bomId ? { bomId: values.bomId } : {}),
    qty: String(qty > 0 ? qty : 1),
    ...(values.sourceWarehouseId
      ? { sourceWarehouseId: values.sourceWarehouseId }
      : {}),
  });
  const preview = useListData<{ data: Preview }>(
    `manufacturing/workOrders/preview?${query}`,
    { active: wanted, keepPreviousData: true },
  ).data?.data;

  const unit = uoms.name(values.uomId || preview?.uomId || '');

  // Rows: the saved order's own, or the preview ------------------------------------------------------------------------
  const savedItems = (
    record?.lines as Record<string, readonly Row[]> | undefined
  )?.items;
  const savedOperations = (
    record?.lines as Record<string, readonly Row[]> | undefined
  )?.operations;
  const itemRows: readonly (Row & { id: string })[] = useMemo(
    () =>
      savedItems && savedItems.length > 0 && !wanted
        ? savedItems.map((row, index) => ({
            ...row,
            id: textOf(row.id) || String(index),
          }))
        : (preview?.materials ?? []).map((row, index) => ({
            ...row,
            id: `preview-${index}`,
          })),
    [savedItems, preview, wanted],
  );
  const operationRows: readonly (Row & { id: string })[] = useMemo(
    () =>
      savedOperations && savedOperations.length > 0 && !wanted
        ? savedOperations.map((row, index) => ({
            ...row,
            id: textOf(row.id) || String(index),
          }))
        : (preview?.operations ?? []).map((row, index) => ({
            ...row,
            id: `preview-${index}`,
          })),
    [savedOperations, preview, wanted],
  );
  const operationName = (id: unknown): string => named('operation', textOf(id));

  // Errors -------------------------------------------------------------------------------------------------------------
  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${byName.has(path) ? fieldTitle(path) : path}: ${message}`,
    }),
  );

  // A control of the head: the live control, or the value read -------------------------------------------------------
  const control = (
    name: string,
    options: { readonly bare?: boolean; readonly clearable?: boolean } = {},
  ): ReactNode => {
    const field = byName.get(name);
    if (!field) return null;
    return (
      <DocControl
        docType={WORK_ORDER_KEY}
        field={field}
        id={fieldId(idPrefix, name)}
        label={fieldTitle(name)}
        value={values[name] ?? ''}
        onChange={(next) => set({ [name]: next })}
        head={values}
        refs={refs}
        invalid={Boolean(problems[name])}
        clearable={options.clearable ?? true}
        bare={options.bare}
        clamp={1}
        className='w-full min-w-0'
      />
    );
  };
  const propertyRow = (name: string, readValue: ReactNode): ReactNode => {
    if (!byName.has(name)) return null;
    return live ? (
      <DocField
        name={name}
        label={fieldTitle(name)}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        {control(name)}
      </DocField>
    ) : (
      <OneLine label={fieldTitle(name)}>{readValue}</OneLine>
    );
  };
  const yesNo = (value: unknown): string =>
    value === true || value === 'true' ? text('yes') : text('no');

  // The BOMs the item can be made by: approved and in use (`validate_production_bom`). A plain string field, so its own picker.
  const bomFilter = JSON.stringify([
    { field: 'itemId', op: 'eq', value: values.itemId ?? '' },
    { field: 'status', op: 'eq', value: 'approved' },
    { field: 'isActive', op: 'eq', value: true },
  ]);
  const usable = useListData<{
    data: {
      items: readonly { id: string; number?: string; isDefault?: boolean }[];
    };
  }>(`documents/bom/records?filter=${encodeURIComponent(bomFilter)}&limit=30`, {
    active: live && !!values.itemId,
  }).data?.data.items;

  // Head ---------------------------------------------------------------------------------------------------------------
  // The BOM is a plain string field (a catalog field must point to a catalog), so its number is read from its own record.
  const bomId = values.bomId || preview?.bomId || '';
  const bomRead = useListData<{ data: { number?: string } }>(
    `documents/bom/records/${encodeURIComponent(bomId)}`,
    { active: bomId !== '' },
  ).data?.data;
  const bomLabel = bomId ? textOf(bomRead?.number) : '';
  const facts: DocMetaItem[] = [
    {
      key: 'item',
      label: text('head.item'),
      value: values.itemId ? (
        <RecordRefLink
          to={`/stock/items/${encodeURIComponent(values.itemId)}`}
          number={named('item', values.itemId, values.itemName)}
          fallback={text('head.item')}
        />
      ) : null,
    },
    ...(bomId
      ? [
          {
            key: 'bom',
            label: text('head.bom'),
            value: (
              <RecordRefLink
                to={`/manufacturing/boms/${encodeURIComponent(bomId)}`}
                number={bomLabel || text('head.bom')}
                fallback={text('head.bom')}
              />
            ),
          },
        ]
      : []),
  ];
  const progress = numberOf(record?.progressProduced);
  const produced = numberOf(record?.producedQty);
  const left = Math.max(0, qty - produced - numberOf(record?.processLossQty));
  const top =
    part === 'operations' ? undefined : live ? (
      <div data-slot='work-order-fields' className={BAND_FRAME}>
        <div
          className={cn(
            BAND_ROW,
            '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2 @max-[30rem]/band:[&>[data-doc-field=itemId]]:col-span-2',
          )}
        >
          <DocField
            name='itemId'
            label={text('head.item')}
            required
            error={problems.itemId}
            htmlFor={fieldId(idPrefix, 'itemId')}
          >
            <DocControl
              docType={WORK_ORDER_KEY}
              field={byName.get('itemId')!}
              id={fieldId(idPrefix, 'itemId')}
              label={text('head.item')}
              value={values.itemId ?? ''}
              // Another item has other BOMs: the BOM is chosen again (the item's default one when none is).
              onChange={(next) => set({ itemId: next, bomId: '' })}
              head={values}
              refs={refs}
              invalid={Boolean(problems.itemId)}
              clearable={false}
              clamp={1}
              className='w-full min-w-0'
            />
          </DocField>
          <DocField
            name='bomId'
            label={text('head.bom')}
            required
            error={problems.bomId}
            htmlFor={fieldId(idPrefix, 'bomId')}
          >
            <ChoiceCombobox
              id={fieldId(idPrefix, 'bomId')}
              label={text('head.bom')}
              value={bomId}
              options={(usable ?? []).map((row) => ({
                value: row.id,
                label: textOf(row.number),
              }))}
              placeholder={text('head.pickBom')}
              onChange={(next) => {
                if (next) set({ bomId: next });
              }}
              disabled={!values.itemId}
              className='pointer-coarse:h-11'
            />
          </DocField>
          <DocField
            name='qty'
            label={text('head.qty')}
            required
            error={problems.qty}
            htmlFor={fieldId(idPrefix, 'qty')}
          >
            <span className='flex items-center gap-2'>
              <NumberCell
                id={fieldId(idPrefix, 'qty')}
                value={values.qty ?? ''}
                onChange={(next) => set({ qty: next })}
                unit='number'
                label={text('head.qty')}
                invalid={Boolean(problems.qty)}
                className='w-full min-w-0 pointer-coarse:h-11'
              />
              <span className='shrink-0 text-sm text-muted-foreground'>
                {unit}
              </span>
            </span>
          </DocField>
          <DocField
            name='expectedEndDate'
            label={fieldTitle('expectedEndDate')}
            error={problems.expectedEndDate}
            htmlFor={fieldId(idPrefix, 'expectedEndDate')}
          >
            {control('expectedEndDate')}
          </DocField>
        </div>
      </div>
    ) : (
      <div data-slot='work-order-fields' className='grid min-w-0 gap-3'>
        <DocView facts meta={facts} />
        {started ? (
          <div className='grid gap-1.5'>
            <div className='flex flex-wrap justify-between gap-x-3 text-13 text-muted-foreground'>
              <span className='tabular-nums'>
                {text('progress.done', {
                  made: figure(produced),
                  qty: figure(qty),
                  uom: unit,
                })}
              </span>
              <span className='tabular-nums'>
                {left > 0
                  ? text('progress.left', { left: figure(left), uom: unit })
                  : ''}
              </span>
            </div>
            <ProgressBar value={progress} label={text('list.produced')} />
          </div>
        ) : null}
      </div>
    );

  // The right column ---------------------------------------------------------------------------------------------------
  const late = record ? isLate(record) : false;
  const endText = dayText(values.expectedEndDate, language);
  // The day it ends stands in the band while the order is written, so without a start day the group would be a title over nothing.
  const plan =
    live && !byName.has('plannedStartDate') ? null : (
      <PropertyGroup title={text('groups.plan')}>
        {propertyRow(
          'plannedStartDate',
          dayText(values.plannedStartDate, language) || null,
        )}
        {live ? null : endText ? (
          <OneLine label={fieldTitle('expectedEndDate')}>
            <span className={late ? 'text-destructive' : undefined}>
              {late
                ? text('lateBy', {
                    date: endText,
                    days: daysLate(record ?? {}),
                  })
                : endText}
            </span>
          </OneLine>
        ) : null}
      </PropertyGroup>
    );
  const warehouses = noStock ? null : (
    <PropertyGroup title={text('groups.warehouse')}>
      {propertyRow(
        'sourceWarehouseId',
        named('warehouse', values.sourceWarehouseId) || null,
      )}
      {propertyRow(
        'wipWarehouseId',
        named('warehouse', values.wipWarehouseId) || null,
      )}
      {propertyRow(
        'fgWarehouseId',
        named('warehouse', values.fgWarehouseId) || null,
      )}
    </PropertyGroup>
  );
  const setup =
    !byName.has('transferMaterialAgainst') &&
    !byName.has('skipTransfer') ? null : (
      <PropertyGroup title={text('groups.setup')}>
        {propertyRow(
          'transferMaterialAgainst',
          values.transferMaterialAgainst
            ? t(
                `manufacturing.workOrder.options.transferAgainst.${values.transferMaterialAgainst}`,
              )
            : null,
        )}
        {live ? (
          <label
            data-doc-field='skipTransfer'
            className='flex min-h-8 items-center justify-between gap-2 text-sm pointer-coarse:min-h-11'
          >
            <span className='min-w-0'>{fieldTitle('skipTransfer')}</span>
            <Switch
              checked={values.skipTransfer === 'true'}
              onCheckedChange={(next) => set({ skipTransfer: String(next) })}
            />
          </label>
        ) : (
          <OneLine label={fieldTitle('skipTransfer')}>
            {yesNo(values.skipTransfer)}
          </OneLine>
        )}
      </PropertyGroup>
    );
  const cost =
    noMoney || !saved ? null : (
      <PropertyGroup title={text('groups.cost')}>
        <OneLine label={fieldTitle('plannedOperatingCost')}>
          {money(values.plannedOperatingCost ?? 0)}
        </OneLine>
        <OneLine label={fieldTitle('actualOperatingCost')}>
          {money(values.actualOperatingCost ?? 0)}
        </OneLine>
        {/* With nothing done yet the total is the planned figure again (rule 17): it is drawn once the actual cost is known. */}
        {numberOf(values.actualOperatingCost) > 0 &&
        numberOf(values.totalOperatingCost) !==
          numberOf(values.actualOperatingCost) ? (
          <OneLine label={fieldTitle('totalOperatingCost')}>
            <strong>{money(values.totalOperatingCost ?? 0)}</strong>
          </OneLine>
        ) : null}
      </PropertyGroup>
    );
  const totals = (
    <>
      {plan}
      {warehouses}
      {setup}
      {cost}
    </>
  );

  // Tables -------------------------------------------------------------------------------------------------------------
  const showUsed = saved && started;
  const materialColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: text('columns.material'),
      role: 'name',
      width: 'minmax(11rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'required',
      header: text('columns.required'),
      role: 'quantity',
      width: '6rem',
      required: true,
      card: 'pair',
      wrapHeader: true,
    },
    {
      key: 'uom',
      header: text('columns.uom'),
      role: 'text',
      width: 'minmax(6rem,max-content)',
      card: 'pair',
      wrapHeader: true,
    },
    ...(showUsed
      ? [
          {
            key: 'transferred',
            header: text('columns.transferred'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
            wrapHeader: true,
          },
          {
            key: 'consumed',
            header: text('columns.consumed'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
            wrapHeader: true,
          },
          {
            key: 'returned',
            header: text('columns.returned'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
            wrapHeader: true,
          },
          {
            key: 'surplus',
            header: text('columns.surplusHead'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
            cardHidden: true,
            wrapHeader: true,
          },
          ...(noMoney
            ? []
            : [
                {
                  key: 'value',
                  header: text('columns.value'),
                  role: 'amount' as const,
                  width: 'minmax(5.5rem,10rem)',
                  card: 'pair' as const,
                  wrapHeader: true,
                },
              ]),
        ]
      : !saved || wanted
        ? [
            {
              key: 'onHand',
              header: text('columns.onHand'),
              role: 'quantity' as const,
              width: 'minmax(6rem,9rem)',
              card: 'pair' as const,
              wrapHeader: true,
            },
            {
              key: 'short',
              header: text('columns.shortHead'),
              role: 'quantity' as const,
              width: '6rem',
              card: 'pair' as const,
              cardHidden: true,
              wrapHeader: true,
            },
          ]
        : []),
  ];
  const materialCell = (row: Row, column: DocLineColumn): ReactNode => {
    const required = numberOf(row.requiredQty);
    switch (column.key) {
      case 'item':
        return (
          <span className='flex min-w-0 flex-col'>
            <span className='break-words'>
              {named('item', textOf(row.itemId), textOf(row.itemName))}
            </span>
            {row.operationId ? (
              <span className='text-12 text-muted-foreground'>
                {text('columns.forOperation', {
                  operation: operationName(row.operationId),
                })}
              </span>
            ) : null}
          </span>
        );
      case 'required':
        return <span className='tabular-nums'>{figure(required)}</span>;
      case 'uom':
        return <span>{uoms.name(textOf(row.uomId))}</span>;
      case 'transferred':
        return (
          <span className='tabular-nums'>
            {figure(numberOf(row.transferredQty))}
          </span>
        );
      case 'surplus': {
        const extra =
          numberOf(row.transferredQty) -
          upToWhole(required, uoms.byId.get(textOf(row.uomId)));
        return extra > 0.000001 ? (
          <span className='tabular-nums'>{figure(extra)}</span>
        ) : null;
      }
      case 'short':
        return numberOf(row.short) > 0 ? (
          <span className='tabular-nums'>{figure(numberOf(row.short))}</span>
        ) : null;
      case 'consumed':
        return (
          <span className='tabular-nums'>
            {figure(numberOf(row.consumedQty))}
          </span>
        );
      case 'returned':
        // A number only: an order that has not issued anything shows an empty cell, not "Chưa trả".
        return numberOf(row.returnedQty) > 0 ? (
          <span className='tabular-nums'>
            {figure(numberOf(row.returnedQty))}
          </span>
        ) : null;
      case 'value':
        return (
          <span className='tabular-nums'>
            {money(numberOf(row.consumedQty) * numberOf(row.rate))}
          </span>
        );
      case 'onHand':
        return (
          <span className='tabular-nums'>{figure(numberOf(row.onHand))}</span>
        );
      default:
        return null;
    }
  };
  const materialSum = (column: DocLineColumn): ReactNode =>
    column.key === 'item' ? (
      text('columns.total')
    ) : column.key === 'value' ? (
      <span className='tabular-nums'>
        {money(
          itemRows.reduce(
            (sum, row) => sum + numberOf(row.consumedQty) * numberOf(row.rate),
            0,
          ),
        )}
      </span>
    ) : null;
  const materialsTable = (
    <div data-slot='work-order-materials' className='min-w-0 grid gap-3'>
      {(!saved || wanted) && qty > 0 ? (
        <p className='text-13 text-muted-foreground'>
          {text('materialsNote', {
            bom: bomLabel || text('head.bom'),
            qty: figure(qty),
            uom: unit,
          })}
        </p>
      ) : null}
      <DocLines<Row & { readonly id: string }>
        mode='view'
        tableId={`documents.${WORK_ORDER_KEY}.items`}
        rows={itemRows}
        columns={materialColumns}
        // The phone's card (like the BOM's, mock bom-mo-kt-390): the name bold with "Cần 2.100 cái" at its right, then
        // "Đã xuất 0 cái" left and "Đã dùng 0 cái" right, then the rest (returned, surplus, shortage, value) only when it says
        // something. The unit rides with each figure, never a row of its own.
        cardBody={(row) => {
          const uom = uoms.name(textOf(row.uomId));
          const withUnit = (value: number): string =>
            `${figure(value)} ${uom}`.trim();
          const pairs: {
            key: string;
            label: string;
            value: string;
            tone?: string;
          }[] = [];
          if (saved && !wanted) {
            pairs.push({
              key: 'transferred',
              label: text('columns.transferred'),
              value: withUnit(numberOf(row.transferredQty)),
            });
            pairs.push({
              key: 'consumed',
              label: text('columns.consumed'),
              value: withUnit(numberOf(row.consumedQty)),
            });
            if (numberOf(row.returnedQty) > 0)
              pairs.push({
                key: 'returned',
                label: text('columns.returned'),
                value: withUnit(numberOf(row.returnedQty)),
              });
          }
          if (!saved || wanted)
            pairs.push({
              key: 'onHand',
              label: text('columns.onHand'),
              value: withUnit(numberOf(row.onHand)),
            });
          const extra =
            numberOf(row.transferredQty) -
            upToWhole(
              numberOf(row.requiredQty),
              uoms.byId.get(textOf(row.uomId)),
            );
          const short = numberOf(row.short);
          if (extra > 0.000001)
            pairs.push({
              key: 'surplus',
              label: '',
              value: text('columns.surplus', { qty: figure(extra) }),
              tone: 'text-(--status-warning)',
            });
          else if (short > 0)
            pairs.push({
              key: 'short',
              label: '',
              value: text('columns.short', { qty: figure(short) }),
              tone: 'text-destructive',
            });
          if (
            !noMoney &&
            saved &&
            numberOf(row.consumedQty) * numberOf(row.rate) > 0
          )
            pairs.push({
              key: 'value',
              label: text('columns.value'),
              value: money(numberOf(row.consumedQty) * numberOf(row.rate)),
            });
          return pairs.length ? (
            <div className='grid grid-cols-2 gap-x-3 gap-y-1 text-13 text-muted-foreground tabular-nums'>
              {pairs.map((item, index) => (
                <span
                  key={item.key}
                  className={cn(index % 2 === 1 && 'text-right', item.tone)}
                >
                  {item.label ? `${item.label} ` : ''}
                  <span className={item.tone ?? 'text-foreground'}>
                    {item.value}
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <span hidden />
          );
        }}
        renderCell={(row, column, _index, layout) =>
          layout === 'card' && column.key === 'item' ? (
            <div className='flex min-w-0 items-baseline justify-between gap-3 font-semibold'>
              {materialCell(row, column)}
              <span className='shrink-0 tabular-nums'>
                {text('columns.required')}{' '}
                {`${figure(numberOf(row.requiredQty))} ${uoms.name(textOf(row.uomId))}`.trim()}
              </span>
            </div>
          ) : (
            <div
              className={cn(
                column.key === 'item'
                  ? 'flex min-h-8 min-w-0 items-center'
                  : 'flex min-h-8 w-full items-center justify-end',
              )}
            >
              {materialCell(row, column)}
            </div>
          )
        }
        footer={
          showUsed && !noMoney && itemRows.length > 0 ? materialSum : undefined
        }
        cellDeps={[t, language, refs, uoms.rows, noMoney, showUsed]}
        rowLabel={(_row, index) => text('rowLabel', { number: index + 1 })}
        rowTitle={(row) =>
          named('item', textOf(row.itemId), textOf(row.itemName))
        }
      />
    </div>
  );

  const operationColumns: DocLineColumn[] = [
    {
      key: 'operation',
      header: text('columns.operation'),
      role: 'name',
      width: 'minmax(11rem,1fr)',
      keepFloor: true,
    },
    ...(showUsed
      ? [
          {
            key: 'completed',
            header: text('columns.completed'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
            wrapHeader: true,
          },
          {
            key: 'loss',
            header: text('columns.loss'),
            role: 'quantity' as const,
            width: '6rem',
            card: 'pair' as const,
            wrapHeader: true,
          },
          {
            key: 'uom',
            header: text('columns.uom'),
            role: 'text' as const,
            width: 'minmax(6rem,max-content)',
            card: 'pair' as const,
            wrapHeader: true,
          },
        ]
      : []),
    {
      key: 'time',
      header: text('columns.time'),
      role: 'text',
      width: 'minmax(8rem,10rem)',
      card: 'pair',
      wrapHeader: true,
    },
    ...(showUsed
      ? [
          {
            key: 'state',
            header: text('columns.state'),
            role: 'text' as const,
            width: 'minmax(6rem,9rem)',
            card: 'pair' as const,
            wrapHeader: true,
          },
        ]
      : []),
    ...(noMoney
      ? []
      : [
          {
            key: 'hourRate',
            header: text('columns.hourRate'),
            role: 'rate' as const,
            width: 'minmax(5rem,9rem)',
            card: 'pair' as const,
            wrapHeader: true,
          },
          {
            key: 'cost',
            header: text('columns.cost'),
            role: 'amount' as const,
            width: 'minmax(6.5rem,10rem)',
            card: 'pair' as const,
            wrapHeader: true,
          },
        ]),
  ];
  const stateTone: Record<string, string> = {
    pending: 'text-muted-foreground',
    inProgress: 'text-(--status-warning)',
    completed: 'text-(--status-success)',
  };
  const operationCell = (
    row: Row,
    column: DocLineColumn,
    layout: 'table' | 'card' = 'table',
  ): ReactNode => {
    switch (column.key) {
      case 'operation': {
        const state = textOf(row.status);
        return (
          <span className='flex w-full min-w-0 flex-col'>
            <span className='flex min-w-0 items-baseline justify-between gap-3'>
              <span className='break-words'>
                {operationName(row.operationId)}
              </span>
              {layout === 'card' && state ? (
                <span
                  className={cn(
                    'shrink-0 text-13 font-normal',
                    stateTone[state],
                  )}
                >
                  {t(
                    `manufacturing.workOrder.options.operationStatus.${state}`,
                  )}
                </span>
              ) : null}
            </span>
            <span className='text-12 font-normal text-muted-foreground'>
              {named('workstation', textOf(row.workstationId))}
            </span>
          </span>
        );
      }
      case 'completed':
        return (
          <span className='tabular-nums'>
            {figure(numberOf(row.completedQty))}
          </span>
        );
      case 'loss':
        return (
          <span className='tabular-nums'>
            {figure(numberOf(row.processLossQty))}
          </span>
        );
      case 'uom':
        return <span>{unit}</span>;
      case 'time':
        return (
          <span className='tabular-nums'>
            {duration(numberOf(row.timeInMins), (key, options) =>
              text(`duration.${key}`, options),
            )}
          </span>
        );
      case 'state': {
        const state = textOf(row.status);
        return state ? (
          <span>
            {t(`manufacturing.workOrder.options.operationStatus.${state}`)}
          </span>
        ) : null;
      }
      case 'hourRate':
        return (
          <span className='tabular-nums'>{money(numberOf(row.hourRate))}</span>
        );
      case 'cost':
        return (
          <span className='tabular-nums'>
            {money(
              numberOf(row.actualOperatingCost) ||
                numberOf(row.plannedOperatingCost),
            )}
          </span>
        );
      default:
        return null;
    }
  };
  const operationsTable = (
    <DocLines<Row & { readonly id: string }>
      mode='view'
      tableId={`documents.${WORK_ORDER_KEY}.operations`}
      rows={operationRows}
      columns={operationColumns}
      // The phone's card (mock lenh-cong-doan-390): the operation and its station in the head, then labelled figures in one
      // grid (the unit rides with "Đạt" instead of a column of its own). A figure with nothing to say is left out.
      cardBody={(row) => (
        <div className='grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-x-2 gap-y-1.5'>
          {operationColumns
            .filter((column) =>
              ['completed', 'loss', 'time'].includes(column.key),
            )
            .map((column) => {
              const content =
                column.key === 'completed' ? (
                  <span className='tabular-nums'>
                    {figure(numberOf(row.completedQty))} {unit}
                  </span>
                ) : (
                  operationCell(row, column)
                );
              return content ? (
                <div key={column.key} className='grid min-w-0 content-start'>
                  <span className='text-12 text-muted-foreground'>
                    {column.key === 'time'
                      ? text('columns.hours')
                      : column.header}
                  </span>
                  {content}
                </div>
              ) : null;
            })}
        </div>
      )}
      renderCell={(row, column, _index, layout) => (
        <div
          className={cn(
            column.key === 'operation'
              ? cn(
                  'flex min-h-8 min-w-0 items-center',
                  layout === 'card' && 'w-full font-semibold',
                )
              : 'flex min-h-8 w-full items-center justify-end',
          )}
        >
          {operationCell(row, column, layout)}
        </div>
      )}
      cellDeps={[t, language, refs, unit, noMoney, showUsed]}
      rowLabel={(_row, index) => text('rowLabel', { number: index + 1 })}
      rowTitle={(row) => operationName(row.operationId)}
    />
  );
  const noOperations = (
    <p
      data-slot='work-order-no-operations'
      className='flex items-start gap-3 rounded-lg border px-4 py-3 text-sm'
    >
      <Info className='mt-0.5 size-4 shrink-0 text-primary' aria-hidden />
      <span className='min-w-0'>{text('noOperationsNote')}</span>
    </p>
  );
  const hasOperations = operationRows.length > 0;
  const lines =
    part === 'operations' ? (
      hasOperations ? (
        operationsTable
      ) : (
        noOperations
      )
    ) : part === 'materials' ? (
      materialsTable
    ) : (
      <div className='grid gap-6'>
        {materialsTable}
        {hasOperations ? operationsTable : null}
      </div>
    );

  return (
    <DocumentFrame
      summary={[named('item', values.itemId, values.itemName)].filter(Boolean)}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={lines}
      // Both tabs mount at once and draw into the same property column: only the first draws it.
      after={part === 'operations' ? null : totals}
      totalsWide
      afterAside
      placement='page'
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            send={bar.send}
            busy={bar.busy}
            // Only an order with operations makes job cards when it is confirmed.
            summary={operationRows.length ? text('draftNote') : undefined}
            primary={{
              label: text('saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
