import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { StatusBadge } from '#components/status-badge';

import { inspectionHref, type InspectedOrder, type Result } from './model.js';

const toneOf = (result: Result, waived: boolean) =>
  result === 'pass' ? 'success' : waived ? 'warning' : 'danger';
const wordOf = (result: Result, waived: boolean): string =>
  result === 'fail' && waived ? 'waived' : result;

export function ResultBadge({
  result,
  waived,
}: {
  readonly result: Result;
  readonly waived: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge size='sm' tone={toneOf(result, waived)}>
      {t(`dtvInspection.results.${wordOf(result, waived)}`)}
    </StatusBadge>
  );
}

/** The inspection that decides for a work order beside its state; it opens the inspection for who may read it. */
export function LatestInspection({
  latest,
}: {
  readonly latest: NonNullable<InspectedOrder['latest']>;
}): ReactElement {
  const { t } = useTranslation();
  const badge = (
    <StatusBadge size='sm' tone={toneOf(latest.result, latest.waived)}>
      {t('dtvInspection.latest', {
        number: latest.number,
        result: t(
          `dtvInspection.results.${wordOf(latest.result, latest.waived)}`,
        ),
      })}
    </StatusBadge>
  );
  return latest.canOpen ? (
    <Link
      to={inspectionHref(latest.id)}
      className='inline-flex hover:underline pointer-coarse:min-h-11 pointer-coarse:items-center'
      data-slot='dtv-latest-inspection'
    >
      {badge}
    </Link>
  ) : (
    badge
  );
}
