import type { SampleStore } from './samples.js';
import { HOUR_MS, slotOf, type SeriesKey } from './series.js';

/**
 * One run of the five minute job (docs/design/tinh-trang-2.md, mục 3): reads every number of the chart and writes one
 * row per series for the slot. A number that cannot be read is left out (a gap in the chart, never a made-up zero), and
 * one failing reader leaves the others standing.
 */

/** A reading; `at` puts it at its own moment (a backup finishes when it finishes), not at the end of the slot. */
export type Reading = number | { readonly at: number; readonly value: number };
export type Collectors = Partial<
  Record<SeriesKey, (slot: number) => Promise<Reading | undefined>>
>;

export interface RecorderDependencies {
  readonly store: SampleStore;
  readonly collectors: Collectors;
  readonly logger?: { warn(bindings: object, message: string): void };
}

export class SampleRecorder {
  constructor(private readonly deps: RecorderDependencies) {}

  /** Writes the slot `now` falls in, then merges and prunes old rows. Answers how many numbers were written. */
  async run(now: number): Promise<number> {
    const slot = slotOf(now);
    const entries = await Promise.all(
      (
        Object.entries(this.deps.collectors) as [
          SeriesKey,
          NonNullable<Collectors[SeriesKey]>,
        ][]
      ).map(async ([series, collect]) => {
        try {
          return [series, await collect(slot)] as const;
        } catch (error) {
          // The message stays in the log: it may name an address or a key.
          this.deps.logger?.warn(
            { series, error: (error as Error).message },
            'system status sample not read',
          );
          return [series, undefined] as const;
        }
      }),
    );
    let written = 0;
    for (const [series, reading] of entries) {
      if (reading === undefined) continue;
      const at = typeof reading === 'number' ? slot : reading.at;
      const value = typeof reading === 'number' ? reading : reading.value;
      written += await this.deps.store.write(at, { [series]: value });
    }
    // Once an hour, on the first slot of it: the merge reads two weeks of rows.
    if (slot % HOUR_MS === 0)
      try {
        await this.deps.store.compact(now);
      } catch (error) {
        this.deps.logger?.warn(
          { error: (error as Error).message },
          'system status samples not merged',
        );
      }
    return written;
  }
}
