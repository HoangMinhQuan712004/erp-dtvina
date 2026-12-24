/**
 * A confirmed (or cancelled) BOM in a project of short forms (`xem-dinh-muc`): what is made and its figures at the left;
 * the materials and the diagram of operations at the right. Read only; "in use" and "default" stay in the menu.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  ShortFacts,
  ShortItem,
  ShortMore,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
} from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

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
import { useNoMoney } from '../price-group.js';
import { MadeHead } from '../short/parts.js';
import { BOM_KEY } from './model.js';
import { useDurationWords } from '../flow/words.js';

type Row = Readonly<Record<string, unknown>>;
type Line = Row & { readonly id: string };

const VIEW_SIZES = { ...RUN_SIZES, height: 94, gapY: 16 };

const linesOf = (page: RecordPageContextValue, key: string): Line[] =>
  (
    (page.bundle.record.lines as Record<string, Row[]> | undefined)?.[key] ?? []
  ).map((row, index) => ({ ...row, id: textOf(row.id) || String(index) }));

const stepsOf = (rows: readonly Line[]) =>
  stepsOfRows(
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
    })),
  );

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
    money: (value: unknown): string =>
      formatAmount(String(Math.round(numberOf(value))), i18n.language),
    time: (minutes: number): string => durationText(minutes, durationWords),
    boxTime: (minutes: number): string =>
      // A step's box holds one line: the hours, without the working days.
      durationText(minutes, { ...durationWords, days: undefined }),
  };
}

export function BomViewLeft({
  page,
  description,
  usage,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
  readonly usage?: { readonly open: number; readonly doneThisMonth: number };
}): ReactElement {
  const { t, language, text, figure, money, time } = useWords();
  const record = page.bundle.record;
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const routings = useCatalogRows('routing');
  const noMoney = useNoMoney(description, 'totalCost');
  // The parts of the total go with the books; the total alone is drawn with Kế toán off.
  const noParts = useNoMoney(description, 'rawMaterialCost');
  const itemId = textOf(record.itemId);
  const operations =
    record.withOperations === true ? linesOf(page, 'operations') : [];
  const machine = operations.reduce(
    (sum, row) => sum + numberOf(row.timeInMins),
    0,
  );
  const fastest = figuresOfSteps(stepsOf(operations)).minutes;
  const approvedAt = textOf(record.approvedAt);
  const by = page.bundle.refs?.users?.[textOf(record.approvedById)] ?? '';
  return (
    <>
      <MadeHead itemId={itemId}>
        <div data-mfg-made className='grid gap-0.5'>
          <b className='text-xl'>
            {items.name(itemId) || textOf(record.itemName)}
          </b>
          <span className='text-13 text-muted-foreground'>
            {text('per', {
              qty: figure(record.quantity),
              uom: uoms.name(textOf(record.uomId)),
            })}
          </span>
        </div>
      </MadeHead>
      <ShortFacts>
        <ViewFact label={t('manufacturingShort.bom.loss')}>
          {`${figure(record.processLossPercentage)} %`}
        </ViewFact>
        {operations.length ? (
          <>
            <ViewFact label={t('manufacturingShort.flow.machineHours')}>
              {time(machine)}
            </ViewFact>
            <ViewFact label={t('manufacturingShort.flow.fastest')}>
              <span className='text-primary'>{time(fastest)}</span>
            </ViewFact>
          </>
        ) : null}
        {noMoney ? null : (
          <>
            <ViewFact label={text('cost')}>{money(record.totalCost)}</ViewFact>
            {noParts ? null : (
              <ViewFact label={text('materialCost')} secondary>
                {money(record.rawMaterialCost)}
              </ViewFact>
            )}
            {!noParts && operations.length ? (
              <ViewFact label={text('machineCost')} secondary>
                {money(record.operatingCost)}
              </ViewFact>
            ) : null}
          </>
        )}
        <ViewFact
          label={t('manufacturingShort.bom.note')}
          empty={text('noNote')}
        >
          {textOf(record.description)}
        </ViewFact>
        {approvedAt ? (
          <ViewFact label={text('confirmed')} secondary aside={by || undefined}>
            {dayText(approvedAt.slice(0, 10))}
          </ViewFact>
        ) : null}
        {usage ? (
          <>
            <ViewFact label={text('openOrders')} secondary>
              {formatAmount(String(usage.open), language)}
            </ViewFact>
            <ViewFact label={text('doneMonth')} secondary>
              {formatAmount(String(usage.doneThisMonth), language)}
            </ViewFact>
          </>
        ) : null}
        {record.routingId ? (
          <ViewFact label={text('routing')} secondary>
            {routings.name(textOf(record.routingId))}
          </ViewFact>
        ) : null}
        {/* Folded on a phone, the figures carry their words: bare, they read as nothing. */}
        <ShortMore
          summary={[
            text('foldedLoss', {
              loss: figure(record.processLossPercentage),
            }),
            ...(operations.length
              ? [text('foldedHours', { time: time(machine) })]
              : []),
          ].join(', ')}
        />
      </ShortFacts>
    </>
  );
}

