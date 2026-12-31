import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

/** Under the tabs of the slips, over the core's list of stock entries: when one is used, and when the slips are (`routes.ts`). */
export function EntriesNote(): ReactElement {
  const { t } = useTranslation();
  return (
    <p className='px-4 pt-3 text-sm text-muted-foreground sm:px-6 md:px-8'>
      {t('dtvStock.entriesNote')}
    </p>
  );
}
