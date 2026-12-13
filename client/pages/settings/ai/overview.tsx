import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import type { AgentView } from '@nocobase/app-plugin-agents/shared/agents';
import type { RunnerListItem } from '@nocobase/app-plugin-agents/shared/runners';
import type { UsageReport } from '@nocobase/app-plugin-agents/shared/reports';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Check,
  CircleX,
  MessageSquareText,
  Coins,
  PlusIcon,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { cn } from 'cn';

import type { ColumnDef } from '@tanstack/react-table';

import { DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { TONE_CLASSES, type Tone } from '#components/tone';
import { Button, buttonVariants } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Switch } from '#components/ui/switch';
import { usePageSearchParams } from '#hooks/use-page-search';

import { AddAgentSheet } from './add-agent-sheet.js';
import { AgentSheet } from './agent-sheet.js';
import { LoadError, TableSkeleton } from './bits.js';
import { AiDeskFrame } from './frame.js';
import { toolLook } from './looks.js';
import {
  CHAT_SETTINGS_PATH,
  FIGURES_PATH,
  SETUP_PATH,
  costText,
  exhaustedTools,
  overviewOf,
  plainAgentName,
  toolTitle,
  type AiFigures,
  type AiMonthFigures,
  type SetupAnswer,
} from './model.js';
import { forgetAi, isDenied, statusOf, useLoad } from './use-load.js';

/**
 * System settings → AI → Tổng quan, bản phác v3 (`storage/ui-workflow/vong-3/tinh-trang-ai/v3`). It replaces the plugin's Agent
 * page through `routeComponentOverrides` (`@nocobase/app-plugin-agents:agents`, client/route-overrides.ts): the verdict and
 * the default agent in one bar, four figures of the calendar month, then every agent as a row of one table (a row that cannot
 * answer has a second tier with what it costs and the button that fixes it) and, beside it, who asked the most. A new
 * installation shows the three steps first, each with a tick when done.
 */

type Chip = 'ok' | 'warn' | 'down' | 'quota' | 'off';

/** The bright colour of each chip; a tone each so the five are told apart at a glance. */
interface AgentRow {
  readonly agent: AgentView;
  readonly state: AgentState;
  readonly place: { title?: string; sub?: string };
  readonly runs: number;
  readonly cost: { text: string; muted: boolean };
}

const CHIP_TONE: Readonly<Record<Chip, Tone>> = {
  ok: 'green',
  warn: 'amber',
  down: 'rose',
  quota: 'orange',
  off: 'slate',
};

interface AgentState {
  readonly chip: Chip;
  /** The label of the chip, a key under `aiDesk.v3.state`. */
  readonly label: string;
  /** What it costs and the way to fix it, shown as a second tier. */
  readonly fx?: {
    readonly key: string;
    readonly params: Record<string, string | number>;
    readonly action?: 'runners' | 'attach';
  };
}

/** The runner that was heard from most recently and is not revoked: the machine an agent with no one online was attached to. */
function lastRunner(
  runners: readonly RunnerListItem[],
): RunnerListItem | undefined {
  return runners
    .filter((runner) => runner.status !== 'revoked')
    .sort(
      (a, b) =>
        Date.parse(b.lastSeenAt ?? '') - Date.parse(a.lastSeenAt ?? '') || 0,
    )[0];
}

