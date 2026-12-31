/** Lệnh sản xuất, the short form (sx-moi-lenh): what to make and how many at the left, the stock it takes and the operations at the right. */
import { useTranslation } from '@nocobase/i18n/client';
import { ShoppingCart } from 'lucide-react';
import { useEffect, type ReactElement, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { AmountInput } from '#components/amount-input';
import { ChoiceCombobox } from '#components/choice-combobox';
import {
  DocBar,
  DocErrorStrip,
  DocLines,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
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
import { useListData } from '#hooks/use-list-data';
import { useIsMobile } from '#hooks/use-mobile';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { OperationEditor } from '../flow/editor.js';
import { MadeHead, Made } from '../short/parts.js';
import { BuyCell, useMayBuy, UsableNumber, type DraftAsk } from './buy.js';
import type { WorkOrderFieldsProps } from './fields.js';
import { BOM_KEY, BOM_PATH } from '../bom/model.js';
import { WORK_ORDER_KEY, WORK_ORDER_PATH } from './model.js';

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
      .map((row) => Math.max(0, row.usable) / (row.requiredStockQty / qty)),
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
  const requestsOff = useFeatureOff('materialRequests');
  const phone = useIsMobile();
  const uoms = useCatalogRows('uom');
  const items = useCatalogRows('item');
  const warehouses = useCatalogRows('warehouse');
  const values = draft.values;
  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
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
  // An item with no BOM is not asked about (the server refuses it): the screen says so and offers to write one.
  const noBom = Boolean(values.itemId) && !values.bomId && boms?.length === 0;
  const asked = useListData<{ data: Preview }>(
    `manufacturing/workOrders/preview?${query}`,
    {
      active: Boolean(values.itemId) && Boolean(values.bomId || boms?.length),
      keepPreviousData: true,
    },
  ).data?.data;
  const preview = noBom ? undefined : asked;
  const materials = values.itemId ? (preview?.materials ?? []) : [];
  // What is left to buy for a saved order: what was already asked for it is the server's to know.
  const toBuy = useListData<{
    data: readonly {
      itemId: string;
      qty: number;
      asked: number;
      draft?: DraftAsk;
      sent?: DraftAsk;
    }[];
  }>(`manufacturing/workOrders/${encodeURIComponent(orderId ?? '')}/toBuy`, {
    active: !requestsOff && Boolean(orderId),
    scopes: ['documents/materialRequest'],
  }).data?.data;
  const draftOf = (itemId: string) =>
    (orderId ? toBuy : undefined)?.find((row) => row.itemId === itemId)?.draft;
  const sentOf = (itemId: string) =>
    (orderId ? toBuy : undefined)?.find((row) => row.itemId === itemId)?.sent;
  const buyOf = (itemId: string, short: number): number =>
    // A draft the person may open is added to there, not written again.
    draftOf(itemId)?.id
      ? 0
      : orderId && toBuy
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
  const drafted = materials.some(
    (row) => draftOf(row.itemId) || sentOf(row.itemId),
  );
  const most = canMake(materials, qty);
  const unit = uoms.name(values.uomId || preview?.uomId || '');

  const bomId = values.bomId || preview?.bomId || '';

  const navigate = useNavigate();
  const mayWriteBom = useDocumentCan(BOM_KEY, 'create').can;
  /** What was typed is carried in the address: the BOM's page comes back to it once the BOM is confirmed. */
  const writeBom = (): void => {
    const back = orderId
      ? `${WORK_ORDER_PATH}/${encodeURIComponent(orderId)}`
      : `${WORK_ORDER_PATH}/new?${new URLSearchParams({
          itemId: values.itemId ?? '',
          ...(qty > 0 ? { qty: String(qty) } : {}),
        })}`;
    const to = `${BOM_PATH}/new?${new URLSearchParams({ itemId: values.itemId ?? '', back })}`;
    // Nothing is left to lose, so no "leave?" question stands in the way.
    bar?.onDiscard?.();
    setTimeout(() => void navigate(to));
  };

  // The person starts in "Làm ra".
  useEffect(() => {
    if (values.itemId || matchMedia('(pointer: coarse)').matches) return;
    const timer = setTimeout(
      () => document.getElementById(fieldId(idPrefix, 'itemId'))?.focus(),
      250,
    );
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const field = byName.get(path);
    return {
      field: path,
      label: field ? `${t(field.title)}: ${message}` : message,
    };
  });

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
          clearable={name.endsWith('Date')}
          bare
          clamp={name.endsWith('WarehouseId') ? 2 : 1}
          className='w-full min-w-0'
        />
      </ShortFact>
    ) : null;
  };

  const rows = materials.map((row, index) => ({
    ...row,
    id: `${index}-${row.itemId}`,
  }));
  const materialCount = new Set(rows.map((row) => row.itemId)).size;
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
    {
      key: 'uom',
      header: full('columns.uom'),
      role: 'text',
      width: SHORT_WIDTH.uom,
    },
    ...(noStock
      ? []
      : [
          {
            key: 'after',
            header: text('after'),
            role: 'text' as const,
            width: '12.5rem',
          },
          {
            key: 'warehouse',
            header: t('manufacturingShort.bom.takeFrom'),
            role: 'text' as const,
            width: SHORT_WIDTH.own,
          },
        ]),
    ...((mayBuy && buyable.size > 0) || drafted
      ? [
          {
            key: 'buy',
            header: t('manufacturingShort.buy.column'),
            role: 'text' as const,
            width: drafted ? '16.75rem' : '9rem',
          },
        ]
      : []),
  ];
  const cell = (row: Material, column: DocLineColumn): ReactNode => {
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
          const named = (
            label: string,
            value: ReactNode,
            tone = '',
          ): ReactNode => (
            <span className='grid min-w-0 content-start gap-0.5'>
              <span className='text-13 text-muted-foreground'>{label}</span>
              <span
                className={`text-sm font-semibold whitespace-nowrap tabular-nums ${tone}`}
              >
                {value}{' '}
                <span className='font-normal text-muted-foreground'>
                  {unit}
                </span>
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
                  title={
                    !row.sourceWarehouseId
                      ? row.itemName
                      : text('usableAt', {
                          item: row.itemName,
                          warehouse: warehouses.name(
                            row.sourceWarehouseId ?? '',
                          ),
                        })
                  }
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
              <span className='flex items-baseline gap-1 text-muted-foreground'>
                {/* Said with its word: a bare "0" beside a shortage reads as nothing at all. */}
                <span>{text('onHand')}</span>
                <UsableNumber
                  label={figure(Math.max(0, row.usable))}
                  title={
                    !row.sourceWarehouseId
                      ? row.itemName
                      : text('usableAt', {
                          item: row.itemName,
                          warehouse: warehouses.name(
                            row.sourceWarehouseId ?? '',
                          ),
                        })
                  }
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
        const qty = mayBuy ? buyOf(row.itemId, row.short) : 0;
        const draft = draftOf(row.itemId);
        const sent = sentOf(row.itemId);
        const uom = uoms.name(row.stockUomId ?? row.uomId);
        const ask =
          qty > 0 ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='h-6 border-destructive/40 px-2 text-xs text-destructive pointer-coarse:h-11'
              disabled={bar?.busy}
              onClick={() => onBuy?.([row.itemId])}
            >
              <ShoppingCart data-icon='inline-start' />
              {t('manufacturingShort.buy.one', { qty: figure(qty) })}
            </Button>
          ) : null;
        return draft || sent || ask ? (
          <BuyCell
            sent={sent}
            draft={draft}
            uom={uom}
            figure={figure}
            ask={ask}
          />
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
          <MadeHead itemId={values.itemId ?? ''}>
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
          </MadeHead>
          <ShortAmount
            field='qty'
            label={text('qty')}
            required
            error={problems.qty}
            unit={unit}
          >
            <AmountInput
              plain
              data-slot='input'
              id={fieldId(idPrefix, 'qty')}
              aria-label={text('qty')}
              value={values.qty ?? ''}
              onFocus={(event) => event.currentTarget.select()}
              onValue={(next) => set({ qty: String(next) })}
            />
          </ShortAmount>
          {noBom ? (
            <p data-mfg-enough>
              <b>{text('noBom', { item: items.name(values.itemId ?? '') })}</b>
              {mayWriteBom ? (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='px-3 pointer-coarse:h-11'
                  onClick={writeBom}
                >
                  {text('makeBom')}
                </Button>
              ) : null}
            </p>
          ) : null}
          {most !== null && !noStock ? (
            <p data-mfg-enough>
              <b>
                {most > 0
                  ? text('enough', { qty: figure(most), uom: unit })
                  : text('enoughNone', {
                      uom: unit.toLocaleLowerCase(i18n.language),
                    })}
              </b>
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
              <ChoiceCombobox
                id={fieldId(idPrefix, 'bomId')}
                label={text('bom')}
                value={bomId}
                options={(boms ?? []).map((row) => ({
                  value: row.id,
                  label: textOf(row.number),
                }))}
                placeholder={text('pickBom')}
                onChange={(next) => {
                  if (next) set({ bomId: next });
                }}
                disabled={!values.itemId}
                className='border-0 bg-transparent px-0 font-semibold shadow-none dark:bg-transparent pointer-coarse:h-11'
              />
            </ShortFact>
            {/* Project edition: dtvina, the day the plan of production lays the work out from. */}
            {control('plannedStartDate', t('dtvPlan.orders.start'))}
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
            send={
              noBom && bar.send ? { ...bar.send, disabled: true } : bar.send
            }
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
            ? text('kindsShort', { count: materialCount, short: shorts })
            : text('kinds', { count: materialCount })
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
          // A phone card names the unit beside each figure: with its own column there would be nothing else to open.
          columns={
            phone ? columns.filter((column) => column.key !== 'uom') : columns
          }
          renderCell={cell}
          cellDeps={[t, i18n.language, uoms.rows, items.rows, warehouses.rows]}
          rowLabel={(_row, index) => full('rowLabel', { number: index + 1 })}
          rowTitle={(row) => row.itemName}
        />
        {rows.length || values.itemId ? null : (
          <p className='px-4 py-6 text-center text-13 text-muted-foreground'>
            {text('chooseProduct')}
          </p>
        )}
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
