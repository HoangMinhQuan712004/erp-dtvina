import { useTranslation } from '@nocobase/i18n/client';
import { SearchIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Input } from '#components/ui/input';
import { MODULE_MAP, type ModuleKey } from '#lib/module-map';
import { matchesSearch } from '#lib/search-text';

import { useRouteAccess } from '../../routing/route-context.js';
import type { RouteNavigationItem } from '../../routing/route-navigation.js';
import { QuickCreate } from '../catalogs/module-home.js';
import { moduleOf, pagesOfGroup, useSubsystemMenu } from './menu.js';
import { BlockHeading, ModuleProcess, PageRows } from './parts.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Trang chủ phân hệ"): the homes of the six subsystems that
 * have no route group of their own. Four are a subsystem's home: the create buttons, the process diagram and reports, then
 * its pages by group. Two list one kind of page across every subsystem, as MISA's Báo cáo and Danh mục do.
 */

/** The documents each home offers to create, of those `DOCUMENT_TYPE_ROUTES` knows. */
const QUICK_CREATE: Partial<Record<ModuleKey, readonly string[]>> = {
  fixedAssets: ['asset'],
};

function Frame({
  module,
  empty,
  children,
}: {
  readonly module: ModuleKey;
  readonly empty: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { icon, tone, title } = moduleOf(module);
  const { loading } = useRouteAccess();
  return (
    <PageContainer>
      <PageHeader
        title={t(title)}
        description={t(`moduleMap.descriptions.${module}`)}
        icon={icon}
        tone={tone}
      />
      {empty && !loading ? (
        <EmptyState
          icon={icon}
          tone={tone}
          title={t('catalogs.home.noAccess', { module: t(title) })}
          description={t('catalogs.home.noAccessText')}
        />
      ) : (
        <div className='@container flex min-w-0 flex-col gap-6'>{children}</div>
      )}
    </PageContainer>
  );
}

interface SectionData {
  readonly module: ModuleKey;
  readonly title: string;
  readonly pages: readonly RouteNavigationItem[];
}

function Section({ title, pages, module }: SectionData): ReactElement {
  return (
    <section
      aria-label={title}
      data-slot='subsystem-home-group'
      className='flex min-w-0 flex-col gap-1'
    >
      <BlockHeading>{title}</BlockHeading>
      <PageRows pages={pages} tone={moduleOf(module).tone} wide />
    </section>
  );
}

function WorkHome({ module }: { readonly module: ModuleKey }): ReactElement {
  const { t } = useTranslation();
  const item = useSubsystemMenu()(module);
  const groups = moduleOf(module).groups.flatMap((group) => {
    // The reports stand beside the diagram.
    if (group.key === 'reports') return [];
    const pages = pagesOfGroup(module, item, group.key);
    return pages.length ? [{ group, pages }] : [];
  });
  return (
    <Frame module={module} empty={!item}>
      <QuickCreate types={QUICK_CREATE[module] ?? []} />
      <ModuleProcess module={module} />
      {groups.map(({ group, pages }) => (
        <Section
          key={group.key}
          title={t(group.title)}
          pages={pages}
          module={module}
        />
      ))}
    </Frame>
  );
}

/** Every report of every subsystem, with a box that finds one by name. */
function ReportsHome(): ReactElement {
  const { t } = useTranslation();
  const menu = useSubsystemMenu();
  const [search, setSearch] = useState('');
  const own: SectionData[] = moduleOf('reports').groups.map((group) => ({
    module: 'reports',
    title: t(group.title),
    pages: pagesOfGroup('reports', menu('reports'), group.key),
  }));
  const others: SectionData[] = MODULE_MAP.filter(
    (module) => module.key !== 'reports',
  ).map((module) => ({
    module: module.key,
    title: t(module.title),
    pages: pagesOfGroup(module.key, menu(module.key), 'reports'),
  }));
  const all = [...own, ...others].filter((section) => section.pages.length);
  const found = all.flatMap((section) => {
    const pages = section.pages.filter(({ route }) => {
      const title = route.navigation?.title ?? '';
      return matchesSearch(t(title, { ns: route.packageName }), search);
    });
    return pages.length ? [{ ...section, pages }] : [];
  });
  return (
    <Frame module='reports' empty={!all.length}>
      <div className='relative w-full sm:w-80'>
        <SearchIcon
          aria-hidden
          className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
        />
        <Input
          type='search'
          value={search}
          aria-label={t('accountingReports.home.searchReports')}
          placeholder={t('accountingReports.home.searchReports')}
          className='pl-8 pointer-coarse:h-11'
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {found.length ? (
        found.map((section) => <Section key={section.title} {...section} />)
      ) : (
        <p role='status' className='px-2 text-sm text-muted-foreground'>
          {t('accountingReports.home.noReport', { search: search.trim() })}
        </p>
      )}
    </Frame>
  );
}

/** Every catalog, under the subsystem it belongs to; the shared ones under their own headings. */
function CatalogsHome(): ReactElement {
  const { t } = useTranslation();
  const menu = useSubsystemMenu();
  const own: SectionData[] = moduleOf('catalogs').groups.map((group) => ({
    module: 'catalogs',
    title: t(group.title),
    pages: pagesOfGroup('catalogs', menu('catalogs'), group.key),
  }));
  const others: SectionData[] = MODULE_MAP.filter(
    (module) => module.key !== 'catalogs',
  ).map((module) => ({
    module: module.key,
    title: t(module.title),
    pages: pagesOfGroup(module.key, menu(module.key), 'catalogs'),
  }));
  const all = [...others, ...own].filter((section) => section.pages.length);
  return (
    <Frame module='catalogs' empty={!all.length}>
      {all.map((section) => (
        <Section key={section.title} {...section} />
      ))}
    </Frame>
  );
}

export function SubsystemHomePage({
  module,
}: {
  readonly module: ModuleKey;
}): ReactElement {
  if (module === 'reports') return <ReportsHome />;
  if (module === 'catalogs') return <CatalogsHome />;
  return <WorkHome module={module} />;
}
