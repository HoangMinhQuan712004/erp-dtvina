import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import type { PalettePage } from '#components/command-palette-model';
import type { RecentItems } from '#hooks/use-recent-items';

import { HomeFinance } from './finance.js';
import { useRecentRows } from './recent-rows.js';
import { HomeRecent } from './recent.js';
import { HomeTodo } from './todo.js';

/**
 * The part of the home page that reads the signed-in shell (`.agents/rules/shell.md`, "Trang chủ"): what waits for the
 * viewer ("Cần xử lý"), the company's money ("Tình hình tài chính", for who may read the accounting reports) and, in a
 * column of its own from 1024px, what was opened recently.
 */
export function HomeDashboard({
  pages,
  recent,
  lead,
  leadOnly = false,
}: {
  readonly pages: readonly PalettePage[];
  readonly recent: RecentItems;
  /** A block drawn first (the first setup of a new installation), open or folded into a strip. */
  readonly lead?: ReactNode;
  /**
   * The block above is open and is the work of the moment: only it and the recently opened list are drawn. Otherwise the
   * daily part follows the block.
   */
  readonly leadOnly?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const rows = useRecentRows(pages, recent);
  // A list with nothing in it is not drawn, and takes no column.
  const list = rows.length ? <HomeRecent rows={rows} /> : null;
  return (
    <div className='flex min-w-0 flex-col gap-4.5'>
      {lead}
      {leadOnly ? (
        list
      ) : (
        <div
          className={cn(
            'grid grid-cols-1 items-start gap-4.5',
            list && 'lg:grid-cols-[minmax(0,1fr)_21.25rem]',
          )}
        >
          <div
            role='group'
            aria-label={t('homeDashboard.stats.label')}
            className='flex min-w-0 flex-col gap-4.5'
          >
            <HomeTodo />
            <HomeFinance />
          </div>
          {list}
        </div>
      )}
    </div>
  );
}
