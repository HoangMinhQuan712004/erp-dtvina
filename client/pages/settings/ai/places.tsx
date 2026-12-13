import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import type { AgentView } from '@nocobase/app-plugin-agents/shared/agents';
import type { RunnerListItem } from '@nocobase/app-plugin-agents/shared/runners';
import type { ModelServiceView } from '@nocobase/app-plugin-agents/shared/models';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { CloudIcon, PlusIcon, ServerIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Outlet, useNavigate } from 'react-router';

import { CellStack, DataTable } from '#components/data-table';
import { Button } from '#components/ui/button';
import { Switch } from '#components/ui/switch';
import { usePageSearchParams } from '#hooks/use-page-search';

import { clockText } from '../technical/format.js';
import { StatusLine } from '../technical/status-line.js';
import {
  LoadError,
  LookCell,
  OnOffState,
  PlainEmpty,
  RunnerState,
  Section,
  TableSkeleton,
} from './bits.js';
import { AiDeskFrame } from './frame.js';
import { machineLook, serviceLook } from './looks.js';
import {
  agentsOfService,
  FIGURES_PATH,
  machineText,
  placesOf,
  planUsage,
  plainAgentName,
  runnerOrder,
  runnerProblem,
  toolChips,
  toolTitle,
  windowOf,
  type AiFigures,
  type RunnerProblem,
} from './model.js';
import { RunnerSheet } from './runner-sheet.js';
import { ServiceSheet, type ServiceTarget } from './service-sheet.js';
import { forgetAi, isDenied, useLoad } from './use-load.js';
import { cn } from 'cn';

/** The fewest agent names a sentence lists before it says "and n more". */
const NAMES_SHOWN = 2;

