/**
 * The left column of a job card in a project of short forms (`xem-phieu-cong-doan`): the operation and what it is made for,
 * how many are asked and made, then the order, the station and the time expected.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortFacts, ShortMore } from '#components/short-form';
import { ViewFact } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { MadeHead } from '../short/parts.js';
import { WORK_ORDER_PATH } from '../work-order/model.js';
import { durationText, JOB_CARD_PATH } from './model.js';
import { RestOfCard } from './short-end.js';
import { useDurationWords } from '../flow/words.js';

export function JobCardViewLeft({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const long = useDurationWords();
  const record = page.bundle.record;
  const navigate = useNavigate();
  const uoms = useCatalogRows('uom');
  const operations = useCatalogRows('operation');
  const stations = useCatalogRows('workstation');
  const orderId = textOf(record.workOrderId);
  const order = useListData<{ data: { number?: string; itemId?: string } }>(
    `documents/workOrder/records/${encodeURIComponent(orderId)}`,
    { active: orderId !== '' },
  ).data?.data;
  // A worker may not read the order itself: its number then comes from the card's own links, or the row is left out.
  const orderNumber =
    order?.number ??
    textOf(
      page.bundle.related.ancestors.find((other) => other.type === 'workOrder')
        ?.number,
    );
  const text = (key: string): string => t(`manufacturingShort.view.${key}`);
  const figure = (value: unknown): string =>
    formatAmount(
      String(Math.round(numberOf(value) * 1000) / 1000),
      i18n.language,
    );
  const refs = page.bundle.refs?.catalogs;
  const named = (
    catalog: 'operation' | 'workstation' | 'uom',
    id: unknown,
    fallback: (key: string) => string,
  ): string =>
    textOf(refs?.[catalog]?.[textOf(id)]?.name) || fallback(textOf(id));
  const planned = numberOf(record.timeRequired);
  return (
    <>
      <MadeHead itemId={textOf(order?.itemId)}>
        <div data-mfg-made className='grid gap-0.5'>
          <b className='text-xl'>
            {named('operation', record.operationId, operations.name)}
          </b>
          <span className='text-13 text-muted-foreground'>
            {textOf(record.itemName)}
          </span>
        </div>
      </MadeHead>
      <div className='grid w-full gap-2 rounded-[10px] border bg-card p-3.5'>
        <div>
          <p className='text-13 text-muted-foreground'>{text('needed2')}</p>
          <p className='text-[1.75rem] leading-tight font-bold tabular-nums'>
            {figure(record.forQuantity)}
            <span className='ml-1.5 text-sm font-normal text-muted-foreground'>
              {named('uom', record.uomId, uoms.name)}
            </span>
          </p>
        </div>
        <dl className='grid gap-1 border-t pt-2 text-sm'>
          {(
            [
              ['good', record.totalCompletedQty],
              ['spoiled', record.processLossQty],
              ...(numberOf(record.pendingQty) > 0
                ? [
                    // A confirmed card no longer makes them: another card carries on, or the rest was given up.
                    [
                      textOf(record.status) === 'approved'
                        ? 'notHere'
                        : 'pending',
                      record.pendingQty,
                    ] as const,
                  ]
                : []),
            ] as const
          ).map(([key, value]) => (
            <div key={key} className='flex justify-between gap-3'>
              <dt className='text-muted-foreground'>{text(key)}</dt>
              <dd className='font-semibold tabular-nums'>{figure(value)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className='w-full empty:hidden'>
        <RestOfCard
          record={record}
          uom={named('uom', record.uomId, uoms.name)}
          onStarted={(cardId) =>
            void navigate(`${JOB_CARD_PATH}/${encodeURIComponent(cardId)}`)
          }
          onChanged={page.reload}
        />
      </div>
      <ShortFacts>
        {orderNumber ? (
          <ViewFact label={t('manufacturingScreens.jobCard.order')}>
            <Link
              className='text-primary whitespace-nowrap pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
              to={`${WORK_ORDER_PATH}/${encodeURIComponent(orderId)}`}
            >
              {orderNumber}
            </Link>
          </ViewFact>
        ) : null}
        <ViewFact label={t('manufacturingShort.flow.station')}>
          {named('workstation', record.workstationId, stations.name)}
        </ViewFact>
        {planned > 0 ? (
          <ViewFact label={text('expected')}>
            {durationText(
              planned,
              (key, options) =>
                t(`manufacturingScreens.workOrder.duration.${key}`, options),
              long,
            )}
          </ViewFact>
        ) : null}
        <ViewFact label={text('note')}>{textOf(record.remarks)}</ViewFact>
        <ShortMore title={t('manufacturingShort.view.info')} />
      </ShortFacts>
    </>
  );
}
