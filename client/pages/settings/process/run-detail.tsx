import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { AlertTriangle, ListChecks, RotateCcw } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useParams } from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import { ApprovalProgress } from '#components/approval/approval-progress';
import { refusalOf } from '#components/approval/model';
import { IconTile } from '#components/icon-tile';
import { LifecycleDiagram } from '#components/lifecycle-diagram';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { WorkflowExecutionDetail } from '#extensions/nocobase-workflow-management/execution-detail';
import { useListData } from '#hooks/use-list-data';

import { SettingsError } from '../shared.js';
import {
  isDocumentStatus,
  STATE_KIND,
  typePath,
  useProcessCan,
  useProcessType,
} from './data.js';

interface RunView {
  readonly lifecycle: string;
  readonly processVersion: number;
  readonly status: string;
  readonly history: readonly {
    readonly id: string;
    readonly transition: string;
    readonly from: string | null;
    readonly to: string;
    readonly actorId: string;
    readonly at: string;
    readonly version: number;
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
  readonly parameters: {
    readonly version: number;
    readonly values: Readonly<Record<string, number | boolean>>;
  };
  readonly actors?: Readonly<Record<string, string>>;
}

const STUCK = new Set(['failed', 'dead']);

/**
 * One document's run, in a drawer over the run history: the standard execution detail (the diagram tinted with the
 * steps it took, every step with who and when; picking a step shows the diagram at that point), the follow-up actions
 * that failed with "Chạy lại" for who may change parameters, the parts' progress and the approval progress.
 */
export default function ProcessRunDrawer(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { type = '', recordId = '' } = useParams();
  const canRetry = useProcessCan('parameters');
  const typeDetail = useProcessType(type);
  const run = useListData<{ data: RunView }>(
    `${typePath(type)}/runs/${encodeURIComponent(recordId)}`,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const view = run.data?.data;
  const description = typeDetail.data?.data.diagram.description;
  const typeTitle = typeDetail.data?.data.title;
  const stateTitle = (name: string) =>
    t(`docs.statuses.${name}`, { defaultValue: name });
  const transitionTitle = (name: string) =>
    t(
      description?.transitions.find((item) => item.name === name)?.title ??
        // `$create` is the lifecycle's own first entry, not a declared step.
        `process.transitions.${name === '$create' ? 'create' : name}`,
      {
        defaultValue: name,
      },
    );
  const stuck = view?.followUps.filter((item) => STUCK.has(item.status)) ?? [];

  return (
    <RouteDrawer
      title={
        typeTitle
          ? t('process.admin.run.titleOf', {
              type: t(typeTitle, { defaultValue: type }),
            })
          : t('process.admin.run.title')
      }
      description={
        view ? (
          <span className='flex flex-wrap items-center gap-2'>
            {isDocumentStatus(view.status) ? (
              <StatusBadge status={view.status} size='sm'>
                {stateTitle(view.status)}
              </StatusBadge>
            ) : null}
            <span>
              {t('process.admin.definitions.version', {
                version: view.processVersion,
              })}
            </span>
          </span>
        ) : undefined
      }
      className={DRAWER_WIDTH.processRun}
    >
      {run.error && !view ? (
        <SettingsError error={run.error} retry={run.reload} />
      ) : !view ? (
        <div className='grid gap-3' aria-busy='true'>
          <Skeleton className='h-64 w-full' />
          <Skeleton className='h-32 w-full' />
        </div>
      ) : (
        <div className='grid gap-4'>
          {stuck.length ? (
            <section
              className='grid gap-2 rounded-lg border border-destructive/40 p-3'
              aria-labelledby='run-stuck'
            >
              <h3
                id='run-stuck'
                className='flex items-center gap-2 text-sm font-semibold'
              >
                <IconTile icon={AlertTriangle} tone='rose' size={24} />
                {t('process.admin.run.stuck')}
              </h3>
              <ul className='grid gap-2'>
                {stuck.map((item) => (
                  <li
                    key={item.id}
                    className='flex min-w-0 flex-wrap items-center gap-2 text-sm'
                  >
                    <span className='min-w-0 flex-1 break-words'>
                      <span className='font-medium'>
                        {item.effect.split('.').at(-1)}
                      </span>{' '}
                      <span className='text-muted-foreground'>
                        {t('process.admin.run.attempts', {
                          attempts: item.attempts,
                          max: item.maxAttempts,
                        })}
                      </span>
                      {item.error ? (
                        <span className='block text-destructive'>
                          {item.error}
                        </span>
                      ) : null}
                    </span>
                    {canRetry ? (
                      <Button
                        variant='outline'
                        size='sm'
                        className='pointer-coarse:min-h-11'
                        disabled={busy !== null}
                        onClick={() =>
                          void (async () => {
                            setBusy(item.id);
                            try {
                              await api.request({
                                path: `process/effectRuns/${encodeURIComponent(item.id)}/retry`,
                                method: 'POST',
                              });
                              toaster.show({
                                type: 'success',
                                title: t('process.admin.run.retried'),
                              });
                              run.reload();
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
                      >
                        <RotateCcw aria-hidden />
                        {t('process.admin.run.retry')}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <WorkflowExecutionDetail
            transitions={view.history.map((entry) => ({
              ...entry,
              actorId: view.actors?.[entry.actorId] ?? entry.actorId,
            }))}
            state={view.status}
            effects={view.followUps}
            labels={{
              processDiagram: t('process.admin.definition.diagram'),
              history: t('process.admin.run.history'),
              historyHint: t('process.admin.run.historyHint'),
              step: t('process.admin.run.step'),
              transition: t('process.admin.run.transition'),
              from: t('process.admin.run.from'),
              to: t('process.admin.run.to'),
              actor: t('process.admin.run.actor'),
              time: t('process.admin.run.time'),
              noHistory: t('process.admin.run.noHistory'),
              effects: t('process.admin.definition.followUps'),
              effect: t('process.admin.run.effect'),
              state: t('process.admin.run.state'),
              attempts: t('process.admin.run.attemptsTitle'),
              error: t('process.admin.run.error'),
              noEffects: t('process.admin.run.noEffects'),
              executionParameters: t('process.admin.parameters.title'),
              snapshotHint: t('process.admin.run.snapshotHint', {
                version: view.parameters.version,
              }),
              showStep: (step) => t('process.admin.run.showStep', { step }),
            }}
            stateLabel={stateTitle}
            transitionLabel={transitionTitle}
            dateLabel={(at) =>
              new Date(at).toLocaleString(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })
            }
            effectStatusLabel={(status) =>
              t(`process.admin.run.effectStatus.${status}`, {
                defaultValue: status,
              })
            }
            parameters={
              Object.keys(view.parameters.values).length ? (
                <dl className='grid gap-x-4 gap-y-1 text-sm @md/drawer:grid-cols-[auto_1fr]'>
                  {(typeDetail.data?.data.parameters ?? []).map((parameter) => (
                    <div key={parameter.name} className='contents'>
                      <dt className='text-muted-foreground'>
                        {t(parameter.title, { defaultValue: parameter.name })}
                      </dt>
                      <dd>
                        {String(view.parameters.values[parameter.name] ?? '')}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : undefined
            }
            renderDiagram={({ current, history }) =>
              description ? (
                // Sized by the diagram itself (autoHeight), so every step shows.
                <div className='min-w-0'>
                  <LifecycleDiagram
                    description={description}
                    presentation='process'
                    ariaLabel={t('process.admin.definition.diagram')}
                    stateKind={(state) => STATE_KIND[state.name] ?? 'work'}
                    stateLabel={(state) =>
                      t(state.title, { defaultValue: state.name })
                    }
                    transitionLabel={(transition) =>
                      t(transition.title, { defaultValue: transition.name })
                    }
                    currentState={current}
                    history={history.map((entry) => ({
                      transition: entry.transition,
                      from: entry.from,
                      to: entry.to,
                    }))}
                  />
                </div>
              ) : (
                <Skeleton className='h-[22rem] w-full' />
              )
            }
          />
          {view.progress.length ? (
            <section
              className='grid gap-2 rounded-lg border p-3'
              aria-labelledby='run-parts'
            >
              <h3 id='run-parts' className='text-sm font-semibold'>
                {t('process.admin.run.parts')}
              </h3>
              <ul className='grid gap-2'>
                {view.progress.map((part) => (
                  <li key={part.key} className='grid gap-1 text-sm'>
                    <span className='flex justify-between gap-2'>
                      <span className='min-w-0 break-words'>
                        {t(part.title, { defaultValue: part.key })}
                      </span>
                      <span className='tabular-nums'>
                        {Math.round(part.percent)}%
                      </span>
                    </span>
                    <span
                      className='h-2 overflow-hidden rounded-full bg-muted'
                      aria-hidden
                    >
                      <span
                        className='block h-full bg-primary'
                        style={{ width: `${Math.min(100, part.percent)}%` }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section
            className='grid gap-3 rounded-lg border p-3'
            aria-labelledby='run-approval'
          >
            <h3
              id='run-approval'
              className='flex items-center gap-2 text-sm font-semibold'
            >
              <IconTile icon={ListChecks} tone='lime' size={24} />
              {t('approval.progress.title')}
            </h3>
            <ApprovalProgress type={type} recordId={recordId} />
          </section>
        </div>
      )}
    </RouteDrawer>
  );
}
