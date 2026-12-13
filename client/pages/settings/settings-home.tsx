import { useTranslation } from '@nocobase/i18n/client';
import { Search, Settings, X } from 'lucide-react';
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
import { settingsGroups, settingsRegionPages } from '#lib/settings-arrangement';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import {
  buildSettingsCatalog,
  routeKey,
} from '../../routing/route-navigation.js';
import {
  settingsSearchIndex,
  type SettingHit,
} from './settings-search-model.js';
import type { AttentionItem } from './settings-attention.js';
import {
  Attention,
  BLOCK,
  GroupBlock,
  TWO_LINES,
} from './settings-home-parts.js';
import { useSettingsAttention } from './use-settings-attention.js';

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
  // The one line about the system is a row like the others: its sentence says how many things need a look.
  const status = useSystemStatusSummary(
    groups.some((group) =>
      group.entries.some((entry) => entry.key === 'systemStatus'),
    ),
  );
  const attention = useSettingsAttention(groups, routes);
  const [postponed, setPostponed] = useState(false);
  const statusPath = groups
    .flatMap((group) => group.entries)
    .find((entry) => entry.key === 'systemStatus')?.route.path;
  const problems = status?.problems ?? 0;
  const statusItem = useMemo<AttentionItem | undefined>(
    () =>
      problems > 0 && statusPath
        ? {
            row: 'systemStatus',
            kind: 'warn',
            say: { key: 'systemStatus.problems', params: { count: problems } },
            button: 'settingsHome.statusOpen',
            to: statusPath,
          }
        : undefined,
    [problems, statusPath],
  );
  const rows = useMemo(
    () =>
      new Map(
        [...attention.rows, ...(statusItem ? [statusItem] : [])].map(
          (item) => [item.row, item] as const,
        ),
      ),
    [attention.rows, statusItem],
  );
  const needsLook = attention.lead !== undefined || rows.size > 0;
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
          {searching ? null : (
            <Attention
              lead={postponed ? undefined : attention.lead}
              extra={attention.more}
              calm={!needsLook && !attention.loading && !attention.unknown}
              unknown={attention.unknown}
              onRetry={attention.reload}
              onPostpone={() => setPostponed(true)}
            />
          )}
          {searching ? (
            <Results hits={hits} query={asked} listRef={results} />
          ) : (
            <div className='@container'>
              <div className='grid grid-cols-1 gap-3'>
                {groups.map((group) => (
                  <GroupBlock key={group.key} group={group} rows={rows} />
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
