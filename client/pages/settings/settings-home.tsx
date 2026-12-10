import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, Settings } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { routeTone } from '#lib/module-tone';
import type {
  SettingsCategory,
  SettingsModule,
} from '#lib/navigation-transform';
import { SETTINGS_CATEGORY } from '#lib/settings-arrangement';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import {
  buildSettingsCatalog,
  routeKey,
} from '../../routing/route-navigation.js';
import { SettingsModuleFigure } from './settings-home-figures.js';

/**
 * The System settings home: the settings modules the viewer may open, grouped by category. Everything shown comes from
 * the registered routes and the shell's permission check, so a module appears here once it is registered under a
 * settings category, and disappears with its permission.
 *
 * Application change (docs/design/quy-hoach-erp.md, L6 and màn 7): the four groups of the settings sidebar, drawn by
 * what each holds. The module settings come first as a row of shortcuts; the company and the shared settings are
 * cards; the technical pages, which most people never need, are three short lists at the end. Each card shows the
 * module's tile in the tone its route declares (`withTone`), its description and, where an endpoint already counts what
 * the module manages, a live figure (`settings-home-figures.tsx`). Cards have a thin frame on all four sides and no
 * shadow (DESIGN.md).
 */
export default function SettingsHomePage(): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const categories = useMemo(() => {
    const catalog = buildSettingsCatalog(routes, denied);
    // The shortcuts lead the page; the sidebar keeps the catalog's own order.
    const first = (category: SettingsCategory) =>
      category.route.name === SETTINGS_CATEGORY.modules ? 0 : 1;
    return [...catalog].sort((a, b) => first(a) - first(b));
  }, [routes, denied]);
  return (
    <PageContainer className='space-y-8'>
      <PageHeader
        icon={Settings}
        tone='slate'
        title={t('settings.title')}
        description={t('settings.home.description')}
      />
      {loading ? (
        <Loading />
      ) : categories.length === 0 ? (
        <EmptyState
          icon={Settings}
          tone='slate'
          title={t('settings.home.empty')}
          description={t('settingsHome.emptyDescription')}
        />
      ) : (
        categories.map((category) => (
          <CategorySection key={routeKey(category.route)} category={category} />
        ))
      )}
    </PageContainer>
  );
}

function CategorySection({
  category,
}: {
  readonly category: SettingsCategory;
}): ReactElement {
  const { t } = useTranslation();
  const title = routeText(t, category.route, 'title');
  const name = category.route.name;
  if (name === SETTINGS_CATEGORY.modules)
    return (
      <Section title={title} hint={t('settingsHome.modulesHint')}>
        <ul className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
          {category.modules.map((module) => (
            <li key={routeKey(module.route)} className='min-w-0'>
              <Shortcut module={module} />
            </li>
          ))}
        </ul>
      </Section>
    );
  if (name === SETTINGS_CATEGORY.technical)
    return (
      <Section title={title} hint={t('settingsHome.technicalHint')}>
        <TechnicalLists modules={category.modules} />
      </Section>
    );
  return (
    <Section
      title={title}
      heading={
        name === SETTINGS_CATEGORY.shared
          ? t('settingsHome.sharedTitle')
          : undefined
      }
    >
      <ul className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
        {category.modules.map((module) => (
          <li key={routeKey(module.route)} className='min-w-0'>
            <SettingsCard module={module} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** A category: its name, as the sidebar has it, or the longer `heading` the page has room for. */
function Section({
  title,
  heading = title,
  hint,
  children,
}: {
  readonly title: string | undefined;
  readonly heading?: string;
  readonly hint?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-label={title} className='space-y-3'>
      <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1'>
        <h2 className='font-heading text-16 font-semibold'>{heading}</h2>
        {hint ? <p className='text-sm text-muted-foreground'>{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

const CARD =
  'group flex h-full gap-3 rounded-xl border border-border bg-card text-card-foreground transition-colors outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

function Shortcut({
  module,
}: {
  readonly module: SettingsModule;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Link
      to={module.target.path}
      data-slot='settings-shortcut'
      className={`${CARD} items-center p-3`}
    >
      <IconTile
        icon={module.route.navigation?.icon ?? Settings}
        tone={routeTone(module.route)}
        size={40}
      />
      <span className='min-w-0 text-16 font-medium'>
        {routeText(t, module.route, 'title')}
      </span>
    </Link>
  );
}

function SettingsCard({ module }: { module: SettingsModule }): ReactElement {
  const { t } = useTranslation();
  // The card's text is its accessible name: the module, what it is for, and its figure.
  const title = routeText(t, module.route, 'title');
  const description = routeText(t, module.route, 'description');
  const Icon = module.route.navigation?.icon ?? Settings;
  return (
    <Link
      to={module.target.path}
      data-slot='settings-card'
      className={`${CARD} items-start p-4`}
    >
      <IconTile icon={Icon} tone={routeTone(module.route)} size={40} />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <span className='text-16 font-medium'>{title}</span>
        {description ? (
          <span className='text-sm leading-6 text-muted-foreground'>
            {description}
          </span>
        ) : null}
        <SettingsModuleFigure route={module.route} />
      </div>
      <ChevronRight
        aria-hidden
        className='mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none'
      />
    </Link>
  );
}

const AI = new Set(['agents', 'models', 'runtimes', 'skills', 'usage']);
const SECURITY = new Set(['authenticationSettings', 'apiKeysSystem']);

/** The technical pages in three lists; a page in neither of the first two is infrastructure. */
function TechnicalLists({
  modules,
}: {
  readonly modules: readonly SettingsModule[];
}): ReactElement {
  const { t } = useTranslation();
  const listOf = (module: SettingsModule) =>
    AI.has(module.route.name)
      ? 'ai'
      : SECURITY.has(module.route.name)
        ? 'security'
        : 'infrastructure';
  return (
    <div className='grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3'>
      {(['ai', 'security', 'infrastructure'] as const).map((list) => {
        const own = modules.filter((module) => listOf(module) === list);
        if (own.length === 0) return null;
        const title = t(`settingsHome.technical.${list}`);
        return (
          <div
            key={list}
            role='group'
            aria-label={title}
            className='rounded-xl border border-border bg-card p-2 text-card-foreground'
          >
            <h3 className='px-2 py-1 font-medium'>{title}</h3>
            <ul>
              {own.map((module) => {
                const Icon = module.route.navigation?.icon ?? Settings;
                return (
                  <li key={routeKey(module.route)}>
                    <Link
                      to={module.target.path}
                      data-slot='settings-link'
                      className='flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm transition-colors outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
                    >
                      <Icon className='size-4 shrink-0 text-muted-foreground' />
                      <span className='min-w-0'>
                        {routeText(t, module.route, 'title')}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** A navigation text of a route, translated in the namespace of the package that registered it. */
function routeText(
  t: ReturnType<typeof useTranslation>['t'],
  route: AppClientRegisteredRoute,
  field: 'title' | 'description',
): string | undefined {
  const key = route.navigation?.[field];
  return key ? t(key, { ns: route.packageName, defaultValue: key }) : undefined;
}
