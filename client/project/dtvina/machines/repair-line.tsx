import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { momentText } from '#lib/day-text';

import { LINK, REPAIR_PATH, type RepairShown } from './model.js';

/** Which repair, since when and what is wrong. */
export function RepairLine({
  repair,
}: {
  readonly repair: RepairShown;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {repair.id ? (
        <Link
          className={LINK}
          to={`${REPAIR_PATH}/${encodeURIComponent(repair.id)}`}
        >
          {t('dtvMachines.repair', { number: repair.number ?? '' })}
        </Link>
      ) : null}
      {repair.since ? (
        <span className='text-foreground'>
          {t('dtvMachines.since', { at: momentText(repair.since) })}
        </span>
      ) : null}
      {repair.what ? (
        <span className='break-words whitespace-pre-line text-foreground'>
          {repair.what}
        </span>
      ) : null}
    </>
  );
}
