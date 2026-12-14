import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileText, RotateCcw } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { ApprovalProgress } from '#components/approval/approval-progress';
import { fieldLabel } from '#components/approval/field-label';
import { refusalOf } from '#components/approval/model';
import { runStatusKey } from '#components/approval/model';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { PersonAvatar } from '#components/person-avatar';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';
import { useDocumentHref } from '#extensions/nocobase-inbox/use-document-href';
import { useListData } from '#hooks/use-list-data';

import { SettingsError } from '../shared.js';
import { useProcessCan, useProcessType, typePath } from './data.js';
import { RunAskAi } from './run-ask-ai.js';
import { RunDiagram } from './run-diagram.js';
import { spanWords, stuckReason, type RunDetailView } from './runs-model.js';
import { useNow } from './use-now.js';

interface ProcessView {
  readonly status: string;
  readonly history: readonly {
    readonly id: string;
    readonly transition: string;
    readonly from: string | null;
    readonly to: string;
    readonly actorId: string;
    readonly at: string;
  }[];
  readonly followUps: readonly {
    readonly id: string;
    readonly effect: string;
    readonly status: string;
    readonly attempts: number;
    readonly maxAttempts: number;
    readonly error: string | null;
  }[];
  readonly progress: readonly {
    readonly key: string;
    readonly title: string;
    readonly percent: number;
  }[];
  readonly actors?: Readonly<Record<string, string>>;
}

const FAILED = new Set(['failed', 'dead']);

/** "Tổng thanh toán 35.200.000": the amount of the document with its own title. */
function amountOf(
  detail: RunDetailView,
  t: (key: string, options?: Record<string, unknown>) => string,
  language: string,
): { label: string; value: string } | null {
  if (!detail.amount) return null;
  const value =
    typeof detail.amount.value === 'number'
      ? detail.amount.value
      : Number(detail.amount.value);
  return {
    label: fieldLabel(
      {
        name: detail.amount.field,
        type: 'decimal',
        title: detail.amount.title,
      },
      t,
    ),
    value: Number.isFinite(value)
      ? value.toLocaleString(language)
      : String(detail.amount.value),
  };
}

/**
 * One run in a drawer over Lượt chạy (docs/design/luong-duyet-dag.md, 5.8; mock-v2 22, 23): who sent what and when, one
 * sentence on where it stands (a red strip with the way out when it is stuck), then three tabs: the diagram the run
 * took with its steps told one by one (Đường đi), the follow-up actions with "Chạy lại" (Việc làm tiếp), and the
 * history with the approval rounds (Nhật ký). The place for "Hỏi AI" on a stuck run is the strip (`data-ask-ai-slot`),
 * filled by `RunAskAi` (design 5b.2).
 */
