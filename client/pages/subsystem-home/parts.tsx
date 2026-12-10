import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import type { ModuleKey } from '#lib/module-map';

import {
  routeKey,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';
import { REPORT_ENTRIES } from '../accounting/reports/entries.js';
import { moduleOf, pagesOfGroup, useSubsystemMenu } from './menu.js';
import { ProcessDiagram } from './process-diagram.js';
import { useProcess } from './use-process.js';

/** The shared blocks of the subsystem homes (docs/design/dieu-huong-phan-he.md, "Trang chủ phân hệ"). */

const DESCRIPTIONS: ReadonlyMap<string, string> = new Map(
  REPORT_ENTRIES.map((entry) => [
    entry.route,
    `accountingReports.${entry.key}.description`,
  ]),
);

export function PageRows({
  pages,
  tone,
  wide = false,
}: {
  readonly pages: readonly RouteNavigationItem[];
  readonly tone: Tone;
  /** Two columns where there is room. */
  readonly wide?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ul
      className={
        wide
          ? 'grid grid-cols-1 gap-x-4 @[560px]:grid-cols-2 @[1100px]:grid-cols-3'
          : 'flex flex-col'
      }
    >
      {pages.map(({ route }) => {
        const title = route.navigation?.title ?? '';
        const description = DESCRIPTIONS.get(route.name);
        return (
          <li key={routeKey(route)} className='min-w-0'>
            <Link
              to={route.path}
              className='flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
            >
              {route.navigation?.icon ? (
                <IconTile
                  icon={route.navigation.icon as LucideIcon}
                  tone={tone}
                  size={24}
                />
              ) : null}
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='font-medium'>
                  {t(title, { ns: route.packageName, defaultValue: title })}
                </span>
                {description ? (
                  <span className='text-xs text-muted-foreground'>
                    {t(description)}
                  </span>
                ) : null}
              </span>
              <ChevronRight
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function BlockHeading({
  children,
}: {
  readonly children: string;
}): ReactElement {
  return (
    <h2 className='px-2 text-xs font-medium text-muted-foreground uppercase'>
      {children}
    </h2>
  );
}

/** The top of a home: the process diagram (two thirds) and the subsystem's reports beside it. */
export function ModuleProcess({
  module,
}: {
  readonly module: ModuleKey;
}): ReactElement | null {
  const { t } = useTranslation();
  const lanes = useProcess(module);
  const item = useSubsystemMenu()(module);
  const reports = pagesOfGroup(module, item, 'reports');
  const { tone } = moduleOf(module);
  if (!lanes.length && !reports.length) return null;
  return (
    <div
      className={
        lanes.length && reports.length
          ? 'grid min-w-0 gap-6 @[900px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'
          : 'grid min-w-0 gap-6'
      }
    >
      {lanes.length ? (
        <section
          aria-label={t('moduleMap.process.title')}
          data-slot='module-home-process'
          className='flex min-w-0 flex-col gap-2'
        >
          <BlockHeading>{t('moduleMap.process.title')}</BlockHeading>
          <div className='min-w-0 rounded-xl border p-3'>
            <ProcessDiagram lanes={lanes} tone={tone} />
          </div>
        </section>
      ) : null}
      {reports.length ? (
        <section
          aria-label={t('moduleMap.groups.reports')}
          data-slot='module-home-reports'
          className='flex min-w-0 flex-col gap-2'
        >
          <BlockHeading>{t('moduleMap.groups.reports')}</BlockHeading>
          <PageRows pages={reports} tone={tone} />
        </section>
      ) : null}
    </div>
  );
}
