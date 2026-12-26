/* eslint-disable react/refs -- the functions passed here read the ref when pressed, not while drawing */
/**
 * Nhập thành phẩm, the short form (sx-moi-nhap): how many came out good and how many spoiled, in two big boxes; the materials follow
 * the BOM until a person touches them; the extra costs under them.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Trash2, Warehouse } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { AmountInput } from '#components/amount-input';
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
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import {
  formatAmount,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { newLineKey, numberOf } from '../../purchasing/model.js';
import { useRecordReader } from '../../purchasing/shared-hooks.js';
import { BatchCell } from '../../stock/batch-cell.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { useBatchTracked } from '../../stock/use-batch-tracked.js';
import { WarehouseRow } from '../../stock/entry/short.js';
import { MadeHead } from '../short/parts.js';
import { lotted, type IssuedLots } from './lots.js';
import type { PaperFieldsProps } from './fields.js';
import { followHeadWarehouse } from './model.js';
import { itemsLabel } from '../work-order/model.js';

type Row = Record<string, unknown>;

export function EntryShortForm({
  type,
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  orderPicker,
  bar,
}: PaperFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingShort.paper.${key}`, options);
  const api = useApiClient();
  const record = useRecordReader();
  const items = useCatalogRows('item');
  const warehouses = useCatalogRows('warehouse');
  const uoms = useCatalogRows('uom');
  const noStock = useFeatureOff('stock');
  const [lotsAsked, setLotsAsked] = useState(false);
  const expiryOff = useFeatureOff('batchExpiry');
  // The extra costs are the stock's own valuation, not the books': they follow the price group alone, as the view does.
  const noCosts =
    description !== undefined &&
    !description.fields.some((field) => field.name === 'totalAmount');
  const values = draft.values;
  const rows = draft.lines.items ?? [];
  const costs = draft.lines.costs ?? [];
  const orderId = values.workOrderId ?? '';
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1000) / 1000), i18n.language);
  const orderRead = useListData<{ data: Row }>(
    `documents/workOrder/records/${encodeURIComponent(orderId)}`,
    { active: orderId !== '' },
  );
  const order = orderRead.data?.data;
  const itemId = values.itemId || textOf(order?.itemId);
  const unit = uoms.name(textOf(order?.uomId));
  const made = numberOf(values.fgCompletedQty);
  const spoiled = numberOf(values.processLossQty);
  const good = Math.max(Math.round((made - spoiled) * 1e6) / 1e6, 0);
  const planned = numberOf(order?.qty);
  const already =
    numberOf(order?.producedQty) + numberOf(order?.processLossQty);
  const left = Math.max(planned - already, 0);
  const total = already + made;
  const lot = useBatchTracked([itemId]).has(itemId);
  // Material already issued to the order lies in its workshop store: that is the one place to take it from, so the store is said and
  // not chosen (taking it elsewhere counts it twice and leaves the issued part behind). An order nothing was issued to may take straight
  // from any store, and a draft that already names another store keeps its box, to be put right.
  const [workshop, setWorkshop] = useState('');
  const issued = (
    (order?.lines as Record<string, readonly Row[]> | undefined)?.items ?? []
  ).some((row) => numberOf(row.transferredQty) > 0);
  const elsewhere =
    workshop !== '' &&
    [
      values.fromWarehouseId,
      ...rows.map((row) => row.values.sourceWarehouseId),
    ].some((store) => store && store !== workshop);
  // Until the order is read the store is only said, so the box never changes into a text under the pointer.
  const storeFixed =
    Boolean(values.fromWarehouseId) &&
    !elsewhere &&
    (issued || (orderId !== '' && !order && !orderRead.error));
  const batchItems = useBatchTracked(
    rows.map((row) => row.values.itemId ?? ''),
  );

  const nowRef = useRef<CatalogDraft>(draft);
  useEffect(() => {
    nowRef.current = draft;
  });
  const commit = (change: (held: CatalogDraft) => CatalogDraft): void => {
    const next = change(nowRef.current);
    nowRef.current = next;
    onChange?.(next);
  };
  const set = (patch: Record<string, string>): void =>
    commit((held) => ({ ...held, values: { ...held.values, ...patch } }));
  const setTable = (
    table: 'items' | 'costs',
    next: readonly LineDraft[],
  ): void =>
    commit((held) => ({ ...held, lines: { ...held.lines, [table]: next } }));
  const patch = (
    table: 'items' | 'costs',
    key: string,
    change: Record<string, string>,
  ): void =>
    setTable(
      table,
      (nowRef.current.lines[table] ?? []).map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, ...change } }
          : row,
      ),
    );

  // What the BOM asks for this many, by item; the lines follow it until one is touched.
  const [standard, setStandard] = useState<Readonly<Record<string, number>>>(
    {},
  );
  // A draft opened again (no order to pick) holds its own lines until the quantity made is changed.
  const touched = useRef(false);
  const opened = useRef(orderPicker === undefined ? made : null);
  useEffect(() => {
    if (!orderId || !(made > 0)) return undefined;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<{
          data: { values?: Row; rows: readonly Row[]; lots?: IssuedLots };
        }>({
          path: `manufacturing/workOrders/${encodeURIComponent(orderId)}/paperDefaults?kind=entry&qty=${made}`,
          signal: stop.signal,
        })
        .then((reply) => {
          const found = reply.data.rows;
          setWorkshop(textOf(reply.data.values?.fromWarehouseId));
          const need: Record<string, number> = {};
          for (const row of found) {
            const id = textOf(row.itemId);
            need[id] = (need[id] ?? 0) + numberOf(row.qty);
          }
          setStandard(need);
          const same = opened.current === made;
          if (!same) opened.current = null;
          // A draft opened again keeps its lines: only the lots it lacks are written on them.
          if (same && !touched.current) {
            const held = nowRef.current.lines.items ?? [];
            const filled = lotted(held, reply.data.lots ?? {});
            if (filled !== held) setTable('items', filled);
          }
          if (touched.current || same) return;
          setTable(
            'items',
            found.map((row, index) => ({
              key: newLineKey(index),
              values: Object.fromEntries(
                Object.entries(row).flatMap(([name, value]) =>
                  value === null || value === undefined
                    ? []
                    : [[name, textOf(value)]],
                ),
              ),
            })),
          );
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [orderId, made]); // eslint-disable-line react-hooks/exhaustive-deps

  const byName = new Map(
    description.fields.map((field) => [field.name, field]),
  );
  const lineFields =
    description.lines.find((line) => line.key === 'items')?.fields ?? [];
  const itemField = lineFields.find((field) => field.name === 'itemId');
  const pickItem = (key: string, id: string): void => {
    touched.current = true;
    patch('items', key, { itemId: id, batchNo: '' });
    if (!id) return;
    void record('item', id).then((found) => {
      if (found)
        patch('items', key, {
          itemName: textOf(found.name),
          uomId: textOf(found.uom),
          conversionFactor: '1',
          sourceWarehouseId: values.fromWarehouseId ?? '',
        });
    });
  };

  // Confirming asks for the batch of every material line that needs one, on the line itself.
  const unlotted = rows.filter(
    (row) =>
      batchItems.has(row.values.itemId ?? '') &&
      !row.values.batchNo &&
      numberOf(row.values.qty) > 0,
  );
  // The server refuses a missing batch without saying the line: the lines without one are the lines it means.
  const lotRefusals = Object.keys(problems).filter((path) =>
    /^(?:batchNo|entries\.\d+\.batchNo)$/u.test(path),
  );
  const serverNoLot =
    // The made good's own lot is a box of the head, refused under the same name.
    !(lot && !values.batchNo && problems.batchNo) &&
    lotRefusals.length > 0 &&
    unlotted.length > 0;
  const noLot = new Set(
    lotsAsked || serverNoLot ? unlotted.map((row) => row.key) : [],
  );
  const confirm = (run: () => void) => (): void => {
    if (!unlotted.length) {
      run();
      return;
    }
    setLotsAsked(true);
    focusDocField(`lot-${unlotted[0].key}`);
  };
  const refusals: DocError[] = Object.entries(problems)
    .filter(([path]) => !serverNoLot || !lotRefusals.includes(path))
    .map(([path, message]) => {
      const line = /^lines\.(items|costs)\.(\d+)\.(.+)$/u.exec(path);
      const row = line
        ? (line[1] === 'items' ? rows : costs)[Number(line[2])]
        : undefined;
      const field = byName.get(path);
      return {
        field: row?.key ?? path,
        label: line
          ? `${items.name(row?.values.itemId ?? '')} ${message}`.trim()
          : field
            ? `${t(field.title)}: ${message}`
            : message,
      };
    });

  const errors: DocError[] = [
    ...[...noLot].map((key) => ({
      field: `lot-${key}`,
      label: `${items.name(
        rows.find((row) => row.key === key)?.values.itemId ?? '',
      )}: ${text('pickLot')}`,
    })),
    ...refusals,
  ];

  const amount = (
    kind: 'good' | 'spoiled',
    value: number,
    write: (next: number) => void,
  ): ReactNode => (
    <label
      data-mfg-output={kind}
      data-doc-field={kind === 'good' ? 'fgCompletedQty' : 'processLossQty'}
    >
      <span>
        <i aria-hidden />
        {text(kind)}
      </span>
      <span>
        <AmountInput
          plain
          id={fieldId(
            idPrefix,
            kind === 'good' ? 'fgCompletedQty' : 'processLossQty',
          )}
          aria-label={text(kind)}
          value={value || ''}
          placeholder='0'
          onFocus={(event) => event.currentTarget.select()}
          onValue={(next) => write(typeof next === 'number' ? next : 0)}
        />
        <b>{unit}</b>
      </span>
    </label>
  );

  const warehouse = (name: string, label: string, tone: string): ReactNode => {
    const field = byName.get(name);
    return field && !noStock ? (
      <WarehouseRow
        tone={tone}
        icon={<Warehouse />}
        label={label}
        field={name}
        error={problems[name]}
      >
        {name === 'fromWarehouseId' && storeFixed ? (
          <span data-short-party-plain>{warehouses.name(values[name])}</span>
        ) : (
          <DocControl
            docType={type}
            field={field}
            id={fieldId(idPrefix, name)}
            label={label}
            value={values[name] ?? ''}
            onChange={(next) =>
              name === 'fromWarehouseId'
                ? commit((held) =>
                    followHeadWarehouse(
                      held,
                      'items',
                      name,
                      'sourceWarehouseId',
                      next,
                    ),
                  )
                : set({ [name]: next })
            }
            head={values}
            refs={refs}
            invalid={Boolean(problems[name])}
            clearable={false}
            bare
            clamp={2}
            className='w-full min-w-0'
          />
        )}
      </WarehouseRow>
    ) : null;
  };
  const day = (name: string, label: string): ReactNode => (
    <ShortFact name={name} label={label} error={problems[name]}>
      <DatePicker
        id={fieldId(idPrefix, name)}
        label={label}
        value={values[name] ?? ''}
        onChange={(next) => set({ [name]: next })}
        clearable={name !== 'postingDate'}
        className='w-full min-w-0 border-0 bg-transparent px-0 shadow-none'
      />
    </ShortFact>
  );

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: text('material'),
      role: 'name',
      width: 'minmax(12rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'qty',
      header: text('used'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
      required: true,
    },
    { key: 'uom', header: text('uom'), role: 'text', width: SHORT_WIDTH.uom },
    ...(batchItems.size
      ? [
          {
            key: 'batch',
            header: text('lot'),
            role: 'text' as const,
            width: SHORT_WIDTH.own,
          },
        ]
      : []),
    { key: 'standard', header: text('versus'), role: 'text', width: '18rem' },
  ];
  const cell = (row: LineDraft, column: DocLineColumn): ReactNode => {
    const index = rows.findIndex((held) => held.key === row.key);
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    switch (column.key) {
      case 'item':
        return (
          <ShortItem
            itemCode={row.values.itemId ?? ''}
            title={items.name(row.values.itemId ?? '')}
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
        );
      case 'qty':
        return (
          <NumberCell
            id={id}
            value={row.values.qty ?? ''}
            onChange={(next) => {
              touched.current = true;
              patch('items', row.key, { qty: next });
            }}
            unit='number'
            label={text('used')}
            invalid={Boolean(problems[`lines.items.${index}.qty`])}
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
            onChange={(next, factor) => {
              touched.current = true;
              patch('items', row.key, {
                uomId: next,
                conversionFactor: String(factor ?? 1),
              });
            }}
            className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
          />
        ) : null;
      case 'standard': {
        const need = standard[row.values.itemId ?? ''];
        if (need === undefined) return null;
        // One material may stand on several lines, a batch each: the standard is held against all of them, once.
        const same = rows.filter(
          (other) => other.values.itemId === row.values.itemId,
        );
        if (same[0]?.key !== row.key) return null;
        const used =
          Math.round(
            same.reduce(
              (sum, other) =>
                sum +
                numberOf(other.values.qty) *
                  (numberOf(other.values.conversionFactor) || 1),
              0,
            ) * 1000,
          ) / 1000;
        const gap = Math.round((used - need) * 1000) / 1000;
        const top = Math.max(used, need);
        return (
          <span data-mfg-after data-short={gap > 0 || undefined}>
            <span className='flex justify-between gap-2'>
              {/* One line each: what does not fit is cut and said in full under the pointer. */}
              <span
                className='truncate text-muted-foreground'
                title={text('standard', { qty: figure(need) })}
              >
                {text('standard', { qty: figure(need) })}
              </span>
              <b className='shrink-0 whitespace-nowrap'>
                {gap > 0
                  ? text('more', { qty: figure(gap) })
                  : gap < 0
                    ? text('less', { qty: figure(-gap) })
                    : text('exact')}
              </b>
            </span>
            <i aria-hidden>
              <i
                style={{
                  width: `${top > 0 ? (Math.min(used, need) / top) * 100 : 0}%`,
                }}
              />
            </i>
          </span>
        );
      }
      case 'batch': {
        const code = row.values.itemId ?? '';
        return code && batchItems.has(code) ? (
          <span
            data-doc-field={`lot-${row.key}`}
            className='flex w-full min-w-0 flex-col [&_[aria-invalid=true]_span]:text-destructive'
          >
            <BatchCell
              id={id}
              itemCode={code}
              warehouse={
                row.values.sourceWarehouseId ?? values.fromWarehouseId ?? ''
              }
              value={row.values.batchNo ?? ''}
              onChange={(next) => patch('items', row.key, { batchNo: next })}
              canCreate={false}
              invalid={
                noLot.has(row.key) ||
                Boolean(problems[`lines.items.${index}.batchNo`])
              }
              label={text('lot')}
              // A lot holds its quantity in the item's own unit, whatever unit the line is written in.
              unit={uoms.name(
                textOf(items.byId.get(code)?.uom) || (row.values.uomId ?? ''),
              )}
            />
          </span>
        ) : null;
      }
      default:
        return null;
    }
  };

  const rate =
    total > 0 && made > 0 ? Math.round((good / made) * 1000) / 10 : 0;
  return (
    <ShortForm
      className='mfg-short mfg-paper mfg-entry'
      strip={<DocErrorStrip errors={errors} />}
      left={
        <>
          <MadeHead itemId={itemId}>
            <div data-mfg-order data-doc-field='workOrderId'>
              <span data-short-label>
                {text('order')}
                <span data-short-star>{'\u00a0*'}</span>
              </span>
              {orderPicker ?? (
                <b className='whitespace-nowrap'>{textOf(order?.number)}</b>
              )}
              {order ? (
                <span className='text-13 text-muted-foreground'>
                  {text('notIn', {
                    item: items.name(itemId) || itemsLabel(order.itemName, t),
                    qty: figure(left),
                    uom: unit,
                  })}
                </span>
              ) : null}
            </div>
          </MadeHead>
          {noStock ? null : (
            <section data-short-party>
              <div className='grid gap-3'>
                {warehouse(
                  'fromWarehouseId',
                  text('materialsFrom'),
                  'bg-tone-orange-surface text-tone-orange-foreground',
                )}
                {warehouse(
                  'toWarehouseId',
                  text('into'),
                  'bg-tone-green-surface text-tone-green-foreground',
                )}
              </div>
            </section>
          )}
          <ShortFacts>
            {day('postingDate', text('entryDate'))}
            {lot ? (
              <ShortFact
                name='batchNo'
                label={text('lotNo')}
                required
                error={problems.batchNo}
              >
                <BatchCell
                  id={fieldId(idPrefix, 'batchNo')}
                  itemCode={itemId}
                  warehouse={values.toWarehouseId ?? ''}
                  value={values.batchNo ?? ''}
                  onChange={(next) => set({ batchNo: next })}
                  canCreate
                  invalid={Boolean(problems.batchNo)}
                  label={text('lotNo')}
                />
              </ShortFact>
            ) : null}
            {lot && !expiryOff
              ? day('manufacturingDate', text('madeOn'))
              : null}
            {lot && !expiryOff ? day('expiryDate', text('expires')) : null}
            {byName.has('remarks') ? (
              <ShortFact name='remarks' label={text('note')}>
                <Input
                  value={values.remarks ?? ''}
                  placeholder={text('noteHint')}
                  aria-label={text('note')}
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
            guardSend={(run) => confirm(run)()}
            sendInline
            busy={bar.busy}
            primary={{
              label: text('saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      <div
        data-mfg-outputs
        data-long={Math.max(good, spoiled) >= 10000 || undefined}
      >
        {amount('good', good, (next) =>
          set({ fgCompletedQty: String(next + spoiled) }),
        )}
        {amount('spoiled', spoiled, (next) =>
          set({
            processLossQty: String(next),
            fgCompletedQty: String(good + next),
          }),
        )}
      </div>
      <div data-mfg-yield>
        <i aria-hidden>
          <i style={{ width: `${made > 0 ? (good / made) * 100 : 0}%` }} />
        </i>
        <span className='flex justify-between gap-3 text-13'>
          <span>
            {text('total', {
              done: figure(total),
              qty: figure(planned),
              uom: unit,
            })}
          </span>
          {made > 0 ? (
            <span>
              {text('rate')}{' '}
              <b className='text-(--status-success)'>{`${figure(rate)}%`}</b>
            </span>
          ) : null}
        </span>
        {planned > 0 && total > planned ? (
          <p className='text-13 text-destructive'>
            {text('over', { qty: figure(total - planned), uom: unit })}
          </p>
        ) : null}
      </div>
      <ShortToolbar title={text('usedTitle')} count={text('byBom')} />
      <ShortTable>
        <DocLines<LineDraft & { readonly id: string }>
          mode='edit'
          short
          shortCardColumns={['qty', 'uom', 'standard', 'batch']}
          tableId={`documents.${type}.items`}
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={cell}
          cellDeps={[
            t,
            i18n.language,
            refs,
            items.rows,
            uoms.rows,
            standard,
            batchItems,
            rows,
            values.fromWarehouseId,
          ]}
          addLabel={text('add')}
          onAdd={() => {
            touched.current = true;
            setTable('items', [
              ...rows,
              { key: newLineKey(rows.length), values: {} },
            ]);
          }}
          onRemove={(row) => {
            touched.current = true;
            setTable(
              'items',
              rows.filter((held) => held.key !== row.id),
            );
          }}
          rowLabel={(_row, index) => text('row', { number: index + 1 })}
          rowTitle={(row) => items.name(row.values.itemId ?? '')}
        />
      </ShortTable>
      {noCosts ? null : (
        <div data-mfg-costs>
          <h3 className='text-15 font-bold'>{text('costs')}</h3>
          {costs.map((row) => (
            <div
              key={row.key}
              className='flex min-w-0 flex-wrap items-center gap-2'
            >
              <Input
                value={row.values.description ?? ''}
                aria-label={text('costName')}
                placeholder={text('costName')}
                className='min-w-40 flex-1 pointer-coarse:h-11'
                onChange={(event) =>
                  patch('costs', row.key, { description: event.target.value })
                }
              />
              <NumberCell
                id={`${idPrefix}-cost-${row.key}`}
                value={row.values.amount ?? ''}
                onChange={(next) => patch('costs', row.key, { amount: next })}
                unit='number'
                label={text('costAmount')}
                className='w-40 pointer-coarse:h-11'
              />
              <button
                type='button'
                aria-label={text('costRemove')}
                className='grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive pointer-coarse:size-11'
                onClick={() =>
                  setTable(
                    'costs',
                    costs.filter((held) => held.key !== row.key),
                  )
                }
              >
                <Trash2 className='size-4' aria-hidden />
              </button>
            </div>
          ))}
          <Button
            type='button'
            variant='link'
            className='justify-self-start px-0 pointer-coarse:h-11'
            onClick={() =>
              setTable('costs', [
                ...costs,
                { key: newLineKey(costs.length), values: {} },
              ])
            }
          >
            <Plus data-icon='inline-start' />
            {text('costAdd')}
          </Button>
        </div>
      )}
    </ShortForm>
  );
}
