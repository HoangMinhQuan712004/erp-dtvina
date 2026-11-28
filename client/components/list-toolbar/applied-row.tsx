import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

import { SaveViewButton, type SavedViewsStore } from './saved-views.js';

/**
 * The end of the applied row (docs/design/accounting-ui.md, "Chip điều kiện"): "Về mặc định" when the tab, a toggle or a
 * condition is away from what the page opened with, and "Lưu bộ lọc" while that is no saved filter. Both are light
 * buttons; the chips before them are the conditions no other control holds.
 */
export function AppliedActions({
  modified,
  onReset,
  store,
  query,
}: {
  /** Something departs from the default. */
  readonly modified: boolean;
  readonly onReset: () => void;
  /** Without it (the list keeps no saved filters) there is no "Lưu bộ lọc". */
  readonly store?: SavedViewsStore;
  /** The query now applied, to see whether it is already saved. */
  readonly query: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!modified) return null;
  const saved = store?.views.some((view) => view.query === query) ?? false;
  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size='sm'
        data-slot='reset-filters'
        className='pointer-coarse:min-h-11'
        onClick={onReset}
      >
        {t('listToolbar.applied.reset')}
      </Button>
      {store && !saved ? <SaveViewButton store={store} query={query} /> : null}
    </>
  );
}
