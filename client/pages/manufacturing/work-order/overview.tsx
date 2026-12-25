import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, PackageMinus } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import {
  newPaperPath,
  TRANSFER_KEY,
  type PaperWork,
} from '../paper/model.js';
import { WORKING_STATUSES } from './model.js';
import { ProgressBar } from './parts.js';
import { WorkOrderRecentChanges } from './recent-changes.js';

/** The confirmed papers of one kind: how much is still lacking and who confirmed the last. */
export interface PaperDone {
  readonly lacking: number;
  readonly left?: number;
  readonly last?: { readonly name: string | null; readonly date: string };
}

/** What `GET /api/manufacturing/workOrders/:id/overview` answers. */
export interface WorkOrderOverview {
  readonly status: string;
  readonly qty: number;
  readonly producedQty: number;
  readonly processLossQty: number;
  readonly left: number;
  readonly materialConsumption?: boolean;
  /** Who has the issue and the receipt, when that is not the reader. */
  readonly work?: {
    readonly transfer?: PaperWork;
    readonly entry?: PaperWork;
  };
  /** How far the confirmed issues and receipts have come. */
  readonly papers?: {
    readonly issue: PaperDone;
    readonly entry: PaperDone;
  };
  readonly materials: readonly {
    readonly id: string;
    readonly itemId: string;
    readonly itemName: string | null;
    readonly uomId: string | null;
    readonly required: number;
    readonly transferred: number;
    readonly consumed?: number;
    readonly returned?: number;
    readonly pending: number;
    readonly onHand: number;
    readonly short: number;
  }[];
  readonly shortages: readonly { readonly id: string }[];
}

type Row = Record<string, unknown>;

/**
 * "Xuất nguyên liệu" in the header of an order that is going on (mock lenh-*): it opens the issue made for what each material still
 * needs. Shown only to a person who may create the paper.
 */
export function IssueButton({
  page,
  work,
}: {
  readonly page: RecordPageContextValue;
  /** Someone else's work: they are named where the button would stand. */
  readonly work?: PaperWork;
}): ReactElement | null {
  const { t } = useTranslation();
  const can = useDocumentCan(TRANSFER_KEY, 'create').can;
  const status = textOf(page.bundle.record.status);
  if (!can || !(WORKING_STATUSES as readonly string[]).includes(status))
    return null;
  if (work?.may === false)
    return work.holder ? (
      <span className='text-13 font-semibold text-tone-amber-foreground'>
        {t('homeBoard.assignedTo', { name: work.holder })}
      </span>
    ) : null;
  return (
    <Link
      to={newPaperPath('transfer', textOf(page.bundle.record.id))}
      data-slot='issue-button'
      className='inline-flex h-8 items-center gap-2 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground pointer-coarse:h-11'
    >
      <PackageMinus className='size-4' aria-hidden />
      {t('manufacturingScreens.workOrder.overview.issue')}
    </Link>
  );
}

/**
 * Tổng quan of a work order (mock lenh-chua-bat-dau, lenh-dang-lam): what the stock lacks for the materials still to issue, how far
 * the operations and the materials have come. Everything is read from the server (`overview`), nothing is worked out here.
 */
