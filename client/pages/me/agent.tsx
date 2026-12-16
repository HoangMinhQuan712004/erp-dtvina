import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { DefaultAgentPreference } from '@nocobase/app-plugin-agents/client/profile';
import { PREFERRED_EFFORTS } from '@nocobase/app-plugin-agents/shared/agents';
import { useTranslation } from '@nocobase/i18n/client';
import { Laptop } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { useFeatureOff } from '#lib/features';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import { Skeleton } from '#components/ui/skeleton';
import {
  CalmLine,
  ScopeChip,
  SectionTitle,
  Suggestion,
  TitleWithScope,
} from './parts.js';
import { useFigure } from './use-figure.js';

/**
 * Personal settings › Agent (docs/design/vong-2-ca-nhan.md). It replaces the agents plugin's page at the same route
 * (`@nocobase/app-plugin-agents:agentPreferences`). What a person does here: choose which agent their new
 * conversations go to, choose how hard it thinks, and, only when they added any, see their own machines and what their
 * runs used in 30 days. The agent picker is the plugin's own `DefaultAgentPreference`; the effort uses the same
 * `/api/agents/chatPreferences`.
 */

interface Preferences {
  readonly defaultAgentId: string | null;
  readonly effort: string | null;
}

export default function AgentPreferencesPage(): ReactElement {
  const { t } = useTranslation();
  const { session } = useAuthentication();
  const userId = session?.user.id ?? null;
  // One read feeds both the suggestion (`to=medium` adds the estimate) and the right column's 30 days.
  const usage = useFigure<AgentUsageFigure>('me/agentUsage', {
    query: { to: 'medium' },
  });
  // Without any run there is nothing to show on the right (ca-nhan-v4, 07-agent): the column is not drawn, no zeros.
  const showUsage = !!usage.data && usage.data.totalRuns > 0;
  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.agent.title')}
            scope={<ScopeChip rule={t('personal.me.agent.scopeRule')} />}
          />
        }
        description={t('personal.me.agent.lead')}
      />
      <AgentHint usage={usage.data} />
      {/* The drawing (ca-nhan-v4, 07-agent): the settings on the left, "30 ngày của bạn" on the right; one column under 768px. */}
      <div
        className={
          showUsage
            ? 'grid items-start gap-x-6 gap-y-5 md:grid-cols-2'
            : 'grid items-start gap-y-5'
        }
      >
        <section className='flex min-w-0 flex-col gap-2'>
          <SectionTitle>{t('personal.me.agent.settings')}</SectionTitle>
          <div className='bg-card divide-y overflow-hidden rounded-xl border'>
            <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3'>
              <div className='min-w-0 flex-1 basis-56'>
                <h3 className='text-14 font-semibold'>
                  {t('personal.me.agent.chatTitle')}
                </h3>
                <p className='text-13 text-muted-foreground'>
                  {t('personal.me.agent.chatHint')}
                </p>
              </div>
              {/* The plugin draws its own label above the select; our row already has the title, so it stays for screen readers only. */}
              <div className='min-w-0 basis-64 max-md:basis-full [&_label]:sr-only [&_[data-slot=dropdown-menu-trigger]]:pointer-coarse:min-h-11'>
                <DefaultAgentPreference />
              </div>
            </div>
            <EffortField />
            {userId ? <MyMachines userId={userId} /> : null}
          </div>
        </section>
        {showUsage && usage.data ? <MyUsage usage={usage.data} /> : null}
      </div>
    </PageContainer>
  );
}

