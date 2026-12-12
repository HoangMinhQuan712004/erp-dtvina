import { useAgentsApi } from '@nocobase/app-plugin-agents/client/kit';
import { useSetting } from '@nocobase/app-plugin-agents/client/chat';
import type {
  ModelUsageReport,
  UsageGroupBy,
  UsagePoint,
  UsageReport,
  UsageRow,
} from '@nocobase/app-plugin-agents/shared/reports';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';

import { CellStack, DataTable } from '#components/data-table';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import { usePageSearchParams } from '#hooks/use-page-search';

import {
  LoadError,
  LookCell,
  PlainEmpty,
  Section,
  TableSkeleton,
} from './bits.js';
import { toolLook } from './looks.js';
import { AiDeskFrame } from './frame.js';
import {
  BASE_GROUPS,
  TOTAL_TOKENS,
  chartValue,
  costGap,
  costOf,
  costText,
  dayText,
  durationText,
  fullDayText,
  niceTicks,
  presetRange,
  tickDigits,
  tokenText,
  toolTitle,
  type ChartMetric,
  type RangePreset,
} from './model.js';
import { PricesSheet } from './prices-sheet.js';
import { forgetAi, useLoad } from './use-load.js';

const PRESETS: readonly RangePreset[] = ['today', '7d', '30d', 'month', '90d'];
const ALL = '__all__';

/**
 * System settings → AI → Mức sử dụng (docs/design/lam-lai-ai-2.md, mục 7.2): one page, the toolbar filters, a chart of
 * the days, the totals table, and the price book in a drawer. It replaces the plugin's Usage page.
 */
