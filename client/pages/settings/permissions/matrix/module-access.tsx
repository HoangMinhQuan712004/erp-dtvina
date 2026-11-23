import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { ModuleAccessProps } from './types.js';

/** First cut of the seam: one line until the Theo module view lands. */
export function ModuleAccess(_props: ModuleAccessProps): ReactElement {
  const { t } = useTranslation();
  return (
    <p className='px-5 py-4 text-sm text-muted-foreground'>
      {t('permissionMatrix.byModule.pending')}
    </p>
  );
}