/** One agent's state from what its runner and tool report. Pure given its inputs. */
function stateOf(
  agent: AgentView,
  runners: readonly RunnerListItem[],
  spent: readonly string[],
  queued: number,
  clock: (iso: string | null | undefined) => string,
): AgentState {
  if (agent.status !== 'enabled')
    return {
      chip: 'off',
      label: 'off',
      ...(agent.source !== 'system' &&
      (agent.unusable === 'notConfigured' || agent.unusable === 'unreported')
        ? {
            fx: {
              key: 'attach',
              params: { tool: agent.tool ? toolTitle(agent.tool) : agent.name },
              action: 'attach' as const,
            },
          }
        : {}),
    };
  if (agent.source === 'system') return { chip: 'ok', label: 'ok' };
  if (agent.unusable === 'notConfigured' || agent.unusable === 'unreported')
    return {
      chip: 'warn',
      label: 'noPlace',
      fx: {
        key: 'attach',
        params: { tool: agent.tool ? toolTitle(agent.tool) : agent.name },
        action: 'attach',
      },
    };
  if (agent.unusable === 'othersPersonal')
    return { chip: 'warn', label: 'others' };
  if (agent.runners.names.length === 0) {
    const mine = lastRunner(runners);
    if (!mine?.lastSeenAt) return { chip: 'warn', label: 'waiting' };
    return {
      chip: 'down',
      label: 'lost',
      fx: {
        key: queued > 0 ? 'lostWaiting' : 'lost',
        params: {
          runner: mine.name,
          since: clock(mine.lastSeenAt),
          count: queued,
        },
        action: 'runners',
      },
    };
  }
  if (agent.tool && spent.includes(agent.tool))
    return {
      chip: 'quota',
      label: 'quota',
      fx: {
        key: 'quota',
        params: { tool: toolTitle(agent.tool) },
      },
    };
  return { chip: 'ok', label: 'ok' };
}

const percent = (now: number, before: number): string | null =>
  before > 0
    ? `${now >= before ? '+' : ''}${Math.round(((now - before) / before) * 100)}%`
    : null;

/** The month's cost as a person reads it, or null when nothing was priced. */
const monthCost = (month: AiMonthFigures, locale: string): string | null =>
  costText(month.cost, locale);

