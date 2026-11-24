import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArchiveIcon,
  Building2Icon,
  LockIcon,
  NetworkIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
  UserRoundIcon,
  UsersRoundIcon,
  type LucideIcon,
} from 'lucide-react';
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { EmptyLine } from '#components/list-detail';
import { PersonAvatar } from '#components/person-avatar';
import { StatTile, StatStrip } from '#components/stat-tile';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES, type IdentityTone, type Tone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { unitToneOf } from '#components/unit-tone';
import { useListData } from '#hooks/use-list-data';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { useAuditLabels } from '../../audit/labels.js';
import {
  issueTarget,
  openIssues,
  overviewPath,
  sampleLine,
  type OverviewIssue,
  type OverviewGo,
  type OverviewIssueKey,
  type OverviewPerson,
  type OverviewChange,
  type UnitOverviewData,
} from './model.js';

export type { OverviewGo } from './model.js';

export interface UnitOverviewProps {
  readonly unitId: string;
  readonly canEdit: boolean;
  readonly onGo: (go: OverviewGo) => void;
  readonly onSelect: (unitId: string) => void;
  /** Opens a person's profile sheet (T-C1). */
  readonly onPerson: (userId: string) => void;
  /**
   * The unit's colour, which its sub-units share (`unitTone(tree, unitId)`): the overview names the stored colour of a
   * top-level unit only. Without it the tiles take the colour hashed from the unit's code.
   */
  readonly tone?: IdentityTone;
}

const ISSUE_LOOK: Record<
  OverviewIssueKey,
  { readonly icon: LucideIcon; readonly tone: Tone }
> = {
  noHead: { icon: TriangleAlertIcon, tone: 'amber' },
  empty: { icon: TriangleAlertIcon, tone: 'orange' },
  noDispatcher: { icon: TriangleAlertIcon, tone: 'rose' },
  noReceiver: { icon: TriangleAlertIcon, tone: 'rose' },
  archivedSteps: { icon: TriangleAlertIcon, tone: 'magenta' },
  disabledMembers: { icon: LockIcon, tone: 'slate' },
  noUnit: { icon: UserRoundIcon, tone: 'blue' },
};

const MODE_TONES: Record<string, IdentityTone> = {
  dispatch: 'blue',
  direct: 'violet',
  auto: 'teal',
  pool: 'amber',
};

/** The direct sub-units listed before "xem ở tab Đơn vị con". */
const CHILDREN_SHOWN = 12;
/** People on one line of Người phụ trách before "+n". */
const PEOPLE_SHOWN = 4;

/**
 * Tab Tổng quan (organization-ui.md, mục 5): the branch at a glance, so what needs fixing is one click from where it is
 * fixed. One call, `GET /api/org/units/:unitId/overview`: a line of figures, Cần xử lý (zeros hidden), the people in
 * charge, the direct sub-units by people and the recent changes. Two columns from 720px of content, one below.
 */
export function UnitOverview({
  unitId,
  onGo,
  onSelect,
  onPerson,
  tone,
}: UnitOverviewProps): ReactElement {
  const { t } = useTranslation();
  const request = useListData<{ data: UnitOverviewData }>(overviewPath(unitId));
  const data =
    request.data?.data.unitId === unitId ? request.data.data : undefined;

  if (!data)
    return request.error ? (
      <EmptyLine
        tone='error'
        action={
          <Button variant='outline' size='sm' onClick={request.reload}>
            <RotateCcwIcon aria-hidden />
            {t('orgChart.overview.retry')}
          </Button>
        }
      >
        {t('orgChart.overview.failed')}
      </EmptyLine>
    ) : (
      <OverviewSkeleton />
    );

  const hasUnitsBelow = data.counts.units > 0 || data.children.total > 0;
  const blockTone = tone ?? unitToneOf(unitId);
  return (
    <div className='@container flex flex-col gap-3'>
      <Figures data={data} hasUnitsBelow={hasUnitsBelow} tone={blockTone} />
      {/* Two equal columns, so the figures' two-by-two (or one row of four) lines up with the cards below. */}
      <div className='grid grid-cols-1 items-start gap-3 @min-[720px]:grid-cols-2'>
        <div className='flex min-w-0 flex-col gap-3'>
          <Issues data={data} hasUnitsBelow={hasUnitsBelow} onGo={onGo} />
          <Children data={data} tone={blockTone} onSelect={onSelect} />
        </div>
        <div className='flex min-w-0 flex-col gap-3'>
          <Lead data={data} onGo={onGo} onPerson={onPerson} />
          <Recent data={data} onSelect={onSelect} />
        </div>
      </div>
    </div>
  );
}

