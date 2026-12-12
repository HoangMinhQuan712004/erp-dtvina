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
  CalendarDaysIcon,
  ClockIcon,
  CoinsIcon,
  CpuIcon,
  LayersIcon,
  PlayIcon,
  ShapesIcon,
  TagIcon,
  UserIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import { SegmentedButtons } from '#components/segmented-buttons';
import { toneOf, type Tone } from '#components/tone';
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
import { toolLook } from './looks.js';
import { AiDeskFrame } from './frame.js';
import {
  BASE_GROUPS,
  TOTAL_TOKENS,
  costGap,
  costOf,
  costText,
  durationText,
  fullDayText,
  presetRange,
  tokenText,
  toolTitle,
  type ChartMetric,
  type RangePreset,
} from './model.js';
import { PricesSheet } from './prices-sheet.js';
import { DayChart } from './usage-chart.js';
import { forgetAi, useLoad } from './use-load.js';

const PRESETS: readonly RangePreset[] = ['today', '7d', '30d', 'month', '90d'];
const ALL = '__all__';

/** The icon and tone a row of the table wears, by what the table is grouped by. */
function groupLook(
  groupBy: UsageGroupBy,
  key: string,
): { icon: LucideIcon; tone: Tone } {
  switch (groupBy) {
    case 'tool':
      return toolLook(key);
    case 'agent':
      return { icon: BotIcon, tone: toneOf(key) };
    case 'day':
      return { icon: CalendarDaysIcon, tone: 'cyan' };
    case 'model':
      return { icon: CpuIcon, tone: 'violet' };
    case 'type':
      return { icon: TagIcon, tone: 'amber' };
    case 'person':
      return { icon: UserIcon, tone: toneOf(key) };
    default:
      return { icon: ShapesIcon, tone: toneOf(key) };
  }
}

/**
 * System settings → AI → Mức sử dụng (docs/design/vong-2-in-an-ai.md): one filter row (range, agent, person, "Xem theo",
 * Bảng giá), four totals each with its own icon and colour, the chart of the whole range, then the table with a share
 * bar that takes the room the numbers leave. The price book opens in a drawer. It replaces the plugin's Usage page.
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
          className='grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap'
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
              className='w-full sm:w-44'
              aria-label={t('aiDesk.usage.rangeLabel')}
            >
              <span className='flex min-w-0 items-center gap-2'>
                <CalendarDaysIcon className='size-4 text-muted-foreground' />
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {PRESETS.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`aiDesk.usage.range.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {filter(
            <BotIcon className='size-4' />,
            'agent',
            agentId,
            t('aiDesk.usage.allAgents'),
            t('aiDesk.usage.agent'),
            agents.data ?? [],
            'w-full sm:w-48',
          )}
          {filter(
            <UserIcon className='size-4' />,
            'user',
            userId,
            t('aiDesk.usage.allPeople'),
            t('aiDesk.usage.person'),
            people.data ?? [],
            'w-full sm:w-48',
          )}
          <Select
            items={BASE_GROUPS.map((group) => ({
              value: group,
              label: t(`aiDesk.usage.groups.${group}`),
            }))}
            value={groupBy}
            onValueChange={(next) => next && set('groupBy', String(next))}
          >
            <SelectTrigger
              className='w-full sm:w-52'
              aria-label={t('aiDesk.usage.viewBy')}
              data-testid='ai-usage-group'
            >
              <span className='flex min-w-0 items-center gap-2'>
                <LayersIcon className='size-4 text-muted-foreground' />
                <span className='shrink-0 text-muted-foreground'>
                  {t('aiDesk.usage.viewBy')}
                </span>
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {BASE_GROUPS.map((group) => (
                <SelectItem key={group} value={group}>
                  {t(`aiDesk.usage.groups.${group}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className='hidden flex-1 sm:block' />
          <Button
            variant='outline'
            className='col-span-2 sm:col-span-1'
            onClick={() => setPricing(true)}
          >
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
                icon={WalletIcon}
                tone='green'
                label={t('aiDesk.usage.kpi.cost')}
                value={costOrGap(data.totals)}
              />
              <Total
                icon={PlayIcon}
                tone='blue'
                label={t('aiDesk.usage.kpi.runs')}
                value={number(data.totals.runs)}
              />
              <Total
                icon={CoinsIcon}
                tone='violet'
                label={t('aiDesk.usage.kpi.tokens')}
                value={tokenText(TOTAL_TOKENS(data.totals), locale)}
              />
              <Total
                icon={ClockIcon}
                tone='amber'
                label={t('aiDesk.usage.kpi.time')}
                value={durationText(data.totals.durationMs, locale)}
              />
            </div>

            <section
              className='flex flex-col gap-3 rounded-lg border p-4'
              data-testid='ai-usage-chart'
            >
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <h2 className='flex items-center gap-2 text-base font-semibold'>
                  <IconTile icon={BarChart3Icon} tone='cyan' size={24} />
                  {t('aiDesk.usage.byDay')}
                </h2>
                <SegmentedButtons
                  value={metric}
                  ariaLabel={t('aiDesk.usage.byDay')}
                  onChange={setMetric}
                  options={[
                    { value: 'cost', label: t('aiDesk.usage.metric.cost') },
                    { value: 'tokens', label: t('aiDesk.usage.metric.tokens') },
                  ]}
                />
              </div>
              <DayChart
                points={data.daily}
                range={range}
                metric={metric}
                locale={locale}
              />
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
          prices.reload();
        }}
      />
    </AiDeskFrame>
  );
}

/** One total: its own icon tile and colour, the label, the number. */
function Total({
  icon,
  tone,
  label,
  value,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly label: string;
  readonly value: string;
}): ReactElement {
  return (
    <div className='flex min-w-0 items-center gap-3 rounded-lg border p-3'>
      <IconTile icon={icon} tone={tone} size={40} />
      <div className='min-w-0'>
        <p className='text-sm text-muted-foreground'>{label}</p>
        <p className='text-lg font-semibold whitespace-nowrap tabular-nums sm:text-xl'>
          {value}
        </p>
      </div>
    </div>
  );
}

