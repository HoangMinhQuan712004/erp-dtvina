import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ClockIcon,
  FileTextIcon,
  InboxIcon,
  ListTodoIcon,
  NetworkIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import {
  documentTypeTone,
  type PalettePage,
} from '#components/command-palette-model';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { StatStrip, StatTile } from '#components/stat-tile';
import { StatusBadge } from '#components/status-badge';
import type { Tone } from '#components/tone';
import { useInboxCounts } from '#extensions/nocobase-inbox/use-inbox-data';
import { buildListPath, useListData } from '#hooks/use-list-data';
import type { RecentItems } from '#hooks/use-recent-items';
import { resolveDocumentLinks, searchPagePath } from '#lib/document-links';
import { SHELL_PAGE_TONES } from '#lib/module-tone';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';

const USERS_READ = {
  resource: { type: 'user', id: '*' },
  action: 'read',
} as const;
const UNITS_READ = {
  resource: { type: 'settings', id: 'org.units' },
  action: 'read',
} as const;

/** Recent pages and documents shown on the home page. */
const RECENT_PAGES = 6;
const RECENT_DOCUMENTS = 5;

/**
 * The part of the home page that reads the signed-in shell (visual-language.md, bước 3; design in
 * `storage/ui-workflow/visual-redo-a1/design.md`): the figures under the header, each a link to where they are
 * counted, and the pages and documents opened recently, the same lists Ctrl+K offers before typing.
 *
 * - Unread and To do come from the inbox (the plugin's unread count and the inbox source's waiting items).
 * - Users and Units show only to a viewer who may read them, from the endpoints their settings pages read.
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
   * The block above is open and is the work of the moment: only it and the recently opened list are drawn, the list only
   * once there is something in it. Otherwise the daily part follows the block.
   */
  readonly leadOnly?: boolean;
}): ReactElement {
  return (
    <>
      {lead}
      {leadOnly ? null : <HomeFigures />}
      <HomeRecent pages={pages} recent={recent} hideWhenEmpty={leadOnly} />
    </>
  );
}

function useNumber(): (value: number | undefined) => string {
  const { i18n } = useTranslation();
  const format = useMemo(
    () => new Intl.NumberFormat(i18n.language),
    [i18n.language],
  );
  // A figure still loading or unavailable reads as a dash rather than a misleading 0.
  return (value) => (value === undefined ? '–' : format.format(value));
}

function HomeFigures(): ReactElement {
  const { t } = useTranslation();
  const number = useNumber();
  // The figures are the inbox's own, the same ones the bell, the sidebar and the page's tabs show.
  const { unread: unreadCount, todo } = useInboxCounts();
  const users = useCan(USERS_READ);
  const units = useCan(UNITS_READ);
  const usersCount = useListData<{ meta?: { total?: number } }>(
    buildListPath('erp/users', { pageSize: 1 }),
    { active: users.can },
  );
  const lockedCount = useListData<{ meta?: { total?: number } }>(
    buildListPath('erp/users', { pageSize: 1, status: 'disabled' }),
    { active: users.can },
  );
  const unitList = useListData<{
    data: readonly { readonly head: unknown; readonly active?: boolean }[];
  }>('org/units', { active: units.can });
  const unitTotal = unitList.data?.data.length;
  const headless = unitList.data?.data.filter(
    (unit) => unit.active !== false && !unit.head,
  ).length;
  const locked = lockedCount.data?.meta?.total;

  return (
    <StatStrip label={t('homeDashboard.stats.label')}>
      <FigureLink
        to='/inbox'
        icon={InboxIcon}
        tone={SHELL_PAGE_TONES.inbox}
        label={t('homeDashboard.stats.unread')}
        value={number(unreadCount)}
        hint={
          unreadCount === undefined
            ? undefined
            : unreadCount > 0
              ? t('homeDashboard.stats.unreadHint')
              : t('homeDashboard.stats.unreadNone')
        }
      />
      <FigureLink
        to='/inbox?tab=todo'
        icon={ListTodoIcon}
        tone='amber'
        label={t('homeDashboard.stats.todo')}
        value={number(todo)}
        hint={
          todo === undefined
            ? undefined
            : todo > 0
              ? t('homeDashboard.stats.todoHint')
              : t('homeDashboard.stats.todoNone')
        }
      />
      {users.can ? (
        <FigureLink
          to='/settings/users'
          icon={UsersIcon}
          tone='blue'
          label={t('homeDashboard.stats.users')}
          value={number(usersCount.data?.meta?.total)}
          hint={
            locked === undefined
              ? undefined
              : locked > 0
                ? t('homeDashboard.stats.usersLocked', {
                    count: locked,
                    total: number(locked),
                  })
                : t('homeDashboard.stats.usersNoneLocked')
          }
        />
      ) : null}
      {units.can ? (
        <FigureLink
          to='/settings/organization'
          icon={NetworkIcon}
          tone='teal'
          label={t('homeDashboard.stats.units')}
          value={number(unitTotal)}
          hint={
            headless === undefined
              ? undefined
              : headless > 0
                ? t('homeDashboard.stats.unitsWithoutHead', {
                    count: headless,
                    total: number(headless),
                  })
                : t('homeDashboard.stats.unitsAllHeaded')
          }
        />
      ) : null}
    </StatStrip>
  );
}

