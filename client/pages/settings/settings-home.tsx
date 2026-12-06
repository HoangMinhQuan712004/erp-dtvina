import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, Settings } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { routeTone } from '#lib/module-tone';
import type { SettingsModule } from '#lib/navigation-transform';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import {
  buildSettingsCatalog,
  routeKey,
} from '../../routing/route-navigation.js';
import { SettingsModuleFigure } from './settings-home-figures.js';

/**
 * The System settings home: the settings modules the viewer may open, as cards grouped by category. Everything shown
 * comes from the registered routes and the shell's permission check, so a module appears here once it is registered
 * under a settings category, and disappears with its permission.
 *
 * Application change (docs/design/visual-language.md, bước 3; storage/ui-workflow/visual-redo-a1/design.md): each card
 * shows the module's 40px tile in the tone its route declares (`withTone`), its one-sentence description and, for
 * modules with an endpoint that already counts what they manage, a live figure (`settings-home-figures.tsx`). Cards
 * have a thin frame on all four sides and no shadow (DESIGN.md).
 */
export default function SettingsHomePage(): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const categories = useMemo(
    () => buildSettingsCatalog(routes, denied),
    [routes, denied],
  );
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
        categories.map((category) => {
          const title = routeText(t, category.route, 'title');
          return (
            <section
              key={routeKey(category.route)}
              aria-label={title}
              className='space-y-3'
            >
              <h2 className='font-heading text-16 font-semibold'>{title}</h2>
              <ul className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
                {category.modules.map((module) => (
                  <li key={routeKey(module.route)} className='min-w-0'>
                    <SettingsCard module={module} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </PageContainer>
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
      className='group flex h-full items-start gap-3 rounded-xl border border-border bg-card p-4 text-card-foreground transition-colors outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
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

/** A navigation text of a route, translated in the namespace of the package that registered it. */
function routeText(
  t: ReturnType<typeof useTranslation>['t'],
  route: AppClientRegisteredRoute,
  field: 'title' | 'description',
): string | undefined {
  const key = route.navigation?.[field];
  return key ? t(key, { ns: route.packageName, defaultValue: key }) : undefined;
}
