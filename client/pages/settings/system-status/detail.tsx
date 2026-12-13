import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { Button, buttonVariants } from '#components/ui/button';
import { FormDrawer } from '#components/overlay';
import { SegmentedButtons } from '#components/segmented-buttons';
import { buildListPath, useListData } from '#hooks/use-list-data';
import {
  SYSTEM_RANGES,
  SYSTEM_SERIES_PATH,
  type SystemCheck,
  type SystemRange,
  type SystemSeries,
} from '#hooks/use-system-status';

import { RowChart, TimeAxis } from './chart.js';
import { useFormatters } from './format.js';
import {
  episodesFor,
  rangeCovering,
  spanOf,
  summaryOf,
  withCurrent,
  type RowSpec,
} from './rows.js';
import { LEVEL_TEXT } from './sentence.js';

/** The newest stretches first; a year of bad nights would not fit a drawer. */
const MAX_EPISODES = 20;

/**
 * The drawer of one row (docs/design/tinh-trang-2.md, mục 1): the number now, a larger chart, the levels, the stretches
 * of the chosen range that were worth a look or broken, and what to do. The common drawer frame; a drawer that only
 * reads has the one foot of "Đóng" and, when there is a screen to deal with it, the button to it.
 */
export function RowDetail({
  row,
  check,
  action,
  onClose,
}: {
  readonly row: RowSpec | undefined;
  readonly check: SystemCheck | undefined;
  readonly action: { path: string; label: string } | undefined;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormatters();
  // The range lives here (bản phác v3): the page shows the last day, the drawer lets the viewer look further back.
  const [chosen, setChosen] = useState<SystemRange | undefined>();
  const [firstSeen, setFirstSeen] = useState<string | null | undefined>();
  const range = chosen ?? rangeCovering(firstSeen);
  const read = useListData<{ data: SystemSeries }>(
    buildListPath(SYSTEM_SERIES_PATH, { range }),
    { active: row !== undefined, keepPreviousData: true },
  );
  const data = read.data?.data;
  if (data && data.firstAt !== firstSeen) setFirstSeen(data.firstAt);
  const span = spanOf(data, range);
  const name = row ? t(`systemStatus.rows.${row.key}`) : '';
  const summary = row ? summaryOf(row, check, data) : undefined;
  const episodes = row
    ? [...episodesFor(row, data)].reverse().slice(0, MAX_EPISODES)
    : [];
  const rawPoints = row ? (data?.series[row.series] ?? []) : [];
  const points = row
    ? withCurrent(
        row,
        rawPoints,
        summary?.main.value,
        data?.stepMs ?? 3_600_000,
        span.to,
      )
    : rawPoints;
  const highest = points.length
    ? Math.max(...points.map(([, value]) => value))
    : undefined;
  return (
    <FormDrawer
      open={row !== undefined}
      onClose={onClose}
      title={name}
      footer={
        <div className='flex flex-wrap items-center justify-end gap-2'>
          <Button
            variant='ghost'
            className='pointer-coarse:min-h-11'
            onClick={onClose}
          >
            {t('systemStatus.detail.close')}
          </Button>
          {action ? (
            <Link
              to={action.path}
              className={cn(
                buttonVariants({ variant: 'default' }),
                'pointer-coarse:min-h-11',
              )}
            >
              {t(action.label)}
            </Link>
          ) : null}
        </div>
      }
    >
      {row ? (
        <div className='space-y-5 pt-1'>
          <div className='flex items-center gap-3'>
            <IconTile icon={row.icon} tone={row.tone} size={40} />
            <div className='min-w-0'>
              <div className='flex flex-wrap items-baseline gap-x-3'>
                <span className='text-2xl font-semibold tabular-nums'>
                  {summary ? format.reading(summary.main) : '–'}
                </span>
                {check ? (
                  <span
                    className={cn(
                      'text-sm font-semibold',
                      LEVEL_TEXT[check.level],
                    )}
                  >
                    {t(`systemStatus.levels.${check.level}`)}
                  </span>
                ) : null}
              </div>
              {check?.since && check.level !== 'ok' ? (
                <span className='block text-sm text-muted-foreground'>
                  {t('systemStatus.since', {
                    time: format.dateTime(check.since),
                  })}
                </span>
              ) : null}
            </div>
          </div>
          {row.kind === 'strip' ? null : (
            <>
              <SegmentedButtons
                value={range}
                ariaLabel={t('systemStatus.range.label')}
                onChange={setChosen}
                options={SYSTEM_RANGES.map((value) => ({
                  value,
                  label: t(`systemStatus.range.${value}`),
                }))}
              />
              <div className='border bg-card'>
                <div className='border-b'>
                  <TimeAxis span={span} format={format.tick} />
                </div>
                <RowChart
                  row={row}
                  points={points}
                  stepMs={data?.stepMs ?? 3_600_000}
                  span={span}
                  height={140}
                  label={t('systemStatus.chartLabel', { name })}
                />
              </div>
              {highest !== undefined ? (
                <p className='text-sm text-muted-foreground tabular-nums'>
                  {t('systemStatus.detail.max')}:{' '}
                  {format.reading({
                    unit: summary?.main.unit ?? 'percent',
                    value: highest,
                  })}
                </p>
              ) : null}
            </>
          )}
          <section className='space-y-1.5'>
            <h3 className='text-sm font-semibold'>
              {t('systemStatus.detail.thresholds')}
            </h3>
            <p className='text-sm text-pretty text-muted-foreground'>
              {t(`systemStatus.thresholds.${row.key}`)}
            </p>
          </section>
          <section className='space-y-1.5'>
            <h3 className='text-sm font-semibold'>
              {t('systemStatus.detail.episodes')}
            </h3>
            {episodes.length ? (
              <table className='w-full border text-sm tabular-nums'>
                <thead>
                  <tr className='bg-muted/50 text-left'>
                    <th className='border px-3 py-1.5 font-medium'>
                      {t('systemStatus.detail.from')}
                    </th>
                    <th className='border px-3 py-1.5 font-medium'>
                      {t('systemStatus.detail.to')}
                    </th>
                    <th className='border px-3 py-1.5 font-medium'>
                      {t('systemStatus.detail.level')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {episodes.map((episode) => (
                    <tr key={episode.from}>
                      <td className='border px-3 py-1.5'>
                        {format.dateTime(episode.from)}
                      </td>
                      <td className='border px-3 py-1.5'>
                        {format.dateTime(episode.to)}
                      </td>
                      <td
                        className={cn(
                          'border px-3 py-1.5 font-semibold',
                          LEVEL_TEXT[episode.level],
                        )}
                      >
                        {t(`systemStatus.levels.${episode.level}`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className='text-sm text-muted-foreground'>
                {t('systemStatus.detail.noEpisodes')}
              </p>
            )}
          </section>
          <section className='space-y-1.5'>
            <h3 className='text-sm font-semibold'>
              {t('systemStatus.detail.todo')}
            </h3>
            <p className='text-sm text-pretty'>
              {t(`systemStatus.advice.${row.key}`)}
            </p>
          </section>
        </div>
      ) : null}
    </FormDrawer>
  );
}
