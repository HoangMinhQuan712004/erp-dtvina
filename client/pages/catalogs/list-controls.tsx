import { useTranslation } from '@nocobase/i18n/client';
import { MessageSquare } from 'lucide-react';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import { STATE_TONES, stateOf } from './list-model.js';

/** "Trạng thái": a chip in the state's tone; a new state is one more entry of `STATE_TONES`. */
export function StateChip({
  record,
  size,
}: {
  readonly record: Readonly<Record<string, unknown>>;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  const state = stateOf(record);
  return (
    <StatusBadge tone={STATE_TONES[state]} size={size}>
      {t(`catalogs.state.${state}`)}
    </StatusBadge>
  );
}

/** The comments of a record: an icon and the number, drawn only when there are some. */
export function CommentCount({
  count,
}: {
  readonly count: number | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!count) return null;
  return (
    <span
      data-slot='comment-count'
      className='inline-flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums'
      title={t('catalogs.comments', { count })}
    >
      <MessageSquare aria-hidden className='size-3.5' />
      <span aria-hidden>{count}</span>
      <span className='sr-only'>{t('catalogs.comments', { count })}</span>
    </span>
  );
}
