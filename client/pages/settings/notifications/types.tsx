import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { BellRing, Search, Users, X } from 'lucide-react';
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { Outlet } from 'react-router';

import {
  DataTableConditionFilter,
  matchesConditions,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { ToneChip } from '#components/tone-chip';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#components/ui/input-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useIsMobile } from '#hooks/use-mobile';
import { usePageSearch, usePageSearchParams } from '#hooks/use-page-search';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { matchesSearch } from '#lib/search-text';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { useChannels, useNotificationCan, useScenarios } from './data.js';
import {
  CHANNEL_KEYS,
  GROUP_LOOK,
  GROUP_ORDER,
  hasChannelOff,
  textOf,
  type Channel,
  type Scenario,
  type ScenarioGroup,
} from './model.js';
import { TOUCH_LINK } from './touch.js';
import {
  ChannelCell,
  ChannelName,
  ChannelNotes,
  ChannelStateBadge,
} from './parts.js';
import { useScenarioSwitches, type ScenarioSwitches } from './switches.js';

/** What the drawer over this tab reads from it, so a switch flipped there shows in the matrix too. */
export interface NotificationTypesOutlet {
  readonly scenarios: readonly Scenario[] | undefined;
  readonly channels: readonly Channel[] | undefined;
  readonly switches: ScenarioSwitches;
  readonly reload: () => void;
  readonly setScenario: (scenario: Scenario) => void;
}

/** What the presets of an older link stand for now (the owner dropped presets on 2026-11-22). */
const LEGACY_PRESETS: Readonly<Record<string, readonly FilterCondition[]>> = {
  channelOff: [{ field: 'channelOff', op: 'eq', value: true }],
  edited: [{ field: 'edited', op: 'eq', value: true }],
  ...Object.fromEntries(
    GROUP_ORDER.map((key) => [
      key,
      [{ field: 'group', op: 'in', value: [key] }],
    ]),
  ),
};

/**
 * Tab "Loại thông báo" (docs/design/notification-settings.md, "Bố cục"): every scenario × channel as a switch, grouped
 * by the part of the application that sends it. The search and the conditions live on the URL, so Back from a scenario's
 * drawer returns to the same view. Below 768px each scenario is a card with three labelled switch rows.
 *
 * Only search, filter and the matrix (docs/design/table.md, "Số liệu trên trang danh sách", 2026-11-22, mockup
 * `docs/design/mockups/thong-bao-bo-the-so.html`): the four figure tiles left the page. "Has a channel off", "Words
 * edited" and the group are fields of the Filter menu (presets were dropped the same day); a switch shows its own
 * state, an edited scenario has its badge, and each channel's state is on the Channels tab.
 */
export default function NotificationTypesPage(): ReactElement {
  const { t } = useTranslation();
  // Not `useLocation`/`useSearchParams`: those re-render every row when a scenario's drawer opens or closes
  // (docs/design/drawer.md, "Hết khựng").
  const pageSearch = usePageSearch();
  const [params, setParams] = usePageSearchParams();
  const scenarios = useScenarios();
  const channels = useChannels();
  const can = useNotificationCan();
  const mobile = useIsMobile();
  const q = params.get('q') ?? '';
  const [query, setQuery] = useState(q);
  // Back and forward change `?q=`; typing keeps its own spaces until they matter (state derived from the URL).
  const [seenQ, setSeenQ] = useState(q);
  if (seenQ !== q) {
    setSeenQ(q);
    if (query.trim() !== q) setQuery(q);
  }
  // The search box writes `?q=` after a pause in typing, replacing the history entry.
  useEffect(() => {
    if (query.trim() === q) return;
    const timer = setTimeout(() => set({ q: query.trim() || null }), 250);
    return () => clearTimeout(timer);
  });
  function set(values: Readonly<Record<string, string | null>>): void {
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [key, value] of Object.entries(values))
          if (value === null) next.delete(key);
          else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  }
  const { setItems } = scenarios;
  const switches = useScenarioSwitches({
    items: scenarios.items,
    setItems: (update) => setItems((old) => (old ? update(old) : old)),
    channels: channels.items,
    reload: scenarios.reload,
  });
  const channelOf = (key: string) =>
    channels.items?.find((item) => item.channel === key);
  const items = scenarios.items;
  // The groups the scenarios have, named by their category; keyed by those names, so flipping a switch (new items)
  // does not rebuild the menu.
  const groupNames = JSON.stringify(
    GROUP_ORDER.flatMap((key) => {
      const first = (items ?? []).find((item) => item.group === key);
      return first ? [[key, textOf(t, first.category)]] : [];
    }),
  );
  const fields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'channelOff',
        label: t('notificationSettings.types.withOff'),
        kind: 'boolean',
      },
      {
        name: 'edited',
        label: t('notificationSettings.types.edited'),
        kind: 'boolean',
      },
      {
        name: 'group',
        label: t('notificationSettings.types.group'),
        kind: 'string',
        options: (JSON.parse(groupNames) as [ScenarioGroup, string][]).map(
          ([value, label]) => ({ value, label }),
        ),
        operators: ['in', 'notIn'],
      },
    ],
    [t, groupNames],
  );
  const filter = useTableFilterUrlState({
    fields,
    legacyPresets: { conditions: LEGACY_PRESETS },
  });
  const conditions = filter.conditions;
  const shown = useMemo(
    () =>
      (items ?? []).filter(
        (item) =>
          matchesConditions(conditions, fields, (name) =>
            name === 'channelOff'
              ? hasChannelOff(item)
              : name === 'edited'
                ? item.content.customized
                : item.group,
          ) &&
          matchesSearch(
            `${textOf(t, item.name)} ${textOf(t, item.trigger)} ${textOf(t, item.recipients)} ${item.id}`,
            q,
          ),
      ),
    [items, conditions, fields, q, t],
  );
  const groups = GROUP_ORDER.map((key) => ({
    key,
    items: shown.filter((item) => item.group === key),
  })).filter((entry) => entry.items.length > 0);
  const filtered = q !== '' || conditions.length > 0;
  const outlet = useMemo<NotificationTypesOutlet>(
    () => ({
      scenarios: items,
      channels: channels.items,
      switches,
      reload: scenarios.reload,
      setScenario: (scenario) =>
        setItems((old) =>
          old?.map((item) => (item.id === scenario.id ? scenario : item)),
        ),
    }),
    [items, channels.items, switches, scenarios.reload, setItems],
  );
  function clearFilters(): void {
    setQuery('');
    setParams(new URLSearchParams(), { replace: true });
  }
  const search = (
    <InputGroup>
      <InputGroupAddon>
        <Search aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        id='notification-types-search'
        type='search'
        className='[&::-webkit-search-cancel-button]:hidden'
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('notificationSettings.types.search')}
        aria-label={t('notificationSettings.types.search')}
      />
      {query ? (
        <InputGroupAddon align='inline-end'>
          <InputGroupButton
            size='icon-xs'
            aria-label={t('notificationSettings.types.clearSearch')}
            onClick={() => {
              setQuery('');
              set({ q: null });
              document.getElementById('notification-types-search')?.focus();
            }}
          >
            <X />
          </InputGroupButton>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
  const linkTo = (scenario: Scenario) => ({
    pathname: encodeURIComponent(scenario.id),
    search: pageSearch,
  });

  return (
    <SettingsModulePage>
      {scenarios.error && !items ? (
        <SettingsError error={scenarios.error} retry={scenarios.reload} />
      ) : !items ? (
        <SettingsLoading />
      ) : items.length === 0 ? (
        <EmptyState
          icon={BellRing}
          tone='green'
          title={t('notificationSettings.types.emptyTitle')}
          description={t('notificationSettings.types.emptyDescription')}
        />
      ) : (
        <div className='grid min-w-0 gap-3'>
          {/* 12px between the search row, the chips and the matrix, as on every list (table.md, 2026-11-22). */}
          <div className='grid gap-2'>
            {/* The chips follow "Filter" on this row, 6px apart; the search keeps one width on a desktop, wide enough for its
                placeholder (table.md). */}
            <div className='flex flex-wrap items-center gap-1.5 pointer-coarse:gap-y-4'>
              <div className='min-w-0 flex-1 basis-40 md:w-80 md:flex-none'>
                {search}
              </div>
              <DataTableConditionFilter
                conditions={{
                  fields,
                  value: conditions,
                  onChange: filter.setConditions,
                }}
              />
            </div>
          </div>
          <ChannelNotes channels={channels.items} />
          {/* No visible total (owner decision 2026-11-22); a screen reader still hears what the filters left. */}
          <p className='sr-only' aria-live='polite'>
            {filtered
              ? t('notificationSettings.types.shownOf', {
                  count: shown.length,
                  total: items.length,
                })
              : ''}
          </p>
          {shown.length === 0 ? (
            <EmptyState
              variant='filtered'
              icon={BellRing}
              tone='green'
              description={t('notificationSettings.types.noneFiltered')}
              onClearFilters={clearFilters}
            />
          ) : mobile ? (
            <div className='grid gap-5'>
              {groups.map((entry) => (
                <section
                  key={entry.key}
                  aria-labelledby={`notification-group-${entry.key}`}
                  className='grid gap-2'
                >
                  <GroupHeading
                    id={`notification-group-${entry.key}`}
                    group={entry.key}
                    title={textOf(t, entry.items[0].category)}
                  />
                  <ul className='grid gap-2'>
                    {entry.items.map((scenario) => (
                      <li
                        key={scenario.id}
                        className='grid gap-2 rounded-xl border bg-card p-3'
                      >
                        <ScenarioTitle
                          scenario={scenario}
                          to={linkTo(scenario)}
                        />
                        <div className='grid divide-y'>
                          {CHANNEL_KEYS.map((channel) => (
                            <ChannelCell
                              key={channel}
                              scenario={scenario}
                              channel={channel}
                              global={channelOf(channel)}
                              canUpdate={can.update}
                              switches={switches}
                              showLabel
                            />
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <Table
              aria-label={t('notificationSettings.types.matrix')}
              className='table-fixed'
            >
              <colgroup>
                <col />
                <col className='w-32 lg:w-40' />
                <col className='w-32 lg:w-40' />
                <col className='w-32 lg:w-40' />
              </colgroup>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('notificationSettings.types.type')}</TableHead>
                  {CHANNEL_KEYS.map((channel) => {
                    const global = channelOf(channel);
                    const off =
                      global && (!global.enabled || !global.configured);
                    return (
                      <TableHead
                        key={channel}
                        className='h-auto py-1 text-center whitespace-normal'
                      >
                        <span
                          className={cn(
                            'flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5',
                            off && 'text-muted-foreground',
                          )}
                        >
                          <ChannelName channel={channel} />
                          <ChannelStateBadge channel={global} />
                        </span>
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.map((entry) => (
                  <Fragment key={entry.key}>
                    <TableRow
                      className='hover:bg-transparent'
                      // The theme's 40px row is for a row of data; a group's title line is 32px (inline: it beats the theme rule).
                      style={{ height: 32 }}
                    >
                      <TableCell
                        colSpan={4}
                        className='py-1 pointer-coarse:h-11'
                      >
                        <GroupHeading
                          group={entry.key}
                          title={textOf(t, entry.items[0].category)}
                        />
                      </TableCell>
                    </TableRow>
                    {entry.items.map((scenario) => (
                      <TableRow key={scenario.id}>
                        <TableCell className='whitespace-normal'>
                          <ScenarioTitle
                            scenario={scenario}
                            to={linkTo(scenario)}
                          />
                        </TableCell>
                        {CHANNEL_KEYS.map((channel) => (
                          <TableCell key={channel} className='text-center'>
                            <ChannelCell
                              scenario={scenario}
                              channel={channel}
                              global={channelOf(channel)}
                              canUpdate={can.update}
                              switches={switches}
                            />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}
      {switches.dialog}
      <Outlet context={outlet} />
    </SettingsModulePage>
  );
}

/** A group's heading: its tile and name, without a count (as in the mockup, docs/design/table.md 2026-11-22). */
function GroupHeading({
  id,
  group,
  title,
}: {
  readonly id?: string;
  readonly group: ScenarioGroup;
  readonly title: string;
}): ReactElement {
  const look = GROUP_LOOK[group];
  return (
    <span className='flex min-w-0 items-center gap-2'>
      <IconTile icon={look.icon} tone={look.tone} size={24} />
      <span id={id} className='text-sm font-semibold break-words'>
        {title}
      </span>
    </span>
  );
}

function ScenarioTitle({
  scenario,
  to,
}: {
  readonly scenario: Scenario;
  readonly to: { readonly pathname: string; readonly search: string };
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='grid min-w-0 gap-0.5 py-1'>
      <span className='flex min-w-0 flex-wrap items-center gap-2'>
        <RecordLink to={to} className={cn('min-w-0 break-words', TOUCH_LINK)}>
          {textOf(t, scenario.name)}
        </RecordLink>
        {scenario.content.customized ? (
          <StatusBadge tone='info' size='sm'>
            {t('notificationSettings.content.customized')}
          </StatusBadge>
        ) : null}
      </span>
      {/* Who gets it is a chip; when it fires is the tooltip of the chip, not a second line (docs/design/soat-phien-truoc-lam.md). */}
      <span
        className='flex min-w-0'
        title={`${textOf(t, scenario.trigger)}\n${textOf(t, scenario.recipients)}`}
      >
        <ToneChip tone='slate' icon={Users}>
          {textOf(t, scenario.recipients)}
        </ToneChip>
      </span>
    </span>
  );
}
