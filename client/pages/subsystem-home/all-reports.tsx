import { useTranslation } from '@nocobase/i18n/client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';
import { cn } from 'cn';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { MODULE_MAP, type ModuleKey } from '#lib/module-map';
import { matchesSearch } from '#lib/search-text';
import { openState } from '#lib/subsystem';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import { moduleOf } from './menu.js';
import { REPORT_CATEGORIES } from './report-categories.js';
import { EntryCard, SearchBox } from './parts.js';

/**
 * Application change (docs/design/quy-hoach-erp.md, màn 5 "Tất cả báo cáo"): every report, divided by kind, with a box
 * that finds one by name. `?category=` shows one kind; `?module=` says which subsystem it was opened from, and the
 * reports about a party then show that subsystem's side only. A report the viewer may not open, the other accounting
 * regime's forms among them, is not listed.
 */

/** The pages about a party as one side sees them: their own names, narrowed to that side. */
const PARTY_SIDE: Partial<
  Record<ModuleKey, { partyType: string; hidden: string; prefix: string }>
> = {
  sales: {
    partyType: 'customer',
    hidden: 'accountingAgingPayable',
    prefix: 'customer',
  },
  purchasing: {
    partyType: 'supplier',
    hidden: 'accountingAgingReceivable',
    prefix: 'supplier',
  },
};

const PARTY_PAGES: Readonly<Record<string, string>> = {
  accountingPartyLedger: 'Ledger',
  accountingPartySummary: 'Summary',
};

/** Every route the viewer may open, by name. */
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

export function AllReportsPage(): ReactElement {
  const { t } = useTranslation();
  const open = useOpenRoutes();
  const { loading } = useRouteAccess();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const asked = params.get('module');
  const from = MODULE_MAP.find((module) => module.key === asked)?.key;
  const module = from ?? 'accounting';
  const side = from ? PARTY_SIDE[from] : undefined;

  const all = REPORT_CATEGORIES.flatMap(([key, names]) => {
    const rows = names.flatMap((name) => {
      const route = open.get(name);
      if (!route || name === side?.hidden) return [];
      const narrowed = side && PARTY_PAGES[name];
      const title = route.navigation?.title ?? route.breadcrumb?.title ?? '';
      return [
        {
          key: name,
          title: narrowed
            ? t(`moduleMap.entries.${side.prefix}${narrowed}`)
            : t(title, { ns: route.packageName, defaultValue: title }),
          to: narrowed
            ? `${route.path}?partyType=${side.partyType}`
            : route.path,
        },
      ];
    });
    return rows.length
      ? [{ key, title: t(`moduleMap.reportCategories.${key}`), rows }]
      : [];
  });
  const chosen = all.find((card) => card.key === params.get('category'));
  // A search looks through every kind.
  const cards = (!search.trim() && chosen ? [chosen] : all).flatMap((card) => {
    const rows = card.rows.filter((row) => matchesSearch(row.title, search));
    return rows.length ? [{ ...card, rows }] : [];
  });
  const choose = (category: string | undefined) => {
    setSearch('');
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (category) next.set('category', category);
        else next.delete('category');
        return next;
      },
      { replace: true },
    );
  };
  const { icon, tone } = moduleOf(module);
  const title = t('moduleMap.entries.allReports');

  const kind = (key: string | undefined, label: string, count: number) => (
    <li key={key ?? 'all'} className='shrink-0'>
      <button
        type='button'
        aria-pressed={!search.trim() && chosen?.key === key}
        className='flex min-h-9 w-full items-center justify-between gap-3 rounded-md px-2 py-1 text-left text-sm whitespace-nowrap outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-accent aria-pressed:font-semibold pointer-coarse:min-h-11 md:whitespace-normal'
        onClick={() => choose(key)}
      >
        {label}
        <span className='text-xs text-muted-foreground tabular-nums'>
          {count}
        </span>
      </button>
    </li>
  );

  return (
    <PageContainer>
      <PageHeader
        title={title}
        description={t('moduleMap.descriptions.reports')}
        icon={icon}
        tone={tone}
      />
      {!all.length && !loading ? (
        <EmptyState
          icon={icon}
          tone={tone}
          title={t('catalogs.home.noAccess', { module: title })}
          description={t('catalogs.home.noAccessText')}
        />
      ) : (
        <div className='flex min-w-0 flex-col gap-4'>
          <SearchBox
            label={t('accountingReports.home.searchReports')}
            value={search}
            onChange={setSearch}
          />
          <div className='flex min-w-0 flex-col gap-4 md:flex-row'>
            <nav
              aria-label={t('moduleMap.reportCategories.label')}
              className='min-w-0 md:w-56 md:shrink-0'
            >
              <ul className='flex gap-1 overflow-x-auto md:flex-col'>
                {kind(
                  undefined,
                  t('moduleMap.reportCategories.all'),
                  all.reduce((sum, card) => sum + card.rows.length, 0),
                )}
                {all.map((card) =>
                  kind(card.key, card.title, card.rows.length),
                )}
              </ul>
            </nav>
            <div className='@container min-w-0 flex-1'>
              {cards.length ? (
                <div
                  className={cn(
                    'gap-4',
                    cards.length > 1 && 'columns-1 @[640px]:columns-2',
                  )}
                >
                  {cards.map((card) => (
                    <EntryCard
                      key={card.key}
                      title={card.title}
                      rows={card.rows}
                      state={openState(from ?? null)}
                    />
                  ))}
                </div>
              ) : (
                <p role='status' className='px-2 text-sm text-muted-foreground'>
                  {t('accountingReports.home.noReport', {
                    search: search.trim(),
                  })}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
}
