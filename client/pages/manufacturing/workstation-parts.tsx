import { useTranslation } from '@nocobase/i18n/client';

import type { RecordPageBundle } from '#components/record-page/model';

import type { CatalogHead } from '../catalogs/parts.js';
import { textOf } from '../catalogs/form-model.js';
import { HeadFact } from '../stock/head-fact.js';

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
  return {
    purpose: warehouse ? (
      <span className='flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm'>
        <HeadFact label={t('catalogs.fields.warehouseId')}>
          {warehouse}
        </HeadFact>
      </span>
    ) : undefined,
  };
}