/** A stat tile that opens where its figure is counted; the link's name is the label, the figure and the hint. */
function FigureLink({
  to,
  icon,
  tone,
  label,
  value,
  hint,
}: {
  readonly to: string;
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly label: string;
  readonly value: string;
  readonly hint?: ReactNode;
}): ReactElement {
  return (
    <Link
      to={to}
      data-slot='home-figure'
      className='flex min-w-44 shrink-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-w-0 sm:flex-1 sm:shrink'
    >
      <StatTile
        icon={icon}
        tone={tone}
        label={label}
        value={value}
        hint={hint}
        className='w-full min-w-0 transition-colors hover:bg-hover sm:min-w-0'
      />
    </Link>
  );
}

function isDocumentStatus(value: unknown): value is DocumentStatus {
  return DOCUMENT_STATUSES.includes(value as DocumentStatus);
}

function HomeRecent({
  pages,
  recent,
  hideWhenEmpty,
}: {
  readonly pages: readonly PalettePage[];
  readonly recent: RecentItems;
  readonly hideWhenEmpty: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  const byKey = new Map(pages.map((page) => [page.key, page]));
  // The home page itself is where the person is; it is not offered as a place to go back to.
  const recentPages = recent.pages
    .flatMap((entry) => {
      const page = byKey.get(entry.key);
      return page && page.path !== '/' ? [page] : [];
    })
    .slice(0, RECENT_PAGES);
  const recentDocuments = recent.documents.slice(0, RECENT_DOCUMENTS);
  const empty = recentPages.length === 0 && recentDocuments.length === 0;
  if (empty && hideWhenEmpty) return null;

  return (
    <section aria-labelledby='home-recent' className='space-y-3'>
      <h2 id='home-recent' className='font-heading text-base font-semibold'>
        {t('homeDashboard.recent.title')}
      </h2>
      {empty ? (
        <EmptyState
          icon={ClockIcon}
          tone='green'
          title={t('homeDashboard.recent.emptyTitle')}
          description={t('homeDashboard.recent.emptyDescription')}
          className='rounded-xl border border-border py-8'
        />
      ) : (
        <div className='grid gap-x-8 gap-y-6 lg:grid-cols-2'>
          {recentPages.length ? (
            <RecentList title={t('homeDashboard.recent.pages')}>
              {recentPages.map((page) => (
                <li key={page.key}>
                  <Link
                    to={page.path}
                    className='flex min-h-11 items-center gap-3 px-1 py-2 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
                  >
                    <IconTile
                      icon={page.icon ?? FileTextIcon}
                      tone={page.tone}
                      size={24}
                    />
                    <span className='min-w-0 flex-1 truncate font-medium'>
                      {page.title}
                    </span>
                    {page.context.length ? (
                      <span className='max-w-[50%] shrink-0 truncate text-xs text-muted-foreground'>
                        {page.context.join(' › ')}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </RecentList>
          ) : null}
          {recentDocuments.length ? (
            <RecentList title={t('homeDashboard.recent.documents')}>
              {recentDocuments.map((document) => (
                <li key={`${document.type}:${document.id}`}>
                  <Link
                    to={
                      links.recordPath(document.type, document.id) ??
                      searchPagePath(
                        document.number ?? document.label ?? '',
                        document.type,
                      )
                    }
                    className='flex min-h-11 items-center gap-3 px-1 py-2 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
                  >
                    <IconTile
                      icon={FileTextIcon}
                      tone={documentTypeTone(document.type, document.tone)}
                      size={24}
                    />
                    <span className='flex min-w-0 flex-1 items-baseline gap-2'>
                      {document.number ? (
                        <span className='shrink-0 font-medium tabular-nums'>
                          {document.number}
                        </span>
                      ) : null}
                      {document.label && document.label !== document.number ? (
                        <span className='min-w-0 truncate'>
                          {document.label}
                        </span>
                      ) : null}
                    </span>
                    <span className='hidden max-w-40 shrink-0 truncate text-xs text-muted-foreground sm:inline'>
                      {t(document.typeTitle)}
                    </span>
                    {isDocumentStatus(document.status) ? (
                      <StatusBadge status={document.status} size='sm'>
                        {t(`docs.statuses.${document.status}`)}
                      </StatusBadge>
                    ) : null}
                  </Link>
                </li>
              ))}
            </RecentList>
          ) : null}
        </div>
      )}
    </section>
  );
}

function RecentList({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='min-w-0 space-y-1'>
      <h3 className='text-sm text-muted-foreground'>{title}</h3>
      <ul className='divide-y divide-border border-y border-border'>
        {children}
      </ul>
    </div>
  );
}
