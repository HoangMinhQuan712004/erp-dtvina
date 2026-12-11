import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangle, Search, Settings, X } from 'lucide-react';
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';

import { useSystemStatusSummary } from '#hooks/use-system-status';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#components/ui/input-group';
import { Kbd } from '#components/ui/kbd';
import {
  settingsGroups,
  settingsRegionPages,
  type SettingsEntry,
  type SettingsGroup,
} from '#lib/settings-arrangement';
import { openState } from '#lib/subsystem';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import {
  buildSettingsCatalog,
  routeKey,
} from '../../routing/route-navigation.js';
import {
  routeText,
  settingsSearchIndex,
  type SettingHit,
} from './settings-search-model.js';

/**
 * The System settings page: the place to find a setting (owner, 2026-12-11; .agents/rules/shell.md, "System settings:
 * the column and the page"). A search box over every settings page and single setting, and under it the five groups of
 * the settings column as bands of short rows, all of it on one desktop screen. Everything shown comes from the registered routes and the shell's permission
 * check, so a page appears here once it is registered and disappears with its permission.
 *
 * Application change: replaces the template's card home (settings-navigation.md).
 */
export default function SettingsHomePage(): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const catalog = useMemo(
    () => buildSettingsCatalog(routes, denied),
    [routes, denied],
  );
  const groups = useMemo(
    () =>
      settingsGroups(
        catalog,
        settingsRegionPages(routes, (route) => !denied.has(routeKey(route))),
      ),
    [catalog, routes, denied],
  );
  // The one line about the system, shown only when something needs a look (docs/design/cai-dat-gon.md, mục 5).
  const status = useSystemStatusSummary(
    groups.some((group) =>
      group.entries.some((entry) => entry.key === 'systemStatus'),
    ),
  );
  const statusRow = groups
    .flatMap((group) => group.entries)
    .find((entry) => entry.key === 'systemStatus');
  const [query, setQuery] = useState('');
  // The box answers each key at once; the list follows.
  const asked = useDeferredValue(query.trim());
  const searching = asked.length > 0;
  // Built on the first key, in the language at hand, and not again for the next ones.
  const search = useMemo(
    () =>
      searching ? settingsSearchIndex(t, groups, catalog, denied) : undefined,
    [searching, t, groups, catalog, denied],
  );
  const hits = useMemo(() => search?.(asked) ?? [], [search, asked]);
  const results = useRef<HTMLUListElement>(null);
  return (
    <PageContainer className='space-y-4 sm:space-y-4 md:p-6'>
      <PageHeader icon={Settings} tone='slate' title={t('settings.title')} />
      {loading ? (
        <Loading />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Settings}
          tone='slate'
          title={t('settings.home.empty')}
          description={t('settingsHome.emptyDescription')}
        />
      ) : (
        <>
          <SearchBox
            query={query}
            onQuery={setQuery}
            onEnter={() => results.current?.querySelector('a')?.click()}
            onDown={() => results.current?.querySelector('a')?.focus()}
          />
          {status && status.problems > 0 && statusRow ? (
            <StatusLine
              problems={status.problems}
              down={status.level === 'down'}
              to={statusRow.route.path}
            />
          ) : null}
          {searching ? (
            <Results hits={hits} query={asked} listRef={results} />
          ) : (
            <div className='@container'>
              <div className='grid grid-cols-1 gap-3'>
                {groups.map((group) => (
                  <GroupBlock key={group.key} group={group} />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </PageContainer>
  );
}

/** "/" puts the cursor in the box. Nothing focuses it by itself, so a phone's keyboard does not cover the page. */
function SearchBox({
  query,
  onQuery,
  onEnter,
  onDown,
}: {
  readonly query: string;
  readonly onQuery: (query: string) => void;
  readonly onEnter: () => void;
  readonly onDown: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey)
        return;
      const target = event.target as HTMLElement;
      // Typing "/" in a field, or anything over an open dialog, stays where it is.
      if (
        target.closest('input, textarea, select, [contenteditable="true"]') ||
        document.querySelector('[role="dialog"]')
      )
        return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const label = t('settingsHome.search.label');
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && query) {
      event.preventDefault();
      onQuery('');
    } else if (event.key === 'Enter' && query.trim()) {
      event.preventDefault();
      onEnter();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      onDown();
    }
  };
  return (
    <InputGroup className='h-10 max-w-2xl bg-card pointer-coarse:h-11'>
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        type='text'
        role='searchbox'
        enterKeyHint='search'
        autoComplete='off'
        aria-label={label}
        aria-keyshortcuts='/'
        placeholder={label}
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <InputGroupAddon align='inline-end'>
        {query ? (
          <InputGroupButton
            size='icon-xs'
            aria-label={t('settingsHome.search.clear')}
            className='pointer-coarse:size-11'
            onClick={() => {
              onQuery('');
              input.current?.focus();
            }}
          >
            <X />
          </InputGroupButton>
        ) : (
          <Kbd className='pointer-coarse:hidden'>/</Kbd>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}

const BLOCK =
  'rounded-xl border border-border bg-card p-2 text-card-foreground';
const ROW =
  'flex items-center rounded-lg px-2 py-1 outline-none transition-colors hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';
/** A row with a line under its name, and one with the name alone, both a finger's size under a finger. */
const TWO_LINES = `${ROW} min-h-[48px] gap-3`;
const NAME_ONLY = `${ROW} min-h-[40px] gap-2 pointer-coarse:min-h-[44px]`;

/** One block: a short row for each page, side by side so that a block leaves no hole beside it. It has no name on screen. */
function GroupBlock({
  group,
}: {
  readonly group: SettingsGroup;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t(group.title)}
      data-group={group.key}
      className={BLOCK}
    >
      <ul
        className={`grid grid-cols-1 gap-x-2 @xl:grid-cols-2 ${group.entries.length === 5 ? '@5xl:grid-cols-5' : '@5xl:grid-cols-4'}`}
      >
        {group.entries.map((entry) => (
          <li key={routeKey(entry.route)} className='min-w-0'>
            <EntryRow entry={entry} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "2 chỗ cần xem" and the way to the page that says which. */
function StatusLine({
  problems,
  down,
  to,
}: {
  readonly problems: number;
  readonly down: boolean;
  readonly to: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='status'
      data-slot='settings-status-line'
      className='flex max-w-2xl items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm'
    >
      <AlertTriangle
        aria-hidden
        className={`size-4 shrink-0 ${down ? 'text-destructive' : 'text-(--status-warning)'}`}
      />
      <span className='min-w-0 flex-1 font-medium'>
        {t('systemStatus.problems', { count: problems })}
      </span>
      <Link
        to={to}
        state={openState(null)}
        className='shrink-0 rounded-md px-2 py-1 text-primary outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-2.5'
      >
        {t('settingsHome.statusOpen')}
      </Link>
    </div>
  );
}

function EntryRow({ entry }: { readonly entry: SettingsEntry }): ReactElement {
  const { t } = useTranslation();
  const description = entry.description ? t(entry.description) : undefined;
  return (
    <Link
      to={entry.route.path}
      state={openState(null)}
      data-slot='settings-link'
      className={description ? TWO_LINES : NAME_ONLY}
    >
      <IconTile
        icon={entry.route.navigation?.icon ?? Settings}
        tone={entry.tone}
        size={description ? 32 : 24}
      />
      <span className='min-w-0 flex-1'>
        <span className='block text-sm leading-5 font-medium'>
          {routeText(t, entry.route)}
        </span>
        {description ? (
          <span
            title={description}
            className='block truncate text-xs leading-4 text-muted-foreground'
          >
            {description}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

function Results({
  hits,
  query,
  listRef,
}: {
  readonly hits: readonly SettingHit[];
  readonly query: string;
  readonly listRef: React.RefObject<HTMLUListElement | null>;
}): ReactElement {
  const { t } = useTranslation();
  if (hits.length === 0)
    return (
      <p role='status' className='max-w-2xl px-1 text-sm text-muted-foreground'>
        {t('settingsHome.search.none', { query })}
      </p>
    );
  // Up and down move between the rows.
  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const links = Array.from(event.currentTarget.querySelectorAll('a'));
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    links[at + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };
  return (
    <ul
      ref={listRef}
      aria-label={t('settingsHome.search.results')}
      className={`${BLOCK} max-w-2xl`}
      onKeyDown={onKeyDown}
    >
      {hits.map((hit) => (
        <li key={hit.key}>
          <Link to={hit.path} state={hit.state} className={TWO_LINES}>
            <IconTile icon={hit.icon} tone={hit.tone} size={32} />
            <span className='min-w-0 flex-1'>
              <span className='block text-sm leading-5 font-medium'>
                {hit.title}
              </span>
              <span className='block text-xs leading-4 text-muted-foreground'>
                {hit.where}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
