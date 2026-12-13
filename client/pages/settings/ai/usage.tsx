import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import type {
  ModelUsageReport,
  UsageGroupBy,
  UsageReport,
  UsageRow,
} from '@nocobase/app-plugin-agents/shared/reports';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BarChart3Icon,
  BotIcon,
  ClockIcon,
  CoinsIcon,
  CpuIcon,
  MessageSquareIcon,
  TagIcon,
  UserIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import { SegmentedButtons } from '#components/segmented-buttons';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { usePageSearchParams } from '#hooks/use-page-search';

import { LoadError, PlainEmpty, Section, TableSkeleton } from './bits.js';
import { AiDeskFrame } from './frame.js';
import {
  TOTAL_TOKENS,
  USAGE_RANGES,
  USAGE_VIEWS,
  averageDurationMs,
  chartValue,
  costGap,
  costOf,
  costText,
  durationText,
  isoDay,
  presetRange,
  previousRange,
  stackKeys,
  tokenText,
  unpricedRuns,
  type ChartMetric,
  type RangePreset,
} from './model.js';
import { PricesSheet } from './prices-sheet.js';
import { DayChart } from './usage-chart.js';
import { UsageTable } from './usage-table.js';
import { forgetAi, useLoad } from './use-load.js';

const ALL = '__all__';
const SLOT_SWATCH = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3'] as const;

/**
 * System settings → AI → Mức sử dụng (vong-3/tinh-trang-ai v3): one filter row (range, agent, person, "Xem theo", Bảng
 * giá), four totals with a line of context each, the chart of the whole range split by agent, then the table with a
 * share bar. The price book opens in a drawer. It replaces the plugin's Usage page.
 *
 * Only what the reporting service answers is shown: the chart is cost or tokens per day (the service has no runs per
 * day), a total's "before" line reads the report of the span right before, and a person's row has no department line
 * (the people directory holds names only). A figure the service does not give is left out, never filled in.
 */
