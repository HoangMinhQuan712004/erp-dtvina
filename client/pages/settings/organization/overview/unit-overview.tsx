import { useTranslation } from '@nocobase/i18n/client';
import {
  Building2Icon,
  ChevronRightIcon,
  HistoryIcon,
  LockIcon,
  NetworkIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
  UserRoundIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { EmptyLine } from '#components/list-detail';
import { AvatarStack, PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES, type IdentityTone, type Tone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { unitToneOf } from '#components/unit-tone';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { useAuditLabels } from '../../audit/labels.js';
import type { MemberPage, MemberRow } from '../model.js';
import { CHANGE_ICONS, SLOT, fillSlots } from './change-slots.js';
import { ChangeWords } from './change-words.js';
import { StuckHint } from './stuck-hint.js';
import {
  issueTarget,
  openIssues,
  overviewPath,
  sampleLine,
  type OverviewIssue,
  type OverviewGo,
  type OverviewIssueKey,
  type OverviewPerson,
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
  /** The unit and every unit below it (`subtreeOf`), to pick the stuck documents (M1) that are this branch's. */
  readonly branch?: ReadonlySet<string>;
  /** Opens a unit's edit form: "Đặt trưởng đơn vị" of the stuck-documents hint. */
  readonly onEdit?: (unitId: string) => void;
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
/** Members read for the list of a unit with nothing below, and for the avatars of Thành viên trực tiếp. */
const MEMBERS_READ = 8;
/** Avatars of Thành viên trực tiếp before "+n". */
const AVATARS_SHOWN = 6;

/**
 * Tab Tổng quan (organization-ui.md, mục 5; components.md, owner's review rule 11): the branch at a glance, so what
 * needs fixing is one click from where it is fixed. A line of figures with no frames, then two columns divided by lines
 * alone: on the left what needs doing, the structure (the direct sub-units, or the members of a unit with nothing
 * below) and the last three changes with "Mở Nhật ký"; on the right who leads, how work comes in and the direct
 * members. Every list line has one shape: icon or avatar, a main line and a muted one, a number, a chevron. Below
 * 680px of content one column, in the order: figures, who leads, what needs doing, structure, intake, changes, members.
 * `GET /api/org/units/:unitId/overview`, and the first members from `GET /api/org/units/:unitId/members`.
 */
export function UnitOverview({
  unitId,
  canEdit,
  onGo,
  onSelect,
  onPerson,
  branch,
  onEdit,
  tone,
}: UnitOverviewProps): ReactElement {
  const { t } = useTranslation();
  const request = useListData<{ data: UnitOverviewData }>(overviewPath(unitId));
  const members = useListData<MemberPage>(
    buildListPath(`org/units/${encodeURIComponent(unitId)}/members`, {
      limit: MEMBERS_READ,
      offset: 0,
    }),
  );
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
  // Rows of another unit (a reply arriving after the selection moved on) are never shown.
  const memberRows = members.data?.data.filter((row) => row.unitId === unitId);
  return (
    <div className='@container flex flex-col'>
      {branch && onEdit ? (
        <StuckHint
          unitId={unitId}
          branch={branch}
          canEdit={canEdit}
          onEdit={onEdit}
          onSelect={onSelect}
        />
      ) : null}
      <Figures data={data} hasUnitsBelow={hasUnitsBelow} />
      <div
        className={cn(
          'flex flex-col',
          '@min-[680px]:grid @min-[680px]:grid-cols-[minmax(0,1fr)_17rem] @min-[680px]:items-start @min-[680px]:gap-x-8',
        )}
      >
        {/* The two columns are boxes from 680px; below they dissolve, so `order` interleaves their sections. */}
        <div className='contents @min-[680px]:flex @min-[680px]:min-w-0 @min-[680px]:flex-col'>
          <Issues data={data} hasUnitsBelow={hasUnitsBelow} onGo={onGo} />
          {hasUnitsBelow ? (
            <Children
              data={data}
              tone={blockTone}
              onGo={onGo}
              onSelect={onSelect}
            />
          ) : (
            <Members
              count={data.counts.direct}
              rows={memberRows}
              failed={Boolean(members.error)}
              onGo={onGo}
              onPerson={onPerson}
            />
          )}
          <Recent
            data={data}
            last={!hasUnitsBelow}
            onGo={onGo}
            onSelect={onSelect}
          />
        </div>
        <div className='contents @min-[680px]:flex @min-[680px]:min-w-0 @min-[680px]:flex-col'>
          <Lead data={data} onGo={onGo} onPerson={onPerson} />
          <Intake data={data} canEdit={canEdit} onGo={onGo} />
          {hasUnitsBelow ? (
            <DirectMembers
              count={data.counts.direct}
              rows={memberRows}
              onGo={onGo}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

/**
 * A section: a heading with its count and, at the right, where it leads; divided from the next by a line, never framed.
 * `order` places it in the one-column order; `last` drops its line when it ends the page in one column.
 */
function Section({
  title,
  count,
  warn = false,
  more,
  order,
  last = false,
  children,
}: {
  readonly title: string;
  readonly count?: number;
  readonly warn?: boolean;
  readonly more?: { readonly label: string; readonly onClick: () => void };
  readonly order: string;
  readonly last?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section
      aria-label={title}
      className={cn(
        'flex min-w-0 flex-col gap-2 border-b py-4',
        '@min-[680px]:order-none @min-[680px]:last:border-b-0',
        order,
        last && '@max-[680px]:border-b-0',
      )}
    >
      <div className='flex min-h-6 items-center gap-2'>
        <h3 className='text-sm font-semibold'>{title}</h3>
        {count !== undefined ? (
          <span
            className={cn(
              'text-xs font-medium tabular-nums',
              warn
                ? 'rounded-md bg-tone-amber-surface px-1.5 leading-[18px] text-tone-amber-foreground'
                : 'text-muted-foreground',
            )}
          >
            {count}
          </span>
        ) : null}
        {more ? (
          <Button
            variant='link'
            size='sm'
            className='ml-auto h-auto p-0 font-normal'
            onClick={more.onClick}
          >
            {more.label}
          </Button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** The one shape of a list line: what it is, a main and a muted line, a number, a chevron; the whole line a button. */
function Line({
  lead,
  main,
  sub,
  value,
  muted = false,
  label,
  onClick,
}: {
  readonly lead: ReactNode;
  readonly main: ReactNode;
  readonly sub?: ReactNode;
  readonly value?: ReactNode;
  readonly muted?: boolean;
  readonly label?: string;
  readonly onClick: () => void;
}): ReactElement {
  return (
    <button
      type='button'
      aria-label={label}
      className='group -mx-2 flex min-h-8 pointer-coarse:min-h-11 w-[calc(100%+1rem)] min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'
      onClick={onClick}
    >
      {lead}
      <span className='flex min-w-0 flex-1 flex-col'>
        <span
          className={cn(
            'flex min-w-0 items-center gap-1.5 text-sm',
            muted && 'text-muted-foreground',
          )}
        >
          {main}
        </span>
        {sub ? (
          <span className='text-xs wrap-anywhere text-muted-foreground'>
            {sub}
          </span>
        ) : null}
      </span>
      {value}
      <ChevronRightIcon
        aria-hidden
        className='size-4 shrink-0 text-muted-foreground'
      />
    </button>
  );
}

/**
 * The branch's figures (components.md, owner's review rules 7 and 11): numbers in one strip, divided by thin lines, no
 * tiles. A unit with units below counts the people in the branch, its direct members, the units below and the steps
 * sending work here; a unit with nothing below its members, how many of them are secondary and the steps. Two by two
 * below 680px of content, the three of a unit with nothing below on one line.
 */
function Figures({
  data,
  hasUnitsBelow,
}: {
  readonly data: UnitOverviewData;
  readonly hasUnitsBelow: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { counts } = data;
  const depth = t('orgChart.overview.stat.depth', { count: counts.depth });
  // docs/design/soat-phien-truoc-lam.md (Tổ chức): the unit's own member count is already on its Thành viên tab, so it is not
  // printed again, and a figure that is 0 has nothing to say. A strip with no figure left is not drawn.
  const all: { label: string; value: number; hint?: string }[] = hasUnitsBelow
    ? [
        { label: t('orgChart.overview.stat.people'), value: counts.people },
        {
          label: t('orgChart.overview.stat.units'),
          value: counts.units,
          hint: counts.archived
            ? t('orgChart.overview.stat.pair', {
                a: depth,
                b: t('orgChart.overview.stat.archived', {
                  count: counts.archived,
                }),
              })
            : depth,
        },
        { label: t('orgChart.overview.stat.steps'), value: data.lead.steps },
      ]
    : [
        {
          label: t('orgChart.overview.stat.secondaryLabel'),
          value: counts.secondary,
        },
        { label: t('orgChart.overview.stat.steps'), value: data.lead.steps },
      ];
  const figures = hasUnitsBelow
    ? all.filter((f, i) => i < 2 || f.value > 0)
    : all.filter((f) => f.value > 0);
  if (!figures.length) return <></>;
  const four = false;
  return (
    <div
      role='group'
      aria-label={t('orgChart.overview.figures')}
      className={cn(
        'grid gap-y-3 border-b pb-4',
        four
          ? 'grid-cols-2 @min-[680px]:grid-cols-4'
          : figures.length === 3
            ? 'grid-cols-3'
            : 'grid-cols-2',
      )}
    >
      {figures.map((figure, index) => (
        <div
          key={figure.label}
          className={cn(
            'min-w-0 border-l px-4',
            index === 0 && 'border-l-0 pl-0',
            // Two by two in one column: the third starts a line.
            four && index === 2 && '@max-[680px]:border-l-0 @max-[680px]:pl-0',
          )}
        >
          <div className='text-20 leading-8 font-semibold tracking-tight tabular-nums'>
            {figure.value}
          </div>
          <div className='text-xs text-muted-foreground'>
            {figure.label}
            {figure.hint ? ` (${figure.hint})` : ''}
          </div>
        </div>
      ))}
    </div>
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
  const charted = issues.some(
    (issue) => issue.key === 'noHead' || issue.key === 'empty',
  );
  return (
    <Section
      title={t('orgChart.overview.issues')}
      count={issues.length || undefined}
      warn
      order='order-2'
    >
      {issues.length ? (
        <ul className='flex flex-col'>
          {issues.map((issue) => (
            <IssueLine
              key={issue.key}
              issue={issue}
              spacer={charted}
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
    </Section>
  );
}

function IssueLine({
  issue,
  spacer,
  onOpen,
  onChart,
}: {
  readonly issue: OverviewIssue;
  /** Keeps the numbers in one column when another line has the chart button. */
  readonly spacer: boolean;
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
    <li className='flex min-w-0 items-center gap-1'>
      <span className='min-w-0 flex-1'>
        <Line
          lead={<IconTile icon={look.icon} tone={look.tone} size={24} />}
          main={
            <span className='truncate'>
              {t(`orgChart.issues.${issue.key}`)}
            </span>
          }
          sub={samples || undefined}
          value={
            <span className='min-w-5 text-right text-sm font-medium tabular-nums'>
              {issue.count}
            </span>
          }
          onClick={onOpen}
        />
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
      ) : spacer ? (
        <span aria-hidden className='w-8 shrink-0' />
      ) : null}
    </li>
  );
}

function Children({
  data,
  tone,
  onGo,
  onSelect,
}: {
  readonly data: UnitOverviewData;
  readonly tone: IdentityTone;
  readonly onGo: (go: OverviewGo) => void;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { items, total } = data.children;
  const widest = Math.max(1, ...items.map((item) => item.subtreeMemberCount));
  return (
    <Section
      title={t('orgChart.overview.children')}
      count={total}
      more={{
        label: t('orgChart.overview.openChildren'),
        onClick: () => onGo({ open: 'children' }),
      }}
      order='order-3'
    >
      {total ? (
        <ul className='flex flex-col'>
          {items.slice(0, CHILDREN_SHOWN).map((item) => (
            <li key={item.id}>
              <Line
                lead={<IconTile icon={Building2Icon} tone={tone} size={24} />}
                main={
                  <>
                    <span className='truncate' title={item.title}>
                      {item.title}
                    </span>
                    {item.effective && item.head === null ? (
                      <TriangleAlertIcon
                        aria-label={t('orgChart.children.noHead')}
                        className='size-4 shrink-0 text-tone-amber-foreground'
                      />
                    ) : null}
                  </>
                }
                muted={!item.effective}
                sub={
                  item.head
                    ? t('orgChart.overview.childHead', { name: item.head.name })
                    : t('orgChart.children.noHead')
                }
                value={
                  <>
                    <span
                      aria-hidden
                      className='h-1.5 w-12 shrink-0 overflow-hidden rounded-sm bg-muted @min-[440px]:w-24'
                    >
                      <span
                        className={cn(
                          'block h-full',
                          TONE_CLASSES[tone].strong,
                        )}
                        style={{
                          width: `${Math.max(2, (item.subtreeMemberCount / widest) * 100)}%`,
                        }}
                      />
                    </span>
                    <span className='min-w-5 text-right text-sm font-medium tabular-nums'>
                      {item.subtreeMemberCount}
                    </span>
                  </>
                }
                onClick={() => onSelect(item.id)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.overview.noChildrenInEffect')}
        </p>
      )}
      {total > CHILDREN_SHOWN ? (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.overview.moreChildren', {
            count: total - CHILDREN_SHOWN,
          })}
        </p>
      ) : null}
    </Section>
  );
}

/** The members of a unit with nothing below, in the structure's place: avatar, name and seat, job title. */
function Members({
  count,
  rows,
  failed,
  onGo,
  onPerson,
}: {
  readonly count: number;
  readonly rows: readonly MemberRow[] | undefined;
  readonly failed: boolean;
  readonly onGo: (go: OverviewGo) => void;
  readonly onPerson: (userId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const seat = (row: MemberRow) =>
    row.positions.includes('head')
      ? t('orgChart.overview.seatHead')
      : row.positions.includes('deputy')
        ? t('orgChart.overview.seatDeputy')
        : null;
  let body: ReactNode;
  if (!count)
    body = (
      <p className='text-sm text-muted-foreground'>
        {t('orgChart.overview.noMembers')}
      </p>
    );
  else if (rows === undefined)
    body = failed ? (
      <p className='text-sm text-muted-foreground'>
        {t('orgChart.overview.membersFailed')}
      </p>
    ) : (
      <div aria-busy='true' className='flex flex-col gap-2'>
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className='h-9 w-full rounded-lg' />
        ))}
      </div>
    );
  else
    body = (
      <ul className='flex flex-col'>
        {rows.map((row) => {
          const place = seat(row);
          return (
            <li key={row.id}>
              <Line
                lead={
                  <PersonAvatar
                    id={row.id}
                    name={row.name}
                    size={24}
                    decorative
                  />
                }
                main={
                  <>
                    <span className='truncate'>{row.name}</span>
                    {place ? (
                      <StatusBadge tone='neutral' size='sm'>
                        {place}
                      </StatusBadge>
                    ) : null}
                    {row.disabled ? (
                      <StatusBadge tone='danger' size='sm'>
                        {t('orgChart.overview.disabled')}
                      </StatusBadge>
                    ) : null}
                  </>
                }
                sub={row.title ?? undefined}
                onClick={() => onPerson(row.id)}
              />
            </li>
          );
        })}
      </ul>
    );
  return (
    <Section
      title={t('orgChart.overview.stat.members')}
      count={count}
      more={{
        label: t('orgChart.overview.openMembers'),
        onClick: () => onGo({ open: 'members' }),
      }}
      order='order-3'
    >
      {body}
      {rows && count > rows.length ? (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.overview.moreMembers', { count: count - rows.length })}
        </p>
      ) : null}
    </Section>
  );
}

function Recent({
  data,
  last,
  onGo,
  onSelect,
}: {
  readonly data: UnitOverviewData;
  readonly last: boolean;
  readonly onGo: (go: OverviewGo) => void;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const labels = useAuditLabels();
  return (
    <Section
      title={t('orgChart.overview.recent')}
      more={{
        label: t('orgChart.overview.openLog'),
        onClick: () => onGo({ open: 'log' }),
      }}
      order='order-5'
      last={last}
    >
      {data.recent.length ? (
        <ul className='flex min-w-0 flex-col'>
          {data.recent.map((change) => {
            const actor = change.actorName ?? t('audit.system');
            const kind = CHANGE_ICONS[change.action] ?? {
              icon: HistoryIcon,
              tone: 'slate' as const,
            };
            const when = relativeTime(change.occurredAt, i18n.language);
            return (
              <li key={change.id} className='flex min-w-0 gap-2.5 py-1.5'>
                {/* What kind of change, never who made it: the line itself may name another person. */}
                <IconTile
                  icon={kind.icon}
                  tone={kind.tone}
                  size={24}
                  className='mt-px'
                />
                <div className='flex min-w-0 flex-1 flex-col'>
                  {/* What changed, short: at most two lines. */}
                  <p className='line-clamp-2 text-sm break-words'>
                    <ChangeWords change={change} onSelect={onSelect} />
                    {(change.count ?? 1) > 1 ? (
                      <span className='ml-1.5 text-xs whitespace-nowrap text-muted-foreground'>
                        {t('orgChart.overview.change.times', {
                          count: change.count,
                        })}
                      </span>
                    ) : null}
                  </p>
                  {/* Who and when, quieter: the time relative, the exact one on hover. */}
                  <p className='truncate text-xs text-muted-foreground'>
                    {fillSlots(
                      t('orgChart.overview.byWhen', {
                        actor: SLOT('actor'),
                        when: SLOT('when'),
                      }),
                      {
                        actor,
                        when: (
                          <time
                            dateTime={change.occurredAt}
                            title={labels.time(change.occurredAt)}
                          >
                            {when}
                          </time>
                        ),
                      },
                    )}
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
    </Section>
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
  const name = (who: OverviewPerson) => (
    <button
      type='button'
      data-slot='record-link'
      className='min-w-0 text-left wrap-anywhere text-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      title={who.name}
      onClick={() => onPerson(who.id)}
    >
      {who.name}
    </button>
  );
  const disabled = (who: OverviewPerson) =>
    who.disabled ? (
      <StatusBadge tone='neutral' size='sm'>
        {t('orgChart.overview.disabled')}
      </StatusBadge>
    ) : null;
  const person = (who: OverviewPerson) => (
    <span key={who.id} className='flex min-w-0 items-center gap-2'>
      <PersonAvatar id={who.id} name={who.name} size={24} decorative />
      {name(who)}
      {disabled(who)}
    </span>
  );
  const some = (people: readonly OverviewPerson[]) => (
    <>
      {people.slice(0, PEOPLE_SHOWN).map(person)}
      {people.length > PEOPLE_SHOWN ? (
        <Button
          variant='link'
          size='sm'
          className='h-auto w-fit p-0'
          onClick={toSeats}
        >
          {t('orgChart.card.more', { count: people.length - PEOPLE_SHOWN })}
        </Button>
      ) : null}
    </>
  );
  const leaders = lead.head !== null || lead.deputies.length > 0;
  const muted = (text: string) => (
    <span className='text-sm text-muted-foreground'>{text}</span>
  );
  return (
    <Section title={t('orgChart.overview.lead')} order='order-1'>
      <dl className='grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-x-2 gap-y-2.5'>
        <dt className='text-sm leading-8 text-muted-foreground'>
          {t('orgChart.card.head')}
        </dt>
        <dd className='flex min-h-8 min-w-0 items-center'>
          {lead.head ? (
            <span className='flex min-w-0 items-center gap-2'>
              <PersonAvatar
                id={lead.head.id}
                name={lead.head.name}
                size={32}
                decorative
              />
              <span className='flex min-w-0 flex-col'>
                <span className='flex min-w-0 items-center gap-1.5'>
                  {name(lead.head)}
                  {disabled(lead.head)}
                </span>
                <span className='truncate text-xs text-muted-foreground'>
                  {lead.head.isMember
                    ? (lead.head.jobTitle ?? '')
                    : t('orgChart.overview.notMember')}
                </span>
              </span>
            </span>
          ) : (
            <ToneChip tone='amber'>{t('orgChart.children.noHead')}</ToneChip>
          )}
        </dd>
        <dt className='text-sm leading-8 text-muted-foreground'>
          {t('orgChart.card.deputies')}
        </dt>
        <dd className='flex min-h-8 min-w-0 flex-col justify-center gap-1.5'>
          {lead.deputies.length
            ? some(lead.deputies)
            : muted(t('orgChart.card.nobody'))}
        </dd>
        <dt className='text-sm leading-8 text-muted-foreground'>
          {t('orgChart.overview.dispatch')}
        </dt>
        <dd className='flex min-h-8 min-w-0 flex-col justify-center gap-1.5'>
          {leaders ? muted(t('orgChart.overview.leaders')) : null}
          {some(lead.dispatchers)}
          {!leaders && !lead.dispatchers.length
            ? muted(t('orgChart.overview.nobodyDispatches'))
            : null}
        </dd>
      </dl>
    </Section>
  );
}

/** How work comes in: the mode, what it hands to, and the steps sending work here; "Đổi" opens the tab. */
function Intake({
  data,
  canEdit,
  onGo,
}: {
  readonly data: UnitOverviewData;
  readonly canEdit: boolean;
  readonly onGo: (go: OverviewGo) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { intake, steps } = data.lead;
  const hint =
    intake.mode === 'direct' && intake.assignee
      ? intake.assignee.name
      : intake.mode === 'auto' && intake.autoMode
        ? t(`assignment.intake.autoModes.${intake.autoMode}.title`, {
            defaultValue: '',
          })
        : '';
  return (
    <Section
      title={t('orgChart.overview.intake')}
      more={{
        label: canEdit
          ? t('orgChart.overview.changeIntake')
          : t('orgChart.overview.see'),
        onClick: () => onGo({ open: 'work' }),
      }}
      order='order-4'
    >
      <div className='flex flex-wrap items-center gap-2'>
        <ToneChip tone={MODE_TONES[intake.mode] ?? 'blue'}>
          {t(`assignment.intake.modes.${intake.mode}.title`)}
        </ToneChip>
        {hint ? (
          <span className='text-xs text-muted-foreground'>{hint}</span>
        ) : null}
      </div>
      <p className='text-xs text-muted-foreground'>
        {steps
          ? t('orgChart.overview.steps', { count: steps })
          : t('orgChart.overview.noSteps')}
      </p>
    </Section>
  );
}

/** The direct members of a unit with units below, as faces: who is in it at a glance, "Xem" for the list. */
function DirectMembers({
  count,
  rows,
  onGo,
}: {
  readonly count: number;
  readonly rows: readonly MemberRow[] | undefined;
  readonly onGo: (go: OverviewGo) => void;
}): ReactElement {
  const { t } = useTranslation();
  const label = t('orgChart.overview.stat.direct');
  return (
    <Section
      title={label}
      count={count}
      more={
        count
          ? {
              label: t('orgChart.overview.see'),
              onClick: () => onGo({ open: 'members' }),
            }
          : undefined
      }
      order='order-6'
      last
    >
      {!count ? (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.card.nobody')}
        </p>
      ) : rows ? (
        <AvatarStack
          label={label}
          size={32}
          max={AVATARS_SHOWN}
          people={rows}
        />
      ) : (
        <Skeleton className='h-8 w-40 rounded-full' />
      )}
    </Section>
  );
}

/** The bones of the tab while it loads: the figures strip and the two columns of sections. */
function OverviewSkeleton(): ReactElement {
  return (
    <div aria-busy='true' className='@container flex flex-col gap-4'>
      <div className='grid grid-cols-2 gap-3 border-b pb-4 @min-[680px]:grid-cols-4'>
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className='h-12 w-full rounded-lg' />
        ))}
      </div>
      <div className='grid grid-cols-1 gap-8 @min-[680px]:grid-cols-[minmax(0,1fr)_17rem]'>
        <div className='flex flex-col gap-4'>
          <Skeleton className='h-32 w-full rounded-lg' />
          <Skeleton className='h-40 w-full rounded-lg' />
        </div>
        <div className='flex flex-col gap-4'>
          <Skeleton className='h-32 w-full rounded-lg' />
          <Skeleton className='h-20 w-full rounded-lg' />
        </div>
      </div>
    </div>
  );
}