export function BomViewMain({
  page,
  description,
}: {
  readonly page: RecordPageContextValue;
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const { t, text, figure, money, boxTime } = useWords();
  const record = page.bundle.record;
  const items = useCatalogRows('item');
  const uoms = useCatalogRows('uom');
  const warehouses = useCatalogRows('warehouse');
  const operationsRead = useCatalogRows('operation');
  const stations = useCatalogRows('workstation');
  const noStock = useFeatureOff('stock');
  const noMoney = useNoMoney(description, 'rawMaterialCost');
  const materials = linesOf(page, 'items');
  const operations =
    record.withOperations === true ? linesOf(page, 'operations') : [];
  const steps = stepsOf(operations);
  const byId = new Map(operations.map((row) => [row.id, row]));
  const figures = figuresOfSteps(steps);
  const nameOf = (step: FlowStep): string =>
    operationsRead.name(step.values.operationId);

  const card = (step: FlowStep): ReactNode => {
    const row = byId.get(step.key);
    return (
      <div className='flex h-full flex-col justify-center gap-0.5 rounded-[10px] border bg-background px-[11px] shadow-xs max-md:py-2'>
        <b className='block truncate text-sm' title={nameOf(step)}>
          {nameOf(step)}
        </b>
        <span className='flex items-center gap-1.5 text-13 text-muted-foreground'>
          <Factory className='size-3.5 shrink-0 max-md:hidden' aria-hidden />
          <span className='min-w-0 truncate max-md:whitespace-normal'>
            {stations.name(step.values.workstationId)}
          </span>
        </span>
        <span className='flex justify-between gap-2 text-13 tabular-nums'>
          <b>{boxTime(numberOf(row?.timeInMins))}</b>
          {!noMoney && numberOf(row?.operatingCost) > 0 ? (
            <span className='text-muted-foreground'>
              {money(row?.operatingCost)}
            </span>
          ) : null}
        </span>
      </div>
    );
  };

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
      header: text('qty'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
    },
    { key: 'uom', header: text('uom'), role: 'text', width: SHORT_WIDTH.uom },
    ...(noStock
      ? []
      : [
          {
            key: 'warehouse',
            header: t('manufacturingShort.bom.takeFrom'),
            role: 'text' as const,
            width: SHORT_WIDTH.own,
          },
        ]),
  ];
  const cell = (row: Line, column: DocLineColumn): ReactElement | string => {
    switch (column.key) {
      case 'item': {
        const name = items.name(textOf(row.itemId)) || textOf(row.itemName);
        return (
          <ShortItem
            itemCode={textOf(row.itemId)}
            title={name}
            // ERPNext allows the product as its own material; said at the row, for it is more often a wrong pick.
            sub={
              row.itemId === page.bundle.record.itemId
                ? t('manufacturingScreens.bom.sameAsProduct')
                : undefined
            }
            subTone='warn'
          >
            <span data-short-item-name>{name}</span>
          </ShortItem>
        );
      }
      case 'qty':
        return figure(row.qty);
      case 'uom':
        return uoms.name(textOf(row.uomId));
      case 'warehouse':
        return row.sourceWarehouseId ? (
          warehouses.name(textOf(row.sourceWarehouseId))
        ) : (
          <span className='text-muted-foreground'>
            {t('manufacturingShort.bom.fromOrder')}
          </span>
        );
      default:
        return '';
    }
  };

  return (
    <div
      data-slot='view-main'
      className='mfg-short mfg-wo grid min-w-0 content-start gap-4'
    >
      <section className='min-w-0'>
        <ShortTable>
          <DocLines<Line>
            mode='view'
            short
            shortCardColumns={['qty', 'uom']}
            tableId={`${BOM_KEY}.view`}
            rows={materials}
            columns={columns}
            renderCell={(row, column) => cell(row, column)}
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={(row) =>
              items.name(textOf(row.itemId)) || textOf(row.itemName)
            }
          />
        </ShortTable>
      </section>
      {operations.length ? (
        <section className='min-w-0'>
          <ShortToolbar
            title={t('manufacturingShort.flow.title')}
            count={text('operationCount', { count: operations.length })}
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
            sizes={VIEW_SIZES}
            renderCard={card}
            critical={figures.straight ? undefined : figures.edges}
            nameOf={nameOf}
            label={t('manufacturingShort.flow.title')}
          />
        </section>
      ) : null}
    </div>
  );
}
