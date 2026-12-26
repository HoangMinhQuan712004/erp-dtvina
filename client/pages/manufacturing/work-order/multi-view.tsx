/**
 * A confirmed work order of several items (mock `tc-2`): the goods and what is shared by them at the left; how far each good is at
 * each operation, the operations they go through together and the materials of the whole order at the right.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Pause, Play, SquarePen } from 'lucide-react';
import {
  useContext,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { ItemThumb } from '#components/item-photo';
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
import { Button } from '#components/ui/button';
import { useIsMobile } from '#hooks/use-mobile';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { upToWhole } from '../whole.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { FlowCanvas, type FlowSizes } from '../flow/canvas.js';
import type { FlowStep } from '../flow/model.js';
import { JOB_CARD_KEY } from '../job-card/model.js';
import { HeaderStepContext } from './header-step.js';
import { daysLate, isLate, WORKING_STATUSES, WORK_ORDER_KEY } from './model.js';
import {
  currentStep,
  mergedSteps,
  oneUnit,
  partsOf,
  rowsOf,
  stepTotals,
  type Row,
} from './multi-model.js';
import { GoodCard } from './multi-card.js';
import { useSharedRun } from './multi-run.js';
import { OutputSheet } from './multi-sheets.js';
import type { WorkOrderOverview } from './overview.js';
import { usePaperLines } from './paper-line.js';

const CARD_SIZES: FlowSizes = { width: 252, height: 170, gapX: 58, gapY: 26 };

function useWords() {
  const { t, i18n } = useTranslation();
  const uoms = useCatalogRows('uom');
  return {
    t,
    words: (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingScreens.multi.${key}`, options),
    view: (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingShort.view.${key}`, options),
    figure: (value: unknown): string =>
      formatAmount(
        String(Math.round(numberOf(value) * 1000) / 1000),
        i18n.language,
      ),
    uomName: (id: unknown): string => uoms.name(textOf(id)),
    uomRow: (id: unknown) => uoms.byId.get(textOf(id)),
  };
}

const refName = (
  page: RecordPageContextValue,
  catalog: string,
  id: unknown,
): string =>
  textOf(page.bundle.refs?.catalogs?.[catalog]?.[textOf(id)]?.name ?? '');

/** "3 loại khay" when one group holds them all, else "3 mặt hàng". */
function useTitle(products: readonly Row[]): string {
  const { words } = useWords();
  const items = useCatalogRows('item');
  // Not everyone may read the item groups; without them the title only counts the items.
  const groups = useCatalogRows(
    'itemGroup',
    useDocumentCan('itemGroup', 'view').can,
  );
  const top = (id: unknown): string => {
    let group = groups.byId.get(textOf(items.byId.get(textOf(id))?.itemGroup));
    for (let depth = 0; group && depth < 20; depth += 1) {
      const parent = groups.byId.get(textOf(group.parentItemGroup));
      if (!parent || !textOf(parent.parentItemGroup)) break;
      group = parent;
    }
    return textOf(group?.name);
  };
  const names = new Set(products.map((row) => top(row.itemId)));
  const name = names.size === 1 ? [...names][0] : '';
  return name
    ? words('kindsOf', {
        count: products.length,
        group: name.toLocaleLowerCase(),
      })
    : words('itemCount', { count: products.length });
}

