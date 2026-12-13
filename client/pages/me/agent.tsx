import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { DefaultAgentPreference } from '@nocobase/app-plugin-agents/client/profile';
import { PREFERRED_EFFORTS } from '@nocobase/app-plugin-agents/shared/agents';
import { useTranslation } from '@nocobase/i18n/client';
import { Bot, Server } from 'lucide-react';
import { useEffect, useId, useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Label } from '#components/ui/label';
import { CalmLine, ScopeChip, Suggestion, TitleWithScope } from './parts.js';
import { useFigure } from './use-figure.js';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';
import { cn } from 'cn';

/**
 * Personal settings › Agent (docs/design/vong-2-ca-nhan.md). It replaces the agents plugin's page at the same route
 * (`@nocobase/app-plugin-agents:agentPreferences`). What a person does here: choose which agent their new
 * conversations go to, choose how hard it thinks, and, only when they added any, see their own machines and what their
 * runs used in 30 days. The agent picker is the plugin's own `DefaultAgentPreference`; the effort uses the same
 * `/api/agents/chatPreferences`.
 */

const DEFAULT = '__default__';

interface Preferences {
  readonly defaultAgentId: string | null;
  readonly effort: string | null;
}

export default function AgentPreferencesPage(): ReactElement {
  const { t } = useTranslation();
  const { session } = useAuthentication();
  const userId = session?.user.id ?? null;
  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.agent.title')}
            scope={<ScopeChip rule={t('personal.me.agent.scopeRule')} />}
          />
        }
      />
      <AgentHint />
      <section className='flex flex-col gap-3 rounded-lg border bg-card p-3'>
        <div className='flex items-center gap-3'>
          <IconTile icon={Bot} tone='violet' size={32} />
          <h2 className='text-sm font-semibold'>{t('personal.agent.chat')}</h2>
        </div>
        <div className='grid gap-3 md:grid-cols-2'>
          <DefaultAgentPreference />
          <EffortField />
        </div>
      </section>
      {userId ? <MyMachines userId={userId} /> : null}
      {userId ? <MyUsage userId={userId} /> : null}
    </PageContainer>
  );
}

interface AgentUsageFigure {
  readonly totalRuns: number;
  readonly currency: string | null;
  readonly estimate: {
    readonly from: string;
    readonly to: string;
    readonly runs: number;
    readonly nowCost: number;
    readonly thenCost: number;
    readonly delta: number;
    readonly currency: string | null;
  } | null;
}

/**
 * The page's one suggestion (ca-nhan-v4): when most runs use a higher reasoning level than "Vừa" and "Vừa" would have
 * cost less (`GET me/agentUsage?to=medium`, M13/M14), "Đổi về Vừa" sets the preference and says what it would have saved
 * over 30 days; a person who never ran an agent gets three sample questions instead. Both stay out when the figure
 * cannot be read.
 */
function AgentHint(): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const usage = useFigure<AgentUsageFigure>('me/agentUsage', {
    query: { to: 'medium' },
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!usage.data) return null;
  const { estimate } = usage.data;
  if (usage.data.totalRuns === 0)
    return (
      <Suggestion
        id='agent.new'
        headline={t('personal.me.agent.newHeadline')}
        effect={
          // Suggestion renders `effect` inside a <p>, so the samples are spans, never <ul>/<li> (hydration error).
          <span className='block'>
            {[1, 2, 3].map((index) => (
              <span key={index} className='block'>
                {t(`personal.me.agent.sample${index}`)}
              </span>
            ))}
          </span>
        }
        primary={{
          label: t('personal.me.agent.gotIt'),
          onClick: () => undefined,
        }}
      />
    );
  if (done) return <CalmLine>{t('personal.me.agent.changed')}</CalmLine>;
  if (!estimate || estimate.delta >= 0 || estimate.from === 'medium')
    return null;
  const money = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: estimate.currency ?? usage.data.currency ?? 'USD',
    maximumFractionDigits: 2,
  }).format(-estimate.delta);
  const change = (): void => {
    setBusy(true);
    api
      .request({
        path: 'agents/chatPreferences',
        method: 'PATCH',
        json: { effort: 'medium' },
      })
      .then(
        () => setDone(true),
        () =>
          toaster.show({ type: 'error', title: t('personal.agent.failed') }),
      )
      .finally(() => setBusy(false));
  };
  return (
    <Suggestion
      id={`agent.cost.${estimate.from}`}
      headline={t('personal.me.agent.costHeadline', {
        level: t(`personal.agent.effort.${estimate.from}`, {
          defaultValue: estimate.from,
        }),
        runs: estimate.runs,
      })}
      effect={t('personal.me.agent.costEffect', { saved: money })}
      primary={{
        label: t('personal.me.agent.switch'),
        busy,
        onClick: change,
      }}
    />
  );
}

