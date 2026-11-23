import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { accessOf } from '../model.js';
import type { PermissionOverviewProps } from './types.js';

/** First cut of the seam: the modules with any permission, one line each, until the Tổng quan layout lands. */
export function PermissionOverview({
  catalog,
  matrix,
}: PermissionOverviewProps): ReactElement {
  const { t } = useTranslation();
  const granted = catalog.types.filter(
    (type) => accessOf(matrix, type.key).actions.length,
  );
  return (
    <ul className='flex flex-col gap-1 text-sm'>
      {granted.map((type) => (
        <li key={type.key}>{t(type.title, { defaultValue: type.title })}</li>
      ))}
    </ul>
  );
}
