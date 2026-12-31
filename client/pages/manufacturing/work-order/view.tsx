/**
 * A started (or closed) work order in a project of short forms (`xem-lenh`): what is made and how far at the left; the operations as
 * the diagram they are and the materials at the right.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Factory, Play, ShoppingCart } from 'lucide-react';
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
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { useIsMobile } from '#hooks/use-mobile';

import { upToWhole } from '../whole.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { WorkerView } from './worker.js';
import { progressOf } from '../job-card/progress.js';
import { FlowCanvas, RUN_SIZES } from '../flow/canvas.js';
import {
  durationText,
  figuresOfSteps,
  stepsOfRows,
  type FlowStep,
} from '../flow/model.js';
import { JOB_CARD_KEY, JOB_CARD_PATH } from '../job-card/model.js';
import { useStartRun } from '../job-card/use-start-run.js';
import { useNoMoney } from '../price-group.js';
import { isMultiRecord } from './multi-model.js';
import { MultiViewLeft, MultiViewMain } from './multi-view.js';
import { MadeHead } from '../short/parts.js';
// The left column is drawn outside `.mfg-short`: the sheet is imported by `parts.tsx`.
import {
  daysLate,
  isLate,
  WORKING_STATUSES,
  WORK_ORDER_KEY,
  operationsDone,
  worksOnPhone,
} from './model.js';
import type { WorkOrderOverview } from './overview.js';
import { usePaperLines } from './paper-line.js';
import type { DocumentTypeDescription } from '#components/document-list';
import { useDurationWords } from '../flow/words.js';
import { BuyCell, useBuyForOrder, useMayBuy, type DraftAsk } from './buy.js';
import { useWorkStock } from '../../../project/dtvina/work-order/use-work-stock.js';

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
      [
        'sequence',
        'previousSteps',
        'operationId',
        'workstationId',
        'timeInMins',
      ].map((name) => [name, textOf(row[name])]),
    ),
  }));

const stateOf = (
  row: Row | undefined,
): 'completed' | 'inProgress' | 'pending' => {
  const state = textOf(row?.status);
  return state === 'completed' || state === 'inProgress' ? state : 'pending';
};

function useWords() {
  const { t, i18n } = useTranslation();
  const durationWords = useDurationWords();
  return {
    t,
    language: i18n.language,
    text: (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingShort.view.${key}`, options),
    figure: (value: unknown): string =>
      formatAmount(
        String(Math.round(numberOf(value) * 1000) / 1000),
        i18n.language,
      ),
    time: (minutes: number): string => durationText(minutes, durationWords),
    boxTime: (minutes: number): string =>
      // A step's box holds one line: the hours, without the working days.
      durationText(minutes, { ...durationWords, days: undefined }),
  };
}

export function WorkOrderViewLeft(props: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly work?: WorkOrderOverview['work'];
  readonly papers?: WorkOrderOverview['papers'];
}): ReactElement {
  return isMultiRecord(props.page.bundle.record) ? (
    <MultiViewLeft page={props.page} work={props.work} papers={props.papers} />
  ) : (
    <ItemViewLeft {...props} />
  );
}

/** The order of one item. */
function ItemViewLeft({
  page,
  description,
  work,
  papers,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly work?: WorkOrderOverview['work'];
  readonly papers?: WorkOrderOverview['papers'];
}): ReactElement {
  const { t, language, text, figure, time } = useWords();
  const record = page.bundle.record;
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const noMoney = useNoMoney(description, 'totalOperatingCost');
  const noStock = useFeatureOff('stock');
  // Project edition: dtvina, the road over the page says how far each paper is, who has it and the order it is for.
  const road = useFeatureOff('dtvPapers');
  const paperLines = usePaperLines(
    work,
    papers,
    uoms.name(textOf(record.uomId)).toLocaleLowerCase(),
  );
  const itemId = textOf(record.itemId);
  const operations = linesOf(page, 'operations');
  const done = operations.filter((row) => stateOf(row) === 'completed').length;
  const steps = stepsOfRows(flowRows(operations));
  const remaining = figuresOfSteps(
    steps,
    operations.map((row) =>
      stateOf(row) === 'completed'
        ? 0
        : Math.max(
            numberOf(row.timeInMins) - numberOf(row.actualOperationTime),
            0,
          ),
    ),
  ).minutes;
  const orderId = textOf(record.salesOrderId);
  // A paper the person may not read, or whose read failed, drops its line: a waiting bar stands only while it loads.
  const salesOrderRead = useListData<{ data: { number?: string } }>(
    `documents/salesOrder/records/${encodeURIComponent(orderId)}`,
    { active: !road && orderId !== '' },
  );
  const salesOrder = salesOrderRead.data?.data;
  const bomId = textOf(record.bomId);
  // A storekeeper reads a work order but not the bill of materials.
  const seesBom = useDocumentCan('bom', 'view').can;
  const bomRead = useListData<{ data: { number?: string } }>(
    `documents/bom/records/${encodeURIComponent(bomId)}`,
    { active: seesBom && bomId !== '' },
  );
  const bom = bomRead.data?.data;
  const end = textOf(record.expectedEndDate).slice(0, 10);
  const money = (value: unknown): string =>
    formatAmount(String(Math.round(numberOf(value))), language);
  return (
    <>
      <MadeHead itemId={itemId}>
        <div data-mfg-made className='grid gap-0.5'>
          <b className='text-xl'>
            {items.name(itemId) || textOf(record.itemName)}
          </b>
          <span className='text-13 text-muted-foreground'>
            {text('need', {
              qty: figure(record.qty),
              uom: uoms.name(textOf(record.uomId)),
              done: figure(record.producedQty),
            })}
          </span>
        </div>
      </MadeHead>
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
      {/* Outside the folding facts: on a phone it says why a button is missing from the foot. */}
      {!road &&
      (WORKING_STATUSES as readonly string[]).includes(textOf(record.status))
        ? paperLines.map((line) => (
            // One shape for both, at any width: the label, the state, then who and when, all from the left.
            <div
              key={line.key}
              data-slot='work-holder'
              className='grid gap-0.5 rounded-xl border bg-card px-3 py-2.5 text-sm'
            >
              <span className='text-muted-foreground'>
                {t(`manufacturingScreens.workOrder.create.${line.key}`)}
              </span>
              <b
                className={
                  line.done
                    ? 'text-(--status-success)'
                    : 'text-tone-amber-foreground'
                }
              >
                {line.value}
              </b>
              {line.by ? (
                <span className='text-13 text-muted-foreground'>{line.by}</span>
              ) : null}
            </div>
          ))
        : null}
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
        {!road && orderId && !salesOrderRead.error ? (
          <ViewFact label={text('salesOrder')}>
            <Link
              className='text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
              to={`/sales/orders/${encodeURIComponent(orderId)}`}
            >
              {salesOrder?.number ?? (
                <Skeleton className='inline-block h-4 w-28 align-middle' />
              )}
            </Link>
          </ViewFact>
        ) : null}
        {bomId && seesBom && !bomRead.error ? (
          <ViewFact label={text('bom')}>
            <Link
              className='text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
              to={`/manufacturing/boms/${encodeURIComponent(bomId)}`}
            >
              {bom?.number ?? (
                <Skeleton className='inline-block h-4 w-28 align-middle' />
              )}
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
          <ViewFact label={text('loss')}>
            {figure(record.processLossQty)}
          </ViewFact>
        ) : null}
        {noMoney ? null : (
          <>
            <ViewFact
              label={t('manufacturing.workOrder.fields.plannedOperatingCost')}
              secondary
            >
              {money(record.plannedOperatingCost)}
            </ViewFact>
            <ViewFact
              label={t('manufacturing.workOrder.fields.actualOperatingCost')}
              secondary
            >
              {money(record.actualOperatingCost)}
            </ViewFact>
          </>
        )}
        <ViewFact label={text('note')} secondary>
          {textOf(record.remarks)}
        </ViewFact>
        <ShortMore title={t('manufacturingShort.view.info')} />
      </ShortFacts>
    </>
  );
}

