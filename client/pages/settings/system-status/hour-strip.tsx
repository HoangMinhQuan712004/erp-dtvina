import { useTranslation } from '@nocobase/i18n/client';
import { memo, type ReactElement } from 'react';
import { cn } from 'cn';

import type { SystemSeriesKey } from '#hooks/use-system-status';

import { useFormatters } from './format.js';
import { hourCells, type CellLevel } from './strip.js';
import type { SystemPoint } from '#hooks/use-system-status';

/** One colour per level, tokens only; an hour nobody measured is the quiet muted ground. */
const FILL: Readonly<Record<CellLevel, string>> = {
  ok: 'bg-tone-green',
  warn: 'bg-tone-amber',
  down: 'bg-tone-rose',
  none: 'bg-muted',
};

/**
 * The 24 cells of a row, one per hour, the last one this hour (bản phác v3). Each cell is a plain element with a `title`
 * naming its hour and what happened, so a finger or a pointer reads it without any script.
 */
function HourStripView({
  series,
  points,
  now,
  label,
}: {
  readonly series: SystemSeriesKey;
  readonly points: readonly SystemPoint[];
  readonly now: number;
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormatters();
  const cells = hourCells(series, points, now);
  return (
    <div
      role='img'
      aria-label={label}
      className='grid h-5 w-full grid-flow-col auto-cols-fr gap-[2px]'
    >
      {cells.map((cell) => (
        <span
          key={cell.at}
          data-level={cell.level}
          title={`${format.tick(cell.at, 'hour')}: ${t(`systemStatus.strip.${cell.level}`)}`}
          className={cn('min-w-0 rounded-[2px]', FILL[cell.level])}
        />
      ))}
    </div>
  );
}

export const HourStrip = memo(HourStripView);
