import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRightIcon } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { cn } from 'cn';

import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import {
  EmptyLine,
  FoldingFilterBar,
  SegmentedFilter,
  TabBody,
} from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import type { Tone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { buildListPath } from '#hooks/use-list-data';

import { dayBoundary } from '../../audit/model.js';
import { SettingsError, SettingsLoading } from '../../shared.js';
import { UserPicker } from '../user-picker.js';
import { LINE_PEOPLE } from './change-slots.js';
import { ChangeWords } from './change-words.js';
import {
  LOG_KIND_KEYS,
  LOG_PARAMS,
  logKindOf,
  type LogKind,
  type OverviewChange,
  type UnitLogPage,
} from './model.js';

/** The Loại chip of each kind, as the kind icons of Tổng quan's lines (`CHANGE_ICONS`). */
const KIND_TONES: Readonly<Record<LogKind, Tone>> = {
  members: 'green',
  transfers: 'blue',
  units: 'violet',
  intake: 'orange',
};

interface LogState {
  readonly key: string;
  readonly lines: readonly OverviewChange[];
  readonly next: string | null;
  readonly partial: boolean;
  readonly loading: boolean;
  readonly error?: unknown;
}

const STALE: LogState = {
  key: '',
  lines: [],
  next: null,
  partial: false,
  loading: true,
};

export interface UnitLogProps {
  readonly unitId: string;
  /** Whether the unit has units below it: only then the "Gồm các cấp dưới" switch shows, on by default. */
  readonly hasSubUnits: boolean;
  readonly params: URLSearchParams;
  readonly go: (patch: Record<string, string | null>) => void;
  readonly onSelect: (unitId: string) => void;
}

/**
 * A unit's Nhật ký tab (components.md, "A record's change log is its own Nhật ký tab"; org-chart.md, "Nhật ký"): every
 * organisation change to the unit, and with "Gồm các cấp dưới" (on by default for a unit with units below) to those
 * below it, newest first, from `GET /api/org/units/:unitId/log`, 30 lines a page by cursor. One toolbar row, the
 * shared `FoldingFilterBar`: the time, and Loại and Người làm folded behind "Lọc" while the bar is narrow, with the
 * switch beside them while it fits and in the panel otherwise. A line opens the shared "Chi tiết thao tác" drawer
 * over the page (`log/:eventId`) for a viewer who may read the audit trail; for anyone else it is plain text, and a
 * line about many people still opens in place to name them all. The filters live in the address.
 */
export function UnitLog({
  unitId,
  hasSubUnits,
  params,
  go,
  onSelect,
}: UnitLogProps): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const navigate = useNavigate();
  const location = useLocation();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const canOpen = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;

  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const kind = LOG_KIND_KEYS.find((item) => item === params.get('logKind'));
  const actor = params.get('logActor') ?? '';
  const subtree = hasSubUnits && params.get('logOwn') !== '1';
  const filtered = Boolean(from || to || kind || actor);

  const query = {
    subtree: subtree ? 'true' : undefined,
    kind,
    actorId: actor || undefined,
    from: dayBoundary(from, false),
    to: dayBoundary(to, true),
  };
  const base = `org/units/${encodeURIComponent(unitId)}/log`;
  const path = buildListPath(base, query);
  const [revision, setRevision] = useState(0);
  const requestKey = `${path}#${revision}`;
  const [raw, setRaw] = useState<LogState>(STALE);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const controller = new AbortController();
    api.request<UnitLogPage>({ path, signal: controller.signal }).then(
      (page) =>
        setRaw({
          key: requestKey,
          lines: page.data,
          next: page.meta.nextCursor,
          partial: page.meta.partial,
          loading: false,
        }),
      (error: unknown) => {
        if (!controller.signal.aborted)
          setRaw({ ...STALE, key: requestKey, error, loading: false });
      },
    );
    return () => controller.abort();
  }, [api, path, requestKey]);
  // A result of another query or refresh is never shown.
  const state = raw.key === requestKey ? raw : STALE;

  const more = async () => {
    if (!state.next || state.loading) return;
    const cursor = state.next;
    setRaw((old) => ({ ...old, loading: true }));
    try {
      const page = await api.request<UnitLogPage>({
        path: buildListPath(base, { ...query, cursor }),
      });
      setRaw((old) =>
        old.key === requestKey
          ? {
              ...old,
              lines: [...old.lines, ...page.data],
              next: page.meta.nextCursor,
              error: undefined,
              loading: false,
            }
          : old,
      );
    } catch (error) {
      setRaw((old) =>
        old.key === requestKey ? { ...old, error, loading: false } : old,
      );
    }
  };
  // The next page loads when the foot scrolls into view; after a failure only the button retries.
  const moreRef = useRef(more);
  moreRef.current = more;
  const autoLoad = Boolean(state.next) && !state.loading && !state.error;
  const footRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = footRef.current;
    if (!autoLoad || !element || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void moreRef.current();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [autoLoad]);

  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const detailOf = (line: OverviewChange) => ({
    pathname: `log/${encodeURIComponent(line.id)}`,
    search: location.search,
  });
  /**
   * For a viewer who may read the trail, the time is a link to the line's detail (keyboard and screen readers) and a
   * click anywhere on the line but its own buttons follows it too.
   */
  const lineProps = (line: OverviewChange) =>
    canOpen
      ? {
          className: 'cursor-pointer hover:bg-hover',
          onClick: (event: MouseEvent) => {
            if ((event.target as HTMLElement).closest('button, a')) return;
            void navigate(detailOf(line));
          },
        }
      : { className: '' };
  const timeOf = (line: OverviewChange) => {
    const when = format.format(new Date(line.occurredAt));
    return canOpen ? (
      <Link
        to={detailOf(line)}
        aria-label={t('orgChart.log.open', {
          when,
          actor: actorOf(line),
        })}
        className='underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      >
        {when}
      </Link>
    ) : (
      when
    );
  };
  const toggle = (id: string) =>
    setOpen((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const actorOf = (line: OverviewChange) =>
    line.actorName ?? line.actorId ?? t('audit.system');
  const kindChip = (line: OverviewChange) => {
    const lineKind = logKindOf(line.action);
    return lineKind ? (
      <ToneChip tone={KIND_TONES[lineKind]}>
        {t(`orgChart.log.kinds.${lineKind}`)}
      </ToneChip>
    ) : null;
  };
  const unitOf = (line: OverviewChange) => {
    const target = line.unit ?? line.move?.to ?? null;
    if (!target) return null;
    return (
      <button
        type='button'
        data-slot='record-link'
        className='text-left text-muted-foreground underline-offset-4 hover:text-foreground hover:underline'
        onClick={() => onSelect(target.id)}
      >
        {target.title ?? target.id}
      </button>
    );
  };
  /** What changed, the times it was saved in a row, and for a line about many people the names opening in place. */
  const changeOf = (line: OverviewChange): ReactNode => {
    const people = line.people ?? [];
    const many = people.length > LINE_PEOPLE;
    const expanded = open.has(line.id);
    return (
      <span className='flex min-w-0 flex-col gap-1'>
        <span className='break-words'>
          <ChangeWords change={line} onSelect={onSelect} withUnit={false} />
          {(line.count ?? 1) > 1 ? (
            <span className='ml-1.5 text-xs whitespace-nowrap text-muted-foreground'>
              {t('orgChart.overview.change.times', { count: line.count })}
            </span>
          ) : null}
        </span>
        {many ? (
          <button
            type='button'
            aria-expanded={expanded}
            aria-controls={`org-log-people-${line.id}`}
            className='-mx-1 inline-flex w-fit items-center gap-1 rounded-md px-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring'
            onClick={() => toggle(line.id)}
          >
            <ChevronRightIcon
              aria-hidden
              className={cn(
                'size-3.5 transition-transform',
                expanded && 'rotate-90',
              )}
            />
            {t('orgChart.log.allPeople', {
              count: line.peopleCount ?? people.length,
            })}
          </button>
        ) : null}
        {many && expanded ? (
          <ul
            id={`org-log-people-${line.id}`}
            className='grid grid-cols-1 gap-x-6 gap-y-0.5 pl-5 text-sm sm:grid-cols-2'
          >
            {people.map((person) => (
              <li key={person.id} className='truncate' title={person.name}>
                {person.name}
              </li>
            ))}
          </ul>
        ) : null}
      </span>
    );
  };

  const kindFilter = (
    <SegmentedFilter
      label={t('orgChart.log.kind')}
      value={kind ?? 'all'}
      options={[
        { value: 'all', label: t('orgChart.log.all') },
        ...LOG_KIND_KEYS.map((value) => ({
          value,
          label: t(`orgChart.log.kinds.${value}`),
        })),
      ]}
      onChange={(next) => go({ logKind: next === 'all' ? null : next })}
    />
  );
  const actorFilter = (
    <UserPicker
      label={t('orgChart.log.actor')}
      placeholder={t('orgChart.log.actor')}
      clearLabel={t('orgChart.log.clearActor')}
      value={
        actor ? [{ id: actor, name: params.get('logActorName') ?? actor }] : []
      }
      onChange={(picked) => {
        const person = picked[0];
        go({
          logActor: person?.id ?? null,
          logActorName: person?.name ?? null,
        });
      }}
    />
  );
  // "Gồm các cấp dưới" stays on the line beside the time and "Lọc" while it fits, and otherwise moves into the panel.
  const subtreeSwitch = (id: string) => (
    <span className='flex shrink-0 items-center gap-2'>
      <Switch
        id={id}
        checked={subtree}
        onCheckedChange={(checked) => go({ logOwn: checked ? null : '1' })}
      />
      <Label htmlFor={id} className='font-normal whitespace-nowrap'>
        {t('orgChart.log.subtree')}
      </Label>
    </span>
  );
  const toolbar = (
    <FoldingFilterBar
      // Loại's five labels are longer than the roles' four: the row needs 66rem even without the switch.
      unfoldAt='lg'
      range={
        <DateRangeField
          className='min-w-0 flex-1 sm:w-56 sm:flex-none'
          label={t('orgChart.log.range')}
          from={from}
          to={to}
          presets={presets}
          onChange={(start, end) =>
            go({ from: start || null, to: end || null })
          }
        />
      }
      filters={[
        {
          key: 'kind',
          label: t('orgChart.log.kind'),
          inline: kindFilter,
          panel: kindFilter,
        },
        {
          key: 'actor',
          label: t('orgChart.log.actor'),
          inline: <div className='w-48'>{actorFilter}</div>,
          panel: actorFilter,
        },
      ]}
      active={[kind, actor].filter(Boolean).length}
      filtered={filtered}
      onClearFolded={() =>
        go({ logKind: null, logActor: null, logActorName: null })
      }
      onClear={() =>
        go(
          Object.fromEntries(
            LOG_PARAMS.filter((key) => key !== 'logOwn').map((key) => [
              key,
              null,
            ]),
          ),
        )
      }
      extra={
        hasSubUnits
          ? {
              inline: subtreeSwitch(`org-log-subtree-${unitId}`),
              panel: subtreeSwitch(`org-log-subtree-panel-${unitId}`),
              active: !subtree,
              reset: () => go({ logOwn: null }),
            }
          : undefined
      }
    />
  );

  let body: ReactNode;
  if (state.error && !state.lines.length)
    body = (
      <SettingsError
        error={state.error}
        retry={() => setRevision((value) => value + 1)}
      />
    );
  else if (state.loading && !state.lines.length) body = <SettingsLoading />;
  else if (!state.lines.length)
    body = (
      <EmptyLine>
        {filtered ? t('orgChart.log.noMatch') : t('orgChart.log.empty')}
      </EmptyLine>
    );
  else
    body = (
      <div className='flex flex-col gap-3'>
        {state.partial ? (
          <p className='text-sm text-muted-foreground'>
            {t('orgChart.log.partial')}
          </p>
        ) : null}
        {/* A phone reads each line as a card: the kind and the change first, then when, who and where. */}
        <ul
          aria-label={t('org.tabs.log')}
          className='flex flex-col divide-y rounded-lg border md:hidden'
        >
          {state.lines.map((line) => {
            const props = lineProps(line);
            return (
              <li
                key={line.id}
                {...props}
                className={cn(
                  'flex flex-col gap-1 px-3 py-2.5 text-sm',
                  props.className,
                )}
              >
                <span className='flex flex-wrap items-center gap-2'>
                  {kindChip(line)}
                </span>
                {changeOf(line)}
                <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
                  <span className='tabular-nums'>{timeOf(line)}</span>
                  <span>{actorOf(line)}</span>
                  {subtree ? unitOf(line) : null}
                </span>
              </li>
            );
          })}
        </ul>
        {/* A plain table, not `Table`: its overflow wrapper would become the scroll box the header sticks to. */}
        <table className='hidden w-full caption-bottom text-sm md:table'>
          <TableHeader className='sticky -top-5 z-10 bg-background'>
            <TableRow>
              <TableHead className='w-36'>{t('orgChart.log.time')}</TableHead>
              <TableHead>{t('orgChart.log.actor')}</TableHead>
              <TableHead>{t('orgChart.log.kind')}</TableHead>
              <TableHead>{t('orgChart.log.change')}</TableHead>
              {subtree ? <TableHead>{t('orgChart.log.unit')}</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {state.lines.map((line) => {
              const props = lineProps(line);
              return (
                <TableRow key={line.id} {...props}>
                  <TableCell className='align-top whitespace-nowrap text-muted-foreground tabular-nums'>
                    {timeOf(line)}
                  </TableCell>
                  <TableCell className='align-top'>{actorOf(line)}</TableCell>
                  <TableCell className='align-top whitespace-nowrap'>
                    {kindChip(line)}
                  </TableCell>
                  <TableCell className='align-top whitespace-normal'>
                    {changeOf(line)}
                  </TableCell>
                  {subtree ? (
                    <TableCell className='align-top whitespace-nowrap'>
                      {unitOf(line)}
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </table>
        {state.error ? <SettingsError error={state.error} /> : null}
        {state.next ? (
          <div ref={footRef}>
            <PendingButton
              variant='outline'
              className='w-full'
              busy={state.loading}
              onClick={() => void more()}
            >
              {t('orgChart.log.loadMore')}
            </PendingButton>
          </div>
        ) : null}
      </div>
    );

  return (
    <>
      {toolbar}
      <TabBody>{body}</TabBody>
    </>
  );
}