export function WorkOrderViewMain({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  return isMultiRecord(page.bundle.record) ? (
    <MultiViewMain page={page} />
  ) : (
    <ItemViewMain page={page} />
  );
}

function ItemViewMain({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, text, figure, boxTime } = useWords();
  const record = page.bundle.record;
  const id = textOf(record.id);
  const status = textOf(record.status);
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const seesSteps = useDocumentCan('operation', 'view').can;
  const seesStations = useDocumentCan('workstation', 'view').can;
  const operationRows = useCatalogRows('operation', seesSteps);
  const stationRows = useCatalogRows('workstation', seesStations);
  // The record carries the names it shows: whoever may not view the two catalogs (a storekeeper) still reads them.
  const operationName = (of: unknown): string =>
    operationRows.name(of) || refName(page, 'operation', of);
  const stationName = (of: unknown): string =>
    stationRows.name(of) || refName(page, 'workstation', of);
  const noStock = useFeatureOff('stock');
  const canCards = useDocumentCan(JOB_CARD_KEY, 'create').can;
  // Project edition: dtvina, the pages of job cards are closed: a box opens nothing and begins no run ("Ghi sản lượng").
  const noCards = useFeatureOff('dtvPapers');
  const starter = useStartRun();
  const phone = useIsMobile();
  const works = useDocumentCan(JOB_CARD_KEY, 'update').can;
  // A confirmed order short of material: what is left to buy, with what was already asked taken off.
  // Project edition: dtvina, one button over the page asks for all of it, and each material says what the warehouse holds.
  const mayBuy = useMayBuy() && !noCards;
  const stock = useWorkStock(page);
  const off = useFeatureOff('materialRequests');
  // Whoever sees the order reads what is already asked for; only who may ask is offered to (#270).
  const buys = !off && ['approved', 'active'].includes(status);
  const buy = useBuyForOrder();
  const toBuy = useListData<{
    data: readonly {
      itemId: string;
      qty: number;
      draft?: DraftAsk;
      sent?: DraftAsk;
    }[];
  }>(`manufacturing/workOrders/${encodeURIComponent(id)}/toBuy`, {
    active: buys,
    scopes: ['documents/materialRequest', `documents/${WORK_ORDER_KEY}`],
  }).data?.data;
  const draftOf = (itemId: unknown): DraftAsk | undefined =>
    (toBuy ?? []).find((row) => row.itemId === itemId)?.draft;
  const sentOf = (itemId: unknown): DraftAsk | undefined =>
    (toBuy ?? []).find((row) => row.itemId === itemId)?.sent;
  const buyOf = (itemId: unknown): number =>
    // A draft the person may open is added to there, not written again.
    !mayBuy || draftOf(itemId)?.id
      ? 0
      : (toBuy ?? [])
          .filter((row) => row.itemId === itemId)
          .reduce((sum, row) => sum + row.qty, 0);
  const operations = linesOf(page, 'operations');
  const materials = linesOf(page, 'items');
  const materialCount = new Set(materials.map((row) => textOf(row.itemId)))
    .size;
  const filter = JSON.stringify([
    { field: 'workOrderId', op: 'eq', value: id },
  ]);
  const cards = useListData<{ data: { items: readonly Row[] } }>(
    `documents/${JOB_CARD_KEY}/records?limit=100&count=false&filter=${encodeURIComponent(filter)}`,
    { active: operations.length > 0, scopes: [`documents/${JOB_CARD_KEY}`] },
  ).data?.data.items;
  const steps = stepsOfRows(flowRows(operations));
  const byId = new Map(operations.map((row) => [row.id, row]));
  const nameOf = (step: FlowStep): string =>
    operationName(step.values.operationId);
  const figures = figuresOfSteps(steps);
  // Not confirmed yet: nothing runs and nothing has been issued.
  const confirmed = !['draft', 'review', 'returned'].includes(status);
  const running =
    confirmed && !['closed', 'cancelled', 'paused'].includes(status);

  const card = (step: FlowStep): ReactNode => {
    const row = byId.get(step.key);
    const mine = (cards ?? []).filter(
      (one) =>
        one.workOrderOperationId === step.key && one.status !== 'cancelled',
    );
    // The card being worked; else the confirmed one that left some (its page carries on with it), else any.
    const open =
      mine.find((one) => one.status !== 'approved') ??
      mine.find((one) => numberOf(one.pendingQty) > 0) ??
      mine[0];
    const progress = progressOf(
      step.previous.map((key) => byId.get(key)),
      row,
      numberOf(record.qty),
    );
    // The row says "in progress" only once a run has ended; the card with a run open or paused says it at once.
    const stored = stateOf(row);
    const state =
      stored === 'pending' &&
      (['inProgress', 'onHold'].includes(textOf(open?.workStatus)) ||
        progress.done + progress.lost > 0)
        ? 'inProgress'
        : stored;
    // Waits only while the operations before have handed nothing over.
    const waiting =
      progress.available > 0
        ? []
        : step.previous.filter((key) => stateOf(byId.get(key)) !== 'completed');
    const ready = state === 'pending' && waiting.length === 0 && running;
    // Under way with no card being worked: what is left.
    const lacks =
      state === 'inProgress' &&
      !['inProgress', 'onHold'].includes(textOf(open?.workStatus));
    const to = noCards
      ? undefined
      : open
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
          <b
            className='block truncate text-sm max-md:whitespace-normal'
            title={nameOf(step)}
          >
            {nameOf(step)}
          </b>
          <span className='flex items-center gap-1.5 text-13 text-muted-foreground'>
            <Factory className='size-3.5 shrink-0 max-md:hidden' aria-hidden />
            <span className='min-w-0 flex-1 truncate max-md:whitespace-normal'>
              {stationName(step.values.workstationId)}
            </span>
            {state === 'completed' ? (
              <span data-mfg-chip='completed' className='max-md:hidden'>
                {text('done')}
              </span>
            ) : state2 === 'waiting' && confirmed ? (
              <span data-mfg-chip='waiting' className='max-md:hidden'>
                {text('waiting')}
              </span>
            ) : null}
          </span>
        </div>
        <div className='mt-auto border-t px-[11px] py-1.5 text-13'>
          {state === 'completed' ? (
            <span className='text-muted-foreground'>
              {text('spent', {
                spent: boxTime(spent),
                planned: boxTime(planned),
              })}
            </span>
          ) : lacks && progress.remaining > 0 ? (
            <b className='text-(--status-warning)'>
              {progress.available > 0
                ? t('manufacturingShort.worker.restQty', {
                    qty: figure(progress.remaining),
                    uom: uoms.name(textOf(record.uomId)),
                  })
                : t('manufacturingShort.worker.waitsBefore', {
                    qty: figure(progress.remaining),
                    uom: uoms.name(textOf(record.uomId)),
                    operation: waiting
                      .map((key) => operationName(byId.get(key)?.operationId))
                      .join(', '),
                  })}
            </b>
          ) : state === 'inProgress' ? (
            <span data-mfg-run>
              <span className='flex flex-wrap justify-between gap-x-2'>
                <b className='whitespace-nowrap'>
                  {text(open?.workStatus === 'onHold' ? 'paused' : 'running')}
                </b>
                <span className='whitespace-nowrap text-muted-foreground tabular-nums'>
                  {`${boxTime(spent)} / ${boxTime(planned)}`}
                </span>
              </span>
              <i aria-hidden>
                <i
                  style={{
                    width: `${planned > 0 ? Math.min((spent / planned) * 100, 100) : 0}%`,
                  }}
                />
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
                      operation: operationName(
                        byId.get(waiting[0])?.operationId,
                      ),
                    })
                  : boxTime(planned)}
            </span>
          )}
        </div>
      </>
    );
    const className = cn(
      'flex h-full flex-col rounded-[10px] border bg-background shadow-xs',
    );
    // "Bắt đầu" begins the run there and then; the card is opened once it runs.
    if (ready && open && to)
      return (
        <button
          type='button'
          data-mfg-state={state2}
          className={cn(className, 'w-full text-left')}
          disabled={starter.busy !== ''}
          onClick={() =>
            void starter
              .start(textOf(open.id))
              .then((done) => done && page.reload())
          }
        >
          {body}
        </button>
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
  const buyable = materials.filter((row) => buyOf(row.itemId) > 0).length;
  const drafted = materials.some(
    (row) => draftOf(row.itemId) || sentOf(row.itemId),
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
      key: 'need',
      header: text('needed'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
    },
    { key: 'uom', header: text('uom'), role: 'text', width: SHORT_WIDTH.uom },
    ...(noStock || !confirmed
      ? []
      : [
          {
            key: 'issued',
            header: text('issued'),
            role: 'text' as const,
            width: '13rem',
          },
        ]),
    ...(has('consumedQty')
      ? [
          {
            key: 'used',
            header: text('used'),
            role: 'quantity' as const,
            width: SHORT_WIDTH.qty,
          },
        ]
      : []),
    ...(has('returnedQty')
      ? [
          {
            key: 'returned',
            header: text('returned'),
            role: 'quantity' as const,
            width: SHORT_WIDTH.qty,
          },
        ]
      : []),
    ...(noStock
      ? []
      : [
          {
            key: 'warehouse',
            header: text('from'),
            role: 'text' as const,
            width: SHORT_WIDTH.own,
          },
        ]),
    ...(buys && (buyable || drafted)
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
        const need = upToWhole(
          numberOf(row.requiredQty),
          uoms.byId.get(textOf(row.uomId)),
        );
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
      case 'buy': {
        const qty = buyOf(row.itemId);
        const draft = draftOf(row.itemId);
        const sent = sentOf(row.itemId);
        const uom = uoms.name(textOf(row.stockUomId ?? row.uomId));
        const ask =
          qty > 0 ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='h-6 border-destructive/40 px-2 text-xs text-destructive pointer-coarse:h-11'
              onClick={() => void buy(id, [textOf(row.itemId)])}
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
        ) : (
          ''
        );
      }
      case 'warehouse':
        return refName(
          page,
          'warehouse',
          row.sourceWarehouseId ?? record.sourceWarehouseId,
        );
      default:
        return '';
    }
  };

  const whole = (
    <div
      data-slot='view-main'
      className='mfg-short mfg-wo grid min-w-0 content-start gap-6 [&>section]:grid [&>section]:content-start [&>section]:gap-3'
    >
      {operations.length ? (
        <section className='min-w-0'>
          <ShortToolbar
            title={t('manufacturingShort.flow.title')}
            count={text('doneOfShort', {
              done: operations.filter((row) => stateOf(row) === 'completed')
                .length,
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
            issued && !noStock && confirmed
              ? (stock.count ??
                text('kindsLeft', { count: materialCount, left: issued }))
              : text('kinds', { count: materialCount })
          }
        >
          {buys && buyable > 1 ? (
            <Button
              type='button'
              variant='outline'
              className='border-destructive/40 px-3 text-destructive pointer-coarse:h-11'
              onClick={() => void buy(id)}
            >
              <ShoppingCart data-icon='inline-start' />
              {t('manufacturingShort.buy.all', { count: buyable })}
            </Button>
          ) : null}
        </ShortToolbar>
        <ShortTable>
          <DocLines<Line>
            mode='view'
            short
            shortCardColumns={['need', 'issued', 'buy']}
            tableId={`${WORK_ORDER_KEY}.view`}
            rows={materials}
            columns={columns}
            renderCell={(row, column) =>
              stock.cell(row, column.key, cell(row, column))
            }
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={(row) =>
              items.name(textOf(row.itemId)) || textOf(row.itemName)
            }
          />
        </ShortTable>
      </section>
    </div>
  );
  // Nothing of the person's on the work screen (no right on a job card, or every operation done): the order itself.
  if (
    !phone ||
    !works ||
    operationsDone(record) ||
    !worksOnPhone(record, operations.length)
  )
    return whole;
  return (
    <WorkerView
      orderId={id}
      orderQty={numberOf(record.qty)}
      orderNumber={textOf(record.number)}
      orderUom={uoms.name(textOf(record.uomId))}
      steps={steps}
      rows={byId}
      cards={cards}
      names={{
        operation: (value) => operationName(textOf(value)),
        station: (value) => stationName(textOf(value)),
        uom: (value) => uoms.name(textOf(value)),
      }}
      running={running}
      whole={whole}
      onChanged={page.reload}
    />
  );
}
