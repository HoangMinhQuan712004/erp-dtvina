/**
 * A started (or closed) work order in a project of short forms (`xem-lenh`): what is made and how far at the left; the operations as
 * the diagram they are and the materials at the right.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Factory, Play } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  ShortFacts,
  ShortItem,
  ShortMore,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
} from '#components/short-form';
import { ViewDone, ViewFact } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { FlowCanvas, RUN_SIZES } from '../flow/canvas.js';
import {
  durationText,
  figuresOfSteps,
  stepsOfRows,
  type FlowStep,
} from '../flow/model.js';
import { JOB_CARD_KEY, JOB_CARD_PATH } from '../job-card/model.js';
import { useNoMoney } from '../price-group.js';
import { ItemPicture } from '../short/parts.js';
// The left column is drawn outside `.mfg-short`: the sheet is imported by `parts.tsx`.
import { daysLate, isLate, WORK_ORDER_KEY } from './model.js';
import type { DocumentTypeDescription } from '#components/document-list';

type Row = Readonly<Record<string, unknown>>;
type Line = Row & { readonly id: string };

const linesOf = (page: RecordPageContextValue, key: string): Line[] =>
  (
    (page.bundle.record.lines as Record<string, Row[]> | undefined)?.[key] ?? []
  ).map((row, index) => ({ ...row, id: textOf(row.id) || String(index) }));

const refName = (
  page: RecordPageContextValue,
  catalog: string,
  id: unknown,
): string =>
  textOf(page.bundle.refs?.catalogs?.[catalog]?.[textOf(id)]?.name ?? '');

const flowRows = (rows: readonly Line[]) =>
  rows.map((row) => ({
    key: row.id,
    values: Object.fromEntries(
      ['sequence', 'previousSteps', 'operationId', 'workstationId', 'timeInMins'].map(
        (name) => [name, textOf(row[name])],
      ),
    ),
  }));

const stateOf = (row: Row | undefined): 'completed' | 'inProgress' | 'pending' => {
  const state = textOf(row?.status);
  return state === 'completed' || state === 'inProgress' ? state : 'pending';
};

function useWords() {
  const { t, i18n } = useTranslation();
  return {
    t,
    language: i18n.language,
    text: (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingShort.view.${key}`, options),
    figure: (value: unknown): string =>
      formatAmount(String(Math.round(numberOf(value as string) * 1000) / 1000), i18n.language),
    time: (minutes: number): string =>
      durationText(minutes, {
        hours: t('manufacturingShort.flow.hourUnit'),
        minutes: t('manufacturingShort.flow.minuteUnit'),
      }),
  };
}

export function WorkOrderViewLeft({
  page,
  description,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const { t, language, text, figure, time } = useWords();
  const record = page.bundle.record;
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const noMoney = useNoMoney(description, 'totalOperatingCost');
  const noStock = useFeatureOff('stock');
  const itemId = textOf(record.itemId);
  const operations = linesOf(page, 'operations');
  const done = operations.filter((row) => stateOf(row) === 'completed').length;
  const steps = stepsOfRows(flowRows(operations));
  const remaining = figuresOfSteps(
    steps,
    operations.map((row) =>
      stateOf(row) === 'completed'
        ? 0
        : Math.max(numberOf(row.timeInMins) - numberOf(row.actualOperationTime), 0),
    ),
  ).minutes;
  const orderId = textOf(record.salesOrderId);
  const salesOrder = useListData<{ data: { number?: string } }>(
    `documents/salesOrder/records/${encodeURIComponent(orderId)}`,
    { active: orderId !== '' },
  ).data?.data;
  const bomId = textOf(record.bomId);
  const bom = useListData<{ data: { number?: string } }>(
    `documents/bom/records/${encodeURIComponent(bomId)}`,
    { active: bomId !== '' },
  ).data?.data;
  const end = textOf(record.expectedEndDate).slice(0, 10);
  const money = (value: unknown): string =>
    formatAmount(String(Math.round(numberOf(value as string))), language);
  return (
    <>
      <ItemPicture itemId={itemId} />
      <div data-mfg-made className='grid gap-0.5'>
        <b className='text-xl'>{items.name(itemId) || textOf(record.itemName)}</b>
        <span className='text-13 text-muted-foreground'>
          {text('need', {
            qty: figure(record.qty),
            uom: uoms.name(textOf(record.uomId)),
            done: figure(record.producedQty),
          })}
        </span>
      </div>
      {operations.length ? (
        <div data-mfg-order>
          <b>{text('doneOf', { done, count: operations.length })}</b>
          <span data-mfg-segments aria-hidden>
            {operations.map((row) => (
              <i key={row.id} data-state={stateOf(row)} />
            ))}
          </span>
          {remaining > 0 ? (
            <span className='text-13 text-muted-foreground'>
              {text('fastestLeft', { time: time(remaining) })}
            </span>
          ) : null}
        </div>
      ) : null}
      <ShortFacts>
        <ViewFact
          label={text('end')}
          empty={text('noDay')}
          aside={
            isLate(record) ? (
              <span className='text-destructive'>
                {text('late', { days: daysLate(record) })}
              </span>
            ) : undefined
          }
        >
          {dayText(end)}
        </ViewFact>
        {orderId ? (
          <ViewFact label={text('salesOrder')}>
            <Link className='text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center' to={`/sales/orders/${encodeURIComponent(orderId)}`}>
              {salesOrder?.number ?? text('salesOrder')}
            </Link>
          </ViewFact>
        ) : null}
        {bomId ? (
          <ViewFact label={text('bom')}>
            <Link className='text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center' to={`/manufacturing/boms/${encodeURIComponent(bomId)}`}>
              {bom?.number ?? text('bom')}
            </Link>
          </ViewFact>
        ) : null}
        {noStock ? null : (
          <>
            <ViewFact label={text('from')}>
              {refName(page, 'warehouse', record.sourceWarehouseId)}
            </ViewFact>
            <ViewFact label={text('wip')} secondary>
              {refName(page, 'warehouse', record.wipWarehouseId)}
            </ViewFact>
            <ViewFact label={text('to')}>
              {refName(page, 'warehouse', record.fgWarehouseId)}
            </ViewFact>
          </>
        )}
        {numberOf(record.processLossQty) > 0 ? (
          <ViewFact label={text('loss')}>{figure(record.processLossQty)}</ViewFact>
        ) : null}
        {noMoney ? null : (
          <>
            <ViewFact label={t('manufacturing.workOrder.fields.plannedOperatingCost')} secondary>
              {money(record.plannedOperatingCost)}
            </ViewFact>
            <ViewFact label={t('manufacturing.workOrder.fields.actualOperatingCost')} secondary>
              {money(record.actualOperatingCost)}
            </ViewFact>
          </>
        )}
        <ViewFact label={text('note')} secondary>
          {textOf(record.remarks)}
        </ViewFact>
        <ShortMore />
      </ShortFacts>
    </>
  );
}

export function WorkOrderViewMain({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, text, figure, time } = useWords();
  const record = page.bundle.record;
  const id = textOf(record.id);
  const status = textOf(record.status);
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const operationsRead = useCatalogRows('operation');
  const stations = useCatalogRows('workstation');
  const noStock = useFeatureOff('stock');
  const canCards = useDocumentCan(JOB_CARD_KEY, 'create').can;
  const operations = linesOf(page, 'operations');
  const materials = linesOf(page, 'items');
  const filter = JSON.stringify([{ field: 'workOrderId', op: 'eq', value: id }]);
  const cards = useListData<{ data: { items: readonly Row[] } }>(
    `documents/${JOB_CARD_KEY}/records?limit=100&count=false&filter=${encodeURIComponent(filter)}`,
    { active: operations.length > 0 },
  ).data?.data.items;
  const overview = useListData<{
    data: { shortages: readonly { id: string; itemId: string; short: number }[] };
  }>(`manufacturing/workOrders/${encodeURIComponent(id)}/overview`, {
    active: !['completed', 'closed', 'cancelled'].includes(status),
  }).data?.data;

  const steps = stepsOfRows(flowRows(operations));
  const byId = new Map(operations.map((row) => [row.id, row]));
  const nameOf = (step: FlowStep): string =>
    operationsRead.name(step.values.operationId);
  const figures = figuresOfSteps(steps);
  const running = status !== 'closed' && status !== 'cancelled' && status !== 'paused';

  const card = (step: FlowStep): ReactNode => {
    const row = byId.get(step.key);
    const state = stateOf(row);
    const waiting = step.previous.filter(
      (key) => stateOf(byId.get(key)) !== 'completed',
    );
    const ready = state === 'pending' && waiting.length === 0 && running;
    const mine = (cards ?? []).filter(
      (one) => one.workOrderOperationId === step.key && one.status !== 'cancelled',
    );
    const open = mine.find((one) => one.status !== 'approved') ?? mine[0];
    const to = open
      ? `${JOB_CARD_PATH}/${encodeURIComponent(textOf(open.id))}`
      : canCards
        ? `${JOB_CARD_PATH}/new?source=workOrder:${encodeURIComponent(id)}`
        : undefined;
    const planned = numberOf(row?.timeInMins);
    const spent = numberOf(row?.actualOperationTime);
    const state2 = ready ? 'ready' : state === 'pending' ? 'waiting' : state;
    const body = (
      <>
        <div className='px-[11px] pt-2 pb-1.5'>
          <b className='block truncate text-sm' title={nameOf(step)}>
            {nameOf(step)}
          </b>
          <span className='flex items-center gap-1.5 text-13 text-muted-foreground'>
            <Factory className='size-3.5 shrink-0 max-md:hidden' aria-hidden />
            <span className='min-w-0 flex-1 truncate max-md:whitespace-normal'>
              {stations.name(step.values.workstationId)}
            </span>
            {state === 'completed' ? (
              <span data-mfg-chip='completed' className='max-md:hidden'>{text('done')}</span>
            ) : state2 === 'waiting' ? (
              <span data-mfg-chip='waiting' className='max-md:hidden'>{text('waiting')}</span>
            ) : null}
          </span>
        </div>
        <div className='mt-auto border-t px-[11px] py-1.5 text-13'>
          {state === 'completed' ? (
            <span className='text-muted-foreground'>
              {text('spent', { spent: time(spent), planned: time(planned) })}
            </span>
          ) : state === 'inProgress' ? (
            <span data-mfg-run>
              <span className='flex justify-between gap-2'>
                <b>{text('running')}</b>
                <span className='text-muted-foreground tabular-nums'>
                  {`${time(spent)} / ${time(planned)}`}
                </span>
              </span>
              <i aria-hidden>
                <i style={{ width: `${planned > 0 ? Math.min((spent / planned) * 100, 100) : 0}%` }} />
              </i>
            </span>
          ) : ready && to ? (
            <span data-mfg-start>
              <Play className='size-4' aria-hidden />
              {text('start')}
            </span>
          ) : (
            <span className='text-muted-foreground'>
              {waiting.length > 1
                ? text('waitMany', { count: waiting.length })
                : waiting.length === 1
                  ? text('waitOne', {
                      operation: operationsRead.name(byId.get(waiting[0])?.operationId),
                    })
                  : time(planned)}
            </span>
          )}
        </div>
      </>
    );
    const className = cn(
      'flex h-full flex-col rounded-[10px] border bg-background shadow-xs',
    );
    return to && (ready || state !== 'pending') ? (
      <Link to={to} data-mfg-state={state2} className={className}>
        {body}
      </Link>
    ) : (
      <div data-mfg-state={state2} className={className}>
        {body}
      </div>
    );
  };

  const issued = materials.filter(
    (row) => numberOf(row.transferredQty) < numberOf(row.requiredQty) - 1e-9,
  ).length;
  const has = (name: string): boolean =>
    materials.some((row) => numberOf(row[name]) > 0);
  const columns: DocLineColumn[] = [
    { key: 'item', header: text('material'), role: 'name', width: 'minmax(12rem,1fr)', keepFloor: true },
    { key: 'need', header: text('needed'), role: 'quantity', width: SHORT_WIDTH.qty },
    { key: 'uom', header: text('uom'), role: 'text', width: SHORT_WIDTH.uom },
    ...(noStock
      ? []
      : [{ key: 'issued', header: text('issued'), role: 'text' as const, width: '13rem' }]),
    ...(has('consumedQty')
      ? [{ key: 'used', header: text('used'), role: 'quantity' as const, width: SHORT_WIDTH.qty }]
      : []),
    ...(has('returnedQty')
      ? [{ key: 'returned', header: text('returned'), role: 'quantity' as const, width: SHORT_WIDTH.qty }]
      : []),
    ...(noStock
      ? []
      : [{ key: 'warehouse', header: text('from'), role: 'text' as const, width: SHORT_WIDTH.own }]),
  ];
  const cell = (row: Line, column: DocLineColumn): ReactElement | string => {
    switch (column.key) {
      case 'item': {
        const name = items.name(textOf(row.itemId)) || textOf(row.itemName);
        return (
          <ShortItem itemCode={textOf(row.itemId)} title={name}>
            <span data-short-item-name>{name}</span>
          </ShortItem>
        );
      }
      case 'need':
        return figure(row.requiredQty);
      case 'uom':
        return uoms.name(textOf(row.uomId));
      case 'issued': {
        const need = numberOf(row.requiredQty);
        const got = numberOf(row.transferredQty);
        return (
          <ViewDone
            done={figure(got)}
            left={
              got >= need - 1e-9
                ? text('full')
                : text('rest', { qty: figure(need - got) })
            }
            percent={need > 0 ? Math.min((got / need) * 100, 100) : 0}
          />
        );
      }
      case 'used':
        return figure(row.consumedQty);
      case 'returned':
        return numberOf(row.returnedQty) > 0 ? figure(row.returnedQty) : '';
      case 'warehouse':
        return refName(page, 'warehouse', row.sourceWarehouseId ?? record.sourceWarehouseId);
      default:
        return '';
    }
  };

  return (
    <div data-slot='view-main' className='mfg-short mfg-wo grid min-w-0 content-start gap-4'>
      {overview?.shortages.length ? (
        <div role='status' className='rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm'>
          {overview.shortages.map((row) => (
            <p key={row.id}>
              {text('short', { item: items.name(row.itemId), qty: figure(row.short) })}
            </p>
          ))}
        </div>
      ) : null}
      {operations.length ? (
        <section className='min-w-0'>
          <ShortToolbar
            title={t('manufacturingShort.flow.title')}
            count={text('doneOfShort', {
              done: operations.filter((row) => stateOf(row) === 'completed').length,
              count: operations.length,
            })}
          >
            {figures.straight ? null : (
              <span className='ml-auto flex items-center gap-2 text-13 text-muted-foreground max-md:hidden'>
                <i aria-hidden className='h-0.5 w-6 rounded bg-primary' />
                {t('manufacturingShort.flow.critical')}
              </span>
            )}
          </ShortToolbar>
          <FlowCanvas
            steps={steps}
            sizes={RUN_SIZES}
            renderCard={card}
            critical={figures.straight ? undefined : figures.edges}
            nameOf={nameOf}
            label={t('manufacturingShort.flow.title')}
          />
        </section>
      ) : null}
      <section className='min-w-0'>
        <ShortToolbar
          title={text('materials')}
          count={
            issued && !noStock
              ? text('kindsLeft', { count: materials.length, left: issued })
              : text('kinds', { count: materials.length })
          }
        />
        <ShortTable>
          <DocLines<Line>
            mode='view'
            short
            shortCardColumns={['need', 'issued']}
            tableId={`${WORK_ORDER_KEY}.view`}
            rows={materials}
            columns={columns}
            renderCell={(row, column) => cell(row, column)}
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={(row) => items.name(textOf(row.itemId)) || textOf(row.itemName)}
          />
        </ShortTable>
      </section>
    </div>
  );
}
