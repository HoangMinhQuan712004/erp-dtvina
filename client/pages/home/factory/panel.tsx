import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangleIcon, type LucideIcon } from 'lucide-react';
import { type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';

import type { TaskItem } from '../../../components/approval/model.js';
import { shortParty } from '../../work/model.js';
import { ROW, useRoomy, useWords } from './row-text.js';
import { WorkLine } from './rows.js';
import type { TabKey, WorkRow } from './model.js';

/** One kind of work still open ("Còn dở"): what it is called, how many, where it opens. */
export interface OpenKind {
  readonly key: string;
  readonly icon: LucideIcon;
  readonly label: string;
  /** A second line under the name: why a document came back. */
  readonly sub?: string;
  readonly count: number;
  readonly to: string | undefined;
}

/**
 * The frame of the panel: the white box that stands on the right of the factory (326 px wide, as tall as what it holds up
 * to the quick bar, longer lists scroll inside) and under it on a narrow screen (mau-trang-chu/ve-5b.mjs).
 */
export function PanelBox({
  children,
  className,
  ...rest
}: {
  readonly children: ReactNode;
  readonly className?: string;
} & ComponentProps<'aside'>): ReactElement {
  return (
    <aside
      data-slot='factory-panel'
      className={cn(
        'flex min-h-0 flex-col overflow-hidden rounded-[14px] border border-border/60 bg-card shadow-xl',
        className,
      )}
      {...rest}
    >
      {children}
    </aside>
  );
}

/** Rows shown before "Xem cả N việc": seven beside the picture, six under it. */
const SHOWN = 7;
const SHOWN_STACKED = 6;

function Empty({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <p className='px-6 py-6 text-center text-13 text-muted-foreground max-lg:py-8 max-lg:text-15'>
      {children}
    </p>
  );
}

function Placeholder({ rows }: { readonly rows: number }): ReactElement {
  return (
    <div className='space-y-2.5 p-3'>
      {Array.from({ length: rows }, (_, n) => (
        <Skeleton key={n} className='h-9 w-full' />
      ))}
    </div>
  );
}

function Count({
  tab,
  value,
}: {
  readonly tab: TabKey;
  readonly value: number | undefined;
}): ReactElement {
  if (value === undefined) return <Skeleton className='h-4 w-4' />;
  return (
    <b
      className={cn(
        'text-14 leading-5 font-bold tabular-nums max-lg:text-15',
        tab === 'late' && value > 0 && 'text-destructive',
      )}
    >
      {value}
    </b>
  );
}

/**
 * The tabs and what each holds: the late work of the modules the person works in, the documents to approve, the work left
 * open. A tab the person can never have (they approve nothing in any flow) is not drawn.
 */
export function WorkTabs({
  tab,
  tabs,
  onTab,
  expanded,
  onExpand,
  late,
  currency,
  approvals,
  open,
  failed,
  onRetry,
}: {
  readonly tab: TabKey;
  readonly tabs: readonly TabKey[];
  readonly onTab: (tab: TabKey) => void;
  readonly expanded: boolean;
  readonly onExpand: (value: boolean) => void;
  readonly late: { count: number; rows: readonly WorkRow[] } | undefined;
  readonly currency: string;
  readonly approvals:
    | {
        count: number;
        rows: readonly TaskItem[];
      }
    | undefined;
  readonly open: { count: number; rows: readonly OpenKind[] } | undefined;
  readonly failed: boolean;
  readonly onRetry: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => onTab(value as TabKey)}
      className='min-h-0 flex-1 gap-0'
    >
      <TabsList
        variant='line'
        aria-label={t('homeFactory.tabsLabel')}
        style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}
        className='grid h-10.5 w-full shrink-0 gap-0 border-b px-1.5 py-0 max-lg:h-11.5'
      >
        {tabs.map((key) => (
          <TabsTrigger
            key={key}
            value={key}
            className='h-full flex-none gap-1.25 rounded-none px-1 text-13 font-medium text-muted-foreground hover:bg-transparent data-active:font-semibold data-active:text-foreground after:inset-x-3 after:bottom-[-1px] after:h-0.5 after:rounded-t-[2px] after:bg-primary group-data-[variant=line]/tabs-list:data-active:after:bg-primary max-lg:text-15 pointer-coarse:min-h-11'
          >
            {t(`homeFactory.tabs.${key}`)}
            <Count
              tab={key}
              value={
                key === 'late'
                  ? late?.count
                  : key === 'approval'
                    ? approvals?.count
                    : open?.count
              }
            />
          </TabsTrigger>
        ))}
      </TabsList>
      {failed ? (
        <div className='flex flex-col items-center gap-3 px-6 py-8 text-center text-sm text-muted-foreground'>
          <AlertTriangleIcon className='size-5' aria-hidden />
          {t('homeFactory.loadError')}
          <Button type='button' variant='outline' onClick={onRetry}>
            {t('homeFactory.retry')}
          </Button>
        </div>
      ) : (
        <>
          <TabsContent value='late' className='flex min-h-0 flex-1 flex-col'>
            <LateTab
              late={late}
              currency={currency}
              expanded={expanded}
              onExpand={onExpand}
            />
          </TabsContent>
          <TabsContent
            value='approval'
            className='flex min-h-0 flex-1 flex-col'
          >
            <ApprovalTab approvals={approvals} currency={currency} />
          </TabsContent>
          <TabsContent value='open' className='flex min-h-0 flex-1 flex-col'>
            <OpenTab open={open} />
          </TabsContent>
        </>
      )}
    </Tabs>
  );
}

