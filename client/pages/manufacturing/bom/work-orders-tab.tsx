import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { DocumentStatus } from '#components/document-status';
import { RecordLink } from '#components/record-link';
import { ShortTable } from '#components/short-form';
import { useFeatureOff } from '#lib/features';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { dayText, isLate, WORK_ORDER_PATH } from '../work-order/model.js';
import { WorkOrderChip } from '../work-order/status.js';

import type { BomOrderRow as Row } from './work-orders.js';

/** "Lệnh sản xuất" of a BOM's drawer: a read table, each number opening the order's own drawer. */
export function BomWorkOrdersTab({
  rows,
}: {
  readonly rows: readonly Row[];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const uoms = useCatalogRows('uom');
  // A project of short forms draws it as every other tab's table: no inset of its own, words at the left.
  const short = useFeatureOff('fullEntry');
  const text = (key: string): string =>
    t(`manufacturingScreens.workOrder.list.${key}`);
  const columns: DocLineColumn[] = [
    {
      key: 'number',
      header: text('number'),
      role: 'name',
      width: 'minmax(10rem,1fr)',
      keepFloor: true,
    },
    { key: 'status', header: text('status'), role: 'text', width: '9rem' },
    {
      key: 'qty',
      header: text('qty'),
      role: 'quantity',
      width: '6rem',
      required: true,
      card: 'pair',
    },
    {
      key: 'uom',
      header: text('uom'),
      role: 'text',
      width: 'minmax(6rem,max-content)',
      card: 'pair',
    },
    {
      key: 'produced',
      header: text('produced'),
      role: 'quantity',
      width: '7rem',
      card: 'pair',
    },
    {
      key: 'end',
      header: text('expectedEnd'),
      role: 'text',
      width: '8rem',
      card: 'pair',
    },
  ];
  const started = (row: Row): boolean =>
    !['draft', 'review', 'returned'].includes(textOf(row.status));
  const cell = (
    row: Row,
    column: DocLineColumn,
    layout: 'table' | 'card' = 'table',
  ): ReactNode => {
    switch (column.key) {
      case 'number':
        return (
          <span className='flex min-w-0 flex-wrap items-center gap-2'>
            <RecordLink
              to={`${WORK_ORDER_PATH}/${encodeURIComponent(row.id)}`}
              className='font-medium tabular-nums'
            >
              {textOf(row.number)}
            </RecordLink>
            {layout === 'card' ? (
              <WorkOrderChip
                id={textOf(row.id)}
                status={textOf(row.status) as DocumentStatus}
              />
            ) : null}
          </span>
        );
      case 'status':
        return (
          <WorkOrderChip
            id={textOf(row.id)}
            status={textOf(row.status) as DocumentStatus}
          />
        );
      case 'qty':
        return (
          <span className='tabular-nums'>
            {formatAmount(textOf(row.qty), i18n.language)}
          </span>
        );
      case 'uom':
        return <span>{uoms.name(textOf(row.uomId))}</span>;
      case 'produced':
        return !started(row) ? null : (
          <span className='tabular-nums'>
            {formatAmount(String(numberOf(row.producedQty)), i18n.language)}
          </span>
        );
      case 'end':
        return (
          <span
            className={
              isLate(row) ? 'text-destructive tabular-nums' : 'tabular-nums'
            }
          >
            {dayText(row.expectedEndDate, i18n.language)}
          </span>
        );
      default:
        return null;
    }
  };
  return (
    <div
      data-slot='bom-work-orders'
      className={
        short ? 'min-w-0 pt-3' : 'min-w-0 p-3 @min-[40rem]/overlay:p-6'
      }
    >
      {rows.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('manufacturingScreens.bom.workOrdersEmpty')}
        </p>
      ) : (
        <Frame short={short}>
          <DocLines<Row>
            mode='view'
            short={short}
            tableId='documents.bom.workOrders'
            rows={[...rows]}
            columns={columns}
            // The phone's card (mock lenh-*-390): the number and the status in the head, then "Cần làm 2.000 cái, đã nhập 0", then the
            // expected end. A figure with nothing to say (a draft has produced nothing) is not drawn.
            cardBody={(row) => (
              <div className='grid gap-1 text-13 text-muted-foreground'>
                <div className='flex flex-wrap gap-x-3'>
                  <span className='tabular-nums'>
                    {text('qty')}{' '}
                    <span className='text-foreground'>
                      {formatAmount(textOf(row.qty), i18n.language)}{' '}
                      {uoms.name(textOf(row.uomId))}
                    </span>
                  </span>
                  {started(row) ? (
                    <span className='tabular-nums'>
                      {text('produced')}{' '}
                      <span className='text-foreground'>
                        {formatAmount(
                          String(numberOf(row.producedQty)),
                          i18n.language,
                        )}
                      </span>
                    </span>
                  ) : null}
                </div>
                {row.expectedEndDate ? (
                  <span className='tabular-nums'>
                    {text('expectedEnd')}{' '}
                    <span
                      className={
                        isLate(row) ? 'text-destructive' : 'text-foreground'
                      }
                    >
                      {dayText(row.expectedEndDate, i18n.language)}
                    </span>
                  </span>
                ) : null}
              </div>
            )}
            renderCell={(row, column, _index, layout) => (
              <div
                className={
                  column.key === 'number' || (short && column.role === 'text')
                    ? 'flex min-h-8 min-w-0 items-center'
                    : 'flex min-h-8 w-full items-center justify-end'
                }
              >
                {cell(row, column, layout)}
              </div>
            )}
            cellDeps={[t, i18n.language, uoms.rows]}
            rowLabel={(row) => textOf(row.number)}
            rowTitle={(row) => textOf(row.number)}
          />
        </Frame>
      )}
    </div>
  );
}

/** The frame the other tabs' tables stand in, in a project of short forms. */
function Frame({
  short,
  children,
}: {
  readonly short: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return short ? <ShortTable>{children}</ShortTable> : <>{children}</>;
}