interface AgentUsageFigure {
  readonly days: readonly {
    readonly day: string;
    readonly runs: number;
    readonly cost: number;
  }[];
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
function AgentHint({
  usage,
}: {
  readonly usage: AgentUsageFigure | null | undefined;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const noAccounting = useFeatureOff('accounting');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!usage) return null;
  const { estimate } = usage;
  if (usage.totalRuns === 0)
    return (
      <Suggestion
        id='agent.new'
        headline={t('personal.me.agent.newHeadline')}
        effect={
          // Suggestion renders `effect` inside a <p>, so the samples are spans, never <ul>/<li> (hydration error).
          <span className='block'>
            {(noAccounting
              ? ['sample1Plain', 'sample3']
              : ['sample1', 'sample2', 'sample3']
            ).map((key) => (
              <span key={key} className='block'>
                {t(`personal.me.agent.${key}`)}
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
    currency: estimate.currency ?? usage.currency ?? 'USD',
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

/** The levels the segmented control offers, as the drawing: the agent's own (null), then four named ones. */
const EFFORT_CHOICES = ['low', 'medium', 'high', 'xhigh'] as const;
const OWN = 'default';

function EffortField(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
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
  const name = (effort: string): string =>
    t(`personal.agent.effort.${effort}`, { defaultValue: effort });
  // A level saved earlier that is not among the four (Tắt, Tối thiểu, Tối đa…) stays visible and selectable.
  const extra =
    value && !(EFFORT_CHOICES as readonly string[]).includes(value)
      ? [value]
      : [];
  const options = [
    { value: OWN, label: t('personal.agent.effort.default') },
    ...PREFERRED_EFFORTS.filter(
      (effort) =>
        (EFFORT_CHOICES as readonly string[]).includes(effort) ||
        extra.includes(effort),
    ).map((effort) => ({ value: effort, label: name(effort) })),
  ];
  return (
    <div className='flex flex-col gap-2 px-4 py-3'>
      <div>
        <h3 className='text-14 font-semibold'>
          {t('personal.agent.effortLabel')}
        </h3>
        <p className='text-13 text-muted-foreground'>
          {t('personal.me.agent.effortHint')}
        </p>
      </div>
      {value === undefined ? (
        <Skeleton className='h-9 w-full max-w-md' />
      ) : (
        <SegmentedButtons
          ariaLabel={t('personal.agent.effortLabel')}
          value={value ?? OWN}
          disabled={saving}
          options={options}
          onChange={(next) => {
            const effort = next === OWN ? null : next;
            if (effort !== value) save(effort);
          }}
        />
      )}
    </div>
  );
}

interface Runner {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly version?: string | null;
  readonly lastSeenAt?: string | null;
  readonly ownerUserId: string | null;
  readonly trust: string;
}

/** The machines the person connected themselves, as rows of the settings card; nothing at all when they connected none. */
function MyMachines({
  userId,
}: {
  readonly userId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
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
    <>
      {mine.map((runner) => (
        <div
          key={runner.id}
          data-testid='me-runtime'
          className='flex min-h-14 items-center gap-3 px-4 py-3'
        >
          <IconTile icon={Laptop} tone='green' size={32} />
          <div className='min-w-0 flex-1'>
            <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
              <span className='text-14 min-w-0 font-semibold break-words'>
                {runner.name}
              </span>
              <StatusBadge
                tone={runner.status === 'online' ? 'success' : 'neutral'}
                size='sm'
              >
                {t(`personal.agent.status.${runner.status}`, {
                  defaultValue: runner.status,
                })}
              </StatusBadge>
            </div>
            <p className='text-13 text-muted-foreground'>
              {runner.lastSeenAt
                ? t('personal.me.agent.machineSeen', {
                    time: new Date(runner.lastSeenAt).toLocaleTimeString(
                      i18n.language,
                      { hour: '2-digit', minute: '2-digit' },
                    ),
                  })
                : t('personal.me.agent.machine')}
            </p>
          </div>
        </div>
      ))}
    </>
  );
}

/** "30 ngày của bạn": runs, cost and a bar a day (M13); drawn only when the person ran an agent at least once. */
function MyUsage({
  usage,
}: {
  readonly usage: AgentUsageFigure;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const cost = usage.days.reduce((sum, day) => sum + day.cost, 0);
  const peak = Math.max(1, ...usage.days.map((day) => day.runs));
  const money = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: usage.currency ?? 'USD',
    maximumFractionDigits: usage.currency === 'VND' ? 0 : 2,
  }).format(cost);
  const first = usage.days[0]?.day;
  const shortDay = (day: string): string =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'UTC',
    });
  return (
    <section className='flex min-w-0 flex-col gap-2'>
      <SectionTitle>{t('personal.me.agent.last30')}</SectionTitle>
      <div className='bg-card flex flex-wrap items-end gap-x-6 gap-y-4 rounded-xl border px-4 py-4'>
        <dl className='flex gap-6'>
          <div className='flex flex-col'>
            <dd className='text-20 font-semibold tabular-nums'>
              {new Intl.NumberFormat(i18n.language).format(usage.totalRuns)}
            </dd>
            <dt className='text-13 text-muted-foreground'>
              {t('personal.me.agent.runsUnit')}
            </dt>
          </div>
          {/* A cost is shown only when some run had a price: unpriced runs add nothing, so zero would be a made-up figure. */}
          {cost > 0 ? (
            <div className='flex flex-col'>
              <dd className='text-20 font-semibold tabular-nums'>{money}</dd>
              <dt className='text-13 text-muted-foreground'>
                {t('personal.me.agent.costUnit')}
              </dt>
            </div>
          ) : null}
        </dl>
        <div className='min-w-48 flex-1'>
          <div
            role='img'
            aria-label={t('personal.me.agent.chartLabel', {
              runs: usage.totalRuns,
            })}
            className='flex h-12 items-end gap-0.5'
          >
            {usage.days.map((day) => (
              <span
                key={day.day}
                title={`${shortDay(day.day)}: ${day.runs}`}
                className={
                  day.runs > 0
                    ? 'bg-primary min-w-0 flex-1 rounded-t-sm'
                    : 'bg-border min-w-0 flex-1'
                }
                style={{
                  height:
                    day.runs > 0
                      ? `${Math.max(8, (day.runs / peak) * 100)}%`
                      : 2,
                }}
              />
            ))}
          </div>
          <div className='text-12 text-muted-foreground mt-1 flex justify-between'>
            <span>{first ? shortDay(first) : ''}</span>
            <span>{t('personal.me.agent.today')}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