/** The foot of a panel: opens the rest in place, or goes to the full list. */
export const FOOT =
  'flex h-9.5 shrink-0 items-center justify-center border-t text-13 font-semibold text-primary outline-none hover:bg-hover focus-visible:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset max-lg:h-11.5 max-lg:text-15';

function Foot({
  children,
  onClick,
  to,
}: {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly to?: string;
}): ReactElement {
  return to ? (
    <Link to={to} className={FOOT}>
      {children}
    </Link>
  ) : (
    <button type='button' onClick={onClick} className={FOOT}>
      {children}
    </button>
  );
}

const SEPARATE = 'border-t border-border/60 first:border-t-0';

function LateTab({
  late,
  currency,
  expanded,
  onExpand,
}: {
  readonly late: { count: number; rows: readonly WorkRow[] } | undefined;
  readonly currency: string;
  readonly expanded: boolean;
  readonly onExpand: (value: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const limit = useRoomy() ? SHOWN_STACKED : SHOWN;
  if (!late) return <Placeholder rows={5} />;
  if (late.rows.length === 0)
    return <Empty>{t('homeFactory.empty.late')}</Empty>;
  const shown = expanded ? late.rows : late.rows.slice(0, limit);
  const more = late.count > shown.length;
  return (
    <>
      <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
        {shown.map((row) => (
          <div key={`${row.module}:${row.step}:${row.id}`} className={SEPARATE}>
            <WorkLine row={row} currency={currency} />
          </div>
        ))}
      </div>
      {more || expanded ? (
        <Foot onClick={() => onExpand(!expanded)}>
          {expanded
            ? t('homeFactory.seeLess')
            : t('homeFactory.seeAll', { count: late.count })}
        </Foot>
      ) : null}
    </>
  );
}

function ApprovalTab({
  approvals,
  currency,
}: {
  readonly approvals: { count: number; rows: readonly TaskItem[] } | undefined;
  readonly currency: string;
}): ReactElement {
  const { t } = useTranslation();
  const words = useWords(currency);
  const roomy = useRoomy();
  if (!approvals) return <Placeholder rows={3} />;
  if (approvals.rows.length === 0)
    return <Empty>{t('homeFactory.empty.approval')}</Empty>;
  const shown = approvals.rows.slice(0, roomy ? SHOWN_STACKED : SHOWN);
  return (
    <>
      <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
        {shown.map((task) => {
          const type = t(task.typeTitle, { defaultValue: task.type });
          const sender = task.submitter?.name?.trim() ?? '';
          const title = task.party
            ? t('homeFactory.approval.title', {
                type,
                party: shortParty(task.party),
              })
            : t('homeFactory.approval.titleNoParty', {
                type,
                number: task.number ?? '',
              }).trim();
          const from = sender
            ? t('homeFactory.approval.from', { name: sender })
            : t('homeFactory.approval.unknown');
          return (
            <div key={task.taskId} className={SEPARATE}>
              <Link
                to={`/inbox?approvalTask=${encodeURIComponent(task.taskId)}`}
                aria-label={t('homeFactory.approval.open', {
                  number: task.number ?? type,
                })}
                className={ROW}
              >
                <PersonAvatar
                  id={task.submitter?.id ?? task.taskId}
                  name={sender}
                  size={roomy ? 40 : 32}
                  decorative
                />
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span
                    title={title}
                    className='truncate text-13 leading-4.5 font-semibold max-lg:text-15 max-lg:leading-5'
                  >
                    {title}
                  </span>
                  <span
                    title={from}
                    className='truncate text-12 leading-4 text-muted-foreground max-lg:text-14 max-lg:leading-5'
                  >
                    {from}
                  </span>
                </span>
                {task.amount !== null && task.amount !== undefined ? (
                  <span className='shrink-0 text-13 font-semibold tabular-nums max-lg:text-14'>
                    {words.money(task.amount)}
                  </span>
                ) : null}
              </Link>
            </div>
          );
        })}
      </div>
      {approvals.count > shown.length ? (
        <Foot to='/inbox?tab=todo&kind=approval'>
          {t('homeFactory.seeAll', { count: approvals.count })}
        </Foot>
      ) : null}
    </>
  );
}

function OpenTab({
  open,
}: {
  readonly open: { count: number; rows: readonly OpenKind[] } | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (!open) return <Placeholder rows={2} />;
  if (open.rows.length === 0)
    return <Empty>{t('homeFactory.empty.open')}</Empty>;
  return (
    <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
      {open.rows.map((row) => {
        const Icon = row.icon;
        const body = (
          <>
            <span
              aria-hidden
              className='grid size-[32px] shrink-0 place-items-center rounded-[9px] bg-muted text-muted-foreground max-lg:size-[38px]'
            >
              <Icon className='size-4 max-lg:size-5' />
            </span>
            <span className='flex min-w-0 flex-1 flex-col'>
              <span
                title={row.label}
                className='truncate text-13 font-semibold max-lg:text-15'
              >
                {row.label}
              </span>
              {row.sub ? (
                <span
                  title={row.sub}
                  className='truncate text-12 leading-4 text-muted-foreground max-lg:text-14 max-lg:leading-5'
                >
                  {row.sub}
                </span>
              ) : null}
            </span>
            <b className='shrink-0 text-13 tabular-nums max-lg:text-15'>
              {row.count}
            </b>
          </>
        );
        return row.to ? (
          <Link key={row.key} to={row.to} className={cn(ROW, SEPARATE)}>
            {body}
          </Link>
        ) : (
          <div key={row.key} className={cn(ROW, SEPARATE)}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
