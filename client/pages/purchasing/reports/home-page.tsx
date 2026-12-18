import { useTranslation } from '@nocobase/i18n/client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  BookText,
  ChartColumn,
  ChevronRight,
  ClipboardList,
  FileClock,
  HandCoins,
  LayoutList,
  Library,
  Scale,
  ShoppingBasket,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Skeleton } from '#components/ui/skeleton';

import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { routeKey } from '../../../routing/route-navigation.js';
import { useBuyingBreadcrumb } from './model.js';

/**
 * The home of the reports of Mua hàng: a row for each report that says the question it answers, grouped by what a buyer is after.
 * A report the viewer may not open, or that belongs to a switched-off part (the journal is a book of Kế toán), has no row, so a
 * row that opens is the only kind there is.
 */
interface Entry {
  readonly route: string;
  readonly key: string;
  readonly icon: LucideIcon;
  /** The words of the row; defaults to `purchasingReports.<key>`. */
  readonly words?: string;
  readonly query?: string;
}

const GROUPS: readonly {
  readonly key: string;
  readonly entries: readonly Entry[];
}[] = [
  {
    key: 'open',
    entries: [
      {
        route: 'purchasingReportOpenOrders',
        key: 'openOrders',
        icon: ShoppingBasket,
      },
      {
        route: 'purchasingReportOpenRequests',
        key: 'openRequests',
        icon: ClipboardList,
      },
      {
        route: 'purchasingReportUnbilled',
        key: 'unbilledReceipts',
        icon: FileClock,
      },
    ],
  },
  {
    key: 'prices',
    entries: [
      {
        route: 'purchasingReportItemHistory',
        key: 'itemHistory',
        icon: TrendingUp,
      },
      { route: 'purchasingReportAnalysis', key: 'analysis', icon: ChartColumn },
      {
        route: 'purchasingReportComparison',
        key: 'quotationComparison',
        icon: Scale,
      },
    ],
  },
  {
    key: 'debts',
    entries: [
      {
        route: 'purchasingPayables',
        key: 'payables',
        icon: HandCoins,
        words: 'purchasingReports.home.entries.payables',
      },
      {
        route: 'accountingPartyLedger',
        key: 'supplierLedger',
        icon: Library,
        words: 'purchasingReports.home.entries.supplierLedger',
        query: '?partyType=supplier',
      },
      { route: 'purchasingReportJournal', key: 'journal', icon: BookText },
    ],
  },
];

function useOpenRoutes(): ReadonlyMap<string, AppClientRegisteredRoute> {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  return useMemo(() => {
    const found = new Map<string, AppClientRegisteredRoute>();
    const walk = (list: readonly AppClientRegisteredRoute[]) => {
      for (const route of list) {
        if (denied.has(routeKey(route))) continue;
        if (route.componentLoader) found.set(route.name, route);
        walk(route.children ?? []);
      }
    };
    walk(routes);
    return found;
  }, [routes, denied]);
}

export default function ReportsHomePage(): ReactElement {
  const { t } = useTranslation();
  const open = useOpenRoutes();
  const { loading } = useRouteAccess();
  useBuyingBreadcrumb(null);

  const groups = GROUPS.flatMap((group) => {
    const entries = group.entries.flatMap((entry) => {
      const route = open.get(entry.route);
      return route
        ? [
            {
              ...entry,
              to: `${route.path}${entry.query ?? ''}`,
              title: t(
                entry.words
                  ? `${entry.words}.title`
                  : `purchasingReports.${entry.key}.title`,
              ),
              question: t(
                entry.words
                  ? `${entry.words}.question`
                  : `purchasingReports.${entry.key}.question`,
              ),
            },
          ]
        : [];
    });
    return entries.length ? [{ key: group.key, entries }] : [];
  });

  return (
    <PageContainer data-slot='purchasing-reports-home'>
      <PageHeader
        title={t('purchasingReports.home.title')}
        description={t('purchasingReports.home.description')}
        icon={LayoutList}
        tone='blue'
        compact
      />
      {loading && !groups.length ? (
        <Skeleton className='h-64 w-full' />
      ) : !groups.length ? (
        <EmptyState
          icon={LayoutList}
          tone='blue'
          title={t('purchasingReports.home.noAccess')}
          description={t('purchasingReports.home.noAccessText')}
        />
      ) : (
        <div className='flex min-w-0 flex-col gap-5'>
          {groups.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`purchasing-reports-${group.key}`}
              data-slot='purchasing-reports-group'
              className='flex min-w-0 flex-col gap-1'
            >
              <h2
                id={`purchasing-reports-${group.key}`}
                className='px-1 text-sm font-semibold text-muted-foreground'
              >
                {t(`purchasingReports.home.groups.${group.key}`)}
              </h2>
              <ul className='divide-y rounded-xl border bg-card'>
                {group.entries.map((entry) => (
                  <li key={entry.route}>
                    <Link
                      to={entry.to}
                      data-slot='purchasing-reports-row'
                      data-report={entry.key}
                      className='flex min-h-16 items-center gap-3 px-3 py-2.5 outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 first:rounded-t-xl last:rounded-b-xl pointer-coarse:min-h-18'
                    >
                      <IconTile icon={entry.icon} tone='blue' size={40} />
                      <span className='flex min-w-0 flex-1 flex-col'>
                        <span className='font-medium break-words'>
                          {entry.title}
                        </span>
                        <span className='text-sm text-muted-foreground'>
                          {entry.question}
                        </span>
                      </span>
                      <ChevronRight
                        className='size-4 shrink-0 text-muted-foreground'
                        aria-hidden
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
