/** Lệnh sản xuất, the short form (sx-moi-lenh): what to make and how many at the left, the stock it takes and the operations at the right. */
import { useTranslation } from '@nocobase/i18n/client';
import { ShoppingCart } from 'lucide-react';
import { useEffect, type ReactElement, type ReactNode } from 'react';

import { DocBar, DocErrorStrip, DocLines, focusDocField, type DocError, type DocLineColumn } from '#components/document-form';
import {
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
  ShortAmount,
} from '#components/short-form';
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
import { useIsMobile } from '#hooks/use-mobile';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { OperationEditor } from '../flow/editor.js';
import { ItemPicture, Made } from '../short/parts.js';
import { useMayBuy, UsableNumber } from './buy.js';
import type { WorkOrderFieldsProps } from './fields.js';
import { WORK_ORDER_KEY } from './model.js';

interface Material {
  readonly itemId: string;
  readonly itemName: string;
  readonly requiredQty: number;
  readonly requiredStockQty: number;
  readonly uomId: string;
  readonly stockUomId: string | null;
  readonly sourceWarehouseId: string | null;
  readonly usable: number;
  readonly short: number;
}

interface Preview {
  readonly bomId: string;
  readonly uomId: string;
  readonly needBy: string | null;
  readonly materials: readonly Material[];
  readonly operations: readonly {
    readonly sequence: number;
    readonly previousSteps: string | null;
    readonly operationId: string;
    readonly workstationId: string;
    readonly timeInMins: number;
    readonly busy?: boolean;
    readonly busyUntil?: string | null;
  }[];
}

/** How many can be made with what is there: the scarcest material, rounded down (to whole ones when a whole number was asked). */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function canMake(
  materials: readonly Material[],
  qty: number,
): number | null {
  if (!(qty > 0) || !materials.some((row) => row.short > 0)) return null;
  const most = Math.min(
    ...materials
      .filter((row) => row.requiredStockQty > 0)
      .map(
        (row) => Math.max(0, row.usable) / (row.requiredStockQty / qty),
      ),
  );
  const scale = Number.isInteger(qty) ? 1 : 1000;
  return Math.floor(most * scale + 1e-6) / scale;
}