export default function UsagePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useAgentsApi();
  const manage = useSetting('agents.prices', 'manage');
  const [params, setParams] = usePageSearchParams();
  const [metric, setMetric] = useState<ChartMetric>('cost');
  const [pricing, setPricing] = useState(false);

  const preset = (PRESETS as readonly string[]).includes(
    params.get('range') ?? '',
  )
    ? (params.get('range') as RangePreset)
    : '30d';
  const groupBy = (params.get('groupBy') as UsageGroupBy | null) ?? 'person';
  const agentId = params.get('agent') ?? undefined;
  const userId = params.get('user') ?? undefined;
  const range = useMemo(() => presetRange(preset), [preset]);
  const set = (key: string, value: string | null) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value && value !== ALL) next.set(key, value);
      else next.delete(key);
      return next;
    });

  const agents = useLoad('ai:agent-names', () => api.agentNames());
  const people = useLoad('ai:people', () => api.users());
  const report = useLoad<UsageReport>(
    `ai:usage:${range.from}:${range.to}:${groupBy}:${agentId ?? ''}:${userId ?? ''}`,
    () => api.usage({ ...range, groupBy, agentId, userId }),
  );
  const outside = useLoad<ModelUsageReport>(
    `ai:usage-models:${range.from}:${range.to}`,
    () => api.modelUsage(range),
  );
  const prices = useLoad('ai:prices', () => api.prices());
  const subscriptionTools = new Set(prices.data?.subscriptions ?? []);

  const data = report.data;
  const locale = i18n.language;
  const groups: readonly UsageGroupBy[] = BASE_GROUPS;

  const columns: ColumnDef<UsageRow>[] = [
    {
      id: 'name',
      header: t(`aiDesk.usage.groups.${groupBy}`),
      accessorFn: (row) => row.name ?? row.key,
      meta: { wrap: true, minWidth: 180 },
      cell: ({ row }) =>
        groupBy === 'tool' ? (
          <LookCell
            look={toolLook(row.original.key)}
            primary={toolTitle(row.original.name ?? row.original.key)}
          />
        ) : (
          <CellStack
            wrap
            primary={
              groupBy === 'day'
                ? fullDayText(row.original.key)
                : (row.original.name ?? row.original.key)
            }
          />
        ),
    },
    {
      id: 'runs',
      header: t('aiDesk.usage.columns.runs'),
      accessorFn: (row) => row.runs,
      meta: { fitWidth: 90, align: 'end' },
      cell: ({ row }) =>
        new Intl.NumberFormat(locale).format(row.original.runs),
    },
    {
      id: 'tokens',
      header: t('aiDesk.usage.columns.tokens'),
      accessorFn: (row) => TOTAL_TOKENS(row),
      meta: { autoHide: 2, fitWidth: 120, align: 'end' },
      cell: ({ row }) => tokenText(TOTAL_TOKENS(row.original), locale),
    },
    {
      id: 'time',
      header: t('aiDesk.usage.columns.time'),
      accessorFn: (row) => row.durationMs,
      meta: { autoHide: 3, fitWidth: 120, align: 'end' },
      cell: ({ row }) => durationText(row.original.durationMs, locale),
    },
    {
      id: 'cost',
      header: t('aiDesk.usage.columns.cost'),
      accessorFn: (row) => costOf(row.cost)?.amount ?? 0,
      meta: { fitWidth: 140, align: 'end' },
      cell: ({ row }) => {
        const text = costText(row.original.cost, locale);
        if (text) return text;
        const gap = costGap(row.original, subscriptionTools.size > 0);
        return gap ? (
          <span className='text-muted-foreground'>
            {t(`aiDesk.usage.gap.${gap}`)}
          </span>
        ) : (
          '-'
        );
      },
    },
  ];

  const totalCost = data ? costText(data.totals.cost, locale) : null;

  return (
    <AiDeskFrame>
      <>
        <div
          className='flex flex-wrap items-center gap-2'
          data-testid='ai-usage-toolbar'
        >
          <Select
            items={PRESETS.map((value) => ({
              value,
              label: t(`aiDesk.usage.range.${value}`),
            }))}
            value={preset}
            onValueChange={(next) => next && set('range', String(next))}
          >
            <SelectTrigger
              className='w-40'
              aria-label={t('aiDesk.usage.rangeLabel')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRESETS.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`aiDesk.usage.range.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(agents.data?.length ?? 0) > 0 ? (
            <Select
              items={[
                { value: ALL, label: t('aiDesk.usage.allAgents') },
                ...(agents.data ?? []).map((agent) => ({
                  value: agent.id,
                  label: agent.name,
                })),
              ]}
              value={agentId ?? ALL}
              onValueChange={(next) => next && set('agent', String(next))}
            >
              <SelectTrigger
                className='w-44'
                aria-label={t('aiDesk.usage.agent')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {t('aiDesk.usage.allAgents')}
                </SelectItem>
                {(agents.data ?? []).map((agent) => (
                  <SelectItem key={agent.id} value={agent.id}>
                    {agent.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {(people.data?.length ?? 0) > 0 ? (
            <Select
              items={[
                { value: ALL, label: t('aiDesk.usage.allPeople') },
                ...(people.data ?? []).map((person) => ({
                  value: person.id,
                  label: person.name,
                })),
              ]}
              value={userId ?? ALL}
              onValueChange={(next) => next && set('user', String(next))}
            >
              <SelectTrigger
                className='w-44'
                aria-label={t('aiDesk.usage.person')}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  {t('aiDesk.usage.allPeople')}
                </SelectItem>
                {(people.data ?? []).map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <span className='flex-1' />
          <Button variant='outline' onClick={() => setPricing(true)}>
            {t('aiDesk.prices.open')}
          </Button>
        </div>

        <LoadError error={report.error} retry={report.reload} />
        {!data && !report.error ? <TableSkeleton rows={3} /> : null}
        {data && data.totals.runs === 0 && data.rows.length === 0 ? (
          // Nothing used in the range: one empty state, not an empty chart, a zero total and an empty table.
          <PlainEmpty title={t('aiDesk.usage.emptyTitle')} />
        ) : data ? (
          <>
            <section
              className='flex flex-col gap-3'
              data-testid='ai-usage-chart'
            >
              <div className='flex flex-wrap items-center gap-3'>
                <div className='min-w-0 flex-1'>
                  <p className='text-2xl font-semibold'>
                    {totalCost ?? tokenText(TOTAL_TOKENS(data.totals), locale)}
                  </p>
                  <p className='text-sm text-muted-foreground'>
                    {t('aiDesk.usage.summary', {
                      runs: new Intl.NumberFormat(locale).format(
                        data.totals.runs,
                      ),
                      tokens: tokenText(TOTAL_TOKENS(data.totals), locale),
                    })}
                  </p>
                </div>
                <ToggleGroup
                  value={[metric]}
                  onValueChange={(next) =>
                    next[0] && setMetric(next[0] as ChartMetric)
                  }
                  variant='outline'
                  className='w-fit rounded-lg'
                >
                  <ToggleGroupItem value='cost' className='rounded-md'>
                    {t('aiDesk.usage.metric.cost')}
                  </ToggleGroupItem>
                  <ToggleGroupItem value='tokens' className='rounded-md'>
                    {t('aiDesk.usage.metric.tokens')}
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              <DayChart points={data.daily} metric={metric} locale={locale} />
            </section>

            <Section
              title={t('aiDesk.usage.tableTitle')}
              testId='ai-usage-table'
              actions={
                <Select
                  items={groups.map((group) => ({
                    value: group,
                    label: t(`aiDesk.usage.groups.${group}`),
                  }))}
                  value={groupBy}
                  onValueChange={(next) => next && set('groupBy', String(next))}
                >
                  <SelectTrigger
                    className='w-36'
                    aria-label={t('aiDesk.usage.tableTitle')}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {groups.map((group) => (
                      <SelectItem key={group} value={group}>
                        {t(`aiDesk.usage.groups.${group}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            >
              {data.rows.length === 0 ? (
                <PlainEmpty title={t('aiDesk.usage.emptyTitle')} />
              ) : (
                <DataTable<UsageRow>
                  tableId={null}
                  columns={columns}
                  data={[...data.rows]}
                  getRowId={(row) => row.key}
                  pagination={false}
                  renderCard={(row) => (
                    <div className='flex items-start justify-between gap-3 rounded-lg border p-3 text-sm'>
                      <span className='min-w-0 font-medium'>
                        {row.original.name ?? row.original.key}
                      </span>
                      <span className='text-right'>
                        {costText(row.original.cost, locale) ??
                          tokenText(TOTAL_TOKENS(row.original), locale)}
                      </span>
                    </div>
                  )}
                />
              )}
              {data.unpricedModels.length > 0 ? (
                <p className='text-sm text-muted-foreground'>
                  {t('aiDesk.usage.unpriced', {
                    models: data.unpricedModels.join(', '),
                  })}
                </p>
              ) : null}
            </Section>
          </>
        ) : null}

        {outside.data && outside.data.rows.length > 0 ? (
          <Section
            title={t('aiDesk.usage.outsideTitle')}
            testId='ai-usage-outside'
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
          prices.reload();
        }}
      />
    </AiDeskFrame>
  );
}

