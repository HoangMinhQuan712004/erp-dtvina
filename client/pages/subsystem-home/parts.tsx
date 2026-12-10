import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, SearchIcon, type LucideIcon } from 'lucide-react';
import { Fragment, type ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Input } from '#components/ui/input';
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

export function SearchBox({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <div className='relative w-full sm:w-80'>
      <SearchIcon
        aria-hidden
        className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
      />
      <Input
        type='search'
        value={value}
        aria-label={label}
        placeholder={label}
        className='pl-8 pointer-coarse:h-11'
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export interface EntryRow {
  readonly key: string;
  readonly title: string;
  readonly to: string;
  /** The caption the row stands under, shown above the first row that has it. */
  readonly caption?: string;
}

/** A group of pages as a card, in a column layout that does not cut one in two. */
export function EntryCard({
  title,
  rows,
  state,
}: {
  readonly title: string;
  readonly rows: readonly EntryRow[];
  /** The history state of its links: the subsystem they open from. */
  readonly state?: unknown;
}): ReactElement {
  return (
    <section
      aria-label={title}
      data-slot='entry-card'
      className='mb-4 break-inside-avoid rounded-xl border p-2'
    >
      <h3 className='px-2 py-1 text-sm font-semibold'>{title}</h3>
      <ul>
        {rows.map((row, index) => (
          <Fragment key={row.key}>
            {row.caption && row.caption !== rows[index - 1]?.caption ? (
              <li className='px-2 pt-2 pb-0.5 text-xs text-muted-foreground'>
                {row.caption}
              </li>
            ) : null}
            <li>
              <Link
                to={row.to}
                state={state}
                className='flex min-h-8 items-center rounded-md px-2 py-1 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
              >
                {row.title}
              </Link>
            </li>
          </Fragment>
        ))}
      </ul>
    </section>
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