/**
 * The usage table. A table of a handful of rows, so a plain one: the heading never breaks inside a word, the numbers
 * take what they need and the last column (the share) takes the rest, so no column stands empty and wide. Thin vertical
 * lines between columns; under 768px each row is a card.
 */
function UsageTable({
  rows,
  groupBy,
  locale,
  grand,
  valueOf,
  costOrGap,
}: {
  readonly rows: readonly UsageRow[];
  readonly groupBy: UsageGroupBy;
  readonly locale: string;
  readonly grand: number;
  readonly valueOf: (row: UsageRow) => number;
  readonly costOrGap: (row: UsageRow) => string;
}): ReactElement {
  const { t } = useTranslation();
  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  const percent = (row: UsageRow) =>
    grand > 0 ? Math.round((valueOf(row) / grand) * 100) : 0;
  const nameOf = (row: UsageRow): string =>
    groupBy === 'day'
      ? fullDayText(row.key)
      : groupBy === 'tool'
        ? toolTitle(row.name ?? row.key)
        : (row.name ?? row.key);
  const head =
    'border-l border-table-column-line px-2.5 py-1.5 text-right text-xs font-medium whitespace-nowrap text-muted-foreground first:border-l-0';
  const cell =
    'border-l border-table-column-line px-2.5 py-1.5 text-right text-[13px] tabular-nums whitespace-nowrap';
  return (
    <div className='overflow-hidden rounded-lg border'>
      <table className='hidden w-full md:table'>
        <thead className='bg-muted/40'>
          <tr className='border-b'>
            <th className={`${head} !text-left`}>
              {t(`aiDesk.usage.groups.${groupBy}`)}
            </th>
            <th className={head}>{t('aiDesk.usage.columns.runs')}</th>
            <th className={head}>{t('aiDesk.usage.columns.tokens')}</th>
            <th className={head}>{t('aiDesk.usage.columns.time')}</th>
            <th className={head}>{t('aiDesk.usage.columns.cost')}</th>
            <th className={`${head} !text-left`}>
              {t('aiDesk.usage.columns.share')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const look = groupLook(groupBy, row.key);
            const share = percent(row);
            return (
              <tr key={row.key} className='border-b last:border-b-0'>
                <td className='min-w-48 px-2.5 py-1.5 text-[13px]'>
                  <span className='flex items-center gap-2.5'>
                    <IconTile icon={look.icon} tone={look.tone} size={24} />
                    <span className='font-medium'>{nameOf(row)}</span>
                  </span>
                </td>
                <td className={cell}>{number(row.runs)}</td>
                <td className={cell}>{tokenText(TOTAL_TOKENS(row), locale)}</td>
                <td className={cell}>{durationText(row.durationMs, locale)}</td>
                <td className={cell}>{costOrGap(row)}</td>
                <td className='w-[26%] min-w-40 border-l border-table-column-line px-2.5 py-1.5'>
                  <span className='flex items-center gap-2'>
                    <span className='h-2 min-w-0 flex-1 overflow-hidden rounded-sm bg-muted'>
                      <span
                        className='block h-full rounded-sm bg-chart-1'
                        style={{ width: `${share}%` }}
                      />
                    </span>
                    <span className='w-10 text-right text-xs tabular-nums text-muted-foreground'>
                      {share}%
                    </span>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className='divide-y md:hidden'>
        {rows.map((row) => {
          const look = groupLook(groupBy, row.key);
          return (
            <li key={row.key} className='flex items-center gap-3 px-3 py-2.5'>
              <IconTile icon={look.icon} tone={look.tone} size={32} />
              <span className='min-w-0 flex-1'>
                <span className='block truncate text-sm font-medium'>
                  {nameOf(row)}
                </span>
                <span className='block truncate text-xs text-muted-foreground'>
                  {number(row.runs)} {t('aiDesk.usage.columns.runs')},{' '}
                  {tokenText(TOTAL_TOKENS(row), locale)}
                </span>
              </span>
              <span className='shrink-0 text-sm font-medium tabular-nums'>
                {costOrGap(row)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
