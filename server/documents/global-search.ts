import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type { DocumentRegistry, DocumentType } from './registry.js';
import { searchWords } from './search.js';
import type { DocumentTone } from './tone.js';
import { PAYMENT_TITLE } from './title-key.js';
import {
  DocumentError,
  type DocumentCaller,
  type DocumentRecord,
  type DocumentService,
} from './service.js';

/**
 * The search of Ctrl+K and of the search page (sidebar.md, "Tìm kiếm chung"; build-plan.md, phase 6l). It runs the
 * list read of every type the caller may view with `q`, so data scopes and hidden groups apply exactly as in the lists;
 * there is no shared search index to keep in step with permissions.
 *
 * One statement first asks which types hold the words at all (`matching`), and only those run their list read: reading
 * all 80 types took about 500 statements and a second even when nothing matched.
 *
 * Types run in parallel on PostgreSQL, each in its own read transaction with a local `statement_timeout`, so a slow
 * type is really stopped; on SQLite, which has one connection, one after another. A type past its time is reported as
 * not loaded and the others still answer.
 */

/** Types whose rows flagged `isReturn` are returns to a supplier. */
const SUPPLIER_RETURN_TYPES: ReadonlySet<string> = new Set([
  'purchaseReceipt',
  'purchaseInvoice',
]);

export const GLOBAL_SEARCH_PER_TYPE = 5;
export const GLOBAL_SEARCH_TIMEOUT_MS = 500;

export interface GlobalSearchItem {
  readonly id: string;
  readonly number: string | null;
  /** The first searchable field, else the number or code. */
  readonly label: string | null;
  readonly status: string | null;
  readonly createdAt: unknown;
  /** A return to a supplier (a receipt or an invoice with `isReturn`): the palette names it so and opens its return page. */
  readonly supplierReturn?: true;
}

export interface GlobalSearchGroup {
  readonly type: string;
  readonly kind: DocumentType['kind'];
  readonly title: string;
  readonly subsystem: string;
  /** The type's identity tone (`DocumentRegistry.toneOf`). */
  readonly tone: DocumentTone;
  /** `timeout`: the type did not answer in time; open its list to search it. */
  readonly state: 'ok' | 'timeout' | 'error';
  readonly items: readonly GlobalSearchItem[];
  readonly total: number;
  readonly totalCapped: boolean;
}

export interface GlobalSearchResult {
  /** Documents whose number is exactly the query, that the caller may open ("Mở chứng từ"). */
  readonly exact: readonly (GlobalSearchItem & {
    readonly type: string;
    readonly tone: DocumentTone;
  })[];
  readonly groups: readonly GlobalSearchGroup[];
}

class Timeout extends Error {}

/** The most types one process searches at once on PostgreSQL (each holds a pool connection; the pool is 10). */
export const GLOBAL_SEARCH_PARALLEL =
  Number(process.env.GLOBAL_SEARCH_PARALLEL) || 3;
/** The whole request's limit: types that have not started by then answer "not loaded" (perf-background.md, B4). */
export const GLOBAL_SEARCH_DEADLINE_MS = 1200;

/** A counting semaphore; the place is handed to the first waiter when freed. */
class Slots {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  constructor(private readonly limit: number) {}
  async acquire(): Promise<() => void> {
    if (this.active >= this.limit)
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    else this.active += 1;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    };
  }
}

/**
 * Shared by the whole process, so concurrent searches together never hold more than {@link GLOBAL_SEARCH_PARALLEL}
 * connections. Unbounded fan-out (one transaction per type, about 80 types, a pool of 10) left every connection
 * waiting for another one inside the type's own read and starved the process for the pool's acquire timeout.
 */
const slots = new Slots(GLOBAL_SEARCH_PARALLEL);

export class GlobalSearch {
  constructor(
    private readonly database: DatabaseManager,
    private readonly registry: DocumentRegistry,
    private readonly documents: () => DocumentService,
    private readonly timeoutMs = GLOBAL_SEARCH_TIMEOUT_MS,
  ) {}

  /** Types searched; `slow` lets a test make one type wait (it receives the connection the type reads through). */
  slow?: (type: string, connection: DatabaseConnection) => Promise<void>;

  private itemOf(type: DocumentType, row: DocumentRecord): GlobalSearchItem {
    const text = (value: unknown) =>
      typeof value === 'string' && value ? value : null;
    const number = text(type.kind === 'document' ? row.number : row.code);
    return {
      id: String(row.id),
      number,
      label:
        text(type.searchFields[0] ? row[type.searchFields[0]] : null) ?? number,
      status: text(row.status),
      createdAt: row.createdAt ?? null,
      ...(SUPPLIER_RETURN_TYPES.has(type.key) &&
      (row.isReturn === true || row.isReturn === 1)
        ? { supplierReturn: true as const }
        : {}),
    };
  }

