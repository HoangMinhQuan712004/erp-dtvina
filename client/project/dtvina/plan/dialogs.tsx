import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, TriangleAlert } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { PaperLine } from '../order/awaited.js';
import { MaterialsShort } from '../order/materials-short.js';
import { partPath, REQUEST_PATH } from '../order/model.js';
import { SCOPES } from '../order/use-order-next.js';
import {
  planOrder,
  type PlanDetail,
  type PlanMaterial,
  type PlanOrder,
} from './model.js';
import { PaperLink } from './refs.js';
import type { usePlanWrite } from './use-plan-write.js';
import { usePlanWords } from './words.js';

type Write = ReturnType<typeof usePlanWrite>;

/**
 * "Phát hành" of an order the warehouse has not all the material for: what is short and how much, then the choice to go on, or to
 * ask for what is missing first. It refuses nothing: the first operation often needs no material.
 */
export function ReleaseDialog({
  order,
  busy,
  onRelease,
  onClose,
}: {
  readonly order: PlanOrder;
  readonly busy: boolean;
  readonly onRelease: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const { words } = usePlanWords();
  const read = useListData<{ data: PlanDetail }>(planOrder(order.id), {
    scopes: SCOPES,
  });
  const materials = read.data?.data.materials;
  return (
    <FormDialog
      open
      onClose={onClose}
      size='md'
      busy={busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={TriangleAlert} tone='amber' />}
          eyebrow={order.number ?? ''}
          title={words('release.title')}
        />
      }
      footer={
        <OverlayFooter
          cleanText={words('release.note')}
          primary={{
            label: words('release.anyway'),
            busy,
            onClick: onRelease,
          }}
        />
      }
    >
      {materials ? (
        <MaterialsShort
          materials={materials}
          enough={words('material.enough')}
          of={`dtv/workOrders/${encodeURIComponent(order.id)}`}
          ask={{}}
        />
      ) : read.error ? (
        <p role='alert' className='text-sm text-destructive'>
          {words('readFailed')}
        </p>
      ) : (
        <Skeleton className='h-24 w-full' />
      )}
    </FormDialog>
  );
}

const COLUMNS = ['need', 'onHand', 'held', 'coming', 'missing'] as const;

/** "Kế hoạch nguyên liệu" of the orders ticked: material by material over all of them, and one request for what is missing. */
export function MaterialPlanDialog({
  orders,
  write,
  onClose,
}: {
  readonly orders: readonly PlanOrder[];
  readonly write: Write;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { words, figure } = usePlanWords();
  const canBuy = useDocumentCan('materialRequest', 'create').can;
  const ids = orders.map(({ id }) => id);
  const read = useListData<{ data: readonly PlanMaterial[] }>(
    buildListPath('dtv/plan/materials', { orders: ids.join(',') }),
    { keepPreviousData: true, scopes: SCOPES },
  );
  const [made, setMade] = useState<Awaited<ReturnType<Write['request']>>>();
  const rows = read.data?.data;
  const missing = rows?.filter((row) => row.missing > 0).length ?? 0;
  const columns: readonly DocLineColumn[] = [
    { key: 'item', header: words('plan.item'), role: 'name' },
    ...COLUMNS.map((key) => ({
      key,
      header: words(`plan.${key}`),
      role: 'quantity' as const,
      width: '92px',
    })),
  ];
  const under = (row: PlanMaterial): ReactElement | null =>
    row.holders.length || row.papers.length ? (
      <small className='block text-13 font-normal text-muted-foreground'>
        {row.holders.length ? (
          <span className='block'>
            {words('plan.heldBy')}{' '}
            {row.holders.slice(0, 3).map((holder, index) => (
              <span key={holder.id ?? index}>
                {index ? ', ' : ''}
                <PaperLink to={partPath(holder)}>
                  {holder.number ?? t(`dtvOrder.materials.${holder.type}`)} (
                  {figure(holder.qty)})
                </PaperLink>
              </span>
            ))}
            {row.holders.length > 3
              ? ` ${t('dtvOrder.materials.heldMore', { count: row.holders.length - 3 })}`
              : ''}
          </span>
        ) : null}
        {row.papers.map((paper, index) => (
          <span key={paper.id ?? index} className='block'>
            <PaperLine paper={paper} />
          </span>
        ))}
      </small>
    ) : null;
  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={write.busy === 'request'}
      header={
        <OverlayHeader
          lead={<TileLead icon={ClipboardList} tone='amber' />}
          title={words('plan.title')}
          meta={
            <span className='text-13 text-muted-foreground'>
              {orders.map(({ number }) => number).join(', ')}
            </span>
          }
        />
      }
      footer={
        <OverlayFooter
          cleanText={
            !rows
              ? ''
              : !canBuy && missing
                ? t('dtvOrder.next.doneBy', {
                    department: t('dtvOrder.next.departments.buying'),
                  })
                : words(missing ? 'plan.count' : 'plan.enough', {
                    count: missing,
                  })
          }
          primary={{
            label: words('plan.make'),
            disabled: !missing || !canBuy,
            busy: write.busy === 'request',
            onClick: () => void write.request(ids).then(setMade),
          }}
        />
      }
    >
      <div className='grid gap-4'>
        {made?.id ? (
          <p
            role='status'
            className='rounded-lg border border-(--status-success)/30 bg-(--status-success-background) px-3 py-2 text-sm'
          >
            {words(made.made ? 'plan.made' : 'plan.had')}{' '}
            <PaperLink to={`${REQUEST_PATH}/${encodeURIComponent(made.id)}`}>
              {made.number}
            </PaperLink>
            . {words('plan.then')}
          </p>
        ) : null}
        <p className='text-13 text-pretty text-muted-foreground'>
          {words('plan.rule')}
        </p>
        {rows ? (
          rows.length ? (
            <DocLines
              mode='view'
              tableId='dtvPlan.materials'
              rows={rows.map((row) => ({ ...row, id: row.itemId }))}
              columns={columns}
              rowLabel={(_row, index) => String(index + 1)}
              rowTitle={(row) => row.itemName}
              renderCell={(row, column) => {
                if (column.key === 'item')
                  return (
                    <span className='block min-w-0'>
                      <span className='block break-words'>
                        {row.itemName} ({row.uom.toLocaleLowerCase()})
                      </span>
                      {under(row)}
                    </span>
                  );
                const value = row[column.key as (typeof COLUMNS)[number]];
                return column.key === 'missing' && value > 0 ? (
                  <b className='text-destructive'>{figure(value)}</b>
                ) : (
                  figure(value)
                );
              }}
            />
          ) : (
            <p className='text-sm text-muted-foreground'>
              {words('plan.nothing')}
            </p>
          )
        ) : read.error ? (
          <p role='alert' className='text-sm text-destructive'>
            {words('readFailed')}
          </p>
        ) : (
          <Skeleton className='h-32 w-full' />
        )}
      </div>
    </FormDialog>
  );
}
