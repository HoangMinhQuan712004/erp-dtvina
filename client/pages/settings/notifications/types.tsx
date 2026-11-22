import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import {
  BellRing,
  FunnelX,
  PencilLine,
  RadioTower,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router';

import { ChoiceSelect } from '#components/approval/choice-select';
import {
  DataTableFilter,
  DataTableFilterSheet,
} from '#components/data-table/filters';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { RecordLink } from '#components/record-link';
import { StatStrip, StatTile } from '#components/stat-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#components/ui/input-group';
import { Switch } from '#components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useIsMobile } from '#hooks/use-mobile';
import { matchesSearch } from '#lib/search-text';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { useChannels, useNotificationCan, useScenarios } from './data.js';
import {
  CHANNEL_KEYS,
  GROUP_LOOK,
  GROUP_ORDER,
  groupCounts,
  hasChannelOff,
  textOf,
  type Channel,
  type Scenario,
  type ScenarioGroup,
} from './model.js';
import { TOUCH_LINK, TOUCH_SWITCH } from './touch.js';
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

const ALL = 'all';

/**
 * Tab "Loại thông báo" (docs/design/notification-settings.md, "Bố cục"): every scenario × channel as a switch, grouped
 * by the part of the application that sends it. Search, group and the two figure filters live on the URL, so Back from
 * a scenario's drawer returns to the same view. Below 768px each scenario is a card with three labelled switch rows.
 */
export default function NotificationTypesPage(): ReactElement {
  const { t } = useTranslation();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const scenarios = useScenarios();
  const channels = useChannels();
  const can = useNotificationCan();
  const mobile = useIsMobile();
  const q = params.get('q') ?? '';
  const group = params.get('group') ?? ALL;
  const offOnly = params.get('off') === '1';
  const editedOnly = params.get('edited') === '1';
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
  const shown = useMemo(
    () =>
      (items ?? []).filter(
        (item) =>
          (group === ALL || item.group === group) &&
          (!offOnly || hasChannelOff(item)) &&
          (!editedOnly || item.content.customized) &&
          matchesSearch(
            `${textOf(t, item.name)} ${textOf(t, item.trigger)} ${textOf(t, item.recipients)} ${item.id}`,
            q,
          ),
      ),
    [items, group, offOnly, editedOnly, q, t],
  );
  const groups = GROUP_ORDER.map((key) => ({
    key,
    items: shown.filter((item) => item.group === key),
    all: (items ?? []).filter((item) => item.group === key),
  })).filter((entry) => entry.items.length > 0);
  const filtered = q !== '' || group !== ALL || offOnly || editedOnly;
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
  const groupOptions = [
    { value: ALL, label: t('notificationSettings.types.allGroups') },
    ...GROUP_ORDER.filter((key) =>
      (items ?? []).some((item) => item.group === key),
    ).map((key) => {
      const first = (items ?? []).find((item) => item.group === key);
      return {
        value: key,
        label: first ? textOf(t, first.category) : key,
      };
    }),
  ];
  const offCount = (items ?? []).filter(hasChannelOff).length;
  const editedCount = (items ?? []).filter(
    (item) => item.content.customized,
  ).length;
  const running = (channels.items ?? []).filter(
    (item) => item.enabled && item.configured,
  ).length;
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
  const groupSelect = (
    <ChoiceSelect
      ariaLabel={t('notificationSettings.types.group')}
      value={group}
      onChange={(value) => set({ group: value === ALL ? null : value })}
      options={groupOptions}
      className={mobile ? 'w-full' : undefined}
    />
  );
  // The filters in the phone's sheet; the search stays on the row and counts on its own.
  const sheetCount = [group !== ALL, offOnly, editedOnly].filter(
    Boolean,
  ).length;
  const linkTo = (scenario: Scenario) => ({
    pathname: encodeURIComponent(scenario.id),
    search: location.search,
  });

  return (
    <SettingsModulePage
      description={t('notificationSettings.types.description')}
    >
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
        <div className='grid min-w-0 gap-4'>
          <StatStrip label={t('notificationSettings.types.figures')}>
            <StatTile
              icon={BellRing}
              tone='green'
              label={t('notificationSettings.types.total')}
              value={items.length}
            />
            <StatTile
              icon={TriangleAlert}
              tone='orange'
              label={t('notificationSettings.types.withOff')}
              value={offCount}
              hint={t('notificationSettings.types.withOffHint')}
              pressed={offOnly}
              onPressedChange={(pressed) => set({ off: pressed ? '1' : null })}
            />
            <StatTile
              icon={PencilLine}
              tone='violet'
              label={t('notificationSettings.types.edited')}
              value={editedCount}
              hint={t('notificationSettings.types.editedHint')}
              pressed={editedOnly}
              onPressedChange={(pressed) =>
                set({ edited: pressed ? '1' : null })
              }
            />
            <StatTile
              icon={RadioTower}
              tone='teal'
              label={t('notificationSettings.types.channelsRunning')}
              value={
                channels.items
                  ? t('notificationSettings.types.ofThree', {
                      count: running,
                      total: channels.items.length,
                    })
                  : '–'
              }
              hint={
                channels.error && !channels.items
                  ? t('notificationSettings.types.channelsUnavailable')
                  : t('notificationSettings.types.channelsHint')
              }
            />
          </StatStrip>
          {mobile ? (
            // A phone keeps the search on the row and puts the other filters in the filter sheet, as a table does.
            <div className='flex items-center gap-2'>
              <div className='min-w-0 flex-1'>{search}</div>
              <DataTableFilterSheet count={sheetCount}>
                <DataTableFilter label={t('notificationSettings.types.group')}>
                  {groupSelect}
                </DataTableFilter>
                <DataTableFilter
                  label={t('notificationSettings.types.withOff')}
                >
                  <label className='flex min-h-11 items-center gap-2 text-sm'>
                    <Switch
                      className={TOUCH_SWITCH}
                      checked={offOnly}
                      onCheckedChange={(on) => set({ off: on ? '1' : null })}
                    />
                    {t('notificationSettings.types.withOffHint')}
                  </label>
                </DataTableFilter>
                <DataTableFilter label={t('notificationSettings.types.edited')}>
                  <label className='flex min-h-11 items-center gap-2 text-sm'>
                    <Switch
                      className={TOUCH_SWITCH}
                      checked={editedOnly}
                      onCheckedChange={(on) => set({ edited: on ? '1' : null })}
                    />
                    {t('notificationSettings.types.editedHint')}
                  </label>
                </DataTableFilter>
              </DataTableFilterSheet>
            </div>
          ) : (
            <div className='grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]'>
              {search}
              {groupSelect}
            </div>
          )}
          <ChannelNotes channels={channels.items} />
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <p className='text-sm text-muted-foreground' aria-live='polite'>
              {filtered
                ? t('notificationSettings.types.shownOf', {
                    count: shown.length,
                    total: items.length,
                  })
                : t('notificationSettings.types.count', {
                    count: items.length,
                  })}
            </p>
            {filtered && shown.length > 0 ? (
              <Button variant='ghost' size='sm' onClick={clearFilters}>
                <FunnelX aria-hidden />
                {t('notificationSettings.types.clearFilters')}
              </Button>
            ) : null}
          </div>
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
                    all={entry.all}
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
                        className='h-auto py-1.5 text-center whitespace-normal'
                      >
                        <span
                          className={cn(
                            'flex flex-col items-center gap-1',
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
                    <TableRow className='hover:bg-transparent'>
                      <TableCell colSpan={4} className='pt-4'>
                        <GroupHeading
                          group={entry.key}
                          title={textOf(t, entry.items[0].category)}
                          all={entry.all}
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

function GroupHeading({
  id,
  group,
  title,
  all,
}: {
  readonly id?: string;
  readonly group: ScenarioGroup;
  readonly title: string;
  readonly all: readonly Scenario[];
}): ReactElement {
  const { t } = useTranslation();
  const look = GROUP_LOOK[group];
  const counts = groupCounts(all);
  return (
    <span className='flex min-w-0 flex-wrap items-center justify-between gap-2'>
      <span className='flex min-w-0 items-center gap-2'>
        <IconTile icon={look.icon} tone={look.tone} size={24} />
        <span id={id} className='text-sm font-semibold break-words'>
          {title}
        </span>
      </span>
      <span className='text-xs text-muted-foreground tabular-nums'>
        {t('notificationSettings.types.groupOn', {
          on: counts.on,
          total: counts.total,
        })}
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
      <span className='flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground'>
        <span className='break-words'>{textOf(t, scenario.trigger)}</span>
        <span className='break-words'>
          {t('notificationSettings.types.sendsTo', {
            recipients: textOf(t, scenario.recipients),
          })}
        </span>
      </span>
    </span>
  );
}