/** A small bar of how much of a plan's limit is used: green, then amber from 80, red when it is gone. */
function UsedBar({ percent }: { readonly percent: number }): ReactElement {
  return (
    <span className='block h-1.5 w-full overflow-hidden rounded-full bg-muted'>
      <span
        className={cn(
          'block h-full rounded-full',
          percent >= 100
            ? 'bg-destructive'
            : percent >= 80
              ? 'bg-(--status-warning)'
              : 'bg-(--status-success)',
        )}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

/**
 * System settings → AI → Nơi chạy, drawn as the v3 sketch (docs/design/vong-3-day-dan.md; vong-3/tinh-trang-ai/v3/ai-noi-chay):
 * one sentence with the two "add" buttons, one line saying what a runner and a model service are, then the runner table
 * (the runner that needs a person leads and says what it costs, in its name cell) and the model service table. It
 * replaces the plugin's Runtimes page; `<Outlet />` keeps the plugin's own child routes (the "Thêm runner" dialog at
 * `runtimes/connect`) opening on top of it.
 */
export default function PlacesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const http = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const manageRunners = useSetting('agents.runners', 'manage');
  const manageServices = useSetting('agents.services', 'manage');
  const readsServices = useSetting('agents.services', 'read');
  const [params, setParams] = usePageSearchParams();
  const [service, setService] = useState<ServiceTarget>(undefined);
  // The plans are judged as of the moment the page opened (a reset that passes later shows on the next visit).
  const [now] = useState(() => Date.now());

  const runners = useLoad('ai:runners', () => api.runners());
  const services = useLoad<ModelServiceView[]>(
    'ai:services',
    () => api.services(),
    readsServices,
  );
  const providers = useLoad(
    'ai:providers',
    () => api.modelProviders(),
    readsServices,
  );
  // Same keys and shape as the Tổng quan tab, so going between the two tabs asks nothing twice.
  const agents = useLoad<AgentView[]>('ai:agents', async () =>
    (await api.agents()).map((agent) => ({
      ...agent,
      name: plainAgentName(agent.name),
    })),
  );
  const figures = useLoad<AiFigures>('ai:figures', async () => {
    const answer = await http.request<{ data: AiFigures }>({
      path: FIGURES_PATH,
    });
    return answer.data;
  });

  const runnerList = useMemo(() => runners.data ?? [], [runners.data]);
  const serviceList = services.data ?? [];
  const agentList = useMemo(() => agents.data ?? [], [agents.data]);
  const queued = useMemo(
    () => figures.data?.queuedByAgent ?? {},
    [figures.data],
  );
  const verdict = placesOf(runnerList, serviceList);
  const problems = useMemo(
    () =>
      new Map(
        runnerList.map(
          (runner) =>
            [runner.id, runnerProblem(runner, agentList, queued, now)] as const,
        ),
      ),
    [runnerList, agentList, queued, now],
  );
  const sorted = useMemo(
    () => [...runnerList].sort((a, b) => runnerOrder(problems, a, b)),
    [runnerList, problems],
  );
  const offline = runnerList.filter(
    (runner) => runner.status === 'offline',
  ).length;
  const needing = [...problems.values()].filter(Boolean).length;
  const selected = runnerList.find(
    (runner) => runner.id === params.get('runner'),
  );
  const setRunnerParam = (id: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set('runner', id);
      else next.delete('runner');
      return next;
    });
  const refresh = () => {
    forgetAi('ai:');
    runners.reload();
    services.reload();
    agents.reload();
    figures.reload();
  };
  const add = () => void navigate('/settings/runtimes/connect');

  const problemText = (problem: RunnerProblem): string => {
    switch (problem.kind) {
      case 'offline': {
        if (problem.agents.length === 0) return t('aiDesk.v3.places.offline');
        const names =
          problem.agents.length > NAMES_SHOWN
            ? t('aiDesk.v3.places.moreAgents', {
                names: problem.agents.slice(0, NAMES_SHOWN).join(', '),
                count: problem.agents.length - NAMES_SHOWN,
              })
            : problem.agents.join(', ');
        const text = t('aiDesk.v3.places.offlineAgents', { agents: names });
        return problem.waiting > 0
          ? `${text} ${t('aiDesk.v3.places.offlineWaiting', { count: problem.waiting })}`
          : text;
      }
      case 'upgrade':
        return t('aiDesk.v3.places.upgrade');
      case 'quota':
        return problem.resetsAt
          ? t('aiDesk.v3.places.quota', {
              tool: toolTitle(problem.tool),
              time: clockText(problem.resetsAt, i18n.language),
            })
          : t('aiDesk.v3.places.quotaNoTime', {
              tool: toolTitle(problem.tool),
            });
      case 'signin':
        return t('aiDesk.v3.places.signin', { tool: toolTitle(problem.tool) });
    }
  };

  const runnerColumns: ColumnDef<RunnerListItem>[] = [
    {
      id: 'name',
      header: t('aiDesk.runners.columns.runner'),
      accessorFn: (runner) => runner.name,
      meta: { wrap: true, minWidth: 240 },
      cell: ({ row }) => {
        const runner = row.original;
        const problem = problems.get(runner.id) ?? null;
        const who =
          runner.trust === 'team'
            ? t('aiDesk.v3.teamMachine', { name: runner.name })
            : runner.ownerName
              ? t('aiDesk.v3.personalMachine', { owner: runner.ownerName })
              : t('aiDesk.runners.personal');
        return (
          // With a button at the foot the cell's text stops 6px above its box (the button's own padding), which the row
          // check reads as text off the middle (rule 30, 5px at 768): the same 6px above the first line balances it.
          <span className={cn('flex flex-col gap-1.5', problem && 'pt-1.5')}>
            <LookCell
              look={machineLook(runner.os)}
              primary={runner.name}
              secondary={`${who}, ${t('aiDesk.v3.places.slots', { count: runner.slots })}`}
            />
            {problem ? (
              <span
                className={cn(
                  'flex flex-col items-start gap-1.5 text-xs break-words whitespace-normal',
                  problem.kind === 'offline'
                    ? 'text-destructive'
                    : 'text-(--status-warning)',
                )}
              >
                {problemText(problem)}
                <Button
                  variant='outline'
                  size='sm'
                  onClick={(event) => {
                    event.stopPropagation();
                    setRunnerParam(runner.id);
                  }}
                >
                  {t('aiDesk.v3.places.openRunner')}
                </Button>
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'state',
      header: t('aiDesk.runners.columns.state'),
      accessorFn: (runner) => runner.status,
      meta: { fitWidth: 140 },
      cell: ({ row }) => <RunnerState status={row.original.status} />,
    },
    {
      id: 'tools',
      header: t('aiDesk.v3.places.colTools'),
      enableSorting: false,
      meta: { wrap: true, autoHide: 2, fitWidth: 260, minWidth: 180 },
      cell: ({ row }) => {
        const chips = toolChips(row.original, now);
        if (chips.length === 0) return t('aiDesk.runners.noTools');
        return (
          <span className='flex flex-wrap gap-1.5'>
            {chips.map((chip) => (
              <span
                key={chip.tool}
                className={cn(
                  'inline-flex items-center rounded-md px-1.5 py-0.5 text-xs whitespace-normal',
                  chip.state === 'ok'
                    ? 'bg-muted text-muted-foreground'
                    : chip.state === 'quota'
                      ? 'bg-destructive/10 text-destructive'
                      : 'bg-(--status-warning-background) text-(--status-warning)',
                )}
              >
                {chip.state === 'ok'
                  ? toolTitle(chip.tool)
                  : t(
                      chip.state === 'quota'
                        ? 'aiDesk.v3.places.toolQuota'
                        : 'aiDesk.v3.places.toolSignin',
                      { tool: toolTitle(chip.tool) },
                    )}
              </span>
            ))}
          </span>
        );
      },
    },
    {
      id: 'plan',
      header: t('aiDesk.v3.places.colPlan'),
      enableSorting: false,
      meta: { autoHide: 3, fitWidth: 200 },
      cell: ({ row }) => {
        const runner = row.original;
        const plan = planUsage(runner, now);
        if (runner.status === 'offline')
          return (
            <span className='text-muted-foreground'>
              {t('aiDesk.v3.places.planOffline')}
            </span>
          );
        if (!plan)
          return (
            <span className='text-muted-foreground'>
              {t('aiDesk.v3.places.planNone')}
            </span>
          );
        const unit = windowOf(plan.window);
        const window =
          unit.unit === 'hour'
            ? t('aiDesk.v3.places.windowHour', { count: unit.count })
            : unit.unit === 'day'
              ? t('aiDesk.v3.places.windowDay')
              : unit.unit === 'week'
                ? t('aiDesk.v3.places.windowWeek')
                : plan.window;
        return (
          <span className='flex w-full min-w-28 flex-col gap-1'>
            <span className='flex items-baseline justify-between gap-2'>
              <span>
                {t('aiDesk.v3.places.planOf', {
                  tool: toolTitle(plan.tool),
                  window,
                })}
              </span>
              <span className='tabular-nums'>{plan.percent}%</span>
            </span>
            <UsedBar percent={plan.percent} />
          </span>
        );
      },
    },
    {
      id: 'seen',
      header: t('aiDesk.v3.places.colSeen'),
      accessorFn: (runner) => runner.lastSeenAt ?? '',
      meta: { autoHide: 4, fitWidth: 140 },
      cell: ({ row }) => clockText(row.original.lastSeenAt, i18n.language),
    },
  ];

  const toggleService = async (item: ModelServiceView, on: boolean) => {
    try {
      await api.updateService(item.name, { enabled: on });
      toaster.show({
        type: 'success',
        title: t(
          on
            ? 'aiDesk.v3.places.serviceTurnedOn'
            : 'aiDesk.v3.places.serviceTurnedOff',
        ),
      });
    } catch {
      toaster.show({ type: 'error', title: t('aiDesk.services.saveFailed') });
    }
    forgetAi('ai:');
    services.reload();
  };

  const serviceColumns: ColumnDef<ModelServiceView>[] = [
    {
      id: 'name',
      header: t('aiDesk.services.columns.service'),
      accessorFn: (item) => item.title,
      meta: { wrap: true, minWidth: 200 },
      cell: ({ row }) => (
        <LookCell
          look={serviceLook(row.original.provider)}
          primary={row.original.title}
          secondary={
            row.original.apiKeySet || row.original.provider === 'ollama'
              ? row.original.provider
              : `${row.original.provider}, ${t('aiDesk.v3.places.noKey')}`
          }
        />
      ),
    },
    {
      id: 'enabled',
      header: t('aiDesk.services.columns.state'),
      accessorFn: (item) => String(item.enabled),
      meta: { fitWidth: 130 },
      cell: ({ row }) => (
        <OnOffState
          on={row.original.enabled}
          labels={[t('aiDesk.on'), t('aiDesk.off')]}
        />
      ),
    },
    {
      id: 'models',
      header: t('aiDesk.services.columns.models'),
      accessorFn: (item) => item.models.length,
      meta: { autoHide: 2, fitWidth: 260, wrap: true, minWidth: 160 },
      cell: ({ row }) =>
        row.original.models.length
          ? row.original.models.map((model) => model.label).join(', ')
          : '-',
    },
    {
      id: 'agents',
      header: t('aiDesk.v3.places.colAgents'),
      enableSorting: false,
      meta: { autoHide: 3, fitWidth: 200, wrap: true, minWidth: 140 },
      cell: ({ row }) => {
        const names = agentsOfService(agentList, row.original);
        return names.length ? (
          names.join(', ')
        ) : (
          <span className='text-muted-foreground'>
            {t('aiDesk.v3.places.noAgent')}
          </span>
        );
      },
    },
    ...(manageServices
      ? [
          {
            id: 'on',
            header: t('aiDesk.v3.places.colOn'),
            enableSorting: false,
            meta: { fitWidth: 80 },
            cell: ({ row }) => (
              // A click on the switch must not also open the service's drawer.
              <span
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <Switch
                  checked={row.original.enabled}
                  aria-label={t('aiDesk.v3.places.serviceOn', {
                    name: row.original.title,
                  })}
                  onCheckedChange={(next) =>
                    void toggleService(row.original, next)
                  }
                />
              </span>
            ),
          } satisfies ColumnDef<ModelServiceView>,
        ]
      : []),
  ];

  const ready = runners.data !== undefined;
  const level = offline > 0 ? 'down' : needing > 0 ? 'warn' : 'ok';
  const buttons = (
    <>
      {readsServices && manageServices ? (
        <Button variant='outline' onClick={() => setService('new')}>
          <PlusIcon aria-hidden />
          {t('aiDesk.services.add')}
        </Button>
      ) : null}
      {manageRunners ? (
        <Button onClick={add}>
          <PlusIcon aria-hidden />
          {t('aiDesk.runners.add')}
        </Button>
      ) : null}
    </>
  );

  return (
    <AiDeskFrame>
      <>
        <LoadError
          error={!isDenied(runners.error) ? runners.error : undefined}
          retry={refresh}
        />
        {ready ? (
          verdict.kind === 'none' ? (
            // Nothing set up: the empty sections say so; only the buttons are left to show.
            <div className='flex flex-wrap justify-end gap-2'>{buttons}</div>
          ) : (
            <StatusLine level={level} actions={buttons}>
              {offline > 0
                ? t('aiDesk.v3.places.summaryOffline', {
                    offline,
                    online: verdict.online,
                  })
                : needing > 0
                  ? t('aiDesk.v3.places.summaryNeeds', {
                      count: needing,
                      online: verdict.online,
                    })
                  : t('aiDesk.places.ready', {
                      runners: verdict.online,
                      services: verdict.services,
                    })}
            </StatusLine>
          )
        ) : runners.error ? null : (
          <TableSkeleton rows={1} />
        )}
        <p className='-mt-3 text-sm text-muted-foreground'>
          {t('aiDesk.v3.places.intro')}
        </p>

        <Section testId='ai-runners'>
          {!runners.data && !runners.error ? <TableSkeleton /> : null}
          {runners.data ? (
            runnerList.length === 0 ? (
              <PlainEmpty
                title={t('aiDesk.runners.emptyTitle')}
                icon={ServerIcon}
                tone='teal'
              />
            ) : (
              <DataTable<RunnerListItem>
                tableId={null}
                columns={runnerColumns}
                data={sorted}
                getRowId={(runner) => runner.id}
                pagination={false}
                onRowClick={(row) => setRunnerParam(row.original.id)}
                renderCard={(row) => {
                  const problem = problems.get(row.original.id) ?? null;
                  return (
                    <div
                      role='button'
                      tabIndex={0}
                      onClick={() => setRunnerParam(row.original.id)}
                      onKeyDown={(event) =>
                        event.key === 'Enter' && setRunnerParam(row.original.id)
                      }
                      className='flex min-h-8 pointer-coarse:min-h-11 flex-col gap-2 rounded-lg border p-3 text-sm'
                    >
                      <div className='flex items-start justify-between gap-3'>
                        <CellStack
                          wrap
                          primary={
                            <span className='font-medium'>
                              {row.original.name}
                            </span>
                          }
                          secondary={machineText(
                            row.original.os,
                            row.original.arch,
                          )}
                        />
                        <RunnerState status={row.original.status} />
                      </div>
                      {problem ? (
                        <p className='text-xs break-words'>
                          {problemText(problem)}
                        </p>
                      ) : null}
                      {row.original.tools.length ? (
                        <p>
                          {row.original.tools
                            .map((tool) => toolTitle(tool.kind))
                            .join(', ')}
                        </p>
                      ) : null}
                    </div>
                  );
                }}
              />
            )
          ) : null}
        </Section>

        {readsServices ? (
          <Section
            title={t('aiDesk.services.title')}
            icon={CloudIcon}
            tone='violet'
            testId='ai-services'
          >
            <LoadError
              error={!isDenied(services.error) ? services.error : undefined}
              retry={services.reload}
            />
            {!services.data && !services.error ? (
              <TableSkeleton rows={2} />
            ) : null}
            {services.data ? (
              serviceList.length === 0 ? (
                <PlainEmpty
                  title={t('aiDesk.services.emptyTitle')}
                  icon={CloudIcon}
                  tone='violet'
                />
              ) : (
                <DataTable<ModelServiceView>
                  tableId={null}
                  columns={serviceColumns}
                  data={serviceList}
                  getRowId={(item) => item.name}
                  pagination={false}
                  onRowClick={(row) => setService(row.original)}
                  renderCard={(row) => (
                    <div
                      role='button'
                      tabIndex={0}
                      onClick={() => setService(row.original)}
                      onKeyDown={(event) =>
                        event.key === 'Enter' && setService(row.original)
                      }
                      className='flex min-h-8 pointer-coarse:min-h-11 items-start justify-between gap-3 rounded-lg border p-3 text-sm'
                    >
                      <CellStack
                        wrap
                        primary={
                          <span className='font-medium'>
                            {row.original.title}
                          </span>
                        }
                        secondary={row.original.provider}
                      />
                      <OnOffState
                        on={row.original.enabled}
                        labels={[t('aiDesk.on'), t('aiDesk.off')]}
                      />
                    </div>
                  )}
                />
              )
            ) : null}
          </Section>
        ) : null}
      </>
      <RunnerSheet
        runner={selected}
        onClose={() => setRunnerParam(null)}
        onChanged={refresh}
      />
      <ServiceSheet
        target={service}
        providers={providers.data ?? []}
        onClose={() => setService(undefined)}
        onChanged={refresh}
      />
      <Outlet />
    </AiDeskFrame>
  );
}