/** One bar per day on an SVG that scales to its box, so it reads at 390 as well as at 1440. */
function DayChart({
  points,
  metric,
  locale,
}: {
  readonly points: readonly UsagePoint[];
  readonly metric: ChartMetric;
  readonly locale: string;
}): ReactElement {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  // The chart is drawn at the width of its box, so its text keeps one size from 390 to 1440.
  useEffect(() => {
    const node = boxRef.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  const values = points.map((point) => chartValue(point, metric));
  const max = Math.max(0, ...values);
  if (points.length === 0 || max === 0)
    return <PlainEmpty title={t('aiDesk.usage.chartEmpty')} />;
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] ?? 1;
  const digits = tickDigits(ticks);
  const unit = costOf(
    points.find((point) => costOf(point.cost))?.cost,
  )?.currency;
  const label = (value: number) =>
    metric === 'tokens'
      ? tokenText(value, locale)
      : new Intl.NumberFormat(locale, {
          style: 'currency',
          currency: unit ?? 'USD',
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(value);
  const W = width;
  const H = 220;
  const left = metric === 'tokens' ? 56 : 72;
  const bottom = 24;
  const innerW = W - left - 8;
  const innerH = H - bottom - 8;
  const slot = innerW / points.length;
  const every = Math.max(
    1,
    Math.ceil(points.length / Math.max(2, Math.floor(innerW / 64))),
  );
  return (
    <div
      ref={boxRef}
      className='relative'
      role='img'
      aria-label={t('aiDesk.usage.chartLabel')}
    >
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className='block'>
        {ticks.map((tick) => {
          const y = 8 + innerH - (tick / top) * innerH;
          return (
            <g key={tick}>
              <line
                x1={left}
                x2={W - 8}
                y1={y}
                y2={y}
                className='stroke-border'
              />
              <text
                x={left - 6}
                y={y + 4}
                textAnchor='end'
                className='fill-muted-foreground text-[11px]'
              >
                {label(tick)}
              </text>
            </g>
          );
        })}
        {points.map((point, index) => {
          const value = values[index] ?? 0;
          const height = (value / top) * innerH;
          const x = left + index * slot + slot * 0.15;
          return (
            <g
              key={point.day}
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover(null)}
            >
              <rect
                x={left + index * slot}
                y={8}
                width={slot}
                height={innerH}
                fill='transparent'
              />
              <rect
                x={x}
                y={8 + innerH - height}
                width={slot * 0.7}
                height={height}
                rx={2}
                className={hover === index ? 'fill-primary' : 'fill-primary/70'}
              />
              {index % every === 0 ? (
                <text
                  x={left + index * slot + slot / 2}
                  y={H - 6}
                  textAnchor='middle'
                  className='fill-muted-foreground text-[11px]'
                >
                  {dayText(point.day)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      {hover !== null && points[hover] ? (
        <div className='pointer-events-none absolute top-0 right-0 rounded-md border bg-popover px-2 py-1 text-sm shadow-sm'>
          {fullDayText(points[hover].day)}: {label(values[hover] ?? 0)}
        </div>
      ) : null}
    </div>
  );
}
