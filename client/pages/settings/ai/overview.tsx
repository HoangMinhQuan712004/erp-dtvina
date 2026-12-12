import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import type { AgentView } from '@nocobase/app-plugin-agents/shared/agents';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ActivityIcon,
  BotIcon,
  KeyRoundIcon,
  PlusIcon,
  ServerIcon,
  UsersIcon,
  WalletIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { CellStack, DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Switch } from '#components/ui/switch';
import { usePageSearchParams } from '#hooks/use-page-search';

import { agoText } from '../technical/format.js';
import { Verdict } from '../technical/verdict.js';
import { AddAgentSheet } from './add-agent-sheet.js';
import { AgentSheet } from './agent-sheet.js';
import {
  LoadError,
  LookCell,
  PlainEmpty,
  RunnerState,
  Section,
  TableSkeleton,
} from './bits.js';
import { AiDeskFrame } from './frame.js';
import { toolLook, type Look } from './looks.js';
import {
  CHAT_SETTINGS_PATH,
  SETUP_PATH,
  costText,
  overviewOf,
  plainAgentName,
  presetRange,
  toolTitle,
  topPeople,
  tokenText,
  TOTAL_TOKENS,
  type SetupAnswer,
  type TodoKind,
} from './model.js';
import { forgetAi, isDenied, statusOf, useLoad } from './use-load.js';

/**
 * System settings → AI → Tổng quan (docs/design/lam-lai-ai-2.md, mục 5). It replaces the plugin's Agent page through
 * `routeComponentOverrides` (`@nocobase/app-plugin-agents:agents`, client/route-overrides.ts). First the answer to "can
 * the assistant be used, who uses it, what does it cost", then the agents.
 */