export function MultiViewLeft({
  page,
  work,
  papers,
}: {
  readonly page: RecordPageContextValue;
  readonly work?: WorkOrderOverview['work'];
  readonly papers?: WorkOrderOverview['papers'];
}): ReactElement {
  const { t, words, view, figure, uomName } = useWords();
  const record = page.bundle.record;
  const items = useCatalogRows('item');
  const noStock = useFeatureOff('stock');
  const products = rowsOf(record, 'products');
  const title = useTitle(products);
  const uom = oneUnit(products);
  const done = products.filter(
    (row) =>
      numberOf(row.producedQty) + numberOf(row.processLossQty) >=
      numberOf(row.qty) - 1e-9,
  ).length;
  const working = (WORKING_STATUSES as readonly string[]).includes(
    textOf(record.status),
  );
  const paperLines = usePaperLines(
    work,
    papers,
    uom ? uomName(uom).toLocaleLowerCase() : '',
  );
  const orders = [
    ...new Map(
      products
        .flatMap(partsOf)
        .map((part) => [part.orderId, part.number] as const),
    ),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const holder = (key: string, held: ReactNode, tone: string): ReactElement => (
    <div
      data-slot='work-holder'
      className='grid w-full gap-0.5 self-start rounded-xl border bg-card px-3 py-2.5 text-sm'
    >
      <span className='text-muted-foreground'>
        {t(`manufacturingScreens.workOrder.create.${key}`)}
      </span>
      <b className={tone}>{held}</b>
    </div>
  );
  return (
    <>
      <div
        data-slot='multi-head'
        className='grid gap-3 max-md:grid-cols-[auto_minmax(0,1fr)] max-md:items-center'
      >
        <div
          className={cn(
            'grid gap-2 max-md:flex max-md:gap-1',
            products.length > 3
              ? 'grid-cols-[repeat(4,minmax(0,84px))]'
              : 'grid-cols-[repeat(3,minmax(0,84px))]',
          )}
        >
          {products.slice(0, 3).map((row, index) => {
            const picture = items.byId.get(textOf(row.itemId))?.imageFileId;
            return (
              <ItemThumb
                key={textOf(row.id)}
                itemId={textOf(row.itemId)}
                fileId={typeof picture === 'string' ? picture : null}
                size={84}
                className={cn(
                  'aspect-square h-auto! w-full! rounded-xl max-md:w-11! max-md:rounded-lg',
                  // Beside the name of a phone there is room for two pictures.
                  index > 1 && 'max-md:hidden',
                )}
              />
            );
          })}
          {products.length > 3 ? (
            <span className='grid aspect-square place-items-center rounded-xl border bg-muted text-base font-semibold text-muted-foreground max-md:hidden'>
              +{products.length - 3}
            </span>
          ) : null}
        </div>
        <div className='grid gap-0.5'>
          <b className='text-xl'>{title}</b>
          <span className='text-13 text-muted-foreground'>
            {uom
              ? view('need', {
                  qty: figure(record.qty),
                  uom: uomName(uom).toLocaleLowerCase(),
                  done: figure(record.producedQty),
                })
              : words('doneItems', { done, count: products.length })}
          </span>
        </div>
      </div>
      {working && !noStock
        ? paperLines.map((line) => (
            <div key={line.key} className='contents'>
              {holder(
                line.key,
                <>
                  {line.value}
                  {line.by ? (
                    <span className='block text-13 font-normal text-muted-foreground'>
                      {line.by}
                    </span>
                  ) : null}
                </>,
                line.done
                  ? 'text-(--status-success)'
                  : 'text-tone-amber-foreground',
              )}
            </div>
          ))
        : null}
      <ShortFacts>
        <ViewFact
          label={view('end')}
          empty={view('noDay')}
          aside={
            isLate(record) ? (
              <span className='text-destructive'>
                {view('late', { days: daysLate(record) })}
              </span>
            ) : undefined
          }
        >
          {dayText(textOf(record.expectedEndDate).slice(0, 10))}
        </ViewFact>
        {orders.length ? (
          <ViewFact label={view('salesOrder')}>
            <span className='grid gap-1'>
              {orders.map(([id, number]) => (
                <Link
                  key={id}
                  className='text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                  to={`/sales/orders/${encodeURIComponent(id)}`}
                >
                  {number}
                </Link>
              ))}
            </span>
          </ViewFact>
        ) : null}
        {noStock ? null : (
          <>
            <ViewFact label={view('from')} secondary>
              {refName(page, 'warehouse', record.sourceWarehouseId)}
            </ViewFact>
            <ViewFact label={view('wip')} secondary>
              {refName(page, 'warehouse', record.wipWarehouseId)}
            </ViewFact>
            <ViewFact label={view('to')}>
              {refName(page, 'warehouse', record.fgWarehouseId)}
            </ViewFact>
          </>
        )}
        <ViewFact label={view('note')} secondary>
          {textOf(record.remarks)}
        </ViewFact>
        <ShortMore title={t('manufacturingShort.view.info')} />
      </ShortFacts>
    </>
  );
}

type Line = Row & { readonly id: string };

const asLines = (rows: readonly Row[]): Line[] =>
  rows.map((row, index) => ({ ...row, id: textOf(row.id) || String(index) }));

export function MultiViewMain({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, words, view, figure, uomName, uomRow } = useWords();
  const record = page.bundle.record;
  const status = textOf(record.status);
  const items = useCatalogRows('item');
  const operationRows = useCatalogRows(
    'operation',
    useDocumentCan('operation', 'view').can,
  );
  const stationRows = useCatalogRows(
    'workstation',
    useDocumentCan('workstation', 'view').can,
  );
  const noStock = useFeatureOff('stock');
  const canWrite = useDocumentCan(JOB_CARD_KEY, 'create').can;
  const [writing, setWriting] = useState<FlowStep>();
  const products = asLines(rowsOf(record, 'products'));
  const materials = asLines(rowsOf(record, 'items'));
  const merged = mergedSteps(record);
  const { steps, rowOf } = merged;
  const confirmed = !['draft', 'review', 'returned'].includes(status);
  const running =
    confirmed &&
    !['closed', 'cancelled', 'paused', 'completed'].includes(status);
  const nameOf = (step: FlowStep): string =>
    operationRows.name(step.values.operationId) ||
    refName(page, 'operation', step.values.operationId);
  const stationName = (step: FlowStep): string =>
    stationRows.name(step.values.workstationId) ||
    refName(page, 'workstation', step.values.workstationId);
  const uom = oneUnit(products);
  // The sheet's first field takes the cursor once it is drawn (not a phone's: its keyboard would cover the sheet).
  useEffect(() => {
    if (!writing || !window.matchMedia('(pointer: fine)').matches) return;
    const timer = window.setTimeout(
      () => document.getElementById('multi-output-first')?.focus(),
      80,
    );
    return () => window.clearTimeout(timer);
  }, [writing]);

  const totals = (step: FlowStep) => stepTotals(record, merged, step);
  const current = currentStep(record);
  const headerStep = useContext(HeaderStepContext);
  const phone = useIsMobile();
  const run = useSharedRun(textOf(record.id), running && steps.length > 0);
  const qty = products.reduce((sum, row) => sum + numberOf(row.qty), 0);

  // "Bắt đầu" and "Tạm dừng" of the run the items share.
  const runButton = (step: FlowStep, open: boolean): ReactNode => {
    const sequence = numberOf(merged.rowOf(step, products[0])?.sequence);
    const state = run.stateOf(sequence);
    const label =
      state === 'running' ? 'pause' : state === 'paused' ? 'resume' : 'start';
    const Icon = state === 'running' ? Pause : Play;
    return (
      <Button
        type='button'
        variant='outline'
        size='icon'
        className='shrink-0 pointer-coarse:size-11'
        aria-label={`${words(label)} ${nameOf(step)}`}
        title={words(label)}
        disabled={run.busy || (!open && state !== 'running')}
        onClick={() =>
          void run.press(sequence, state === 'running' ? 'pause' : 'start')
        }
      >
        <Icon />
      </Button>
    );
  };

  const card = (step: FlowStep): ReactNode => {
    const at = totals(step);
    const percent = qty > 0 ? Math.min((at.done / qty) * 100, 100) : 0;
    return (
      <div
        className={cn(
          'flex h-full flex-col gap-1 rounded-xl border bg-background p-3.5 shadow-xs',
          current?.key === step.key && 'border-primary',
        )}
      >
        <b className='block truncate text-sm' title={nameOf(step)}>
          {nameOf(step)}
        </b>
        <span className='block truncate text-13 text-muted-foreground'>
          {stationName(step)}
        </span>
        <span className='flex items-baseline gap-1.5'>
          <b className='text-lg tabular-nums'>{figure(at.done)}</b>
          <span className='text-13 text-muted-foreground'>
            {uom
              ? words('ofTotal', {
                  qty: figure(qty),
                  uom: uomName(uom).toLocaleLowerCase(),
                })
              : words('ofPlain', { qty: figure(qty) })}
          </span>
        </span>
        <span aria-hidden className='h-1 overflow-hidden rounded-full bg-muted'>
          <i
            className={cn(
              'block h-full rounded-full',
              at.finished ? 'bg-(--status-success)' : 'bg-(--status-warning)',
            )}
            style={{ width: `${percent}%` }}
          />
        </span>
        {running && canWrite && !at.finished ? (
          <span className='mt-auto flex gap-2'>
            {runButton(step, at.open)}
            <Button
              type='button'
              // On a phone the solid "Ghi sản lượng" stands at the foot of the screen.
              variant={
                current?.key === step.key && !phone && !headerStep
                  ? 'default'
                  : 'outline'
              }
              className='min-w-0 flex-1 pointer-coarse:h-11'
              disabled={!at.open}
              onClick={() => setWriting(step)}
            >
              <SquarePen data-icon='inline-start' />
              {words('report')}
            </Button>
          </span>
        ) : at.finished ? (
          <span className='mt-auto text-13 font-semibold text-(--status-success)'>
            {view('done')}
          </span>
        ) : null}
      </div>
    );
  };

  const nameCell = (
    itemId: unknown,
    name: string,
    under?: string,
  ): ReactElement => (
    <ShortItem itemCode={textOf(itemId)} title={name}>
      <span className='grid min-w-0'>
        <span data-short-item-name>{name}</span>
        {under ? (
          <span className='text-13 font-normal text-muted-foreground'>
            {under}
          </span>
        ) : null}
      </span>
    </ShortItem>
  );
  // What was spoiled is not made again: it counts towards what was wanted (#220).
  const amountCell = (made: number, wanted: number, lost = 0): ReactElement => {
    const left = Math.max(wanted - made - lost, 0);
    return (
      <ViewDone
        done={figure(made)}
        left={
          left > 1e-9
            ? view('rest', { qty: figure(left) })
            : lost > 0
              ? view('fullLost', { qty: figure(lost) })
              : view('full')
        }
        percent={
          wanted > 0 ? Math.min(((wanted - left) / wanted) * 100, 100) : 0
        }
      />
    );
  };
  const partsText = (product: Row): string | undefined => {
    const parts = partsOf(product);
    return parts.length > 1
      ? words(parts.length === 2 ? 'twoOrders' : 'manyOrders', {
          count: parts.length,
          list: parts.map((part) => figure(part.qty)).join(words('and')),
        })
      : undefined;
  };

  const lostOf = (product: Row): number =>
    steps.length
      ? steps.reduce(
          (sum, step) => sum + numberOf(rowOf(step, product)?.processLossQty),
          0,
        )
      : numberOf(product.processLossQty);

  const productColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: words('item'),
      role: 'name',
      width: 'minmax(14rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'need',
      header: words('toMake'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
    },
    { key: 'uom', header: view('uom'), role: 'text', width: SHORT_WIDTH.uom },
    ...(confirmed
      ? [
          ...steps.map((step): DocLineColumn => ({
            key: `step:${step.key}`,
            header: nameOf(step),
            role: 'text',
            width: '9.5rem',
            wrapHeader: true,
          })),
          {
            key: 'lost',
            header: words('lost'),
            role: 'quantity' as const,
            width: '5rem',
          },
          {
            key: 'received',
            header: words('received'),
            role: 'text' as const,
            width: '9.5rem',
            wrapHeader: true,
          },
        ]
      : []),
  ];
  const productCell = (
    row: Line,
    column: DocLineColumn,
  ): ReactElement | string => {
    switch (column.key) {
      case 'item':
        return nameCell(row.itemId, textOf(row.itemName), partsText(row));
      case 'need':
        return figure(row.qty);
      case 'uom':
        return uomName(row.uomId);
      case 'lost': {
        const lost = lostOf(row);
        return (
          <span
            className={cn(
              lost > 0
                ? 'font-semibold text-destructive'
                : 'text-muted-foreground',
            )}
          >
            {figure(lost)}
          </span>
        );
      }
      case 'received':
        return amountCell(
          numberOf(row.producedQty),
          numberOf(row.qty),
          lostOf(row),
        );
      default: {
        const step = steps.find((one) => `step:${one.key}` === column.key);
        if (!step) return '';
        return amountCell(
          numberOf(rowOf(step, row)?.completedQty),
          numberOf(row.qty),
          // What an earlier operation spoiled never arrives here either.
          steps
            .slice(0, steps.indexOf(step) + 1)
            .reduce(
              (sum, one) => sum + numberOf(rowOf(one, row)?.processLossQty),
              0,
            ),
        );
      }
    }
  };

  const usedBy = (row: Row): string => {
    const ids = textOf(row.usedByItemIds).split(',').filter(Boolean);
    const named = products.filter((product) =>
      ids.includes(textOf(product.itemId)),
    );
    return named.length === products.length
      ? words('allItems', { count: products.length })
      : named.map((product) => textOf(product.itemName)).join(', ');
  };
  const materialColumns: DocLineColumn[] = [
    {
      key: 'item',
      header: view('material'),
      role: 'name',
      width: 'minmax(12rem,1fr)',
      keepFloor: true,
    },
    { key: 'for', header: words('usedFor'), role: 'text', width: '15rem' },
    {
      key: 'need',
      header: view('needed'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
    },
    { key: 'uom', header: view('uom'), role: 'text', width: SHORT_WIDTH.uom },
    ...(noStock || !confirmed
      ? []
      : [
          {
            key: 'issued',
            header: view('issued'),
            role: 'text' as const,
            width: '11rem',
          },
        ]),
  ];
  const materialName = (row: Row): string =>
    items.name(textOf(row.itemId)) || textOf(row.itemName);
  const materialCell = (
    row: Line,
    column: DocLineColumn,
  ): ReactElement | string => {
    switch (column.key) {
      case 'item':
        return nameCell(row.itemId, materialName(row));
      case 'for':
        return usedBy(row);
      case 'need':
        return figure(row.requiredQty);
      case 'uom':
        return uomName(row.uomId);
      case 'issued':
        return amountCell(
          numberOf(row.transferredQty),
          upToWhole(numberOf(row.requiredQty), uomRow(row.uomId)),
        );
      default:
        return '';
    }
  };

  return (
    <div
      data-slot='view-main'
      className='mfg-short mfg-wo grid min-w-0 content-start gap-6 [&>section]:grid [&>section]:content-start [&>section]:gap-3'
    >
      <section className='min-w-0'>
        <ShortToolbar
          title={words('goods')}
          count={words('codes', { count: products.length })}
        />
        {phone && confirmed ? (
          <div className='grid gap-3'>
            {products.map((product) => (
              <GoodCard
                key={product.id}
                itemId={textOf(product.itemId)}
                name={textOf(product.itemName)}
                under={partsText(product)}
                qty={figure(product.qty)}
                uom={uomName(product.uomId).toLocaleLowerCase()}
                columns={[
                  ...steps.map((step) => ({
                    key: step.key,
                    label: nameOf(step),
                    text: figure(
                      merged.rowOf(step, product)?.completedQty ?? 0,
                    ),
                    part:
                      numberOf(merged.rowOf(step, product)?.completedQty) /
                      (numberOf(product.qty) || 1),
                  })),
                  {
                    key: 'received',
                    label: words('received'),
                    text: figure(product.producedQty),
                    part:
                      numberOf(product.producedQty) /
                      (numberOf(product.qty) || 1),
                  },
                ]}
                lost={
                  lostOf(product) > 0
                    ? words('lostQty', { qty: figure(lostOf(product)) })
                    : undefined
                }
              />
            ))}
          </div>
        ) : (
          <ShortTable>
            <DocLines<Line>
              mode='view'
              short
              shortCardColumns={[
                'need',
                ...steps.map((step) => `step:${step.key}`),
                'received',
              ]}
              tableId={`${WORK_ORDER_KEY}.goods`}
              rows={products}
              columns={productColumns}
              renderCell={productCell}
              rowLabel={(_row, index) => String(index + 1)}
              rowTitle={(row) => textOf(row.itemName)}
            />
          </ShortTable>
        )}
      </section>
      {steps.length ? (
        <section className='min-w-0'>
          <ShortToolbar
            title={t('manufacturingShort.flow.title')}
            count={words('sharedSteps', { count: products.length })}
          />
          <FlowCanvas
            steps={steps}
            // A card with no button under it is only as high as what it says.
            sizes={
              running && canWrite
                ? CARD_SIZES
                : {
                    ...CARD_SIZES,
                    height: steps.some((step) => totals(step).finished)
                      ? 140
                      : 120,
                  }
            }
            renderCard={card}
            nameOf={nameOf}
            label={t('manufacturingShort.flow.title')}
          />
        </section>
      ) : null}
      <section className='min-w-0'>
        <ShortToolbar
          title={view('materials')}
          count={words('merged', { count: products.length })}
        />
        <ShortTable>
          <DocLines<Line>
            mode='view'
            short
            shortCardColumns={['for', 'need', 'issued']}
            tableId={`${WORK_ORDER_KEY}.mergedMaterials`}
            rows={materials}
            columns={materialColumns}
            renderCell={materialCell}
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={materialName}
          />
        </ShortTable>
      </section>
      {writing ? (
        <OutputSheet
          record={record}
          step={writing}
          title={[nameOf(writing), stationName(writing)]
            .filter(Boolean)
            .join(', ')}
          onClose={() => {
            setWriting(undefined);
            page.reload();
          }}
        />
      ) : null}
    </div>
  );
}