export default function ProcessRunDrawer(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const { id = '' } = useParams();
  const docHref = useDocumentHref();
  const canRetry = useProcessCan('parameters');
  const detail = useListData<{ data: RunDetailView }>(
    `process/runs/${encodeURIComponent(id)}`,
    { keepPreviousData: true },
  );
  const view = detail.data?.data;
  const type = view?.run.type ?? '';
  const process = useListData<{ data: ProcessView }>(
    `${typePath(type || '-')}/runs/${encodeURIComponent(view?.run.recordId ?? '-')}`,
    { active: Boolean(view) },
  );
  const typeDetail = useProcessType(type || null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState('path');
  const now = useNow();
  const transitions = typeDetail.data?.data.diagram.description.transitions;
  const transitionTitle = (name: string) =>
    t(
      transitions?.find((item) => item.name === name)?.title ??
        `process.transitions.${name === '$create' ? 'create' : name}`,
      { defaultValue: name },
    );
  const stateTitle = (name: string) =>
    t(`docs.statuses.${name}`, { defaultValue: name });
  const run = view?.run;
  const amount = view ? amountOf(view, t, i18n.language) : null;
  const failed =
    process.data?.data.followUps.filter((item) => FAILED.has(item.status)) ??
    [];
  const href = run ? docHref(run.type, run.recordId) : undefined;
  const typeTitle = typeDetail.data?.data.title;

  /** The sentence under the head: where the run stands, in the words of a person who read the diagram. */
  const standing = (() => {
    if (!run) return '';
    if (run.status !== 'running')
      return t('luotChay.detail.ended', {
        status: t(runStatusKey(run.status)),
        when: run.endedAt
          ? new Date(run.endedAt).toLocaleString(i18n.language, {
              dateStyle: 'short',
              timeStyle: 'short',
            })
          : '',
      });
    const parts = run.active.map((step) => {
      const names = step.people
        .map((person) => person.name ?? t('approval.progress.someone'))
        .join(', ');
      return t('luotChay.detail.waitingOne', {
        name: names || t('luotChay.nobody'),
        step: step.title,
      });
    });
    return [
      t('luotChay.detail.waiting', {
        who: parts.join(t('luotChay.and')),
        span: spanWords(run.waitingSince ?? run.submittedAt, now, t),
      }),
      run.active.length > 1 ? t('luotChay.detail.parallel') : '',
    ]
      .filter(Boolean)
      .join(' ');
  })();

  return (
    <RouteDrawer
      title={run?.number ?? t('process.admin.run.title')}
      bare
      className={DRAWER_WIDTH.processRun}
    >
      {detail.error && !view ? (
        <SettingsError error={detail.error} retry={detail.reload} />
      ) : !view || !run ? (
        <div className='grid gap-3' aria-busy='true'>
          <Skeleton className='h-10 w-full' />
          <Skeleton className='h-64 w-full' />
        </div>
      ) : (
        <div className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 px-4 pb-4'>
          <RunHead
            number={run.number ?? t('process.admin.run.title')}
            href={href}
            badge={
              run.stuck ? (
                <StatusBadge tone='danger' size='sm'>
                  {t('luotChay.stuck.badge')}
                </StatusBadge>
              ) : (
                <StatusBadge
                  tone={run.status === 'running' ? 'warning' : 'neutral'}
                  size='sm'
                >
                  {t(runStatusKey(run.status))}
                </StatusBadge>
              )
            }
            facts={[
              {
                label: t('luotChay.detail.type'),
                value: typeTitle
                  ? t(typeTitle, { defaultValue: run.type })
                  : run.type,
              },
              {
                label: t('luotChay.detail.submitter'),
                value: (
                  <span className='inline-flex items-center gap-1.5'>
                    <PersonAvatar
                      id={run.submitter.id}
                      name={run.submitter.name}
                      size={24}
                      decorative
                    />
                    {run.submitter.name ?? t('approval.progress.someone')}
                  </span>
                ),
              },
              ...(amount ? [{ label: amount.label, value: amount.value }] : []),
              {
                label: t('luotChay.detail.sent'),
                value: new Date(run.submittedAt).toLocaleString(i18n.language, {
                  dateStyle: 'short',
                  timeStyle: 'short',
                }),
              },
            ]}
          />
          <div
            data-run-standing=''
            className={
              run.stuck
                ? 'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-14'
                : 'flex flex-wrap items-center gap-x-3 gap-y-2 text-14'
            }
          >
            <p className='min-w-0 flex-1 basis-60'>
              {run.stuck ? (
                <>
                  <strong className='font-semibold'>
                    {t('luotChay.detail.stuckAt', {
                      span: spanWords(run.stuck.since, now, t),
                      step: run.stuck.title,
                    })}
                  </strong>{' '}
                  {stuckReason(run.stuck, t, now)}
                </>
              ) : (
                standing
              )}
            </p>
            <div className='flex shrink-0 flex-wrap items-center gap-2'>
              {run.stuck ? (
                <Button
                  onClick={() =>
                    void navigate(
                      run.stuck?.code === 'overdue' ||
                        run.stuck?.code === 'longWait'
                        ? `/settings/process/definitions/${encodeURIComponent(run.type)}`
                        : '/settings/roles',
                    )
                  }
                >
                  {t(
                    run.stuck.code === 'overdue' ||
                      run.stuck.code === 'longWait'
                      ? 'luotChay.detail.editStep'
                      : 'luotChay.detail.pickHolder',
                  )}
                </Button>
              ) : null}
              <RunAskAi
                type={run.type}
                number={run.number ?? run.recordId}
                stuck={Boolean(run.stuck)}
              />
              {href ? (
                <Button
                  variant='outline'
                  className='max-md:hidden'
                  nativeButton={false}
                  render={<Link to={href} />}
                >
                  <FileText aria-hidden />
                  {t('luotChay.detail.openDocument')}
                </Button>
              ) : null}
            </div>
          </div>
          <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
            <TabsList variant='line' className='w-full justify-start gap-4'>
              <TabsTrigger className='flex-none px-1' value='path'>
                {t('luotChay.detail.tab.path')}
              </TabsTrigger>
              <TabsTrigger className='flex-none px-1' value='followUps'>
                {t('luotChay.detail.tab.followUps')}
              </TabsTrigger>
              <TabsTrigger className='flex-none px-1' value='log'>
                {t('luotChay.detail.tab.log')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value='path' className='pt-3'>
              {view.graph ? (
                <RunDiagram detail={view} now={now} />
              ) : (
                <ApprovalProgress
                  type={run.type}
                  recordId={run.recordId}
                  runId={run.id}
                />
              )}
            </TabsContent>
            <TabsContent value='followUps' className='grid gap-3 pt-3'>
              {process.error && !process.data ? (
                <SettingsError error={process.error} retry={process.reload} />
              ) : !process.data ? (
                <Skeleton className='h-24 w-full' />
              ) : (
                <FollowUps
                  items={process.data.data.followUps}
                  failed={failed.map((item) => item.id)}
                  canRetry={canRetry}
                  busy={busy}
                  onRetry={(followUp) =>
                    void (async () => {
                      setBusy(followUp);
                      try {
                        await api.request({
                          path: `process/effectRuns/${encodeURIComponent(followUp)}/retry`,
                          method: 'POST',
                        });
                        toaster.show({
                          type: 'success',
                          title: t('process.admin.run.retried'),
                        });
                        process.reload();
                      } catch (error) {
                        toaster.show({
                          type: 'error',
                          title: t(
                            refusalOf(error).key ??
                              'process.admin.run.retryFailed',
                          ),
                        });
                      } finally {
                        setBusy(null);
                      }
                    })()
                  }
                />
              )}
            </TabsContent>
            <TabsContent value='log' className='grid gap-4 pt-3'>
              {process.data ? (
                <ul className='grid gap-1 text-14' data-run-history=''>
                  {process.data.data.history.length === 0 ? (
                    <li className='text-muted-foreground'>
                      {t('process.admin.run.noHistory')}
                    </li>
                  ) : (
                    process.data.data.history.map((entry) => (
                      <li
                        key={entry.id}
                        className='flex flex-wrap items-baseline gap-x-2'
                      >
                        <span className='font-medium'>
                          {transitionTitle(entry.transition)}
                        </span>
                        <span className='text-muted-foreground'>
                          {entry.from ? `${stateTitle(entry.from)} → ` : ''}
                          {stateTitle(entry.to)}
                        </span>
                        <span className='text-muted-foreground'>
                          {process.data?.data.actors?.[entry.actorId] ??
                            entry.actorId}
                          , {new Date(entry.at).toLocaleString(i18n.language)}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              ) : (
                <Skeleton className='h-24 w-full' />
              )}
              <ApprovalProgress
                type={run.type}
                recordId={run.recordId}
                runId={run.id}
              />
            </TabsContent>
          </Tabs>
        </div>
      )}
    </RouteDrawer>
  );
}

/**
 * The head of the drawer (mock-v2 22, 23): the number, "Mở chứng từ" on a phone and the drawer's own buttons in one row,
 * then the status and the facts, each a dimmed label over its value on a phone and a wrapping line from 768 up.
 */
function RunHead({
  number,
  href,
  badge,
  facts,
}: {
  readonly number: string;
  readonly href: string | undefined;
  readonly badge: ReactNode;
  readonly facts: readonly { label: string; value: ReactNode }[];
}): ReactElement {
  const { t } = useTranslation();
  const controls = useDrawerHeadControls();
  return (
    <header className='grid gap-2 pt-3'>
      <div className='flex min-w-0 items-center gap-2'>
        {controls?.start}
        <h2 className='min-w-0 flex-1 text-18 font-semibold break-words'>
          {number}
        </h2>
        {href ? (
          <Button
            variant='outline'
            size='sm'
            className='shrink-0 md:hidden'
            nativeButton={false}
            render={<Link to={href} />}
          >
            <FileText aria-hidden />
            {t('luotChay.detail.openDocument')}
          </Button>
        ) : null}
        {controls?.end}
      </div>
      <div>{badge}</div>
      <dl className='flex flex-col gap-1 text-14 md:flex-row md:flex-wrap md:items-center md:gap-x-4'>
        {facts.map((fact) => (
          <div
            key={fact.label}
            className='flex flex-wrap items-center gap-x-1.5'
          >
            <dt className='text-muted-foreground'>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}

function FollowUps({
  items,
  failed,
  canRetry,
  busy,
  onRetry,
}: {
  readonly items: ProcessView['followUps'];
  readonly failed: readonly string[];
  readonly canRetry: boolean;
  readonly busy: string | null;
  readonly onRetry: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  if (!items.length)
    return (
      <p className='text-14 text-muted-foreground'>
        {t('process.admin.run.noEffects')}
      </p>
    );
  return (
    <ul className='grid gap-2' data-run-followups=''>
      {items.map((item) => (
        <li
          key={item.id}
          className='flex min-w-0 flex-wrap items-center gap-2 text-14'
        >
          <span className='min-w-0 flex-1 break-words'>
            <span className='font-medium'>{item.effect.split('.').at(-1)}</span>{' '}
            <span className='text-muted-foreground'>
              {t('process.admin.run.attempts', {
                attempts: item.attempts,
                max: item.maxAttempts,
              })}
            </span>
            {item.error ? (
              <span className='block text-destructive'>{item.error}</span>
            ) : null}
          </span>
          <StatusBadge
            tone={failed.includes(item.id) ? 'danger' : 'neutral'}
            size='sm'
          >
            {t(`process.admin.run.effectStatus.${item.status}`, {
              defaultValue: item.status,
            })}
          </StatusBadge>
          {canRetry && failed.includes(item.id) ? (
            <Button
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              disabled={busy !== null}
              onClick={() => onRetry(item.id)}
            >
              <RotateCcw aria-hidden />
              {t('process.admin.run.retry')}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
