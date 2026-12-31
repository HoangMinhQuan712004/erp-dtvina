import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useRecordPage } from '#components/record-page/context';
import { ViewFact } from '#components/short-form/view';

import { textOf } from '../../../pages/catalogs/form-model.js';

/** "Khu vực" at the left of a customer (`client/pages/catalogs/customer-overview.tsx`); nothing while it has none. */
export function TerritoryFact(): ReactElement {
  const { t } = useTranslation();
  const { record, refs } = useRecordPage().bundle;
  return (
    <ViewFact label={t('catalogs.fields.territory')}>
      {textOf(refs?.catalogs?.territory?.[textOf(record.territory)]?.name)}
    </ViewFact>
  );
}
