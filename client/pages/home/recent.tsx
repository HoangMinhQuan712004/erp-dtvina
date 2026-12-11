import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';

import { HomeBlock, ROW_LINK } from './block.js';
import type { RecentRow } from './recent-rows.js';

export function HomeRecent({
  rows,
}: {
  readonly rows: readonly RecentRow[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <HomeBlock title={t('homeDashboard.recent.title')} slot='home-recent'>
      <ul className='divide-y border-t'>
        {rows.map((row) => (
          <li key={row.key}>
            <Link to={row.to} className={ROW_LINK}>
              <IconTile icon={row.icon} tone={row.tone} />
              <span className='min-w-0 flex-1'>
                <span className='block truncate font-medium'>{row.name}</span>
                {row.note ? (
                  <span className='block truncate text-muted-foreground'>
                    {row.note}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </HomeBlock>
  );
}