export default function OverviewPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const http = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params, setParams] = usePageSearchParams();
  const manage = useSetting('agents.agents', 'manage');
  const [adding, setAdding] = useState(false);
  const locale = i18n.language;

  const setup = useLoad<SetupAnswer>('ai:setup', async () => {
    const answer = await http.request<{ data: SetupAnswer }>({
      path: SETUP_PATH,
    });
    return answer.data;
  });
  const agents = useLoad<AgentView[]>('ai:agents', async () =>
    (await api.agents()).map((agent) => ({
      ...agent,
      name: plainAgentName(agent.name),
    })),
  );
  const runners = useLoad('ai:runners', () => api.runners());
  const roles = useLoad('ai:chat-roles', () => api.chatRoles());
  const defaults = useLoad<string | null>('ai:chat-settings', async () => {
    const answer = await http.request<{
      data: { defaultAgentId: string | null };
    }>({ path: CHAT_SETTINGS_PATH });
    return answer.data.defaultAgentId;
  });
  const figures = useLoad<AiFigures>('ai:figures', async () => {
    const answer = await http.request<{ data: AiFigures }>({
      path: FIGURES_PATH,
    });
    return answer.data;
  });
  const month = figures.data?.month;
  // The month's usage by agent and by person: the plugin's own report, so the figures here are the Mức sử dụng tab's.
  const byAgent = useLoad<UsageReport | undefined>(
    `ai:usage-v3:agent:${month?.from ?? ''}`,
    async () =>
      month
        ? api.usage({ from: month.from, to: month.to, groupBy: 'agent' })
        : undefined,
    Boolean(month),
  );
  const byPerson = useLoad<UsageReport | undefined>(
    `ai:usage-v3:person:${month?.from ?? ''}`,
    async () =>
      month
        ? api.usage({ from: month.from, to: month.to, groupBy: 'person' })
        : undefined,
    Boolean(month),
  );
  const prices = useLoad('ai:prices', () => api.prices());
  const onPlan = (prices.data?.subscriptions ?? []).length > 0;

  // When the quotas are judged: the moment the page opened (a reset that passes later shows on the next visit).
  const [now] = useState(() => Date.now());
  const list = agents.data ?? [];
  const runnerList = runners.data ?? [];
  const overview = overviewOf({
    setup: setup.data,
    agents: list,
    runners: runnerList,
    defaultAgentId: defaults.data ?? null,
  });
  const ready = Boolean(agents.data && runners.data && setup.data);
  const selected = list.find((agent) => agent.id === params.get('agent'));
  const open = (agent: AgentView) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set('agent', agent.id);
      return next;
    });
  const close = () =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('agent');
      return next;
    });
  const refresh = () => {
    forgetAi('ai:setup');
    forgetAi('ai:runners');
    forgetAi('ai:available-models');
    forgetAi('ai:figures');
    agents.reload();
    setup.reload();
    runners.reload();
  };

  const roleList = (roles.data ?? []).map((role) => ({
    key: role.key,
    title:
      typeof role.title === 'string'
        ? role.title
        : role.title
          ? t(role.title.key, { ns: role.title.ns, defaultValue: role.key })
          : role.key,
  }));
  const roleTitle = (key: string) =>
    roleList.find((role) => role.key === key)?.title ?? key;
  const eligible = list.filter(
    (agent) => agent.status === 'enabled' && !agent.chatRoles?.length,
  );
  // The default agent shows by its name even when it is limited to some roles (and so not offered as a new default).
  const pickable = [
    ...eligible,
    ...list.filter(
      (agent) =>
        agent.id === defaults.data && !eligible.some((e) => e.id === agent.id),
    ),
  ];

  const toggle = async (agent: AgentView, enabled: boolean) => {
    if (enabled && !agent.description?.trim()) {
      open(agent);
      toaster.show({ type: 'warning', title: t('aiDesk.agents.needGoodAt') });
      return;
    }
    const before = agents.data;
    agents.set(
      list.map((item) =>
        item.id === agent.id
          ? { ...item, status: enabled ? 'enabled' : 'disabled' }
          : item,
      ),
    );
    try {
      await api.updateAgent(agent.id, {
        enabled,
        expectedRevision: agent.revision,
      });
      toaster.show({
        type: 'success',
        title: t(
          enabled ? 'aiDesk.agents.turnedOn' : 'aiDesk.agents.turnedOff',
          { name: agent.name },
        ),
      });
      refresh();
    } catch (error) {
      if (before) agents.set(before);
      toaster.show({
        type: 'error',
        title: t(
          statusOf(error) === 409
            ? 'aiDesk.agents.stale'
            : 'aiDesk.agents.saveFailed',
        ),
      });
    }
  };

  const setDefault = async (agentId: string) => {
    const before = defaults.data ?? null;
    defaults.set(agentId);
    try {
      await http.request({
        path: CHAT_SETTINGS_PATH,
        method: 'PATCH',
        json: { defaultAgentId: agentId },
      });
      toaster.show({ type: 'success', title: t('aiDesk.agents.defaultSaved') });
      forgetAi('ai:setup');
      setup.reload();
    } catch {
      defaults.set(before);
      toaster.show({ type: 'error', title: t('aiDesk.agents.saveFailed') });
    }
  };

  const clock = (iso: string | null | undefined): string => {
    if (!iso) return '';
    const p = Object.fromEntries(
      new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(new Date(iso))
        .map((part) => [part.type, part.value]),
    );
    return `${p.hour}:${p.minute} ${p.day}/${p.month}`;
  };
  const zeroCost = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
  }).format(0);
  /** Where an agent runs: the online machines, else the one it was last attached to (its state then says it went silent). */
  const placeOf = (
    agent: AgentView,
    all: readonly RunnerListItem[],
    state: AgentState,
  ): { title?: string; sub?: string } => {
    if (agent.source === 'system') return { title: t('aiDesk.agents.native') };
    const online = agent.runners.names
      .map((name) => all.find((runner) => runner.name === name))
      .filter((runner): runner is RunnerListItem => Boolean(runner));
    const runner =
      online[0] ?? (state.chip === 'down' ? lastRunner(all) : undefined);
    if (!runner)
      return agent.runners.names.length
        ? { title: agent.runners.names.join(', ') }
        : {};
    return {
      title: runner.ownerName
        ? t('aiDesk.v3.personalMachine', { owner: runner.ownerName })
        : t('aiDesk.v3.teamMachine', { name: runner.name }),
      sub: t('aiDesk.v3.runnerName', { name: runner.name }),
    };
  };
  const spent = exhaustedTools(runnerList, now);
  const rows = list.map((agent) => ({
    agent,
    state: stateOf(
      agent,
      runnerList,
      spent,
      figures.data?.queuedByAgent[agent.id] ?? 0,
      clock,
    ),
  }));
  const usageOf = (agentId: string) =>
    byAgent.data?.rows.find((row) => row.key === agentId);
  const problems = rows.filter(
    ({ state }) => state.chip !== 'ok' && state.chip !== 'off',
  ).length;
  const answering = rows.filter(({ state }) => state.chip === 'ok').length;
  // The agents in the app's table, the ones that need a look first. The sentence that says what to do about an agent is
  // the short line under its name (line-details.md, "a background job's error"); its button is the row's action.
  const agentRows: AgentRow[] = [...rows]
    .sort(
      (a, b) =>
        Number(a.state.chip === 'ok' || a.state.chip === 'off') -
        Number(b.state.chip === 'ok' || b.state.chip === 'off'),
    )
    .map(({ agent, state }) => {
      const used = usageOf(agent.id);
      const runs = figures.data?.runsByAgent[agent.id] ?? 0;
      // An agent with runs and no price says so (dimmed): a plain 0 would claim it cost nothing.
      const priced = used ? costText(used.cost, locale) : null;
      const cost: { text: string; muted: boolean } = priced
        ? { text: priced, muted: false }
        : runs > 0
          ? {
              text: t(`aiDesk.usage.gap.${onPlan ? 'plan' : 'unpriced'}`),
              muted: true,
            }
          : { text: zeroCost, muted: true };
      return {
        agent,
        state,
        place: placeOf(agent, runnerList, state),
        runs,
        cost,
      };
    });
  const agentColumns: ColumnDef<AgentRow>[] = [
    {
      id: 'agent',
      header: t('aiDesk.agents.columns.agent'),
      accessorFn: (row) => row.agent.name,
      cell: ({ row }) => {
        const { agent, state } = row.original;
        return (
          <span className='flex min-w-0 flex-col gap-0.5 py-1'>
            <button
              type='button'
              onClick={() => open(agent)}
              className='flex min-w-0 cursor-pointer items-center gap-2 text-left text-sm'
            >
              <IconTile
                icon={toolLook(agent.tool).icon}
                tone={toolLook(agent.tool).tone}
                size={24}
              />
              <span className='min-w-0'>
                <span className='flex flex-wrap items-center gap-1.5'>
                  <span className='font-semibold break-words'>
                    {agent.name}
                  </span>
                  {agent.id === defaults.data ? (
                    <span
                      className={cn(
                        'rounded-md px-1.5 text-[11px] font-medium',
                        TONE_CLASSES.blue.soft,
                      )}
                    >
                      {t('aiDesk.agents.default')}
                    </span>
                  ) : null}
                </span>
                <span className='block text-xs font-normal break-words whitespace-normal text-muted-foreground'>
                  {t('aiDesk.v3.audience', {
                    who: agent.chatRoles?.length
                      ? agent.chatRoles.map(roleTitle).join(', ')
                      : t('aiDesk.v3.everyone'),
                  })}
                </span>
              </span>
            </button>
            {state.fx ? (
              <span className='text-xs font-normal break-words whitespace-normal text-destructive'>
                {t(`aiDesk.v3.fx.${state.fx.key}`, state.fx.params)}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'status',
      header: t('aiDesk.agents.columns.status'),
      accessorFn: (row) => row.state.chip,
      cell: ({ row }) => (
        <span
          data-state={row.original.state.chip}
          className={cn(
            'inline-flex min-h-6 items-center rounded-md px-2 text-xs font-semibold',
            TONE_CLASSES[CHIP_TONE[row.original.state.chip]].soft,
          )}
        >
          {t(`aiDesk.v3.state.${row.original.state.label}`)}
        </span>
      ),
    },
    {
      id: 'where',
      header: t('aiDesk.agents.columns.where'),
      accessorFn: (row) => row.place.title ?? '',
      cell: ({ row }) => {
        const { agent, place } = row.original;
        return (
          <span className='flex min-w-0 flex-col text-[13px]'>
            <span
              className={cn(
                'break-words whitespace-normal',
                !place.title && 'text-muted-foreground',
              )}
            >
              {place.title ??
                t('aiDesk.v3.noPlace', {
                  tool: agent.tool ? toolTitle(agent.tool) : agent.name,
                })}
            </span>
            {place.sub ? (
              <span className='text-xs break-words whitespace-normal text-muted-foreground'>
                {place.sub}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      id: 'runs',
      header: t('aiDesk.v3.columns.runs'),
      accessorFn: (row) => row.runs,
      meta: { align: 'end' },
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {new Intl.NumberFormat(locale).format(row.original.runs)}
        </span>
      ),
    },
    {
      id: 'cost',
      header: t('aiDesk.v3.columns.cost'),
      accessorFn: (row) => row.cost.text,
      meta: { align: 'end' },
      cell: ({ row }) => (
        <span
          className={cn(
            'tabular-nums',
            row.original.cost.muted && 'text-muted-foreground',
          )}
        >
          {row.original.cost.text}
        </span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className='sr-only'>{t('settings.actions')}</span>,
      enableSorting: false,
      cell: ({ row }) =>
        row.original.state.fx?.action ? (
          <Link
            to='/settings/runtimes'
            className={cn(
              buttonVariants({ size: 'sm', variant: 'outline' }),
              'pointer-coarse:min-h-11',
            )}
          >
            {t(`aiDesk.v3.fxAction.${row.original.state.fx.action}`)}
          </Link>
        ) : null,
    },
    {
      id: 'enabled',
      header: t('aiDesk.agents.columns.enabled'),
      enableSorting: false,
      cell: ({ row }) => (
        <Switch
          checked={row.original.agent.status === 'enabled'}
          disabled={!manage || !row.original.agent.canEdit}
          aria-label={t('aiDesk.agents.enabledFor', {
            name: row.original.agent.name,
          })}
          onCheckedChange={(on) => void toggle(row.original.agent, on)}
        />
      ),
    },
  ];
  const stepsDone = {
    place: Boolean(setup.data?.connected),
    agent: Boolean(setup.data?.agentReady),
    access: Boolean(setup.data?.assistantGranted),
  };
  const fresh = ready && overview.kind === 'todo';
  const leftSteps = Object.values(stepsDone).filter((done) => !done).length;
  const verdictTone: Tone =
    fresh || problems ? (overview.kind === 'down' ? 'rose' : 'amber') : 'green';
  const VerdictIcon: LucideIcon =
    verdictTone === 'green'
      ? Check
      : verdictTone === 'rose'
        ? CircleX
        : TriangleAlert;
  const monthLabel = month
    ? new Intl.DateTimeFormat(locale, { month: 'numeric' }).format(
        new Date(`${month.from}T00:00:00Z`),
      )
    : '';
  const previousLabel = figures.data
    ? new Intl.DateTimeFormat(locale, { month: 'numeric' }).format(
        new Date(`${figures.data.previous.from}T00:00:00Z`),
      )
    : '';

  const go = (kind: 'place' | 'agent' | 'access') => {
    if (kind === 'place') void navigate('/settings/runtimes');
    else if (kind === 'access') void navigate('/settings/permissions');
    else if (eligible.length > 0) void setDefault(eligible[0].id);
    else {
      const first = list.find((agent) => agent.status !== 'enabled');
      if (first) open(first);
      else setAdding(true);
    }
  };

  const failed = month?.failedRuns ?? 0;
  const failedShare =
    month && month.runs > 0
      ? `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format((failed / month.runs) * 100)}%`
      : null;
  const reasons = Object.entries(month?.failuresByReason ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([code, count]) =>
      t('aiDesk.v3.reasonLine', {
        count,
        reason: t(`aiDesk.v3.reason.${code}`, { defaultValue: code }),
      }),
    );
  const topPeople = figures.data?.askers.top ?? [];

  return (
    <AiDeskFrame>
      <>
        <LoadError
          error={
            !isDenied(agents.error) ? (agents.error ?? setup.error) : undefined
          }
          retry={refresh}
        />
        {ready ? (
          <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            <p
              role='status'
              data-level={verdictTone}
              className='flex min-w-0 flex-1 basis-full flex-wrap items-center gap-x-2 gap-y-1 text-xl font-semibold sm:basis-0'
            >
              <VerdictIcon
                aria-hidden
                className={cn(
                  'size-6 shrink-0',
                  `text-tone-${verdictTone}-foreground`,
                )}
              />
              <span className='min-w-0'>
                {fresh
                  ? t('aiDesk.v3.freshSummary', { count: leftSteps })
                  : t('aiDesk.v3.summary', { todo: problems, good: answering })}
              </span>
              {month && !fresh ? (
                <span className='text-sm font-normal text-muted-foreground'>
                  {t('aiDesk.v3.monthFigures', { month: monthLabel })}
                </span>
              ) : null}
            </p>
            <div className='flex flex-wrap items-center gap-2'>
              {eligible.length > 0 || defaults.data ? (
                <span className='flex items-center gap-2 text-sm text-muted-foreground'>
                  {t('aiDesk.agents.default')}
                  <Select
                    items={pickable.map((agent) => ({
                      value: agent.id,
                      label: agent.name,
                    }))}
                    value={defaults.data ?? null}
                    disabled={!manage}
                    onValueChange={(next) =>
                      next && void setDefault(String(next))
                    }
                  >
                    <SelectTrigger
                      className='w-48'
                      aria-label={t('aiDesk.agents.default')}
                    >
                      <SelectValue
                        placeholder={t('aiDesk.agents.defaultNone')}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {pickable.map((agent) => (
                        <SelectItem key={agent.id} value={agent.id}>
                          {agent.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </span>
              ) : null}
              {manage ? (
                <Button onClick={() => setAdding(true)}>
                  <PlusIcon aria-hidden />
                  {t('aiDesk.agents.add')}
                </Button>
              ) : null}
            </div>
          </div>
        ) : agents.error ? null : (
          <TableSkeleton rows={2} />
        )}

        {fresh ? (
          <ol
            data-testid='ai-todo'
            className='grid divide-y rounded-lg border bg-card md:grid-cols-3 md:divide-x md:divide-y-0'
          >
            {(['place', 'agent', 'access'] as const).map((step, index) => {
              const done = stepsDone[step];
              const key =
                step === 'agent' && eligible.length > 0 ? 'agentDefault' : step;
              return (
                <li key={step} className='flex items-start gap-3 p-3'>
                  <span
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-md text-sm font-semibold',
                      done ? TONE_CLASSES.green.soft : TONE_CLASSES.amber.soft,
                    )}
                  >
                    {done ? (
                      <Check aria-hidden className='size-4' />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <div className='min-w-0 space-y-1.5'>
                    <p className='text-sm font-semibold'>
                      {t(`aiDesk.v3.step.${key}.title`)}
                    </p>
                    <p className='text-[13px] text-pretty text-muted-foreground'>
                      {t(`aiDesk.v3.step.${key}.${done ? 'done' : 'body'}`, {
                        agent: overview.defaultAgentName ?? '',
                      })}
                    </p>
                    {done ? null : (
                      <Button
                        size='sm'
                        variant={step === 'place' ? 'default' : 'outline'}
                        className='pointer-coarse:min-h-11'
                        onClick={() => go(step)}
                      >
                        {t(`aiDesk.todo.${key}.button`)}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        ) : null}

        {month && !fresh ? (
          <div
            className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'
            data-testid='ai-figures'
          >
            <Figure
              icon={MessageSquareText}
              tone='blue'
              label={t('aiDesk.v3.figure.runs')}
              value={new Intl.NumberFormat(locale).format(month.runs)}
              note={percent(month.runs, figures.data.previous.runs)}
              noteTitle={t('aiDesk.v3.figure.vsPrevious', {
                month: previousLabel,
              })}
              bars={month.daily}
            />
            <Figure
              icon={Coins}
              tone='amber'
              label={t('aiDesk.v3.figure.cost')}
              value={
                monthCost(month, locale) ??
                t(onPlan ? 'aiDesk.usage.gap.plan' : 'aiDesk.v3.figure.noCost')
              }
              sub={t('aiDesk.v3.figure.costBefore', {
                month: previousLabel,
                cost:
                  monthCost(figures.data.previous, locale) ??
                  t('aiDesk.v3.figure.noCost'),
              })}
            />
            <Figure
              icon={Users}
              tone='green'
              label={t('aiDesk.v3.figure.askers')}
              value={String(month.askers)}
              note={t('aiDesk.v3.figure.ofEligible', {
                count: figures.data.eligible,
              })}
              sub={
                figures.data.eligible > month.askers
                  ? t('aiDesk.v3.figure.neverAsked', {
                      count: figures.data.eligible - month.askers,
                    })
                  : undefined
              }
            />
            <Figure
              icon={CircleX}
              tone='rose'
              label={t('aiDesk.v3.figure.failed')}
              value={String(failed)}
              note={failedShare}
              sub={reasons.length ? reasons.join(', ') : undefined}
            />
          </div>
        ) : null}

        {ready && list.length > 0 ? (
          <div
            className={cn(
              'grid items-start gap-3',
              topPeople.length > 0 &&
                !fresh &&
                'xl:grid-cols-[minmax(0,1fr)_20rem]',
            )}
            data-testid='ai-agents'
          >
            <DataTable<AgentRow>
              tableId='settings.ai.agents'
              columns={agentColumns}
              data={agentRows}
              getRowId={(row) => row.agent.id}
              pagination={false}
              actionsColumnId={null}
              renderCard={(row) => {
                const { agent, state, place, runs, cost } = row.original;
                return (
                  <div
                    data-agent={agent.id}
                    data-state={state.chip}
                    className={cn(
                      'flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm',
                      state.chip !== 'ok' &&
                        state.chip !== 'off' &&
                        TONE_BG[state.chip],
                    )}
                  >
                    <button
                      type='button'
                      onClick={() => open(agent)}
                      className='flex cursor-pointer items-center gap-2 text-left font-semibold pointer-coarse:min-h-11'
                    >
                      <IconTile
                        icon={toolLook(agent.tool).icon}
                        tone={toolLook(agent.tool).tone}
                        size={24}
                      />
                      {agent.name}
                    </button>
                    <span>{t(`aiDesk.v3.state.${state.label}`)}</span>
                    <span className='text-muted-foreground'>
                      {place.title ??
                        t('aiDesk.v3.noPlace', {
                          tool: agent.tool ? toolTitle(agent.tool) : agent.name,
                        })}
                    </span>
                    <span className='tabular-nums'>
                      {t('aiDesk.v3.columns.runs')}{' '}
                      {new Intl.NumberFormat(locale).format(runs)},{' '}
                      {t('aiDesk.v3.columns.cost')} {cost.text}
                    </span>
                    {state.fx ? (
                      <p className='text-[13px] text-pretty'>
                        {t(`aiDesk.v3.fx.${state.fx.key}`, state.fx.params)}
                      </p>
                    ) : null}
                    {state.fx?.action ? (
                      <Link
                        to='/settings/runtimes'
                        className={cn(
                          buttonVariants({ size: 'sm' }),
                          'pointer-coarse:min-h-11 max-md:w-full',
                        )}
                      >
                        {t(`aiDesk.v3.fxAction.${state.fx.action}`)}
                      </Link>
                    ) : null}
                    <Switch
                      checked={agent.status === 'enabled'}
                      disabled={!manage || !agent.canEdit}
                      aria-label={t('aiDesk.agents.enabledFor', {
                        name: agent.name,
                      })}
                      onCheckedChange={(on) => void toggle(agent, on)}
                    />
                  </div>
                );
              }}
            />
            {topPeople.length > 0 && !fresh ? (
              <section className='overflow-hidden rounded-lg border bg-card'>
                <header className='flex items-center gap-2 border-b px-4 py-2.5'>
                  <IconTile icon={Users} tone='green' size={24} />
                  <h2 className='text-sm font-semibold'>
                    {t('aiDesk.v3.topPeople')}
                  </h2>
                </header>
                <ul>
                  {topPeople.map((row) => {
                    const cost = costText(
                      byPerson.data?.rows.find((r) => r.key === row.id)?.cost,
                      locale,
                    );
                    return (
                      <li
                        key={row.id}
                        className='flex items-center gap-2.5 border-b px-4 py-2'
                      >
                        <PersonAvatar id={row.id} name={row.name} size={32} />
                        <span className='min-w-0 flex-1'>
                          <span className='block truncate text-sm font-medium'>
                            {row.name || row.id}
                          </span>
                          {row.unit ? (
                            <span className='block truncate text-xs text-muted-foreground'>
                              {row.unit}
                            </span>
                          ) : null}
                        </span>
                        {/* Two short lines at the right edge, each its own element: not a paragraph set with text-align right (rule 16). */}
                        <span className='flex flex-col items-end text-sm tabular-nums'>
                          <span>
                            {t('aiDesk.v3.runsCount', { count: row.runs })}
                          </span>
                          <span
                            className={cn(
                              'text-xs',
                              !cost && 'text-muted-foreground',
                            )}
                          >
                            {cost ??
                              t(
                                `aiDesk.usage.gap.${onPlan ? 'plan' : 'unpriced'}`,
                              )}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                  <li className='flex items-center justify-between gap-3 px-4 py-2 text-xs text-muted-foreground'>
                    <span>
                      {figures.data!.askers.otherRuns > 0
                        ? t('aiDesk.v3.others', {
                            people: figures.data!.askers.otherPeople,
                            runs: figures.data!.askers.otherRuns,
                          })
                        : ''}
                    </span>
                    <Link
                      to='/settings/usage'
                      className='inline-flex items-center font-medium text-primary pointer-coarse:min-h-11 pointer-coarse:min-w-11'
                    >
                      {t('aiDesk.v3.toUsage')}
                    </Link>
                  </li>
                </ul>
              </section>
            ) : null}
          </div>
        ) : null}
      </>
      <AgentSheet
        agent={selected}
        roles={roleList}
        onClose={close}
        onSaved={refresh}
      />
      <AddAgentSheet
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(id) => {
          setAdding(false);
          forgetAi('ai:');
          agents.reload();
          setup.reload();
          if (id) {
            setParams((current) => {
              const next = new URLSearchParams(current);
              next.set('agent', id);
              return next;
            });
          }
        }}
      />
    </AiDeskFrame>
  );
}

/**
 * A row that needs a look is tinted by the colour of its chip, with the theme's own status backgrounds (the ones the
 * status line uses). A mix computed on the page was a colour that is in no theme token (UI audit 2026-12-13, rule 21).
 */
const TONE_BG: Readonly<Record<Chip, string>> = {
  ok: '',
  off: '',
  warn: 'bg-(--status-warning-background)',
  down: 'bg-destructive/10',
  quota: 'bg-(--status-warning-background)',
};

/** One figure: icon tile, label, the number, a note beside it and a line under it; `bars` draws a little column per day. */
function Figure({
  icon,
  tone,
  label,
  value,
  note,
  noteTitle,
  sub,
  bars,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly label: string;
  readonly value: string;
  readonly note?: string | null;
  readonly noteTitle?: string;
  readonly sub?: ReactNode;
  readonly bars?: readonly number[];
}): ReactElement {
  const top = Math.max(1, ...(bars ?? [0]));
  return (
    <div className='flex min-w-0 gap-3 rounded-lg border bg-card p-3'>
      <IconTile icon={icon} tone={tone} size={32} />
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{label}</p>
        <p className='flex flex-wrap items-baseline gap-x-2'>
          <span className='text-xl font-semibold tabular-nums'>{value}</span>
          {note ? (
            <span title={noteTitle} className='text-xs text-muted-foreground'>
              {note}
            </span>
          ) : null}
        </p>
        {sub ? (
          <p className='text-xs text-pretty text-muted-foreground'>{sub}</p>
        ) : null}
        {bars && bars.length > 1 ? (
          <div aria-hidden className='mt-2 flex h-8 items-end gap-[2px]'>
            {bars.map((n, i) => (
              <span
                key={i}
                className='min-w-[2px] flex-1 rounded-[2px] bg-chart-1'
                style={{ height: `${Math.max(6, (n / top) * 100)}%` }}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
