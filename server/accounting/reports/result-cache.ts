/**
 * The 60 second memory of a built ageing result (docs/design/accounting-ui.md, "Phân trang báo cáo bằng số trang": "bộ nhớ đệm
 * theo bộ lọc, hết hạn 60 giây"). Ageing is built whole from the payment ledger and then cut into pages, so without it each
 * page, each age tab and each change of page size would build the same result again. The cache keeps the built rows under
 * the filters that made them (never the page, the tab or the sort), so paging and tab changes read memory.
 *
 * Rules (.agents/rules/architecture.md, section 7: a cache in process memory is allowed when its TTL is short and the
 * staleness it allows is written down):
 * - Staleness: up to 60 seconds, in every process, since each server process keeps its own copy and no Pub/Sub
 *   invalidation exists (Target D8). What the report shows can therefore lag a posting by at most a minute, never more,
 *   and never differs between processes by more than that.
 * - The process that writes clears its own entries at once (`clearResultCache`, called by the ledger writers); a posting
 *   there can still be missed by a read already in flight, which the TTL bounds.
 * - The export (`unlimited`) never reads or fills it: a file is the figures of the moment.
 * - Bounded: at most `MAX_ENTRIES` results per database connection, the oldest dropped first; a failed build is not kept.
 * - It holds the one in-flight build for equal filters, so two people opening the same report at once cost one build.
 */

export const RESULT_TTL_MS = 60_000;
const MAX_ENTRIES = 16;

interface Entry {
  readonly at: number;
  /** The `generation` it was built in: a writer that bumps it makes every older entry stale at once. */
  readonly generation: number;
  readonly value: Promise<unknown>;
}

let generation = 0;

/** One map per database connection (the key is its query builder), so two databases in one process never mix. */
const byConnection = new WeakMap<object, Map<string, Entry>>();

export async function cachedResult<T>(
  connection: object,
  key: string,
  build: () => Promise<T>,
  now: () => number = Date.now,
): Promise<T> {
  let entries = byConnection.get(connection);
  if (!entries) {
    entries = new Map();
    byConnection.set(connection, entries);
  }
  const found = entries.get(key);
  if (found && found.generation === generation && now() - found.at < RESULT_TTL_MS)
    return (await found.value) as T;
  if (found) entries.delete(key);
  const value = build();
  entries.set(key, { at: now(), generation, value });
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next();
    if (oldest.done) break;
    entries.delete(oldest.value);
  }
  try {
    return await value;
  } catch (error) {
    // A failed build (413, a database error) is not kept: the next read tries again.
    if (entries.get(key)?.value === value) entries.delete(key);
    throw error;
  }
}

/**
 * Makes every held result stale at once. The ledger writers call it as they write (before their transaction ends, so a
 * read in between can still fill the cache with the old figures: the TTL bounds that).
 */
export function clearResultCache(): void {
  generation += 1;
}
