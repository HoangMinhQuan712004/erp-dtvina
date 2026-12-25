import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useListData } from '#hooks/use-list-data';

type Preview = { data: { stepsKey: string } };

const previewOf = (itemId: string): string =>
  `manufacturing/workOrders/preview?itemId=${encodeURIComponent(itemId)}&qty=1`;

/**
 * Said as soon as an item is chosen for a draft of several items: it has no BOM to be made by, or goes through other
 * operations than the rest. The save refuses the same.
 */
export function FitNote({
  first,
  item,
  name,
}: {
  readonly first: string;
  readonly item: string;
  readonly name: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const rest = useListData<Preview>(previewOf(first));
  const chosen = useListData<Preview>(previewOf(item));
  // A refusal for lack of rights says nothing about the item.
  const refused =
    !!chosen.error && (chosen.error as { status?: number }).status !== 403;
  const other =
    !!rest.data &&
    !!chosen.data &&
    rest.data.data.stepsKey !== chosen.data.data.stepsKey;
  return refused || other ? (
    <p role='alert' className='text-sm text-destructive'>
      {name ? <b>{name}: </b> : null}
      {t(`manufacturingScreens.multi.${refused ? 'noBom' : 'differs'}`)}
    </p>
  ) : null;
}
