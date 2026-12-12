import {
  isUniqueConstraintViolation,
  type DatabaseManager,
} from '@nocobase/db';

import {
  HOUR_MS,
  RAW_KEEP_MS,
  RETAIN_MS,
  SERIES,
  SERIES_KEYS,
  bucketize,
  merge,
  type Point,
  type SampleRow,
  type SeriesKey,
} from './series.js';

/**
 * The table `systemStatusSamples` (docs/design/tinh-trang-2.md, mục 3): one number per series and moment. Written by the
 * five minute job, merged into hours after 7 days, deleted after 90.
 */

export const SAMPLES_TABLE = 'systemStatusSamples';
/** The merge looks back this far past the 7 days, so a few days without the job leave nothing unmerged. */
const MERGE_LOOKBACK_MS = 14 * 24 * HOUR_MS;

interface RawRow {
  readonly series: string;
  readonly sampledAt: unknown;
  readonly value: unknown;
}

const toRow = (row: RawRow): SampleRow => ({
  series: row.series,
  at: new Date(row.sampledAt as string | number).getTime(),
  value: Number(row.value),
});

export class SampleStore {
  constructor(private readonly database: DatabaseManager) {}

  private get query() {
    return this.database.connection().query;
  }

  /**
   * Writes the numbers of one slot. A number already written for that slot stays: a second process running the same slot
   * (or a retry) changes nothing. Answers how many were written.
   */
  async write(
    at: number,
    values: Partial<Record<SeriesKey, number>>,
  ): Promise<number> {
    let written = 0;
    for (const [series, value] of Object.entries(values)) {
      if (!(series in SERIES) || !Number.isFinite(value)) continue;
      try {
        await this.query
          .insertInto(SAMPLES_TABLE)
          .values({ series, sampledAt: new Date(at), value })
          .execute();
        written++;
      } catch (error) {
        if (!isUniqueConstraintViolation(error)) throw error;
      }
    }
    return written;
  }

  async rows(
    series: readonly SeriesKey[],
    from: number,
    to: number,
  ): Promise<SampleRow[]> {
    const rows = await this.query
      .selectFrom(SAMPLES_TABLE)
      .select(['series', 'sampledAt', 'value'])
      .where('series', 'in', [...series])
      .where('sampledAt', '>', new Date(from))
      .where('sampledAt', '<=', new Date(to))
      .execute<RawRow>();
    return rows.map(toRow);
  }

  /** When the oldest row was taken (the end of its slot), or undefined before the first. */
  async firstAt(): Promise<number | undefined> {
    const row = await this.query
      .selectFrom(SAMPLES_TABLE)
      .select((eb) => [eb.fn.min('sampledAt').as('first')])
      .executeTakeFirst<{ first: unknown }>();
    return row?.first
      ? new Date(row.first as string | number).getTime()
      : undefined;
  }

  /** The numbers of one series since `since`, oldest first. */
  async recent(
    series: SeriesKey,
    since: number,
    to: number,
  ): Promise<number[]> {
    const rows = await this.rows([series], since, to);
    return rows.sort((a, b) => a.at - b.at).map((row) => row.value);
  }

  /** Every series of a stretch, merged into points of `stepMs`. */
  async points(
    from: number,
    to: number,
    stepMs: number,
  ): Promise<Record<SeriesKey, Point[]>> {
    const rows = await this.rows(SERIES_KEYS, from, to);
    return Object.fromEntries(
      SERIES_KEYS.map((key) => [key, bucketize(key, rows, stepMs)]),
    ) as Record<SeriesKey, Point[]>;
  }

  /**
   * Merges the five minute rows older than 7 days into one row per hour and series (the mean of a level, the total of a
   * count) and deletes what is older than 90 days. Running it again changes nothing: an hour already merged is one row.
   */
  async compact(now: number): Promise<{ merged: number; deleted: number }> {
    const cutoff = Math.floor((now - RAW_KEEP_MS) / HOUR_MS) * HOUR_MS;
    const rows = await this.rows(
      SERIES_KEYS.filter((key) => SERIES[key] !== 'keep'),
      cutoff - MERGE_LOOKBACK_MS,
      cutoff,
    );
    // The hours holding more than one row, or one row that is not on the hour.
    const hours = new Map<string, SampleRow[]>();
    for (const row of rows) {
      const hour = Math.floor((row.at - 1) / HOUR_MS) * HOUR_MS + HOUR_MS;
      const key = `${row.series}|${hour}`;
      const list = hours.get(key);
      if (list) list.push(row);
      else hours.set(key, [row]);
    }
    let merged = 0;
    for (const [key, list] of hours) {
      const [series, hourText] = key.split('|') as [SeriesKey, string];
      const hour = Number(hourText);
      if (list.length === 1 && list[0].at === hour) continue;
      const value = merge(
        SERIES[series],
        list.map((row) => row.value),
      );
      await this.database.connection().transaction(async (tx) => {
        await tx.query
          .deleteFrom(SAMPLES_TABLE)
          .where('series', '=', series)
          .where('sampledAt', '>', new Date(hour - HOUR_MS))
          .where('sampledAt', '<=', new Date(hour))
          .execute();
        await tx.query
          .insertInto(SAMPLES_TABLE)
          .values({
            series,
            sampledAt: new Date(hour),
            value: Math.round(value * 1000) / 1000,
          })
          .execute();
      });
      merged++;
    }
    const gone = await this.query
      .deleteFrom(SAMPLES_TABLE)
      .where('sampledAt', '<', new Date(now - RETAIN_MS))
      .execute();
    return { merged, deleted: Number(gone.deletedCount ?? 0) };
  }
}
