import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement, type ReactNode } from 'react';

import type { PalettePage } from '#components/command-palette-model';
import type { RecentItems } from '#hooks/use-recent-items';
import { useListData } from '#hooks/use-list-data';

import { FocusCard, FocusSkeleton } from './focus.js';
import { HomeFinance } from './finance.js';
import { Hero, QuickBar } from './hero.js';
import { arrange, type HomeSummary, type Welcome } from './model.js';
import { useRecentRows } from './recent-rows.js';
import { HomeRecent } from './recent.js';
import { HomeTodo } from './todo.js';
import { HomeWelcome } from './welcome.js';

const SCOPES = [
  'documents/salesInvoice',
  'documents/purchaseInvoice',
  'documents/paymentEntry',
  'documents/journalEntry',
];

/** Rows of "Mở gần đây" in the band across the page: one line of four at the widest. */
const STRIP = 4;

/**
 * The part of the home page that reads the signed-in shell (`.agents/rules/shell.md`, "Trang chủ"), in the order of
 * `storage/ui-workflow/vong-3/trang-chu/p2/`: the greeting strip with the card "làm trước" and "Tạo nhanh", the money
 * block (for who may read the accounting reports), "Cần xử lý" in up to three cards, and what was opened recently. A
 * person with nothing waiting sees "Phân hệ của bạn" in place of "Cần xử lý". Each block reads for itself: one that fails
 * says so with a button, and the others carry on.
 *
 * With the first setup open (`setupNote`), the strip is the slim one, the setup is the work of the moment and the daily
 * blocks wait.
 */
export function HomeDashboard({
  pages,
  recent,
  lead,
  leadOnly = false,
  setupNote,
}: {
  readonly pages: readonly PalettePage[];
  readonly recent: RecentItems;
  /** A block drawn first (the first setup of a new installation), open or folded into a strip. */
  readonly lead?: ReactNode;
  /** The setup is open: only it and the recently opened list are drawn under the greeting. */
  readonly leadOnly?: boolean;
  /** The line under the greeting while the setup is open. */
  readonly setupNote?: string;
}): ReactElement {
  const { t } = useTranslation();
  const rows = useRecentRows(pages, recent, STRIP);
  const recentBand = rows.length ? (
    <HomeRecent rows={rows} layout='strip' />
  ) : null;
  if (leadOnly)
    return (
      <div className='flex min-w-0 flex-col gap-4.5'>
        <Hero note={setupNote} art='finance' quick={false} />
        {lead}
        {recentBand}
      </div>
    );
  return (
    <div
      role='group'
      aria-label={t('homeDashboard.stats.label')}
      className='flex min-w-0 flex-col gap-4.5'
    >
      {lead}
      <Daily recentBand={recentBand} />
      <QuickBar />
    </div>
  );
}

function Daily({
  recentBand,
}: {
  readonly recentBand: ReactElement | null;
}): ReactElement {
  const summary = useListData<{ data: HomeSummary }>(
    'accounting/homeSummary?detail=true',
    { scopes: SCOPES, remember: true },
  );
  const data = summary.data?.data;
  const arranged = useMemo(() => arrange(data), [data]);
  // Nothing waits: the strip says where the person belongs, and the modules take the place of the cards.
  const idle = Boolean(data) && arranged.total === 0;
  const welcome = useListData<{ data: Welcome }>('accounting/homeWelcome', {
    active: idle,
    remember: true,
  });
  return (
    <>
      <Hero art={idle ? 'logistics' : 'approve'}>
        {data ? (
          <FocusCard
            summary={data}
            focus={arranged.focus}
            welcome={welcome.data?.data}
          />
        ) : summary.error ? null : (
          <FocusSkeleton />
        )}
      </Hero>
      <HomeFinance />
      {idle ? (
        <HomeWelcome read={welcome} />
      ) : (
        <HomeTodo read={summary} arranged={arranged} />
      )}
      {recentBand}
    </>
  );
}