export default function UsagePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const manage = useSetting('agents.prices', 'manage');
  const [params, setParams] = usePageSearchParams();
  const [metric, setMetric] = useState<ChartMetric>('cost');
  const [pricing, setPricing] = useState(false);

  const asked = params.get('range') ?? '';
  const preset: RangePreset = (USAGE_RANGES as readonly string[]).includes(
    asked,
  )
    ? (asked as RangePreset)
    : 'month';
  const askedView = params.get('groupBy') ?? '';
  const groupBy: UsageGroupBy = (USAGE_VIEWS as readonly string[]).includes(
    askedView,
  )
    ? (askedView as UsageGroupBy)
    : 'person';
  const agentId = params.get('agent') ?? undefined;
  const userId = params.get('user') ?? undefined;
  const range = useMemo(() => presetRange(preset), [preset]);
  const before = useMemo(() => previousRange(preset, range), [preset, range]);
  const set = (key: string, value: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value && value !== ALL) next.set(key, value);
      else next.delete(key);
      return next;
    });

  const agents = useLoad('ai:agent-names', () => api.agentNames());
  const people = useLoad('ai:people', () => api.users());
  const filterKey = `${agentId ?? ''}:${userId ?? ''}`;
  const report = useLoad<UsageReport>(
    `ai:usage:${range.from}:${range.to}:${groupBy}:${filterKey}`,
    () => api.usage({ ...range, groupBy, agentId, userId }),
  );
  // The chart is always split by agent, whatever the table is viewed by; the same filters apply.
  const chart = useLoad<UsageReport>(
    `ai:usage-chart:${range.from}:${range.to}:${filterKey}`,
    () =>
      api.usage({ ...range, groupBy: 'agent', series: true, agentId, userId }),
  );
  const previous = useLoad<UsageReport>(
    `ai:usage-before:${before.from}:${before.to}:${filterKey}`,
    () =>
      api.usage({
        from: before.from,
        to: before.to,
        groupBy: 'agent',
        agentId,
        userId,
      }),
  );
  const outside = useLoad<ModelUsageReport>(
    `ai:usage-models:${range.from}:${range.to}`,
    () => api.modelUsage(range),
  );
  const prices = useLoad('ai:prices', () => api.prices());
  const onPlan = (prices.data?.subscriptions ?? []).length > 0;

  const data = report.data;
  const locale = i18n.language;
  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  const costOrGap = (
    row: Pick<UsageRow, 'cost' | 'runs' | 'pricedRuns'>,
  ): string => {
    const text = costText(row.cost, locale);
    if (text) return text;
    const gap = costGap(row, onPlan);
    return gap ? t(`aiDesk.usage.gap.${gap}`) : '-';
  };

  // The share bar counts money when any row has a price, tokens otherwise.
  const byMoney = (data?.rows ?? []).some((row) => costOf(row.cost));
  const valueOf = (row: UsageRow): number =>
    byMoney ? (costOf(row.cost)?.amount ?? 0) : TOTAL_TOKENS(row);
  const grand = (data?.rows ?? []).reduce((sum, row) => sum + valueOf(row), 0);
  const empty = Boolean(
    data && data.totals.runs === 0 && data.rows.length === 0,
  );

  const stack = useMemo(
    () => (chart.data ? stackKeys(chart.data.rows) : undefined),
    [chart.data],
  );
  const hasSeries = (chart.data?.daily ?? []).some((point) => point.series);
  const [today] = useState(() => isoDay(new Date()));
  const todayPoint = chart.data?.daily.find((point) => point.day === today);
  const chartLabel = (value: number): string =>
    metric === 'tokens'
      ? tokenText(value, locale)
      : (costText(
          { [costOf(chart.data?.totals.cost)?.currency ?? 'USD']: value },
          locale,
        ) ?? '-');

  // The line under a total: what the reporting service gives, nothing else.
  const comparison = (
    value: (report: UsageReport) => string,
  ): string | undefined => {
    if (!previous.data) return undefined;
    const text = value(previous.data);
    return before.month !== undefined
      ? t('aiDesk.usage.hint.prevMonth', { month: before.month, value: text })
      : t('aiDesk.usage.hint.prev', { value: text });
  };
  const unpriced = data ? unpricedRuns(data.totals) : 0;
  const average = data ? averageDurationMs(data.totals) : null;

  const filter = (
    icon: ReactNode,
    key: 'agent' | 'user',
    current: string | undefined,
    allLabel: string,
    aria: string,
    items: readonly { id: string; name: string }[],
    width: string,
  ) =>
    items.length > 0 ? (
      <Select
        items={[
          { value: ALL, label: allLabel },
          ...items.map((item) => ({ value: item.id, label: item.name })),
        ]}
        value={current ?? ALL}
        onValueChange={(next) => next && set(key, String(next))}
      >
        <SelectTrigger className={width} aria-label={aria}>
          <span className='flex min-w-0 items-center gap-2'>
            <span className='text-muted-foreground'>{icon}</span>
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {items.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : null;

  return (
    <AiDeskFrame>
      <>
        <div
          className='flex flex-wrap items-center gap-2'
          data-testid='ai-usage-toolbar'
        >
          <SegmentedButtons
            value={preset}
            ariaLabel={t('aiDesk.usage.rangeLabel')}
            onChange={(next) => set('range', next)}
            options={USAGE_RANGES.map((value) => ({
              value,
              label: t(`aiDesk.usage.tab.${value}`),
            }))}
          />
          {filter(
            <BotIcon className='size-4' />,
            'agent',
            agentId,
            t('aiDesk.usage.allAgents'),
            t('aiDesk.usage.agent'),
            agents.data ?? [],
            'w-44',
          )}
          {filter(
            <UserIcon className='size-4' />,
            'user',
            userId,
            t('aiDesk.usage.allPeople'),
            t('aiDesk.usage.person'),
            people.data ?? [],
            'w-44',
          )}
          <span
            className='flex items-center gap-2'
            data-testid='ai-usage-group'
          >
            <span className='text-sm text-muted-foreground'>
              {t('aiDesk.usage.viewBy')}
            </span>
            <SegmentedButtons
              value={groupBy}
              ariaLabel={t('aiDesk.usage.viewBy')}
              onChange={(next) => set('groupBy', next)}
              options={USAGE_VIEWS.map((value) => ({
                value,
                label: t(`aiDesk.usage.view.${value}`),
              }))}
            />
          </span>
          <span className='hidden flex-1 lg:block' />
          <Button variant='outline' onClick={() => setPricing(true)}>
            <TagIcon aria-hidden />
            {t('aiDesk.prices.open')}
          </Button>
        </div>

        <LoadError error={report.error} retry={report.reload} />
        {!data && !report.error ? <TableSkeleton rows={4} /> : null}
        {empty ? (
          <PlainEmpty
            title={t('aiDesk.usage.emptyTitle')}
            icon={BarChart3Icon}
            tone='blue'
          />
        ) : data ? (
          <>
            <div
              className='grid grid-cols-2 gap-3 lg:grid-cols-4'
              data-testid='ai-usage-totals'
            >
              <Total
                icon={MessageSquareIcon}
                tone='blue'
                label={t('aiDesk.usage.kpi.runs')}
                value={number(data.totals.runs)}
                hint={comparison((r) => number(r.totals.runs))}
              />
              <Total
                icon={WalletIcon}
                tone='amber'
                label={t('aiDesk.usage.kpi.cost')}
                value={costOrGap(data.totals)}
                hint={
                  unpriced > 0
                    ? t(
                        onPlan
                          ? 'aiDesk.usage.hint.plan'
                          : 'aiDesk.usage.hint.unpriced',
                        { count: unpriced },
                      )
                    : undefined
                }
              />
              <Total
                icon={CoinsIcon}
                tone='violet'
                label={t('aiDesk.usage.kpi.tokens')}
                value={tokenText(TOTAL_TOKENS(data.totals), locale)}
                hint={t('aiDesk.usage.hint.tokens', {
                  input: tokenText(data.totals.inputTokens, locale),
                  output: tokenText(data.totals.outputTokens, locale),
                })}
              />
              <Total
                icon={ClockIcon}
                tone='green'
                label={t('aiDesk.usage.kpi.time')}
                value={average === null ? '-' : durationText(average, locale)}
                hint={t('aiDesk.usage.hint.time', {
                  total: durationText(data.totals.durationMs, locale),
                })}
              />
            </div>

            <section
              className='flex flex-col gap-3 rounded-lg border p-4'
              data-testid='ai-usage-chart'
            >
              <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2'>
                <h2 className='text-[16px] font-semibold'>
                  {t(`aiDesk.usage.chartTitle.${metric}`)}
                </h2>
                {hasSeries && stack ? (
                  <ul className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground'>
                    {stack.named.map((item, index) => (
                      <li key={item.key} className='flex items-center gap-1.5'>
                        <span
                          aria-hidden
                          className={`size-2.5 rounded-sm ${SLOT_SWATCH[index]}`}
                        />
                        {item.name}
                      </li>
                    ))}
                    {stack.hasOther || stack.named.length === 0 ? (
                      <li className='flex items-center gap-1.5'>
                        <span
                          aria-hidden
                          className={`size-2.5 rounded-sm ${SLOT_SWATCH[2]}`}
                        />
                        {t('aiDesk.usage.otherAgents')}
                      </li>
                    ) : null}
                  </ul>
                ) : null}
                <span className='ml-auto flex flex-wrap items-center gap-x-4 gap-y-2'>
                  {todayPoint ? (
                    <span className='text-xs text-muted-foreground tabular-nums'>
                      {t('aiDesk.usage.today', {
                        day: `${today.slice(8, 10)}/${today.slice(5, 7)}`,
                        value: chartLabel(chartValue(todayPoint, metric)),
                      })}
                    </span>
                  ) : null}
                  <SegmentedButtons
                    value={metric}
                    ariaLabel={t('aiDesk.usage.byDay')}
                    onChange={setMetric}
                    options={[
                      { value: 'cost', label: t('aiDesk.usage.metric.cost') },
                      {
                        value: 'tokens',
                        label: t('aiDesk.usage.metric.tokens'),
                      },
                    ]}
                  />
                </span>
              </div>
              {chart.data ? (
                <DayChart
                  points={chart.data.daily}
                  range={range}
                  metric={metric}
                  locale={locale}
                  stack={hasSeries ? stack : undefined}
                />
              ) : (
                <TableSkeleton rows={2} />
              )}
            </section>

            <section
              className='flex flex-col gap-2'
              data-testid='ai-usage-table'
            >
              {data.rows.length === 0 ? (
                <PlainEmpty
                  title={t('aiDesk.usage.emptyTitle')}
                  icon={BarChart3Icon}
                  tone='blue'
                />
              ) : (
                <UsageTable
                  rows={data.rows}
                  groupBy={groupBy}
                  locale={locale}
                  grand={grand}
                  byMoney={byMoney}
                  valueOf={valueOf}
                  costOrGap={costOrGap}
                />
              )}
              {data.unpricedModels.length > 0 ? (
                <p className='flex items-center gap-2 text-sm text-muted-foreground'>
                  <TagIcon className='size-4 text-tone-amber' aria-hidden />
                  {t('aiDesk.usage.unpriced', {
                    models: data.unpricedModels.join(', '),
                  })}
                </p>
              ) : null}
            </section>
          </>
        ) : null}

        {outside.data && outside.data.rows.length > 0 ? (
          <Section
            title={t('aiDesk.usage.outsideTitle')}
            testId='ai-usage-outside'
            icon={CpuIcon}
            tone='violet'
          >
            <ul className='flex flex-col divide-y rounded-lg border text-sm'>
              {outside.data.rows.map((row) => (
                <li
                  key={`${row.purpose}:${row.source}:${row.modelService}:${row.model}`}
                  className='flex items-center gap-3 px-3 py-2'
                >
                  <span className='min-w-0 flex-1 truncate'>
                    {t(`aiDesk.usage.purpose.${row.purpose}`)} {row.model}
                  </span>
                  <span className='shrink-0 text-muted-foreground'>
                    {t('aiDesk.usage.calls', { count: row.calls })}
                  </span>
                  <span className='w-28 shrink-0 text-right'>
                    {costText(row.cost, locale) ??
                      tokenText(row.inputTokens + row.outputTokens, locale)}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </>
      <PricesSheet
        open={pricing}
        canManage={manage}
        onClose={() => setPricing(false)}
        onSaved={() => {
          forgetAi('ai:');
          report.reload();
          chart.reload();
          previous.reload();
          prices.reload();
        }}
      />
    </AiDeskFrame>
  );
}

/** One total: its own icon tile and colour, the label, the number, and one line of context when there is one. */
function Total({
  icon,
  tone,
  label,
  value,
  hint,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}): ReactElement {
  return (
    <div className='flex min-w-0 items-start gap-3 rounded-lg border p-3'>
      <IconTile icon={icon} tone={tone} size={32} />
      <div className='min-w-0'>
        <p className='text-sm text-muted-foreground'>{label}</p>
        <p className='text-[16px] font-semibold whitespace-nowrap tabular-nums sm:text-xl'>
          {value}
        </p>
        {hint ? (
          <p className='text-xs text-muted-foreground tabular-nums'>{hint}</p>
        ) : null}
      </div>
    </div>
  );
}
