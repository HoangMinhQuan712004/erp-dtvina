import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRightIcon } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import {
  EmptyLine,
  FoldingFilterBar,
  PHONE_QUERY,
  SegmentedFilter,
  TWO_PANES_QUERY,
  useMediaQuery,
} from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';

import { dayBoundary } from '../../audit/model.js';
import { SettingsError, SettingsLoading } from '../../shared.js';
import { UserPicker } from '../../organization/user-picker.js';
import type { FlowField, FlowNames } from '../flow-model.js';
import { LOG_KINDS, useFlowLog, type LogLine } from './log-data.js';
import { changeSentence } from './log-words.js';
import { OpMark } from './op-mark.js';
import { VersionPane } from './version-pane.js';
import { fieldLabel } from '#components/approval/field-label';

const LOG_PARAMS = [
  'from',
  'to',
  'logKind',
  'logActor',
  'logActorName',
] as const;

/**
 * The tab "Nhật ký" of a type's flow page (docs/design/luong-duyet-dag.md, 5.10; mock-v4 40-46): on the left every
 * change to how documents of the type are approved, newest first and grouped by day, from
 * `GET /api/process/types/:type/log`; on the right the version picked, read only, or compared with another one. The
 * filters, the version and the one it is compared with live in the address (`?tab=log&version=5&compare=6`). A line
 * that is not a version opens the shared "Chi tiết thao tác" drawer over the page (`log/:eventId`) for a viewer who may
 * read the audit trail; for anyone else it is plain text.
 */
