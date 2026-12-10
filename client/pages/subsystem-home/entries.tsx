import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import type { ModuleKey } from '#lib/module-map';
import { matchesSearch } from '#lib/search-text';
import { openState } from '#lib/subsystem';

import {
  routeKey,
  type RouteNavigationItem,
} from '../../routing/route-navigation.js';
import { useSubsystemMenu, moduleOf } from './menu.js';
import { EntryCard, SearchBox } from './parts.js';

/**
 * Application change (docs/design/quy-hoach-erp.md, màn 6 "Mọi lối vào"): the foot of a subsystem's overview lists
 * every page of its column, divided into the same groups under the same captions, with a box that finds one by name.
 */
export function ModuleEntries({
  module,
}: {
  readonly module: ModuleKey;
}): ReactElement | null {
  const { t } = useTranslation();
  const item = useSubsystemMenu()(module);
  const [search, setSearch] = useState('');
  if (!item) return null;
  const titleOf = ({ route }: RouteNavigationItem): string => {
    const title = route.navigation?.title ?? '';
    return t(title, { ns: route.packageName, defaultValue: title });
  };
  const daily = item.children.filter((child) => !child.children.length);
  const cards = [
    ...(daily.length
      ? [{ key: 'daily', title: t('moduleMap.daily'), rows: daily }]
      : []),
    ...item.children
      .filter((child) => child.children.length)
      .map((group) => ({
        key: routeKey(group.route),
        title: titleOf(group),
        rows: group.children,
      })),
  ].flatMap((card) => {
    // A caption holds until the next one, so a search keeps the caption of what it finds.
    let caption: string | undefined;
    const rows = card.rows.flatMap((row) => {
      caption = row.heading ?? caption;
      return matchesSearch(titleOf(row), search)
        ? [
            {
              key: routeKey(row.route),
              title: titleOf(row),
              to: row.route.path,
              caption: caption ? t(caption) : undefined,
            },
          ]
        : [];
    });
    return rows.length ? [{ ...card, rows }] : [];
  });
  const name = t(moduleOf(module).title);
  const searchLabel = t('moduleMap.entriesBlock.search', { module: name });
  return (
    <section
      aria-label={t('moduleMap.entriesBlock.title')}
      data-slot='module-entries'
      className='@container flex min-w-0 flex-col gap-3'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='px-2 text-xs font-medium text-muted-foreground uppercase'>
          {t('moduleMap.entriesBlock.title')}
        </h2>
        <SearchBox label={searchLabel} value={search} onChange={setSearch} />
      </div>
      {cards.length ? (
        <div className='columns-1 gap-4 @[560px]:columns-2 @[900px]:columns-3'>
          {cards.map((card) => (
            <EntryCard
              key={card.key}
              title={card.title}
              rows={card.rows}
              state={openState(module)}
            />
          ))}
        </div>
      ) : (
        <p role='status' className='px-2 text-sm text-muted-foreground'>
          {t('moduleMap.entriesBlock.none', { search: search.trim() })}
        </p>
      )}
    </section>
  );
}