/** A framed block: four borders, a heading line with what it links to at the right. */
function Block({
  title,
  note,
  end,
  children,
  label,
}: {
  readonly title: string;
  readonly note?: ReactNode;
  readonly end?: ReactNode;
  readonly children: ReactNode;
  readonly label?: string;
}): ReactElement {
  return (
    <section
      aria-label={label ?? title}
      className='flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3 sm:p-4'
    >
      <div className='flex flex-wrap items-baseline gap-x-2 gap-y-1'>
        <h3 className='text-sm font-semibold'>{title}</h3>
        {note ? (
          <span className='text-sm text-muted-foreground'>{note}</span>
        ) : null}
        {end ? <span className='ml-auto'>{end}</span> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * The branch's figures (components.md, owner's review rule 7): `StatStrip` tiles on the cards' 12px grid, each an icon
 * in the tone of what it counts, a short label, the number and, when it needs saying, one muted line.
 */
function Figures({
  data,
  hasUnitsBelow,
  tone,
}: {
  readonly data: UnitOverviewData;
  readonly hasUnitsBelow: boolean;
  readonly tone: IdentityTone;
}): ReactElement {
  const { t } = useTranslation();
  const { counts } = data;
  const secondary = counts.secondary
    ? t('orgChart.overview.stat.secondary', { count: counts.secondary })
    : undefined;
  if (!hasUnitsBelow)
    // One figure: the left column of the cards below, not a tile stretched across the pane.
    return (
      <div
        role='group'
        aria-label={t('orgChart.overview.figures')}
        className='@container grid gap-3 @min-[720px]:grid-cols-2'
      >
        <StatTile
          icon={UsersRoundIcon}
          tone={tone}
          label={t('orgChart.overview.stat.members')}
          value={counts.direct}
          hint={secondary}
        />
      </div>
    );
  return (
    <StatStrip label={t('orgChart.overview.figures')}>
      <StatTile
        icon={UsersRoundIcon}
        tone={tone}
        label={t('orgChart.overview.stat.people')}
        value={counts.people}
      />
      <StatTile
        icon={UserRoundIcon}
        tone='blue'
        label={t('orgChart.overview.stat.direct')}
        value={counts.direct}
        hint={secondary}
      />
      <StatTile
        icon={Building2Icon}
        tone='teal'
        label={t('orgChart.overview.stat.units')}
        value={counts.units}
        hint={t('orgChart.overview.stat.depth', { count: counts.depth })}
      />
      <StatTile
        icon={ArchiveIcon}
        tone='slate'
        label={t('orgChart.overview.stat.archived')}
        value={counts.archived}
      />
    </StatStrip>
  );
}

function Issues({
  data,
  hasUnitsBelow,
  onGo,
}: {
  readonly data: UnitOverviewData;
  readonly hasUnitsBelow: boolean;
  readonly onGo: (go: OverviewGo) => void;
}): ReactElement {
  const { t } = useTranslation();
  const issues = openIssues(data.issues);
  return (
    <Block
      title={t('orgChart.overview.issues')}
      note={t('orgChart.overview.issuesScope')}
    >
      {issues.length ? (
        <ul className='flex flex-col divide-y'>
          {issues.map((issue) => (
            <IssueLine
              key={issue.key}
              issue={issue}
              onOpen={() => onGo(issueTarget(issue.key, hasUnitsBelow))}
              onChart={
                issue.key === 'noHead' || issue.key === 'empty'
                  ? () => onGo({ chart: issue.key as 'noHead' | 'empty' })
                  : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.overview.noIssues')}
        </p>
      )}
    </Block>
  );
}

function IssueLine({
  issue,
  onOpen,
  onChart,
}: {
  readonly issue: OverviewIssue;
  readonly onOpen: () => void;
  readonly onChart?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const look = ISSUE_LOOK[issue.key];
  const { names, more } = sampleLine(issue);
  const samples = [
    ...names,
    ...(more ? [t('orgChart.card.more', { count: more })] : []),
  ].join(', ');
  return (
    <li className='flex min-h-11 items-center gap-2.5 py-1'>
      <IconTile icon={look.icon} tone={look.tone} size={24} />
      <button
        type='button'
        className='group flex min-w-0 flex-1 flex-col items-start rounded-sm py-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
        onClick={onOpen}
      >
        <span className='text-sm group-hover:text-primary group-hover:underline'>
          {t(`orgChart.issues.${issue.key}`)}
        </span>
        {samples ? (
          <span className='w-full truncate text-xs text-muted-foreground'>
            {samples}
          </span>
        ) : null}
      </button>
      <span className='min-w-8 text-right text-sm font-semibold tabular-nums'>
        {issue.count}
      </span>
      {onChart ? (
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={t('orgChart.overview.onChart', {
            issue: t(`orgChart.issues.${issue.key}`),
          })}
          title={t('orgChart.overview.onChartShort')}
          onClick={onChart}
        >
          <NetworkIcon />
        </Button>
      ) : (
        <span aria-hidden className='w-8 shrink-0' />
      )}
    </li>
  );
}

function Lead({
  data,
  onGo,
  onPerson,
}: {
  readonly data: UnitOverviewData;
  readonly onGo: (go: OverviewGo) => void;
  readonly onPerson: (userId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { lead } = data;
  const toSeats = () =>
    onGo({ tab: 'members', position: 'lead', subtree: false });
  const person = (who: OverviewPerson, note?: ReactNode) => (
    // A name is never cut: it wraps, and the badge and job title move to the next line when the column is narrow.
    <span
      key={who.id}
      className='inline-flex max-w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5'
    >
      <PersonAvatar id={who.id} name={who.name} size={24} decorative />
      <button
        type='button'
        data-slot='record-link'
        className='min-w-0 text-left text-sm break-words hover:underline'
        onClick={() => onPerson(who.id)}
      >
        {who.name}
      </button>
      {who.disabled ? (
        <StatusBadge tone='neutral' size='sm'>
          {t('orgChart.overview.disabled')}
        </StatusBadge>
      ) : null}
      {note ? (
        <span className='text-xs text-muted-foreground'>{note}</span>
      ) : null}
    </span>
  );
  const some = (people: readonly OverviewPerson[]) => (
    <>
      {people.slice(0, PEOPLE_SHOWN).map((who) => person(who))}
      {people.length > PEOPLE_SHOWN ? (
        <Button
          variant='link'
          size='sm'
          className='h-auto p-0'
          onClick={toSeats}
        >
          {t('orgChart.card.more', { count: people.length - PEOPLE_SHOWN })}
        </Button>
      ) : null}
    </>
  );
  const line = (label: string, value: ReactNode) => (
    <div className='flex items-start gap-2.5 py-1'>
      <span className='w-20 shrink-0 pt-0.5 text-sm text-muted-foreground'>
        {label}
      </span>
      <span className='flex min-w-0 flex-1 flex-wrap items-center gap-x-3.5 gap-y-1.5'>
        {value}
      </span>
    </div>
  );
  const leaders = lead.head !== null || lead.deputies.length > 0;
  return (
    <Block
      title={t('orgChart.overview.lead')}
      end={
        <Button
          variant='link'
          size='sm'
          className='h-auto p-0'
          onClick={toSeats}
        >
          {t('orgChart.overview.inMembers')}
        </Button>
      }
    >
      {line(
        t('orgChart.card.head'),
        lead.head ? (
          person(
            lead.head,
            lead.head.isMember
              ? (lead.head.jobTitle ?? undefined)
              : t('orgChart.overview.notMember'),
          )
        ) : (
          <ToneChip tone='amber'>{t('orgChart.children.noHead')}</ToneChip>
        ),
      )}
      {line(
        t('orgChart.card.deputies'),
        lead.deputies.length ? (
          some(lead.deputies)
        ) : (
          <span className='text-sm text-muted-foreground'>
            {t('orgChart.card.nobody')}
          </span>
        ),
      )}
      {line(
        t('orgChart.overview.dispatch'),
        <>
          {leaders ? (
            <span className='text-sm text-muted-foreground'>
              {t('orgChart.overview.leaders')}
            </span>
          ) : null}
          {some(lead.dispatchers)}
          {!leaders && !lead.dispatchers.length ? (
            <span className='text-sm text-muted-foreground'>
              {t('orgChart.overview.nobodyDispatches')}
            </span>
          ) : null}
        </>,
      )}
      {line(
        t('orgChart.overview.intake'),
        <>
          <ToneChip tone={MODE_TONES[lead.intake.mode] ?? 'blue'}>
            {t(`assignment.intake.modes.${lead.intake.mode}.title`)}
          </ToneChip>
          <span className='text-sm text-muted-foreground'>
            {lead.steps
              ? t('orgChart.overview.steps', { count: lead.steps })
              : t('orgChart.overview.noSteps')}
          </span>
        </>,
      )}
    </Block>
  );
}

function Children({
  data,
  tone,
  onSelect,
}: {
  readonly data: UnitOverviewData;
  readonly tone: IdentityTone;
  readonly onSelect: (unitId: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { items, total } = data.children;
  const widest = Math.max(1, ...items.map((item) => item.subtreeMemberCount));
  if (!total) return null;
  return (
    <Block
      title={t('orgChart.overview.children')}
      note={<span className='tabular-nums'>{total}</span>}
    >
      <ul className='flex flex-col'>
        {items.slice(0, CHILDREN_SHOWN).map((item) => (
          <li
            key={item.id}
            className='grid min-h-9 grid-cols-[minmax(0,1.4fr)_minmax(3rem,1fr)_2.75rem] items-center gap-2.5 pointer-coarse:min-h-11'
          >
            <button
              type='button'
              title={item.title}
              className='flex min-w-0 items-center gap-2 self-stretch rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
              onClick={() => onSelect(item.id)}
            >
              <IconTile icon={Building2Icon} tone={tone} size={24} />
              <span
                className={cn(
                  'min-w-0 truncate text-sm hover:underline',
                  !item.effective && 'text-muted-foreground',
                )}
              >
                {item.title}
              </span>
              {item.effective && item.head === null ? (
                <TriangleAlertIcon
                  aria-label={t('orgChart.children.noHead')}
                  className='size-4 shrink-0 text-tone-amber-foreground'
                />
              ) : null}
            </button>
            <span
              aria-hidden
              className='h-2 overflow-hidden rounded-sm bg-muted'
            >
              <span
                className={cn('block h-full', TONE_CLASSES[tone].strong)}
                style={{
                  width: `${Math.max(2, (item.subtreeMemberCount / widest) * 100)}%`,
                }}
              />
            </span>
            <span className='text-right text-sm tabular-nums'>
              {item.subtreeMemberCount}
            </span>
          </li>
        ))}
      </ul>
      {total > CHILDREN_SHOWN ? (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.overview.moreChildren', {
            count: total - CHILDREN_SHOWN,
          })}
        </p>
      ) : null}
    </Block>
  );
}

function Recent({
  data,
  onSelect,
}: {
  readonly data: UnitOverviewData;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const labels = useAuditLabels();
  const canReadTrail = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  return (
    <Block
      title={t('orgChart.overview.recent')}
      end={
        canReadTrail ? (
          <Link
            // The trail cannot be narrowed to a branch by address yet: the module stands in (organization.md).
            to='/settings/audit/events?module=organization'
            className='text-sm text-primary underline-offset-4 hover:underline'
          >
            {t('orgChart.overview.trail')}
          </Link>
        ) : null
      }
    >
      {data.recent.length ? (
        <ul className='flex min-w-0 flex-col divide-y'>
          {data.recent.map((change) => {
            const actor = change.actorName ?? t('audit.system');
            return (
              <li key={change.id} className='flex min-w-0 gap-2.5 py-2'>
                <PersonAvatar
                  id={change.actorId ?? 'system'}
                  name={actor}
                  size={24}
                  decorative
                />
                <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
                  {/* What changed, short: a move names the person and its two units; at most two lines. */}
                  <p className='line-clamp-2 text-sm break-words'>
                    {change.move ? (
                      <>
                        {change.action === 'org.memberTransferUndo' ? (
                          <StatusBadge
                            tone='neutral'
                            size='sm'
                            className='mr-1.5 align-middle'
                          >
                            {t('orgChart.overview.undone')}
                          </StatusBadge>
                        ) : null}
                        {change.objectLabel ? `${change.objectLabel}: ` : ''}
                        <MoveWords move={change.move} onSelect={onSelect} />
                      </>
                    ) : (
                      <>
                        {labels.action(change.action)}
                        {change.objectLabel ? `: ${change.objectLabel}` : ''}
                      </>
                    )}
                  </p>
                  {/* Who and when, quieter: the time relative, the exact one on hover. */}
                  <p className='truncate text-xs text-muted-foreground'>
                    {t('orgChart.overview.byWhen', {
                      actor,
                      when: relativeTime(change.occurredAt, i18n.language),
                    })}
                    <time
                      dateTime={change.occurredAt}
                      title={labels.time(change.occurredAt)}
                      className='sr-only'
                    >
                      {labels.time(change.occurredAt)}
                    </time>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.overview.noRecent')}
        </p>
      )}
    </Block>
  );
}

/** Marks a unit's place in a translated sentence; control characters never occur in a unit's name. */
const SLOT = (key: string) => `\u0001${key}\u0001`;

/**
 * "A → B" for a move of members or its Hoàn tác, each unit a button that selects it. The words are one translated
 * key (a language may write them otherwise) and the two names are put back in as buttons.
 */
function MoveWords({
  move,
  onSelect,
}: {
  readonly move: NonNullable<OverviewChange['move']>;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const text = t('orgChart.overview.moveShort', {
    from: SLOT('from'),
    to: SLOT('to'),
  });
  const unit = (ref: { readonly id: string; readonly title: string }) => (
    <button
      type='button'
      data-slot='record-link'
      className='font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      onClick={() => onSelect(ref.id)}
    >
      {ref.title}
    </button>
  );
  return (
    <>
      {text
        .split('\u0001')
        .map((part, index) =>
          index % 2 === 0 ? (
            part
          ) : (
            <Fragment key={part}>
              {unit(part === 'from' ? move.from : move.to)}
            </Fragment>
          ),
        )}
    </>
  );
}

/** The bones of the tab while it loads: the figures line and the four blocks. */
function OverviewSkeleton(): ReactElement {
  return (
    <div aria-busy='true' className='@container flex flex-col gap-3'>
      <div className='grid grid-cols-2 gap-3 @min-[56rem]:grid-cols-4'>
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className='h-20 w-full rounded-xl' />
        ))}
      </div>
      <div className='grid grid-cols-1 gap-3 @min-[720px]:grid-cols-2'>
        <div className='flex flex-col gap-3'>
          <Skeleton className='h-48 w-full rounded-xl' />
          <Skeleton className='h-40 w-full rounded-xl' />
        </div>
        <div className='flex flex-col gap-3'>
          <Skeleton className='h-40 w-full rounded-xl' />
          <Skeleton className='h-48 w-full rounded-xl' />
        </div>
      </div>
    </div>
  );
}