function EffortField(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = useId();
  const [value, setValue] = useState<string | null>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    api.request<{ data: Preferences }>({ path: 'agents/chatPreferences' }).then(
      (result) => {
        if (active) setValue(result.data.effort);
      },
      () => {
        if (active) setValue(null);
      },
    );
    return () => {
      active = false;
    };
  }, [api]);
  const items = [
    { value: DEFAULT, label: t('personal.agent.effort.default') },
    ...PREFERRED_EFFORTS.map((effort) => ({
      value: effort,
      label: t(`personal.agent.effort.${effort}`, { defaultValue: effort }),
    })),
  ];
  const save = (next: string | null): void => {
    setSaving(true);
    api
      .request<{ data: Preferences }>({
        path: 'agents/chatPreferences',
        method: 'PATCH',
        json: { effort: next },
      })
      .then(
        (result) => {
          setValue(result.data.effort);
          toaster.show({ type: 'success', title: t('personal.agent.saved') });
        },
        () =>
          toaster.show({ type: 'error', title: t('personal.agent.failed') }),
      )
      .finally(() => setSaving(false));
  };
  return (
    <div className='flex flex-col gap-1.5'>
      <Label htmlFor={id} className='text-[13px] leading-5'>
        {t('personal.agent.effortLabel')}
      </Label>
      {value === undefined ? (
        <Skeleton className='h-9 w-full' />
      ) : (
        <Select
          items={items}
          value={value ?? DEFAULT}
          disabled={saving}
          onValueChange={(next) => {
            const effort = !next || next === DEFAULT ? null : next;
            if (effort !== value) save(effort);
          }}
        >
          <SelectTrigger id={id} className='w-full'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

interface Runner {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly version?: string | null;
  readonly ownerUserId: string | null;
  readonly trust: string;
}

/** The machines the person connected themselves; nothing at all when they connected none. */
function MyMachines({
  userId,
}: {
  readonly userId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useAgentsApi();
  const [mine, setMine] = useState<readonly Runner[]>([]);
  useEffect(() => {
    let active = true;
    (api.runners() as Promise<readonly Runner[]>).then(
      (runners) => {
        if (active)
          setMine(
            runners.filter(
              (runner) =>
                runner.ownerUserId === userId && runner.trust !== 'team',
            ),
          );
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [api, userId]);
  if (!mine.length) return null;
  return (
    <section className='overflow-hidden rounded-lg border bg-card'>
      <header className='flex min-h-12 items-center gap-3 border-b px-3 py-2'>
        <IconTile icon={Server} tone='teal' size={32} />
        <h2 className='text-sm font-semibold'>
          {t('personal.agent.machines')}
        </h2>
      </header>
      <ul>
        {mine.map((runner) => (
          <li
            key={runner.id}
            data-testid='me-runtime'
            className='flex min-h-[38px] items-center gap-3 border-b px-3 text-[13px] last:border-b-0 pointer-coarse:min-h-11'
          >
            <span className='min-w-0 flex-1 truncate text-sm font-medium'>
              {runner.name}
            </span>
            {runner.version ? (
              <span className='text-xs text-muted-foreground tabular-nums'>
                {runner.version}
              </span>
            ) : null}
            <span
              className={cn(
                'text-xs font-semibold',
                runner.status === 'online'
                  ? 'text-tone-green-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {t(`personal.agent.status.${runner.status}`, {
                defaultValue: runner.status,
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the person's own runs used in the last 30 days; nothing at all when they ran nothing. */
function MyUsage({ userId }: { readonly userId: string }): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const [totals, setTotals] = useState<{
    readonly runs: number;
    readonly tokens: number;
    readonly cost: Readonly<Record<string, number>> | null;
  }>();
  useEffect(() => {
    let active = true;
    api.usage({ groupBy: 'agent', userId }).then(
      (report) => {
        if (active)
          setTotals({
            runs: report.totals.runs,
            tokens: report.totals.inputTokens + report.totals.outputTokens,
            cost: report.totals.cost,
          });
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [api, userId]);
  if (!totals || totals.runs === 0) return null;
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { notation: 'compact' }).format(value);
  const figures: [string, string][] = [
    [
      t('personal.agent.runs'),
      new Intl.NumberFormat(i18n.language).format(totals.runs),
    ],
    [t('personal.agent.tokens'), number(totals.tokens)],
  ];
  const costs = Object.entries(totals.cost ?? {});
  if (costs.length)
    figures.push([
      t('personal.agent.cost'),
      costs
        .map(([currency, amount]) =>
          new Intl.NumberFormat(i18n.language, {
            style: 'currency',
            currency,
          }).format(amount),
        )
        .join(' + '),
    ]);
  return (
    <section className='flex flex-col gap-2 rounded-lg border bg-card p-3'>
      <h2 className='text-sm font-semibold'>{t('personal.agent.usage')}</h2>
      <dl className='grid grid-cols-3 gap-3'>
        {figures.map(([label, value]) => (
          <div key={label} className='flex min-w-0 flex-col'>
            <dt className='text-xs text-muted-foreground'>{label}</dt>
            <dd className='text-lg font-semibold tabular-nums'>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