export function WorkOrderOverviewTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const uoms = useCatalogRows('uom');
  const canReturn = useDocumentCan(TRANSFER_KEY, 'create').can;
  const record = page.bundle.record;
  const id = textOf(record.id);
  const status = textOf(record.status);
  const started = !['draft', 'review', 'returned'].includes(status);
  const read = useListData<{ data: WorkOrderOverview }>(
    `manufacturing/workOrders/${encodeURIComponent(id)}/overview`,
    { active: id !== '' && started },
  );
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.workOrder.overview.${key}`, options);
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language);
  const view = read.data?.data;
  const operations =
    (record.lines as Record<string, readonly Row[]> | undefined)?.operations ??
    [];
  const done = operations.filter((row) => textOf(row.status) === 'completed');
  const unit = uoms.name(textOf(record.uomId));

  if (started && !view && !read.error)
    return <Skeleton className='h-40 w-full' />;
  const shortRows = (view?.materials ?? []).filter((row) => row.short > 0);
  // A finished order with material still in the workshop: issued less what the manufacture used and what went back (`get_returnable_qty`).
  const leftRows = ['completed', 'closed'].includes(status)
    ? (view?.materials ?? [])
        .map((row) => ({
          row,
          left:
            Math.round(
              (row.transferred - (row.returned ?? 0) - (row.consumed ?? 0)) *
                1e6,
            ) / 1e6,
        }))
        .filter((one) => one.left > 0)
    : [];
  const open =
    view !== undefined && view.materials.some((row) => row.pending > 0);
  return (
    <div
      data-slot='work-order-overview'
      className='grid min-w-0 gap-5 px-3 py-4 @min-[44rem]/record:px-6'
    >
      {leftRows.length > 0 ? (
        <Alert data-slot='work-order-leftover'>
          <PackageMinus />
          <AlertTitle>{text('leftTitle')}</AlertTitle>
          <AlertDescription>
            <ul className='grid gap-0.5'>
              {leftRows.map(({ row, left }) => (
                <li key={row.id} className='break-words'>
                  {text('leftLine', {
                    qty: figure(left),
                    uom: uoms.name(textOf(row.uomId)),
                    item: textOf(row.itemName),
                  })}
                </li>
              ))}
            </ul>
            {canReturn ? (
              <Link
                to={newPaperPath('return', id)}
                className='mt-2 inline-flex font-medium underline underline-offset-4 pointer-coarse:min-h-11 pointer-coarse:items-center'
              >
                {t('manufacturingScreens.workOrder.create.return')}
              </Link>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {shortRows.length > 0 ? (
        <Alert variant='destructive' data-slot='work-order-shortage'>
          <CircleAlert />
          <AlertTitle>{text('shortTitle')}</AlertTitle>
          <AlertDescription>
            <ul className='grid gap-0.5'>
              {shortRows.map((row) => (
                <li key={row.id} className='break-words'>
                  {text('shortLine', {
                    short: figure(row.short),
                    uom: uoms.name(textOf(row.uomId)),
                    item: textOf(row.itemName),
                    need: figure(row.pending),
                    onHand: figure(row.onHand),
                  })}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : open ? (
        <p className='text-13 text-muted-foreground'>{text('enough')}</p>
      ) : null}

      {operations.length > 0 ? (
        <section className='grid gap-2'>
          <h3 className='text-sm font-semibold'>
            {text('operationsDone', {
              done: done.length,
              total: operations.length,
            })}
          </h3>
          <div className='grid gap-2 @min-[44rem]/record:grid-cols-2'>
            {operations.map((row, index) => (
              <div
                key={textOf(row.id) || index}
                className='flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm'
              >
                <span className='min-w-0 break-words'>
                  {textOf(
                    page.bundle.refs?.catalogs?.operation?.[
                      textOf(row.operationId)
                    ]?.name,
                  ) ||
                    t('manufacturingScreens.workOrder.rowLabel', {
                      number: index + 1,
                    })}
                </span>
                <span className='shrink-0 text-13 tabular-nums text-muted-foreground'>
                  {text('good')} {figure(numberOf(row.completedQty))}
                  {numberOf(row.processLossQty) > 0
                    ? `, ${text('loss')} ${figure(numberOf(row.processLossQty))}`
                    : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {view && view.materials.length > 0 ? (
        <section className='grid gap-2'>
          <h3 className='text-sm font-semibold'>{text('materials')}</h3>
          <ul className='grid gap-2'>
            {view.materials.map((row) => (
              <li
                key={row.id}
                className='grid min-w-0 gap-1 rounded-lg border px-3 py-2 text-sm'
              >
                <div className='flex min-w-0 items-baseline justify-between gap-3'>
                  <span className='min-w-0 break-words'>
                    {textOf(row.itemName)}
                  </span>
                  <span className='shrink-0 text-13 tabular-nums text-muted-foreground'>
                    {text('issued', {
                      done: figure(row.transferred),
                      need: `${figure(row.required)} ${uoms.name(textOf(row.uomId))}`.trim(),
                    })}
                  </span>
                </div>
                <ProgressBar
                  value={
                    row.required > 0
                      ? Math.min(100, (row.transferred / row.required) * 100)
                      : 0
                  }
                  label={text('materials')}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {started && view ? (
        <section className='grid gap-2'>
          <h3 className='text-sm font-semibold'>{text('product')}</h3>
          <p className='text-sm tabular-nums'>
            {text('made', {
              made: figure(view.producedQty),
              qty: figure(view.qty),
              uom: unit,
            })}
          </p>
          <ProgressBar
            value={view.qty > 0 ? (view.producedQty / view.qty) * 100 : 0}
            label={text('product')}
          />
        </section>
      ) : null}

      <WorkOrderRecentChanges page={page} />
    </div>
  );
}