  /**
   * One type's list read under the time limit; `undefined` when the caller may not view it. A person with no role on
   * the type may still view the records they approve or are shown (automatic sources), so the type is searched.
   */
  private async searchType(
    caller: DocumentCaller,
    type: DocumentType,
    q: string,
    limit: number,
    deadlineAt: number,
  ): Promise<GlobalSearchGroup | undefined> {
    const base = {
      type: type.key,
      kind: type.kind,
      // Both sides of a payment are listed together: the group says so instead of the type's one word.
      title:
        type.title === PAYMENT_TITLE
          ? 'accounting.paymentEntry.listTitle'
          : type.title,
      subsystem: type.subsystem,
      tone: this.registry.toneOf(type),
    };
    const read = async (connection?: DatabaseConnection) => {
      if (connection && this.slow) await this.slow(type.key, connection);
      return this.documents().list(
        caller,
        type.key,
        // The tab shows how many match (`totalCapped` as "1 000+"), so global search always counts.
        { q, limit, count: true },
        connection ? { connection } : {},
      );
    };
    // The clock starts when a place is free, not when the request began; a place freed after the request's own limit
    // is not used.
    // A type that did not answer is still named to the caller, so it must be one they may open: a type switched off or
    // out of their roles never shows up as "did not answer" (features.test.ts, accounting off on PostgreSQL).
    const unanswered = async () =>
      (await this.documents().viewScope(caller, type)) !== false;
    const release = await slots.acquire();
    if (Date.now() > deadlineAt) {
      release();
      if (!(await unanswered())) return undefined;
      return {
        ...base,
        state: 'timeout',
        items: [],
        total: 0,
        totalCapped: false,
      };
    }
    let handed = false;
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Timeout()), this.timeoutMs);
    });
    try {
      const work =
        this.database.connection().dialect === 'postgres'
          ? this.database.connection().transaction(async (tx) => {
              // The database stops the query itself; the timer only answers the caller in time.
              await (
                await tx.client<Knex>()
              ).raw(
                `SET LOCAL statement_timeout = ${Math.max(1, Math.floor(this.timeoutMs))}`,
              );
              return read(tx);
            })
          : read(this.slow ? this.database.connection() : undefined);
      // The place is freed when the read itself ends (the database stops it at the time limit), not when the caller
      // gave up waiting.
      handed = true;
      work.then(release, release);
      const page = await Promise.race([work, deadline]);
      return {
        ...base,
        state: 'ok',
        items: page.items.map((row) => this.itemOf(type, row)),
        total: page.total ?? 0,
        totalCapped: page.totalCapped ?? false,
      };
    } catch (error) {
      if (error instanceof DocumentError && error.reason === 'ACTION_DENIED')
        return undefined;
      const timedOut =
        error instanceof Timeout ||
        // PostgreSQL: "canceling statement due to statement timeout".
        (error as { code?: string } | undefined)?.code === '57014';
      if (!(await unanswered().catch(() => false))) return undefined;
      return {
        ...base,
        state: timedOut ? 'timeout' : 'error',
        items: [],
        total: 0,
        totalCapped: false,
      };
    } finally {
      clearTimeout(timer);
      if (!handed) release();
    }
  }

  /** Table names by collection. Asking the database reads the table's columns, and a table is never renamed under us. */
  private readonly tables = new Map<string, string>();

  private async tableOf(
    connection: DatabaseConnection,
    collection: string,
  ): Promise<string | undefined> {
    let table = this.tables.get(collection);
    if (!table) {
      table = (await connection.collections.getPhysical(collection))?.tableName;
      if (table) this.tables.set(collection, table);
    }
    return table;
  }

  /**
   * Reads every table name once right after start, one at a time beside the requests: the first search of a process
   * paid for inspecting over a hundred tables (2.1 s against 0.3 s; .agents/rules/performance.md).
   */
  async warm(stopped: () => boolean): Promise<void> {
    try {
      const connection = this.database.connection();
      for (const type of this.registry.list()) {
        if (stopped()) return;
        if (type.globalSearch === false) continue;
        await this.tableOf(connection, type.collection);
        // SQLite runs on this thread: let whoever is waiting go first.
        await new Promise((next) => setImmediate(next));
      }
    } catch {
      // Only warming: a table that cannot be read is read, and fails, when a search asks for it.
    }
  }

  /**
   * The types with at least one record holding every word, asked in one statement over the same `searchText` the lists
   * search. It reads no row and ignores scopes, which can only take matches away: each type returned here is still read
   * through its own list, so what the caller sees is unchanged. Should the statement fail or run past the time limit,
   * every type is read, as before.
   */
  private async matching(
    types: readonly DocumentType[],
    q: string,
  ): Promise<readonly DocumentType[]> {
    if (!searchWords(q).length || !types.length) return types;
    try {
      const connection = this.database.connection();
      const tables = await Promise.all(
        types.map((type) => this.tableOf(connection, type.collection)),
      );
      const parts: string[] = [];
      const bindings: string[] = [];
      tables.forEach((table, index) => {
        if (!table) return;
        const patterns = searchWords(q, types[index]).map(
          (word) => `%${word.replace(/[!%_]/gu, '!$&')}%`,
        );
        const holds = patterns
          .map(() => "search_text like ? escape '!'")
          .join(' and ');
        parts.push(
          `select ${index} as i where exists (select 1 from ?? where ${holds})`,
        );
        bindings.push(table, ...patterns);
      });
      if (!parts.length) return types;
      // PostgreSQL answers `{ rows }`, SQLite the rows themselves.
      type Answer = { i: number | string }[];
      const ask = async (through: DatabaseConnection) =>
        (await through.client<Knex>()).raw<Answer | { rows: Answer }>(
          parts.join(' union all '),
          bindings,
        );
      const answer =
        connection.dialect === 'postgres'
          ? await connection.transaction(async (tx) => {
              await (
                await tx.client<Knex>()
              ).raw(
                `SET LOCAL statement_timeout = ${Math.max(1, Math.floor(this.timeoutMs))}`,
              );
              return ask(tx);
            })
          : await ask(connection);
      const rows = Array.isArray(answer) ? answer : answer.rows;
      const found = new Set(rows.map((row) => Number(row.i)));
      // A type whose table is not known is read anyway.
      return types.filter((_, index) => !tables[index] || found.has(index));
    } catch {
      return types;
    }
  }

  async search(
    caller: DocumentCaller,
    q: string,
    limit = GLOBAL_SEARCH_PER_TYPE,
  ): Promise<GlobalSearchResult> {
    const types = this.registry
      .list()
      .filter((type) => type.globalSearch !== false);
    const parallel = this.database.connection().dialect === 'postgres';
    // SQLite has one connection and searches one type after another, as before: no whole-request limit there.
    const deadlineAt = parallel
      ? Date.now() + GLOBAL_SEARCH_DEADLINE_MS
      : Number.POSITIVE_INFINITY;
    const matching = await this.matching(types, q);
    const groups: (GlobalSearchGroup | undefined)[] = parallel
      ? await Promise.all(
          matching.map((type) =>
            this.searchType(caller, type, q, limit, deadlineAt),
          ),
        )
      : [];
    if (!parallel)
      for (const type of matching)
        groups.push(await this.searchType(caller, type, q, limit, deadlineAt));
    // Only groups with results, or that did not answer: the palette and the tabs show nothing for an empty type.
    const found = groups.filter(
      (group): group is GlobalSearchGroup =>
        group !== undefined && (group.state !== 'ok' || group.total > 0),
    );
    return { exact: await this.exact(caller, q, types), groups: found };
  }

  /** The documents numbered exactly `q`, through each type's own list read, so no refusal is ever recorded. */
  private async exact(
    caller: DocumentCaller,
    q: string,
    types: readonly DocumentType[],
  ): Promise<(GlobalSearchItem & { type: string; tone: DocumentTone })[]> {
    const number = q.trim();
    if (!number || number.length > 64) return [];
    const searchable = new Map(types.map((type) => [type.key, type]));
    // Numbers are written in capitals and typed in any case: the text as typed, then in capitals; one index probe each.
    const entries = (
      await Promise.all(
        [...new Set([number, number.toUpperCase()])].map((candidate) =>
          this.documents().findByNumber(candidate),
        ),
      )
    )
      .flat()
      .filter(
        (entry, index, all) =>
          searchable.has(entry.type) &&
          all.findIndex((other) => other.key === entry.key) === index,
      );
    const result: (GlobalSearchItem & { type: string; tone: DocumentTone })[] =
      [];
    for (const entry of entries.slice(0, 5)) {
      const type = searchable.get(entry.type)!;
      const page = await this.documents()
        .list(caller, type.key, {
          filter: [
            { field: 'number', op: 'eq', value: entry.number ?? number },
          ],
          limit: 5,
        })
        .catch(() => undefined);
      const row = page?.items.find((item) => item.id === entry.recordId);
      if (row)
        result.push({
          type: type.key,
          tone: this.registry.toneOf(type),
          ...this.itemOf(type, row),
        });
    }
    return result;
  }
}

export const globalSearchToken: ServiceToken<GlobalSearch> =
  createServiceToken<GlobalSearch>('erp2.globalSearch');