export default function OverviewPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const http = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params, setParams] = usePageSearchParams();
  const manage = useSetting('agents.agents', 'manage');
  const readsUsage = useSetting('agents.prices', 'read');
  const [adding, setAdding] = useState(false);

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
  const range = useMemo(() => presetRange('30d'), []);
  const usage = useLoad(
    `ai:usage:overview:${range.from}`,
    () => api.usage({ ...range, groupBy: 'person' }),
    readsUsage,
  );

  const list = agents.data ?? [];
  const overview = overviewOf({
    setup: setup.data,
    agents: list,
    runners: runners.data ?? [],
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
          {
            name: agent.name,
          },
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

  const columns: ColumnDef<AgentView>[] = [
    {
      id: 'name',
      header: t('aiDesk.agents.columns.agent'),
      accessorFn: (agent) => agent.name,
      meta: { wrap: true, minWidth: 200 },
      cell: ({ row }) => (
        <LookCell
          look={toolLook(row.original.tool)}
          primary={row.original.name}
          secondary={
            row.original.model ? (
              <span className='font-mono'>{row.original.model}</span>
            ) : undefined
          }
        />
      ),
    },
    {
      id: 'goodAt',
      header: t('aiDesk.agents.columns.goodAt'),
      accessorFn: (agent) => agent.description ?? '',
      meta: { wrap: true, autoHide: 3, fitWidth: 260 },
      cell: ({ row }) =>
        row.original.description ? (
          <span className='line-clamp-2'>{row.original.description}</span>
        ) : (
          <span className='text-muted-foreground'>
            {t('aiDesk.agents.goodAtMissing')}
          </span>
        ),
    },
    {
      id: 'audience',
      header: t('aiDesk.agents.columns.audience'),
      enableSorting: false,
      meta: { wrap: true, autoHide: 4, fitWidth: 200 },
      cell: ({ row }) =>
        row.original.chatRoles?.length
          ? row.original.chatRoles.map(roleTitle).join(', ')
          : t('aiDesk.agents.everyone'),
    },
    {
      id: 'where',
      header: t('aiDesk.agents.columns.where'),
      enableSorting: false,
      meta: { wrap: true, autoHide: 2, fitWidth: 200 },
      cell: ({ row }) => <Where agent={row.original} />,
    },
    {
      id: 'effort',
      header: t('aiDesk.agents.columns.effort'),
      accessorFn: (agent) => agent.effort ?? '',
      meta: { autoHide: 5, fitWidth: 110 },
      cell: ({ row }) =>
        row.original.effort
          ? t(`aiDesk.agents.effortLevel.${row.original.effort}`, {
              defaultValue: row.original.effort,
            })
          : t('aiDesk.agents.effortDefault'),
    },
    {
      id: 'enabled',
      header: t('aiDesk.agents.columns.enabled'),
      accessorFn: (agent) => agent.status,
      meta: { fitWidth: 90 },
      cell: ({ row }) => (
        // The switch belongs to the row, not to the row's click.
        <span
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Switch
            checked={row.original.status === 'enabled'}
            disabled={!manage || !row.original.canEdit}
            aria-label={t('aiDesk.agents.enabledFor', {
              name: row.original.name,
            })}
            onCheckedChange={(on) => void toggle(row.original, on)}
          />
        </span>
      ),
    },
  ];

  // With agents on and no default the missing step is choosing one, not turning one on (staging 2026-12-12).
  const todoKey = (todo: TodoKind): string =>
    todo === 'agent' && eligible.length > 0 ? 'agentDefault' : todo;
  const go = (todo: TodoKind) => {
    if (todo === 'place') void navigate('/settings/runtimes');
    else if (todo === 'access') void navigate('/settings/permissions');
    else if (eligible.length > 0)
      // Agents are on but none is the default: the machine picks the first one; the "Mặc định" select still changes it.
      void setDefault(eligible[0].id);
    else {
      const first = list.find((agent) => agent.status !== 'enabled');
      if (first) open(first);
      else setAdding(true);
    }
  };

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
          <>
            <VerdictBlock overview={overview} locale={i18n.language} />
            {overview.kind === 'todo' ? (
              <ol
                className='flex flex-col divide-y rounded-lg border text-sm'
                data-testid='ai-todo'
              >
                {overview.todo.map((todo) => (
                  <li key={todo} className='flex items-center gap-3 px-4 py-3'>
                    <IconTile
                      icon={TODO_LOOK[todo].icon}
                      tone={TODO_LOOK[todo].tone}
                      size={32}
                    />
                    <span className='min-w-0 flex-1'>
                      <span className='block font-medium'>
                        {t(`aiDesk.todo.${todoKey(todo)}.title`)}
                      </span>
                    </span>
                    <Button variant='outline' onClick={() => go(todo)}>
                      {t(`aiDesk.todo.${todoKey(todo)}.button`)}
                    </Button>
                  </li>
                ))}
              </ol>
            ) : overview.kind === 'ready' || overview.kind === 'quota' ? (
              <Stats
                usage={usage.data}
                denied={!readsUsage || isDenied(usage.error)}
                locale={i18n.language}
                runners={runners.data ?? []}
              />
            ) : null}
          </>
        ) : agents.error ? null : (
          <TableSkeleton rows={2} />
        )}

        {/* An empty agent list while setup is unfinished repeats the "Bật một agent" step above. */}
        {ready && overview.kind === 'todo' && list.length === 0 ? null : (
          <Section
            title={t('aiDesk.agents.title')}
            icon={BotIcon}
            tone='orange'
            testId='ai-agents'
            actions={
              <>
                {eligible.length > 0 || defaults.data ? (
                  <span className='flex items-center gap-2 text-sm'>
                    {t('aiDesk.agents.default')}
                    <Select
                      items={eligible.map((agent) => ({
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
                        className='w-52'
                        aria-label={t('aiDesk.agents.default')}
                      >
                        <SelectValue
                          placeholder={t('aiDesk.agents.defaultNone')}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {eligible.map((agent) => (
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
              </>
            }
          >
            {!agents.data && !agents.error ? <TableSkeleton /> : null}
            {agents.data ? (
              list.length === 0 ? (
                <PlainEmpty
                  title={t('aiDesk.agents.emptyTitle')}
                  icon={BotIcon}
                  tone='orange'
                >
                  {t('aiDesk.agents.emptyHint')}
                </PlainEmpty>
              ) : (
                <DataTable<AgentView>
                  tableId={null}
                  columns={columns}
                  data={list}
                  getRowId={(agent) => agent.id}
                  pagination={false}
                  onRowClick={(row) => open(row.original)}
                  renderCard={(row) => (
                    <AgentCard
                      agent={row.original}
                      manage={manage}
                      onToggle={(on) => void toggle(row.original, on)}
                      onOpen={() => open(row.original)}
                    />
                  )}
                />
              )
            ) : null}
          </Section>
        )}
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

const TODO_LOOK: Readonly<Record<TodoKind, Look>> = {
  place: { icon: ServerIcon, tone: 'blue' },
  agent: { icon: BotIcon, tone: 'violet' },
  access: { icon: KeyRoundIcon, tone: 'amber' },
};

/** Where an agent runs: the runners' names, and whether any can take work now, in a bright state colour. */
function Where({ agent }: { readonly agent: AgentView }): ReactElement {
  const { t } = useTranslation();
  const count = agent.runners.team + agent.runners.personal;
  if (agent.source === 'system')
    return (
      <span className='text-muted-foreground'>{t('aiDesk.agents.native')}</span>
    );
  if (count === 0 || agent.unusable === 'noRunner')
    return (
      <span className='flex flex-col items-start gap-1'>
        {agent.runners.names.join(', ')}
        <StatusBadge status='review' dot={false} className='rounded-md'>
          {t('aiDesk.agents.where.offline')}
        </StatusBadge>
      </span>
    );
  if (agent.unusable === 'othersPersonal')
    return (
      <span className='flex flex-col items-start gap-1'>
        {agent.runners.names.join(', ')}
        <StatusBadge status='returned' dot={false} className='rounded-md'>
          {t('aiDesk.agents.where.others')}
        </StatusBadge>
      </span>
    );
  return (
    <span className='flex flex-col items-start gap-1'>
      {agent.runners.names.join(', ')}
      <RunnerState status='online' size='sm' />
    </span>
  );
}

function AgentCard({
  agent,
  manage,
  onToggle,
  onOpen,
}: {
  readonly agent: AgentView;
  readonly manage: boolean;
  readonly onToggle: (on: boolean) => void;
  readonly onOpen: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='button'
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => event.key === 'Enter' && onOpen()}
      className='flex min-h-11 flex-col gap-2 rounded-lg border p-3 text-sm'
    >
      <div className='flex items-start justify-between gap-3'>
        <CellStack
          wrap
          primary={<span className='font-medium'>{agent.name}</span>}
          secondary={
            agent.model ? (
              <span className='font-mono'>{agent.model}</span>
            ) : undefined
          }
        />
        <span
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
        >
          <Switch
            checked={agent.status === 'enabled'}
            disabled={!manage || !agent.canEdit}
            aria-label={t('aiDesk.agents.enabledFor', { name: agent.name })}
            onCheckedChange={onToggle}
          />
        </span>
      </div>
      <p className='line-clamp-2'>
        {agent.description ?? t('aiDesk.agents.goodAtMissing')}
      </p>
      <Where agent={agent} />
    </div>
  );
}

function VerdictBlock({
  overview,
  locale,
}: {
  readonly overview: ReturnType<typeof overviewOf>;
  readonly locale: string;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toolNames = overview.exhaustedTools.map(toolTitle).join(', ');
  const body =
    overview.kind === 'ready'
      ? t('aiDesk.verdict.readyBody', {
          agents: overview.enabledAgents,
          runners: overview.onlineRunners,
          name: overview.defaultAgentName ?? t('aiDesk.verdict.noDefault'),
        })
      : overview.kind === 'todo'
        ? null
        : overview.kind === 'quota'
          ? t('aiDesk.verdict.quotaBody', { tools: toolNames })
          : overview.silentRunner
            ? t('aiDesk.verdict.downBody', {
                name: overview.silentRunner.name,
                ago: agoText(overview.silentRunner.lastSeenAt, locale),
              })
            : t('aiDesk.verdict.downBodyNone');
  return (
    <Verdict
      level={overview.level}
      title={t(`aiDesk.verdict.${overview.kind}`)}
      actions={
        overview.kind === 'down' ? (
          <Button
            variant='outline'
            onClick={() => void navigate('/settings/runtimes')}
          >
            {t('aiDesk.verdict.seeRunners')}
          </Button>
        ) : undefined
      }
    >
      {body}
    </Verdict>
  );
}

function Stats({
  usage,
  denied,
  locale,
  runners,
}: {
  readonly usage:
    Awaited<ReturnType<ReturnType<typeof useAgentsApi>['usage']>> | undefined;
  readonly denied: boolean;
  readonly locale: string;
  readonly runners: readonly {
    status: string;
    slots: number;
    activeRuns: number;
    activeJobs: number;
  }[];
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const online = runners.filter((runner) => runner.status === 'online');
  const slots = online.reduce((sum, runner) => sum + runner.slots, 0);
  const busy = online.reduce(
    (sum, runner) => sum + runner.activeRuns + runner.activeJobs,
    0,
  );
  const people = usage ? topPeople(usage.rows) : [];
  const cost = usage ? costText(usage.totals.cost, locale) : null;
  const tokens = usage ? TOTAL_TOKENS(usage.totals) : 0;
  return (
    <div className='grid gap-3 md:grid-cols-3' data-testid='ai-stats'>
      {!denied ? (
        <>
          <Tile
            look={{ icon: UsersIcon, tone: 'violet' }}
            label={t('aiDesk.stats.who')}
            value={
              usage
                ? t('aiDesk.stats.people', {
                    count: usage.rows.filter((row) => row.runs > 0).length,
                  })
                : '…'
            }
            detail={
              people.length > 0
                ? people
                    .map((row) =>
                      t('aiDesk.stats.runsOf', {
                        name: row.name ?? '',
                        count: row.runs,
                      }),
                    )
                    .join(', ')
                : t('aiDesk.stats.nobody')
            }
            link={t('aiDesk.stats.whoLink')}
            onLink={() => void navigate('/settings/usage?groupBy=person')}
          />
          <Tile
            look={{ icon: WalletIcon, tone: 'green' }}
            label={t('aiDesk.stats.cost')}
            value={usage ? (cost ?? t('aiDesk.stats.noPrice')) : '…'}
            detail={
              usage
                ? cost
                  ? t('aiDesk.stats.tokens', {
                      tokens: tokenText(tokens, locale),
                    })
                  : t('aiDesk.stats.planNote', {
                      tokens: tokenText(tokens, locale),
                    })
                : ''
            }
            link={t('aiDesk.stats.costLink')}
            onLink={() => void navigate('/settings/usage')}
          />
        </>
      ) : null}
      <Tile
        look={{ icon: ActivityIcon, tone: 'blue' }}
        label={t('aiDesk.stats.work')}
        value={t('aiDesk.stats.workValue', { busy, slots })}
        detail={t('aiDesk.stats.workDetail', { count: online.length })}
        link={t('aiDesk.stats.workLink')}
        onLink={() => void navigate('/settings/runtimes')}
      />
    </div>
  );
}

function Tile({
  look,
  label,
  value,
  detail,
  link,
  onLink,
}: {
  readonly look: Look;
  readonly label: string;
  readonly value: string;
  readonly detail: string;
  readonly link: string;
  readonly onLink: () => void;
}): ReactElement {
  return (
    <div className='flex flex-col gap-1 rounded-lg border p-4'>
      <span className='flex items-center gap-2 text-sm text-muted-foreground'>
        <IconTile icon={look.icon} tone={look.tone} size={32} />
        {label}
      </span>
      <span className='text-2xl font-semibold'>{value}</span>
      <span className='text-sm text-muted-foreground'>{detail}</span>
      <button
        type='button'
        onClick={onLink}
        className='mt-1 self-start text-sm text-primary underline-offset-4 hover:underline'
      >
        {link}
      </button>
    </div>
  );
}
