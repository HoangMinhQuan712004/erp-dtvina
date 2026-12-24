import { useTranslation } from '@nocobase/i18n/client';

import type { RecordPageBundle } from '#components/record-page/model';
import { useFeatureOff } from '#lib/features';

import type { CatalogHead } from '../catalogs/parts.js';
import { textOf } from '../catalogs/form-model.js';
import { HeadFact } from '../stock/head-fact.js';
import { useStationCards } from './short/station-work.js';

/** The head of a workstation: the warehouse of its floor beside the name. */
export function useWorkstationHead(
  bundle: RecordPageBundle | undefined,
): CatalogHead {
  const { t } = useTranslation();
  const warehouse = bundle
    ? textOf(
        bundle.refs?.catalogs?.warehouse?.[textOf(bundle.record.warehouseId)]
          ?.name,
      )
    : '';
  // A project of short forms opens a station on the work at it (`xem-tram`).
  const short = useFeatureOff('fullEntry');
  const cards = useStationCards(textOf(bundle?.record.id), short);
  return {
    ...(short
      ? { firstTab: 'work', counts: cards ? { work: cards.length } : undefined }
      : { hiddenTabs: ['work'] }),
    purpose: warehouse ? (
      <span className='flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm'>
        <HeadFact label={t('catalogs.fields.warehouseId')}>
          {warehouse}
        </HeadFact>
      </span>
    ) : undefined,
  };
}

/** An operation of a project of short forms has its work beside its fields. */
export function useOperationHead(
  bundle: RecordPageBundle | undefined,
): CatalogHead {
  const short = useFeatureOff('fullEntry');
  const cards = useStationCards(
    textOf(bundle?.record.id),
    short,
    'operationId',
  );
  return short
    ? { counts: cards ? { work: cards.length } : undefined }
    : { hiddenTabs: ['work'] };
}
