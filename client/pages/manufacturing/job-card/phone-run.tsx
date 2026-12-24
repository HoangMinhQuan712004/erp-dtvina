/**
 * A job card opened on a phone while its run is open or paused (mock `sx-moi-dt-cong-nhan`, frame 2): the operation in large
 * letters, the order under it, the clock, and the two buttons at the foot. The runs, the comments and the log stay below.
 */
import { useContext, type ReactElement, type ReactNode } from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';
import { ViewSlotsContext } from '#components/short-form/view-slots';
import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { stepsOfRows } from '../flow/model.js';
import { inRun } from './model.js';
import { JobRun } from './run-screen.js';

type Row = Readonly<Record<string, unknown>>;

function Screen({
  page,
  foot,
}: {
  readonly page: RecordPageContextValue;
  readonly foot: HTMLElement;
}): ReactElement {
  const record = page.bundle.record;
  const operations = useCatalogRows('operation');
  const stations = useCatalogRows('workstation');
  const uoms = useCatalogRows('uom');
  const refs = page.bundle.refs?.catalogs;
  const named = (
    catalog: 'operation' | 'workstation' | 'uom',
    id: unknown,
    fallback: (key: string) => string,
  ): string =>
    textOf(refs?.[catalog]?.[textOf(id)]?.name) || fallback(textOf(id));
  const orderId = textOf(record.workOrderId);
  const order = useListData<{
    data: { number?: string; lines?: { operations?: readonly Row[] } };
  }>(`documents/workOrder/records/${encodeURIComponent(orderId)}`, {
    active: orderId !== '',
  }).data?.data;
  const orderNumber =
    order?.number ??
    textOf(
      page.bundle.related.ancestors.find((other) => other.type === 'workOrder')
        ?.number,
    );
  const rows = order?.lines?.operations ?? [];
  const next = stepsOfRows(
    rows.map((row) => ({
      key: textOf(row.id),
      values: {
        sequence: textOf(row.sequence),
        previousSteps: textOf(row.previousSteps),
        operationId: textOf(row.operationId),
      },
    })),
  ).find((step) => step.previous.includes(textOf(record.workOrderOperationId)));
  const name = named('operation', record.operationId, operations.name);
  return (
    <div
      data-job-card-phone
      // As tall as the screen between the head and the foot, so the runs and the log are reached by scrolling.
      className='flex min-h-[calc(100dvh-15rem)] w-full flex-col justify-between gap-4'
    >
      <div>
        <b className='block text-2xl leading-tight'>{name}</b>
        <span className='text-sm text-muted-foreground'>{orderNumber}</span>
      </div>
      <JobRun
        record={record}
        reload={page.reload}
        name={name}
        orderNumber={orderNumber}
        station={named('workstation', record.workstationId, stations.name)}
        nextName={next ? operations.name(textOf(next.values.operationId)) : ''}
        planned={numberOf(record.timeRequired)}
        uom={named('uom', record.uomId, uoms.name)}
        foot={foot}
      />
    </div>
  );
}

export function JobCardPhoneRun({
  page,
  otherwise,
}: {
  readonly page: RecordPageContextValue;
  /** The left column of every other screen and state. */
  readonly otherwise: ReactNode;
}): ReactNode {
  const foot = useContext(ViewSlotsContext)?.buttons;
  if (!foot || !inRun(page.bundle.record)) return otherwise;
  return <Screen page={page} foot={foot} />;
}