export function WorkOrderShortForm({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  orderId,
  onBuy,
  bar,
}: WorkOrderFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingShort.wo.${key}`, options);
  const full = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.workOrder.${key}`, options);
  const noStock = useFeatureOff('stock');
  const mayBuy = useMayBuy() && onBuy !== undefined;
  const phone = useIsMobile();
  const uoms = useCatalogRows('uom');
  const items = useCatalogRows('item');
  const warehouses = useCatalogRows('warehouse');
  const values = draft.values;
  const byName = new Map(description.fields.map((field) => [field.name, field]));
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1000) / 1000), i18n.language);
  const set = (patch: Record<string, string>): void =>
    onChange?.({ ...draft, values: { ...values, ...patch } });

  const qty = numberOf(values.qty);
  const query = new URLSearchParams({
    ...(values.itemId ? { itemId: values.itemId } : {}),
    ...(values.bomId ? { bomId: values.bomId } : {}),
    qty: String(qty > 0 ? qty : 1),
    ...(values.sourceWarehouseId
      ? { sourceWarehouseId: values.sourceWarehouseId }
      : {}),
    ...(values.expectedEndDate
      ? { expectedEndDate: values.expectedEndDate }
      : {}),
  });
  const preview = useListData<{ data: Preview }>(
    `manufacturing/workOrders/preview?${query}`,
    { active: Boolean(values.itemId), keepPreviousData: true },
  ).data?.data;
  const materials = values.itemId ? (preview?.materials ?? []) : [];
  // What is left to buy for a saved order: what was already asked for it is the server's to know.
  const toBuy = useListData<{
    data: readonly { itemId: string; qty: number; asked: number }[];
  }>(`manufacturing/workOrders/${encodeURIComponent(orderId ?? '')}/toBuy`, {
    active: mayBuy && Boolean(orderId),
    scopes: ['documents/materialRequest'],
  }).data?.data;
  const buyOf = (itemId: string, short: number): number =>
    orderId && toBuy
      ? toBuy
          .filter((row) => row.itemId === itemId)
          .reduce((sum, row) => sum + row.qty, 0)
      : short;
  const buyable = new Set(
    materials
      .filter((row) => buyOf(row.itemId, row.short) > 0)
      .map((row) => row.itemId),
  );
  const shorts = materials.filter((row) => row.short > 0).length;
  const most = canMake(materials, qty);
  const unit = uoms.name(values.uomId || preview?.uomId || '');

  // The BOMs the item can be made by: approved and in use.
  const bomFilter = JSON.stringify([
    { field: 'itemId', op: 'eq', value: values.itemId ?? '' },
    { field: 'status', op: 'eq', value: 'approved' },
    { field: 'isActive', op: 'eq', value: true },
  ]);
  const boms = useListData<{
    data: { items: readonly { id: string; number?: string }[] };
  }>(`documents/bom/records?filter=${encodeURIComponent(bomFilter)}&limit=30`, {
    active: Boolean(values.itemId),
  }).data?.data.items;
  const bomId = values.bomId || preview?.bomId || '';

  // The person starts in "Làm ra".
  useEffect(() => {
    if (values.itemId || matchMedia('(pointer: coarse)').matches) return;
    const timer = setTimeout(
      () => document.getElementById(fieldId(idPrefix, 'itemId'))?.focus(),
      250,
    );
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => {
      const field = byName.get(path);
      return {
        field: path,
        label: field ? `${t(field.title)}: ${message}` : message,
      };
    },
  );

  const control = (name: string, label: string): ReactNode => {
    const field = byName.get(name);
    return field ? (
      <ShortFact
        name={name}
        label={label}
        error={problems[name]}
        htmlFor={fieldId(idPrefix, name)}
      >
        <DocControl
          docType={WORK_ORDER_KEY}
          field={field}
          id={fieldId(idPrefix, name)}
          label={label}
          value={values[name] ?? ''}
          onChange={(next) => set({ [name]: next })}
          head={values}
          refs={refs}
          invalid={Boolean(problems[name])}
          clearable={name === 'expectedEndDate'}
          bare
          clamp={1}
          className='w-full min-w-0'
        />
      </ShortFact>
    ) : null;
  };

  const rows = materials.map((row, index) => ({
    ...row,
    id: `${index}-${row.itemId}`,
  }));
  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: text('materials'),
      role: 'name',
      width: 'minmax(12rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'need',
      header: text('need'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
      // A phone cell names its own three figures.
      cardBare: phone,
    },
    { key: 'uom', header: full('columns.uom'), role: 'text', width: SHORT_WIDTH.uom },
    ...(noStock
      ? []
      : [
          {
            key: 'after',
            header: text('after'),
            role: 'text' as const,
            width: '14.5rem',
          },
          {
            key: 'warehouse',
            header: text('from'),
            role: 'text' as const,
            width: SHORT_WIDTH.own,
          },
        ]),
          ...(mayBuy
            ? [{ key: 'buy', header: '', role: 'text' as const, width: '8.5rem' }]
            : []),
  ];
  const cell = (
    row: Material,
    column: DocLineColumn,
  ): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <ShortItem itemCode={row.itemId} title={row.itemName}>
            <span className='truncate font-semibold'>
              {items.name(row.itemId) || row.itemName}
            </span>
          </ShortItem>
        );
      case 'need':
        if (phone) {
          // A phone card names each figure and says its unit, the three in one row.
          const unit = uoms.name(row.uomId);
          const named = (label: string, value: ReactNode, tone = ''): ReactNode => (
            <span className='grid min-w-0 content-start gap-0.5'>
              <span className='text-13 text-muted-foreground'>{label}</span>
              <span
                className={`text-sm font-semibold whitespace-nowrap tabular-nums ${tone}`}
              >
                {value} <span className='font-normal text-muted-foreground'>{unit}</span>
              </span>
            </span>
          );
          return (
            <span data-mfg-figures className='grid w-full grid-cols-3 gap-2'>
              {named(text('needShort'), figure(row.requiredQty))}
              {named(
                text('stockShort'),
                <UsableNumber
                  plain
                  label={figure(Math.max(0, row.usable))}
                  title={!row.sourceWarehouseId ? row.itemName : text('usableAt', {
                    item: row.itemName,
                    warehouse: warehouses.name(row.sourceWarehouseId ?? ''),
                  })}
                  query={{
                    item: row.itemId,
                    warehouse: row.sourceWarehouseId ?? '',
                    needBy: preview?.needBy ?? '',
                    orderId: orderId ?? '',
                  }}
                  need={row.requiredStockQty}
                  figure={figure}
                />,
              )}
              {named(
                text('lackShort'),
                figure(row.short),
                row.short > 0 ? 'text-destructive' : '',
              )}
            </span>
          );
        }
        return (
          <span className='font-semibold tabular-nums'>
            {figure(row.requiredQty)}
          </span>
        );
      case 'uom':
        return <span>{uoms.name(row.uomId)}</span>;
      case 'after': {
        const need = row.requiredStockQty;
        const have = Math.max(0, row.usable);
        const lacking = row.short > 0;
        const top = Math.max(need, have);
        const filled = top > 0 ? (Math.min(need, have) / top) * 100 : 0;
        return (
          <span data-mfg-after data-short={lacking || undefined}>
            <span className='flex items-baseline justify-between gap-2'>
              <span className='text-muted-foreground'>
                <UsableNumber
                  label={figure(Math.max(0, row.usable))}
                  title={!row.sourceWarehouseId ? row.itemName : text('usableAt', {
                    item: row.itemName,
                    warehouse: warehouses.name(row.sourceWarehouseId ?? ''),
                  })}
                  query={{
                    item: row.itemId,
                    warehouse: row.sourceWarehouseId ?? '',
                    needBy: preview?.needBy ?? '',
                    orderId: orderId ?? '',
                  }}
                  need={need}
                  figure={figure}
                />
              </span>
              <b>
                {lacking
                  ? text('lack', { qty: figure(row.short) })
                  : text('left', { qty: figure(row.usable - need) })}
              </b>
            </span>
            <i aria-hidden>
              <i style={{ width: `${filled}%` }} />
            </i>
          </span>
        );
      }
      case 'warehouse':
        return row.sourceWarehouseId ? (
          <span className='truncate'>
            {warehouses.name(row.sourceWarehouseId)}
          </span>
        ) : null;
      case 'buy': {
        const qty = buyOf(row.itemId, row.short);
        return qty > 0 ? (
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='border-destructive/40 text-destructive pointer-coarse:h-11'
            disabled={bar?.busy}
            onClick={() => onBuy?.([row.itemId])}
          >
            <ShoppingCart data-icon='inline-start' />
            {t('manufacturingShort.buy.one', { qty: figure(qty) })}
          </Button>
        ) : null;
      }
      default:
        return null;
    }
  };

  const operationField = description.lines?.find(
    (line) => line.key === 'operations',
  );
  const operationRows = (values.itemId ? (preview?.operations ?? []) : []).map(
    (row) => ({
      key: `p${row.sequence}`,
      values: {
        sequence: String(row.sequence),
        previousSteps: row.previousSteps ?? '',
        operationId: row.operationId,
        workstationId: row.workstationId,
        timeInMins: String(row.timeInMins),
      },
    }),
  );

  return (
    <ShortForm
      className='mfg-short mfg-wo'
      strip={<DocErrorStrip errors={errors} />}
      left={
        <>
          <ItemPicture itemId={values.itemId ?? ''} />
          <Made
            label={text('made')}
            required
            field='itemId'
            error={problems.itemId}
          >
            {byName.get('itemId') ? (
              <DocControl
                docType={WORK_ORDER_KEY}
                field={byName.get('itemId')!}
                id={fieldId(idPrefix, 'itemId')}
                label={text('made')}
                value={values.itemId ?? ''}
                // Another item has other BOMs: the BOM is chosen again.
                onChange={(next) => {
                  set({ itemId: next, bomId: '', uomId: '' });
                  if (next)
                    setTimeout(
                      () =>
                        document
                          .getElementById(fieldId(idPrefix, 'qty'))
                          ?.focus(),
                      50,
                    );
                }}
                head={values}
                refs={refs}
                invalid={Boolean(problems.itemId)}
                clearable={false}
                placeholder={full('head.item')}
                className='w-full min-w-0'
              />
            ) : null}
          </Made>
          <ShortAmount
            field='qty'
            label={text('qty')}
            required
            error={problems.qty}
            unit={unit}
          >
            <Input
              id={fieldId(idPrefix, 'qty')}
              inputMode='decimal'
              aria-label={text('qty')}
              value={values.qty ?? ''}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => {
                const next = event.target.value.replace(',', '.');
                if (/^\d*\.?\d*$/u.test(next)) set({ qty: next });
              }}
            />
          </ShortAmount>
          {most !== null && !noStock ? (
            <p data-mfg-enough>
              <b>{text('enough', { qty: figure(most), uom: unit })}</b>
              {most > 0 ? (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='px-3 pointer-coarse:h-11'
                  onClick={() => set({ qty: String(most) })}
                >
                  {text('change', { qty: figure(most) })}
                </Button>
              ) : null}
            </p>
          ) : null}
          <ShortFacts>
            <ShortFact
              name='bomId'
              label={text('bom')}
              error={problems.bomId}
              htmlFor={fieldId(idPrefix, 'bomId')}
            >
              <Select
                items={(boms ?? []).map((row) => ({
                  value: row.id,
                  label: textOf(row.number),
                }))}
                value={bomId || null}
                onValueChange={(next) => next && set({ bomId: String(next) })}
                disabled={!values.itemId}
              >
                <SelectTrigger
                  id={fieldId(idPrefix, 'bomId')}
                  aria-label={text('bom')}
                  className='w-full min-w-0 border-0 bg-transparent px-0 font-semibold shadow-none pointer-coarse:h-11'
                >
                  <SelectValue placeholder={text('pickBom')} />
                </SelectTrigger>
                <SelectContent>
                  {(boms ?? []).map((row) => (
                    <SelectItem key={row.id} value={row.id}>
                      {textOf(row.number)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </ShortFact>
            {control('expectedEndDate', text('end'))}
            {noStock ? null : control('sourceWarehouseId', text('from'))}
            {noStock ? null : control('fgWarehouseId', text('to'))}
            {/* Drawn only while the company has no default: the order cannot be confirmed without it. */}
            {!noStock && (!values.wipWarehouseId || problems.wipWarehouseId)
              ? control('wipWarehouseId', text('wip'))
              : null}
            {byName.has('remarks') ? (
              <ShortFact
                name='remarks'
                label={text('note')}
                htmlFor={fieldId(idPrefix, 'remarks')}
                error={problems.remarks}
              >
                <Input
                  id={fieldId(idPrefix, 'remarks')}
                  value={values.remarks ?? ''}
                  placeholder={text('noteHint')}
                  onChange={(event) => set({ remarks: event.target.value })}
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
            sendInline
            busy={bar.busy}
            primary={{
              label: full('saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      <ShortToolbar
        title={text('materials')}
        count={
          shorts
            ? text('kindsShort', { count: rows.length, short: shorts })
            : text('kinds', { count: rows.length })
        }
      >
        {mayBuy && buyable.size > 1 ? (
          <Button
            type='button'
            variant='outline'
            className='border-destructive/40 px-3 text-destructive pointer-coarse:h-11'
            disabled={bar?.busy}
            onClick={() => onBuy?.()}
          >
            <ShoppingCart data-icon='inline-start' />
            {t('manufacturingShort.buy.all', { count: buyable.size })}
          </Button>
        ) : null}
      </ShortToolbar>
      <ShortTable>
        <DocLines<Material & { readonly id: string }>
          mode='view'
          short
          shortCardColumns={phone ? ['need', 'buy'] : ['need', 'after', 'buy']}
          tableId={`documents.${WORK_ORDER_KEY}.items`}
          rows={rows}
          columns={columns}
          renderCell={cell}
          cellDeps={[t, i18n.language, uoms.rows, items.rows, warehouses.rows]}
          rowLabel={(_row, index) => full('rowLabel', { number: index + 1 })}
          rowTitle={(row) => row.itemName}
        />
      </ShortTable>
      {operationRows.length && operationField ? (
        <OperationEditor
          docType={WORK_ORDER_KEY}
          lineFields={operationField.fields}
          rows={operationRows}
          refs={refs}
          problems={{}}
          idPrefix={idPrefix}
          notes={Object.fromEntries(
            (preview?.operations ?? []).map((row) => [
              `p${row.sequence}`,
              {
                busy: Boolean(row.busy),
                text: row.busy
                  ? row.busyUntil
                    ? text('busyUntil', {
                        day: dayText(row.busyUntil).slice(0, 5),
                      })
                    : text('busy')
                  : text('free'),
              },
            ]),
          )}
        />
      ) : null}
    </ShortForm>
  );
}