export function LogTab({
  type,
  flowId,
  fields,
  names,
  parameterTitle,
  onBuild,
}: {
  readonly type: string;
  /** The flow now in force, for a link that names a version without the log having shown its line. */
  readonly flowId: string | null;
  readonly fields: readonly FlowField[];
  readonly names: FlowNames;
  /** A parameter's title from its name (the log line carries only the name). */
  readonly parameterTitle: (name: string) => string;
  /** The empty state's door to the first tab (Luồng duyệt). */
  readonly onBuild: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const fieldTitle = (name: string): string => {
    const field = fields.find((item) => item.name === name);
    return field ? fieldLabel(field, t) : name;
  };
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const wide = useMediaQuery(TWO_PANES_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const canOpen = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;

  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const kind = LOG_KINDS.find((item) => item === params.get('logKind'));
  const actor = params.get('logActor') ?? '';
  const filtered = Boolean(from || to || kind || actor);
  const version = Number(params.get('version')) || null;
  const compare = Number(params.get('compare')) || null;

  const go = (patch: Record<string, string | null>) =>
    setParams(
      (old) => {
        const out = new URLSearchParams(old);
        for (const [key, value] of Object.entries(patch))
          if (value === null || value === '') out.delete(key);
          else out.set(key, value);
        return out;
      },
      { replace: true },
    );

  const log = useFlowLog(type, {
    ...(kind ? { kind } : {}),
    ...(actor ? { actorId: actor } : {}),
    ...(dayBoundary(from, false) ? { from: dayBoundary(from, false) } : {}),
    ...(dayBoundary(to, true) ? { to: dayBoundary(to, true) } : {}),
  });

  // The next page loads when the foot scrolls into view; after a failure only the button retries.
  const moreRef = useRef(log.more);
  useEffect(() => {
    moreRef.current = log.more;
  });
  const autoLoad = Boolean(log.next) && !log.loading && !log.error;
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = foot.current;
    if (!autoLoad || !element || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void moreRef.current();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [autoLoad]);

  const versionLine = useMemo(
    () =>
      log.lines.find(
        (line) => line.kind === 'flowVersion' && line.version === version,
      ),
    [log.lines, version],
  );
  const pick = (line: LogLine) =>
    go({
      version: String(line.version),
      compare: version === line.version ? params.get('compare') : null,
    });

  const day = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    [i18n.language],
  );
  const time = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        hour: '2-digit',
        minute: '2-digit',
      }),
    [i18n.language],
  );
  const groups = useMemo(() => {
    const out: { key: string; label: string; lines: LogLine[] }[] = [];
    for (const line of log.lines) {
      const when = new Date(line.at);
      const key = `${when.getFullYear()}-${when.getMonth()}-${when.getDate()}`;
      const last = out.at(-1);
      if (last?.key === key) last.lines.push(line);
      else out.push({ key, label: day.format(when), lines: [line] });
    }
    return out;
  }, [log.lines, day]);

  const kindFilter = (
    <SegmentedFilter
      label={t('luongDuyet.log.kindLabel')}
      value={kind ?? 'all'}
      options={[
        { value: 'all', label: t('luongDuyet.log.kinds.all') },
        ...LOG_KINDS.map((value) => ({
          value,
          label: t(`luongDuyet.log.kinds.${value}`),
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
  const toolbar = (
    <FoldingFilterBar
      range={
        <DateRangeField
          className='min-w-32 flex-1'
          label={t('luongDuyet.log.period')}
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
          label: t('luongDuyet.log.kindLabel'),
          inline: kindFilter,
          panel: kindFilter,
        },
        {
          key: 'actor',
          label: t('orgChart.log.actor'),
          inline: <div className='w-40'>{actorFilter}</div>,
          panel: actorFilter,
        },
      ]}
      active={[kind, actor].filter(Boolean).length}
      filtered={filtered}
      onClearFolded={() =>
        go({ logKind: null, logActor: null, logActorName: null })
      }
      onClear={() =>
        go(Object.fromEntries(LOG_PARAMS.map((key) => [key, null])))
      }
    />
  );

  const lineBody = (line: LogLine): ReactNode => {
    const who = line.auto
      ? t('luongDuyet.log.system')
      : (line.actor?.name ?? t('luongDuyet.log.system'));
    const when = time.format(new Date(line.at));
    // The line's head: what it is on the left, the time on the right; the person at its foot, as the mock draws it.
    const head = (title: ReactNode, chips?: ReactNode) => (
      <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
        <span className='text-14 font-semibold'>{title}</span>
        {chips}
        <span className='ml-auto text-13 text-muted-foreground tabular-nums'>
          {when}
        </span>
      </span>
    );
    const foot = (
      <span className='flex items-center gap-2 text-13 text-muted-foreground'>
        <span
          aria-hidden='true'
          className='flex size-5 items-center justify-center rounded-full bg-muted text-11 font-medium text-foreground'
        >
          {who.trim().charAt(0).toUpperCase()}
        </span>
        {who}
      </span>
    );
    if (line.kind === 'flowVersion') {
      const sentences = (line.changes ?? []).map((change) => ({
        op: change.op,
        text: changeSentence(t, change, i18n.language, { fieldTitle }),
      }));
      return (
        <>
          {head(
            t('luongDuyet.log.version', { n: line.version }),
            <>
              {line.current ? (
                <ToneChip tone='green'>{t('luongDuyet.log.current')}</ToneChip>
              ) : null}
              {line.auto ? (
                <ToneChip tone='blue'>{t('luongDuyet.log.auto')}</ToneChip>
              ) : null}
              {line.archived && line.flowTitle ? (
                <ToneChip tone='slate'>{line.flowTitle}</ToneChip>
              ) : null}
            </>,
          )}
          {line.schema === 1 ? (
            <span className='text-14'>
              {t('luongDuyet.log.schema1', { n: line.steps ?? 0 })}
            </span>
          ) : line.previousSchema === 1 ? (
            <span className='text-14'>{t('luongDuyet.log.convertedFrom')}</span>
          ) : line.first ? (
            <span className='text-14'>
              {t('luongDuyet.log.firstVersion', { n: line.steps ?? 0 })}
            </span>
          ) : sentences.length ? (
            <ul className='grid gap-1 text-14'>
              {sentences.map((sentence) => (
                <li
                  key={`${sentence.op}:${sentence.text}`}
                  className='flex items-start gap-2 break-words'
                >
                  <OpMark op={sentence.op} />
                  <span className='min-w-0'>{sentence.text}</span>
                </li>
              ))}
              {line.more ? (
                <li className='pl-6 text-13 text-muted-foreground'>
                  {t('luongDuyet.log.moreChanges', { count: line.more })}
                </li>
              ) : null}
            </ul>
          ) : (
            <span className='text-14 text-muted-foreground'>
              {t('luongDuyet.log.pane.noChanges')}
            </span>
          )}
          {foot}
        </>
      );
    }
    return (
      <>
        {head(
          line.kind === 'flowActive'
            ? line.active
              ? t('luongDuyet.log.activeOn')
              : t('luongDuyet.log.activeOff')
            : t('luongDuyet.log.parametersTitle'),
        )}
        {line.kind === 'parameters' ? (
          <ul className='grid gap-0.5 text-14'>
            {(line.parameters ?? []).map((item) => (
              <li key={item.name} className='break-words'>
                {t('luongDuyet.log.parameterChange', {
                  name: parameterTitle(item.name),
                  from: shown(item.from),
                  to: shown(item.to),
                })}
              </li>
            ))}
          </ul>
        ) : null}
        {foot}
      </>
    );
  };

  const rowClass =
    'grid w-full gap-1 border-b px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring';
  const row = (line: LogLine): ReactElement => {
    if (line.kind === 'flowVersion')
      return (
        <button
          type='button'
          data-log-line={line.id}
          aria-pressed={line.version === version}
          className={cn(
            rowClass,
            'hover:bg-hover',
            line.version === version && 'bg-accent',
          )}
          onClick={() => pick(line)}
        >
          {lineBody(line)}
        </button>
      );
    if (canOpen && line.eventId)
      return (
        <Link
          data-log-line={line.id}
          to={{
            pathname: `log/${encodeURIComponent(line.eventId)}`,
            search: location.search,
          }}
          className={cn(rowClass, 'hover:bg-hover')}
        >
          {lineBody(line)}
          <span className='flex items-center gap-1 text-13 text-primary'>
            {t('luongDuyet.log.details')}
            <ChevronRightIcon aria-hidden className='size-3.5' />
          </span>
        </Link>
      );
    return (
      <div data-log-line={line.id} className={rowClass}>
        {lineBody(line)}
      </div>
    );
  };

  let list: ReactNode;
  if (log.error && !log.lines.length)
    list = (
      <div className='p-4'>
        <SettingsError error={log.error} retry={log.reload} />
      </div>
    );
  else if (log.loading && !log.lines.length)
    list = (
      <div className='p-4'>
        <SettingsLoading />
      </div>
    );
  else if (!log.lines.length)
    list = filtered ? (
      <div className='p-4'>
        <EmptyLine>{t('luongDuyet.log.emptyFiltered')}</EmptyLine>
      </div>
    ) : (
      <div className='grid justify-items-start gap-3 p-4'>
        <p className='text-14 text-muted-foreground'>
          {t('luongDuyet.log.emptyHint')}
        </p>
        <Button type='button' onClick={onBuild}>
          {t('luongDuyet.log.emptyBuild')}
        </Button>
      </div>
    );
  else
    list = (
      <>
        {groups.map((group) => (
          <section key={group.key} aria-label={group.label}>
            <h3 className='sticky top-0 z-10 border-b bg-(--table-head) px-4 py-1.5 text-13 font-medium text-muted-foreground'>
              {group.label}
            </h3>
            <ul>
              {group.lines.map((line) => (
                <li key={line.id}>{row(line)}</li>
              ))}
            </ul>
          </section>
        ))}
        {log.error ? <SettingsError error={log.error} inline /> : null}
        {log.next ? (
          <div ref={foot} className='p-4'>
            <PendingButton
              variant='outline'
              className='w-full'
              busy={log.loading}
              onClick={() => void log.more()}
            >
              {t('luongDuyet.log.more')}
            </PendingButton>
          </div>
        ) : null}
      </>
    );

  const flow = versionLine?.flowId ?? flowId ?? undefined;
  // The versions of this flow the log shows (new shape only: an old one cannot be compared), newest first.
  const others = useMemo(
    () =>
      [
        ...new Set(
          log.lines
            .filter(
              (line) =>
                line.kind === 'flowVersion' &&
                line.version &&
                line.schema !== 1 &&
                (!flow || !line.flowId || line.flowId === flow),
            )
            .map((line) => line.version as number),
        ),
      ].sort((a, b) => b - a),
    [log.lines, flow],
  );
  const pane = version ? (
    <VersionPane
      type={type}
      flowId={flow}
      version={version}
      compare={compare}
      line={versionLine}
      previous={previousOf(versionLine)}
      others={others}
      fields={fields}
      names={names}
      phone={phone}
      floating={!wide}
      onCompare={(next) => go({ compare: next ? String(next) : null })}
      onClose={() => go({ version: null, compare: null })}
    />
  ) : null;

  return (
    <div
      data-flow-log=''
      className='relative flex min-h-0 flex-1 bg-background'
    >
      <aside
        aria-label={t('luongDuyet.log.title')}
        className={cn(
          'flex min-h-0 shrink-0 flex-col border-r',
          wide ? 'w-[340px] min-[1280px]:w-[400px]' : 'w-full',
        )}
      >
        <div className='border-b px-4 py-2'>{toolbar}</div>
        <div className='min-h-0 flex-1 overflow-auto' data-log-list=''>
          {list}
        </div>
      </aside>
      {wide ? (
        <section className='min-w-0 flex-1'>
          {pane ?? (
            <p className='p-6 text-14 text-muted-foreground'>
              {t('luongDuyet.log.pane.pick')}
            </p>
          )}
        </section>
      ) : (
        pane
      )}
    </div>
  );
}

/** A parameter's value in the log line: a number, or yes/no for a switch. */
const shown = (value: unknown): string =>
  typeof value === 'number' ||
  typeof value === 'string' ||
  typeof value === 'boolean'
    ? String(value)
    : '';

/** The version before the one shown, as far as the log shows it (the same flow); the pane compares with it by default. */
function previousOf(line: LogLine | undefined): number | null {
  if (!line || line.first || !line.version || line.version < 2) return null;
  return line.version - 1;
}
