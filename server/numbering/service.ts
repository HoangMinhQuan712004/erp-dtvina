import { randomUUID } from 'node:crypto';

import { type DatabaseConnection, type DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type { AuditService } from '../audit/service.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import {
  checkPattern,
  dateParts,
  NUMBERING_RESETS,
  parsePattern,
  PatternError,
  periodKey,
  prefixesOverlap,
  renderNumber,
  type NumberingContext,
  type NumberingReset,
  type ParsedPattern,
} from './pattern.js';

/**
 * Document numbering (docs/design/numbering.md; build-plan.md, phase 7).
 *
 * Issuing a number is split around the transaction that saves the document. `plan` runs before it: it reads the
 * type's patterns and settings (kept for {@link CACHE_MS}, forgotten at once on a change in this process), picks the
 * first active pattern whose conditions hold and works out the period and unit. `issue` runs inside it, as the last
 * step before the insert: one `INSERT … ON CONFLICT DO UPDATE … RETURNING` raises the counter and holds its row lock
 * until the save commits, so concurrent saves queue on that row and never share a number, and a failed save rolls the
 * counter back with it. The unique (type, number) of the document registry, and of `code` on a catalog table, is the
 * last guard.
 */

export const NUMBERING_TABLES = {
  series: 'numberingSeries',
  counters: 'numberingCounters',
  settings: 'numberingSettings',
} as const;
/**
 * Physical names (migrations 202611211300 and 202611211600, underscored naming) of what `issue` touches inside the
 * save's transaction. It goes through knex directly: a query-builder statement on a collection first reads that
 * collection's metadata in the transaction (seven statements on SQLite), which would triple what numbering adds.
 */
const COUNTERS = {
  table: 'numbering_counters',
  series: 'series_id',
  period: 'period_key',
  unit: 'unit_key',
  value: 'last_value',
  at: 'updated_at',
} as const;
const SERIES = 'numbering_series';
const REGISTRY = 'doc_registry';

/** The business time zone a document's date is read in; the app has no time zone setting yet. */
export const NUMBERING_TIME_ZONE = 'Asia/Ho_Chi_Minh';
/**
 * How long a process trusts what it read of a type's patterns and settings. A change made here forgets it at once; one
 * made by another process is seen within this time. A stale "no typed numbers yet" can only end in the unique guard
 * refusing the save, never in a repeated number.
 */
const CACHE_MS = 30_000;
/** A generated number taken by a typed one is skipped; past this many in a row something is wrong. */
const MAX_SKIPS = 1000;

export interface NumberingCondition {
  readonly field: string;
  readonly op: 'eq' | 'ne' | 'in';
  readonly value: string | number | boolean | null | readonly string[];
}

export interface NumberingSeries {
  readonly id: string;
  readonly type: string;
  readonly pattern: string;
  readonly conditions: readonly NumberingCondition[];
  readonly sortOrder: number;
  readonly reset: NumberingReset;
  readonly active: boolean;
  readonly isDefault: boolean;
  readonly used: boolean;
}

export type ReservedNumbers = (
  tx: DatabaseConnection,
  number: string,
) => Promise<boolean>;

export type NumberingErrorReason =
  | 'NUMBERING_TYPE_NOT_FOUND'
  | 'NUMBERING_SERIES_NOT_FOUND'
  | 'NUMBERING_NO_SERIES'
  | 'NUMBERING_PREFIX_TAKEN'
  | 'NUMBERING_SERIES_USED'
  | 'NUMBERING_SERIES_CHANGED'
  | 'NUMBERING_DEFAULT_LOCKED'
  | 'NUMBERING_CONDITION_INVALID'
  | 'NUMBERING_ORDER_INVALID'
  | 'NUMBERING_NEXT_TOO_LOW'
  | 'NUMBERING_UNIT_REQUIRED'
  | 'NUMBERING_EXHAUSTED'
  | 'MANUAL_NUMBER_DISABLED'
  | 'NUMBER_TAKEN'
  | PatternError['reason'];

export class NumberingError extends Error {
  constructor(
    readonly reason: NumberingErrorReason,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'NumberingError';
  }
}

/** The HTTP status of each refusal, for the routes that translate it. */
export function numberingStatus(
  reason: NumberingErrorReason,
): 'NOT_FOUND' | 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION' | 'ALREADY_EXISTS' {
  switch (reason) {
    case 'NUMBERING_TYPE_NOT_FOUND':
    case 'NUMBERING_SERIES_NOT_FOUND':
      return 'NOT_FOUND';
    case 'NUMBER_TAKEN':
      return 'ALREADY_EXISTS';
    case 'NUMBERING_NO_SERIES':
    case 'NUMBERING_SERIES_USED':
    case 'NUMBERING_SERIES_CHANGED':
    case 'NUMBERING_DEFAULT_LOCKED':
    case 'NUMBERING_EXHAUSTED':
    case 'MANUAL_NUMBER_DISABLED':
      return 'FAILED_PRECONDITION';
    default:
      return 'INVALID_ARGUMENT';
  }
}

/** What `plan` decided before the transaction; `issue` uses it inside. */
export interface NumberingPlan {
  readonly type: DocumentType;
  readonly series: NumberingSeries;
  readonly parsed: ParsedPattern;
  readonly context: NumberingContext;
  readonly periodKey: string;
  readonly unitKey: string;
  /** A number was ever typed by hand on this type: a generated one is checked to be free. */
  readonly checkFree: boolean;
}

export interface NumberingSeriesState extends NumberingSeries {
  /** The number the pattern issues next for today and, with {DV}, the unit asked for; null without that unit. */
  readonly next: string | null;
  readonly nextValue: number;
  readonly periodKey: string;
  /** Numbers issued in the current period (for a pattern with {DV}: for the unit asked for). */
  readonly usedInPeriod: number;
  /** The most the counter can reach: 10^digits - 1; null when the pattern has no counter. */
  readonly capacity: number | null;
  /** At least 90% of the capacity is used; the page warns before the counter runs out. */
  readonly nearlyFull: boolean;
  /** The number issued last in this period and when; null while nothing was issued. */
  readonly lastIssued: { readonly number: string; readonly at: string } | null;
}

export interface NumberingTypeState {
  readonly type: string;
  readonly kind: DocumentType['kind'];
  readonly title: string;
  readonly subsystem: string;
  /** Whether a number may be typed by hand now. */
  readonly manualNumber: boolean;
  /** The administrator's choice; null follows the default (documents off, catalogs on). */
  readonly manualSetting: boolean | null;
  readonly series: readonly NumberingSeriesState[];
}

interface CachedType {
  readonly at: number;
  readonly series: readonly NumberingSeries[];
  readonly manualSetting: boolean | null;
  readonly manualUsed: boolean;
}

const asBoolean = (value: unknown) =>
  value === true || value === 1 || value === '1';

function conditionsOf(value: unknown): NumberingCondition[] {
  if (!value) return [];
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  return Array.isArray(parsed) ? (parsed as NumberingCondition[]) : [];
}

function seriesOf(row: Record<string, unknown>): NumberingSeries {
  return {
    id: String(row.id),
    type: String(row.type),
    pattern: String(row.pattern),
    conditions: conditionsOf(row.conditions),
    sortOrder: Number(row.sortOrder ?? 0),
    reset: (NUMBERING_RESETS as readonly string[]).includes(String(row.reset))
      ? (row.reset as NumberingReset)
      : 'never',
    active: asBoolean(row.active),
    isDefault: asBoolean(row.isDefault),
    used: asBoolean(row.used),
  };
}

/** Whether a document's values meet a pattern's conditions; values compare as text, as a form sends them. */
export function conditionsHold(
  conditions: readonly NumberingCondition[],
  values: Readonly<Record<string, unknown>>,
): boolean {
  const text = (value: unknown): string =>
    typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : value instanceof Date
          ? value.toISOString()
          : value === null || value === undefined
            ? ''
            : JSON.stringify(value);
  return conditions.every((condition) => {
    const actual = text(values[condition.field]);
    if (condition.op === 'in')
      return (
        Array.isArray(condition.value) &&
        condition.value.map(text).includes(actual)
      );
    const expected = text(condition.value);
    return condition.op === 'eq' ? actual === expected : actual !== expected;
  });
}

export class NumberingService {
  private readonly cache = new Map<string, CachedType>();
  private readonly reserved = new Map<string, ReservedNumbers>();

  /**
   * Numbers of a type that are held outside its records (a payment slip made by a confirmation is no payment entry).
   * A typed number is refused when `holds` says so, and both sides take the type's lock first. Returns the removal.
   */
  useReserved(typeKey: string, holds: ReservedNumbers): () => void {
    this.reserved.set(typeKey, holds);
    return () => {
      if (this.reserved.get(typeKey) === holds) this.reserved.delete(typeKey);
    };
  }

  /**
   * One row every writer of a type's reserved or typed numbers writes first, so the one that comes second sees what the
   * first has committed.
   */
  private async lockNumbers(
    tx: DatabaseConnection,
    typeKey: string,
  ): Promise<void> {
    const knex = await tx.client<Knex>();
    await knex('numbering_settings')
      .insert({ type: typeKey, manual_used: false, updated_at: new Date() })
      .onConflict('type')
      .merge(['updated_at']);
  }

  /**
   * As `issue`, for a number that is kept outside the type's records: under the type's lock, and past every number a
   * record or another holder already has.
   */
  async issueReserved(
    tx: DatabaseConnection,
    plan: NumberingPlan,
  ): Promise<{ number: string; seriesId: string }> {
    await this.lockNumbers(tx, plan.type.key);
    return this.issue(tx, { ...plan, checkFree: true });
  }

  constructor(
    private readonly database: DatabaseManager,
    private readonly registry: DocumentRegistry,
    private readonly audit: () => AuditService | undefined,
    readonly timeZone = NUMBERING_TIME_ZONE,
    /** Types switched off: their patterns are not found by id. */
    private readonly closedTypes: () => Promise<
      ReadonlySet<string>
    > = async () => new Set(),
  ) {}

  private type(typeKey: string): DocumentType {
    const type = this.registry.get(typeKey);
    if (!type)
      throw new NumberingError(
        'NUMBERING_TYPE_NOT_FOUND',
        `There is no document type ${typeKey}.`,
      );
    return type;
  }

  /** Typing a number by hand: the administrator's choice, else on for catalogs (their code box) and off for documents. */
  private manualAllowed(type: DocumentType, setting: boolean | null): boolean {
    return setting ?? type.kind === 'catalog';
  }

  /**
   * The type's patterns and settings, with the default pattern created the first time; outside any transaction, or, when
   * `inside` is the caller's transaction, read through it and not kept (it may roll back).
   */
  private async load(
    type: DocumentType,
    inside?: DatabaseConnection,
  ): Promise<CachedType> {
    const cached = this.cache.get(type.key);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached;
    const connection = inside ?? this.database.connection();
    let rows = await connection.query
      .selectFrom(NUMBERING_TABLES.series)
      .selectAll()
      .where('type', '=', type.key)
      .orderBy('sortOrder', 'asc')
      .execute<Record<string, unknown>>();
    if (!rows.some((row) => asBoolean(row.isDefault))) {
      const now = new Date();
      // Another process may make it at the same moment, and a command that writes several documents calls this inside its
      // transaction, which a refused insert would end on PostgreSQL: the second one waits and writes nothing.
      const knex = await connection.client<Knex>();
      await knex(SERIES)
        .insert({
          id: `${type.key}:default`,
          type: type.key,
          pattern: type.numbering.pattern,
          conditions: null,
          sort_order: 1_000_000,
          reset: type.numbering.reset,
          active: true,
          is_default: true,
          used: false,
          created_at: now,
          updated_at: now,
        })
        .onConflict('id')
        .ignore();
      rows = await connection.query
        .selectFrom(NUMBERING_TABLES.series)
        .selectAll()
        .where('type', '=', type.key)
        .orderBy('sortOrder', 'asc')
        .execute<Record<string, unknown>>();
    }
    const settings = await connection.query
      .selectFrom(NUMBERING_TABLES.settings)
      .selectAll()
      .where('type', '=', type.key)
      .executeTakeFirst<Record<string, unknown>>();
    const loaded: CachedType = {
      at: Date.now(),
      series: rows.map(seriesOf),
      manualSetting:
        settings?.manualNumber === null || settings?.manualNumber === undefined
          ? null
          : asBoolean(settings.manualNumber),
      manualUsed: asBoolean(settings?.manualUsed),
    };
    if (!inside) this.cache.set(type.key, loaded);
    return loaded;
  }

  /** Forgets what this process knows of a type, after an administrator's change. */
  private forget(typeKey: string): void {
    this.cache.delete(typeKey);
  }

  /** Reads a type's patterns and settings again on its next save, after a save met a number already taken. */
  invalidate(typeKey: string): void {
    this.forget(typeKey);
  }

  private contextOf(
    type: DocumentType,
    values: Readonly<Record<string, unknown>>,
    unitId: string | null,
  ): NumberingContext {
    const date = type.numbering.dateField
      ? values[type.numbering.dateField]
      : undefined;
    return { ...dateParts(date ?? new Date(), this.timeZone), unitId };
  }

  /**
   * Before the save's transaction: the pattern, period and unit of a new document's number. `values` are the record's
   * values as they will be saved, `unitId` included for documents.
   */
  async plan(
    typeKey: string,
    values: Readonly<Record<string, unknown>>,
    /** Given when the number is needed inside a transaction already open (a payment slip made by a confirmation). */
    inside?: DatabaseConnection,
  ): Promise<NumberingPlan> {
    const type = this.type(typeKey);
    const state = await this.load(type, inside);
    const series = state.series.find(
      (item) => item.active && conditionsHold(item.conditions, values),
    );
    if (!series)
      throw new NumberingError(
        'NUMBERING_NO_SERIES',
        `No active pattern of ${type.key} applies.`,
      );
    const parsed = parsePattern(series.pattern);
    const unitId =
      typeof values.unitId === 'string' && values.unitId ? values.unitId : null;
    if (parsed.perUnit && !unitId)
      throw new NumberingError(
        'NUMBERING_UNIT_REQUIRED',
        `The pattern ${series.pattern} needs the document's unit.`,
        'unitId',
      );
    const context = this.contextOf(type, values, unitId);
    return {
      type,
      series,
      parsed,
      context,
      periodKey: periodKey(series.reset, context),
      unitKey: parsed.perUnit ? (unitId ?? '') : '',
      checkFree: state.manualUsed,
    };
  }

  /** Raises one counter in the transaction and returns its new value; the row stays locked until commit. */
  private async next(
    tx: DatabaseConnection,
    seriesId: string,
    period: string,
    unitKey: string,
  ): Promise<number> {
    const knex = await tx.client<Knex>();
    if (tx.dialect === 'postgres' || tx.dialect === 'sqlite') {
      const { table, series, period: p, unit, value, at } = COUNTERS;
      const now = new Date();
      const result: unknown = await knex.raw(
        `INSERT INTO ?? (??, ??, ??, ??, ??) VALUES (?, ?, ?, 1, ?)
         ON CONFLICT (??, ??, ??) DO UPDATE SET ?? = ??.?? + 1, ?? = ?
         RETURNING ??`,
        [
          table,
          series,
          p,
          unit,
          value,
          at,
          seriesId,
          period,
          unitKey,
          now,
          series,
          p,
          unit,
          value,
          table,
          value,
          at,
          now,
          value,
        ],
      );
      const rows = Array.isArray(result)
        ? (result as Record<string, unknown>[])
        : ((result as { rows: Record<string, unknown>[] }).rows ?? []);
      return Number(rows[0]?.[value]);
    }
    // Other dialects: raise the row (which locks it), create it the first time, then read it back.
    const where = {
      [COUNTERS.series]: seriesId,
      [COUNTERS.period]: period,
      [COUNTERS.unit]: unitKey,
    };
    const raised = await knex(COUNTERS.table)
      .where(where)
      .increment(COUNTERS.value, 1)
      .update({ [COUNTERS.at]: new Date() });
    if (!raised)
      await knex(COUNTERS.table).insert({
        ...where,
        [COUNTERS.value]: 1,
        [COUNTERS.at]: new Date(),
      });
    const rows: Record<string, unknown>[] = await knex(COUNTERS.table)
      .where(where)
      .select(COUNTERS.value);
    return Number(rows[0]?.[COUNTERS.value]);
  }

  /** Whether a number is already used by another record of the type. */
  private async taken(
    tx: DatabaseConnection,
    type: DocumentType,
    number: string,
  ): Promise<boolean> {
    if (type.kind === 'document') {
      const knex = await tx.client<Knex>();
      const rows: unknown[] = await knex(REGISTRY)
        .select('key')
        .where({ type: type.key, number })
        .limit(1);
      if (rows.length > 0) return true;
      return (await this.reserved.get(type.key)?.(tx, number)) ?? false;
    }
    // A catalog's table: its metadata is read here instead of by the insert that follows.
    const row = await tx.query
      .selectFrom(type.collection)
      .select(['id'])
      .where('code', '=', number)
      .executeTakeFirst();
    return row !== undefined;
  }

  /**
   * Inside the save's transaction, as its last step before the insert: the number. One statement normally; a type
   * with typed numbers checks each candidate and skips a taken one; the first number of a pattern marks it used.
   */
  async issue(
    tx: DatabaseConnection,
    plan: NumberingPlan,
  ): Promise<{ number: string; seriesId: string }> {
    for (let skip = 0; skip < MAX_SKIPS; skip += 1) {
      const value = await this.next(
        tx,
        plan.series.id,
        plan.periodKey,
        plan.unitKey,
      );
      let number: string;
      try {
        number = renderNumber(plan.parsed, plan.context, value);
      } catch (error) {
        if (error instanceof PatternError)
          throw new NumberingError(error.reason, error.message);
        throw error;
      }
      if (plan.checkFree && (await this.taken(tx, plan.type, number))) continue;
      if (!plan.series.used) {
        // Only while the pattern is still the one planned with: another process may have changed or removed it
        // within the cache time, and a used pattern's text and reset never change again after this.
        const knex = await tx.client<Knex>();
        const marked = await knex(SERIES)
          .where({
            id: plan.series.id,
            pattern: plan.series.pattern,
            reset: plan.series.reset,
          })
          .update({ used: tx.dialect === 'sqlite' ? 1 : true });
        this.forget(plan.type.key);
        if (Number(marked) === 0)
          throw new NumberingError(
            'NUMBERING_SERIES_CHANGED',
            `The pattern ${plan.series.pattern} was changed meanwhile: save again.`,
          );
      }
      return { number, seriesId: plan.series.id };
    }
    throw new NumberingError(
      'NUMBERING_EXHAUSTED',
      `${MAX_SKIPS} numbers in a row of ${plan.series.pattern} were taken.`,
    );
  }

  /** Writes a type's settings row, creating it the first time. */
  private async saveSettings(
    tx: DatabaseConnection,
    typeKey: string,
    values: { manualNumber?: boolean | null; manualUsed?: boolean },
  ): Promise<void> {
    const existing = await tx.query
      .selectFrom(NUMBERING_TABLES.settings)
      .select(['type'])
      .where('type', '=', typeKey)
      .executeTakeFirst();
    if (existing)
      await tx.query
        .updateTable(NUMBERING_TABLES.settings)
        .set({ ...values, updatedAt: new Date() })
        .where('type', '=', typeKey)
        .execute();
    else
      await tx.query
        .insertInto(NUMBERING_TABLES.settings)
        .values({
          type: typeKey,
          manualNumber: null,
          manualUsed: false,
          ...values,
          updatedAt: new Date(),
        })
        .execute();
  }

  /** Before the transaction: refuses a typed number when the type does not take one. */
  /** Whether a new record of the type may take a number typed by hand ("Cho nhập tay"); read through the 30 s cache. */
  async manualNumber(typeKey: string): Promise<boolean> {
    const type = this.type(typeKey);
    return this.manualAllowed(type, (await this.load(type)).manualSetting);
  }

  async assertManualAllowed(typeKey: string, field: string): Promise<void> {
    const type = this.type(typeKey);
    const state = await this.load(type);
    if (!this.manualAllowed(type, state.manualSetting))
      throw new NumberingError(
        'MANUAL_NUMBER_DISABLED',
        `${type.key} does not take a number typed by hand.`,
        field,
      );
  }

  /** Inside the transaction: the number of an amended document (`-1`, `-2`…) must be free; nothing is remembered. */
  async assertFree(
    tx: DatabaseConnection,
    typeKey: string,
    number: string,
    field: string,
  ): Promise<void> {
    if (await this.taken(tx, this.type(typeKey), number))
      throw new NumberingError(
        'NUMBER_TAKEN',
        `${number} is already used by another ${typeKey}.`,
        field,
      );
  }

  /** Inside the transaction: a typed number must be free; the type remembers that numbers were typed. */
  async useManual(
    tx: DatabaseConnection,
    typeKey: string,
    number: string,
    field: string,
  ): Promise<void> {
    const type = this.type(typeKey);
    if (this.reserved.has(type.key)) await this.lockNumbers(tx, type.key);
    if (await this.taken(tx, type, number))
      throw new NumberingError(
        'NUMBER_TAKEN',
        `${number} is already used by another ${type.key}.`,
        field,
      );
    if (this.cache.get(type.key)?.manualUsed) return;
    await this.saveSettings(tx, type.key, { manualUsed: true });
    this.forget(type.key);
  }

  // ---------------------------------------------------------------------------------------------- Administration

  private async counterRow(
    seriesId: string,
    period: string,
    unitKey: string,
  ): Promise<{ value: number; updatedAt: Date | null }> {
    const row = await this.database
      .connection()
      .query.selectFrom(NUMBERING_TABLES.counters)
      .select(['lastValue', 'updatedAt'])
      .where('seriesId', '=', seriesId)
      .where('periodKey', '=', period)
      .where('unitKey', '=', unitKey)
      .executeTakeFirst<{ lastValue: unknown; updatedAt: unknown }>();
    const at = row?.updatedAt ? new Date(row.updatedAt as string) : null;
    return {
      value: Number(row?.lastValue ?? 0),
      updatedAt: at && !Number.isNaN(at.getTime()) ? at : null,
    };
  }

  /**
   * The next `count` numbers a pattern would issue today, read only: the counter is read, never raised, so
   * showing them reserves nothing. A pattern with {DV} needs `unitId`.
   */
  async nextNumbers(
    seriesId: string,
    options: {
      readonly count: number;
      readonly unitId?: string;
      readonly at?: Date;
    },
  ): Promise<readonly string[]> {
    const series = await this.findSeries(seriesId);
    const parsed = parsePattern(series.pattern);
    if (parsed.perUnit && !options.unitId) return [];
    const context = {
      ...dateParts(options.at ?? new Date(), this.timeZone),
      unitId: options.unitId ?? null,
    };
    const period = periodKey(series.reset, context);
    const { value } = await this.counterRow(
      series.id,
      period,
      parsed.perUnit ? (options.unitId ?? '') : '',
    );
    const out: string[] = [];
    for (let i = 1; i <= options.count; i++)
      try {
        out.push(renderNumber(parsed, context, value + i));
      } catch {
        break;
      }
    return out;
  }

  /** Every pattern of a type with the number it issues next today (with {DV}: for `unitId`). */
  async state(
    typeKey: string,
    options: { readonly unitId?: string; readonly at?: Date } = {},
  ): Promise<NumberingTypeState> {
    const type = this.type(typeKey);
    this.forget(type.key);
    const loaded = await this.load(type);
    const series = await Promise.all(
      loaded.series.map(async (item): Promise<NumberingSeriesState> => {
        const parsed = parsePattern(item.pattern);
        const context = {
          ...dateParts(options.at ?? new Date(), this.timeZone),
          unitId: options.unitId ?? null,
        };
        const period = periodKey(item.reset, context);
        const unitKey = parsed.perUnit ? (options.unitId ?? '') : '';
        const counter = await this.counterRow(item.id, period, unitKey);
        const nextValue = counter.value + 1;
        const capacity =
          parsed.digits > 0 ? 10 ** Math.min(parsed.digits, 9) - 1 : null;
        let lastIssued: NumberingSeriesState['lastIssued'] = null;
        if (
          counter.value > 0 &&
          counter.updatedAt &&
          (!parsed.perUnit || options.unitId)
        )
          try {
            lastIssued = {
              number: renderNumber(parsed, context, counter.value),
              at: counter.updatedAt.toISOString(),
            };
          } catch {
            lastIssued = null;
          }
        let next: string | null = null;
        if (!parsed.perUnit || options.unitId)
          try {
            next = renderNumber(parsed, context, nextValue);
          } catch {
            next = null;
          }
        return {
          ...item,
          next,
          nextValue,
          periodKey: period,
          usedInPeriod: counter.value,
          capacity,
          nearlyFull: capacity !== null && counter.value >= capacity * 0.9,
          lastIssued,
        };
      }),
    );
    return {
      type: type.key,
      kind: type.kind,
      title: type.title,
      subsystem: type.subsystem,
      manualNumber: this.manualAllowed(type, loaded.manualSetting),
      manualSetting: loaded.manualSetting,
      series,
    };
  }

  /** The first number a pattern would issue, without saving anything ("Xem trước"). */
  preview(
    typeKey: string,
    input: {
      readonly pattern: string;
      readonly reset: NumberingReset;
      readonly unitId?: string;
      readonly at?: Date;
      readonly value?: number;
    },
  ): string {
    this.type(typeKey);
    const parsed = this.checked(input.pattern, input.reset);
    try {
      return renderNumber(
        parsed,
        {
          ...dateParts(input.at ?? new Date(), this.timeZone),
          // Without a unit the code shows as written, so the preview still reads.
          unitId: input.unitId ?? 'DV',
        },
        input.value ?? 1,
      );
    } catch (error) {
      if (error instanceof PatternError)
        throw new NumberingError(error.reason, error.message, 'pattern');
      throw error;
    }
  }

  private checked(pattern: string, reset: NumberingReset): ParsedPattern {
    try {
      return checkPattern(pattern, reset);
    } catch (error) {
      if (error instanceof PatternError)
        throw new NumberingError(error.reason, error.message, 'pattern');
      throw error;
    }
  }

  private checkConditions(
    type: DocumentType,
    conditions: readonly NumberingCondition[],
  ): void {
    const fields = new Set([
      ...Object.keys(type.fields),
      ...(type.kind === 'document' ? ['unitId', 'referenceNo'] : []),
    ]);
    if (conditions.length > 10)
      throw new NumberingError(
        'NUMBERING_CONDITION_INVALID',
        'A pattern has at most 10 conditions.',
        'conditions',
      );
    for (const condition of conditions) {
      if (!fields.has(condition.field))
        throw new NumberingError(
          'NUMBERING_CONDITION_INVALID',
          `${type.key} has no field ${condition.field}.`,
          'conditions',
        );
      if (!['eq', 'ne', 'in'].includes(condition.op))
        throw new NumberingError(
          'NUMBERING_CONDITION_INVALID',
          `Unknown operator ${condition.op}.`,
          'conditions',
        );
      if ((condition.op === 'in') !== Array.isArray(condition.value))
        throw new NumberingError(
          'NUMBERING_CONDITION_INVALID',
          '`in` takes a list, `eq` and `ne` one value.',
          'conditions',
        );
    }
  }

  /** Two patterns of one type may not share the start of their fixed text (numbering.md, "Bộ đếm"). */
  private checkPrefix(
    series: readonly NumberingSeries[],
    pattern: string,
    except?: string,
  ): void {
    const prefix = parsePattern(pattern).prefix;
    const clash = series.find(
      (item) =>
        item.id !== except &&
        prefixesOverlap(parsePattern(item.pattern).prefix, prefix),
    );
    if (clash)
      throw new NumberingError(
        'NUMBERING_PREFIX_TAKEN',
        `${pattern} could issue the numbers of ${clash.pattern}: start it with other fixed text.`,
        'pattern',
      );
  }

  private async findSeries(id: string): Promise<NumberingSeries> {
    const row = await this.database
      .connection()
      .query.selectFrom(NUMBERING_TABLES.series)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row || (await this.closedTypes()).has(String(row.type)))
      throw new NumberingError(
        'NUMBERING_SERIES_NOT_FOUND',
        `There is no numbering pattern ${id}.`,
      );
    return seriesOf(row);
  }

  private async write<T>(
    typeKey: string,
    work: (tx: DatabaseConnection) => Promise<T>,
    /** An administrator's change under their operation key: the receipt's transaction holds this one. */
    call?: ReceiptCall,
  ): Promise<T> {
    try {
      return await transactionUnder(this.database.connection(), call, work);
    } finally {
      this.forget(typeKey);
    }
  }

  /** {@link write} under an administrator's operation key (none for an internal caller). */
  private writeUnder<T>(
    call: ReceiptCall | undefined,
    typeKey: string,
    work: (tx: DatabaseConnection) => Promise<T>,
  ): Promise<T> {
    return this.write(typeKey, work, call);
  }

  /** A new pattern, placed just above the default one. */
  async addSeries(
    typeKey: string,
    input: {
      readonly pattern: string;
      readonly reset: NumberingReset;
      readonly conditions?: readonly NumberingCondition[];
      readonly active?: boolean;
    },
    receipt?: OperationReceipt,
  ): Promise<NumberingSeries> {
    // Before the prefix check, which the first pattern makes refuse its own retry. The route checked `update`.
    const call = receiptCall(receipt, {
      operation: `numbering.seriesCreate:${typeKey}`,
      input,
    });
    const prior = await replayReceipt<NumberingSeries>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const type = this.type(typeKey);
    this.checked(input.pattern, input.reset);
    const conditions = input.conditions ?? [];
    this.checkConditions(type, conditions);
    if (!conditions.length)
      throw new NumberingError(
        'NUMBERING_CONDITION_INVALID',
        'Only the default pattern applies without a condition.',
        'conditions',
      );
    this.forget(type.key);
    const { series } = await this.load(type);
    this.checkPrefix(series, input.pattern);
    const others = series.filter((item) => !item.isDefault);
    const item: NumberingSeries = {
      id: randomUUID(),
      type: type.key,
      pattern: input.pattern,
      conditions,
      sortOrder: (others.at(-1)?.sortOrder ?? 0) + 10,
      reset: input.reset,
      active: input.active ?? true,
      isDefault: false,
      used: false,
    };
    return this.writeUnder(call, type.key, async (tx) => {
      const now = new Date();
      await tx.query
        .insertInto(NUMBERING_TABLES.series)
        .values({
          ...item,
          conditions: JSON.stringify(conditions),
          createdAt: now,
          updatedAt: now,
        })
        .execute();
      await this.audit()?.record(tx, {
        category: 'admin',
        action: 'numbering.seriesCreate',
        objectType: 'numbering.series',
        objectId: item.id,
        objectLabel: `${type.key}: ${item.pattern}`,
        changes: {
          fields: {
            pattern: { from: null, to: item.pattern },
            reset: { from: null, to: item.reset },
            conditions: { from: null, to: conditions },
            active: { from: null, to: item.active },
          },
        },
      });
      return item;
    });
  }

  /**
   * Changes a pattern. Once it has issued a number its text and reset are fixed (a new pattern takes over instead),
   * so numbers already issued never meet a differently shaped counter; conditions and "in use" stay editable. The
   * default pattern keeps no conditions and stays in use.
   */
  async updateSeries(
    id: string,
    changes: {
      readonly pattern?: string;
      readonly reset?: NumberingReset;
      readonly conditions?: readonly NumberingCondition[];
      readonly active?: boolean;
    },
  ): Promise<NumberingSeries> {
    const before = await this.findSeries(id);
    const type = this.type(before.type);
    const after: NumberingSeries = {
      ...before,
      ...(changes.pattern !== undefined ? { pattern: changes.pattern } : {}),
      ...(changes.reset !== undefined ? { reset: changes.reset } : {}),
      ...(changes.conditions !== undefined
        ? { conditions: changes.conditions }
        : {}),
      ...(changes.active !== undefined ? { active: changes.active } : {}),
    };
    if (
      before.used &&
      (after.pattern !== before.pattern || after.reset !== before.reset)
    )
      throw new NumberingError(
        'NUMBERING_SERIES_USED',
        `${before.pattern} has issued numbers: add a new pattern instead of changing it.`,
        'pattern',
      );
    if (before.isDefault && (after.conditions.length > 0 || !after.active))
      throw new NumberingError(
        'NUMBERING_DEFAULT_LOCKED',
        'The default pattern applies to everything and stays in use.',
      );
    if (!before.isDefault && !after.conditions.length)
      throw new NumberingError(
        'NUMBERING_CONDITION_INVALID',
        'Only the default pattern applies without a condition.',
        'conditions',
      );
    this.checked(after.pattern, after.reset);
    this.checkConditions(type, after.conditions);
    if (after.pattern !== before.pattern) {
      this.forget(type.key);
      this.checkPrefix((await this.load(type)).series, after.pattern, id);
    }
    const fields: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of ['pattern', 'reset', 'conditions', 'active'] as const)
      if (JSON.stringify(before[key]) !== JSON.stringify(after[key]))
        fields[key] = { from: before[key], to: after[key] };
    if (!Object.keys(fields).length) return before;
    const reshaped =
      after.pattern !== before.pattern || after.reset !== before.reset;
    return this.write(type.key, async (tx) => {
      let update = tx.query
        .updateTable(NUMBERING_TABLES.series)
        .set({
          pattern: after.pattern,
          reset: after.reset,
          conditions: after.isDefault ? null : JSON.stringify(after.conditions),
          active: after.active,
          updatedAt: new Date(),
        })
        .where('id', '=', id);
      // A number issued since it was read makes the pattern used; its shape then stays.
      if (reshaped) update = update.where('used', '=', false);
      const result = await update.execute();
      if (result.updatedCount === 0)
        throw new NumberingError(
          reshaped ? 'NUMBERING_SERIES_USED' : 'NUMBERING_SERIES_NOT_FOUND',
          reshaped
            ? `${before.pattern} has issued numbers: add a new pattern instead of changing it.`
            : `There is no numbering pattern ${id}.`,
          reshaped ? 'pattern' : undefined,
        );
      await this.audit()?.record(tx, {
        category: 'admin',
        action: 'numbering.seriesUpdate',
        objectType: 'numbering.series',
        objectId: id,
        objectLabel: `${type.key}: ${after.pattern}`,
        changes: { fields },
      });
      return after;
    });
  }

  /** Removes a pattern that never issued a number; the default one stays. */
  async removeSeries(id: string): Promise<void> {
    const before = await this.findSeries(id);
    if (before.isDefault)
      throw new NumberingError(
        'NUMBERING_DEFAULT_LOCKED',
        'The default pattern cannot be removed.',
      );
    if (before.used)
      throw new NumberingError(
        'NUMBERING_SERIES_USED',
        `${before.pattern} has issued numbers: stop using it instead.`,
      );
    await this.write(before.type, async (tx) => {
      await tx.query
        .deleteFrom(NUMBERING_TABLES.counters)
        .where('seriesId', '=', id)
        .execute();
      // Not if a number was issued since it was read.
      const removed = await tx.query
        .deleteFrom(NUMBERING_TABLES.series)
        .where('id', '=', id)
        .where('used', '=', false)
        .execute();
      if (removed.deletedCount === 0)
        throw new NumberingError(
          'NUMBERING_SERIES_USED',
          `${before.pattern} has issued numbers: stop using it instead.`,
        );
      await this.audit()?.record(tx, {
        category: 'admin',
        action: 'numbering.seriesDelete',
        objectType: 'numbering.series',
        objectId: id,
        objectLabel: `${before.type}: ${before.pattern}`,
        changes: { fields: { pattern: { from: before.pattern, to: null } } },
      });
    });
  }

  /** The order patterns are tried in: every pattern but the default, which stays last. */
  async reorder(typeKey: string, ids: readonly string[]): Promise<void> {
    const type = this.type(typeKey);
    this.forget(type.key);
    const { series } = await this.load(type);
    const others = series.filter((item) => !item.isDefault);
    if (
      ids.length !== others.length ||
      new Set(ids).size !== ids.length ||
      !others.every((item) => ids.includes(item.id))
    )
      throw new NumberingError(
        'NUMBERING_ORDER_INVALID',
        'List every pattern but the default one, each once.',
      );
    await this.write(type.key, async (tx) => {
      for (const [index, id] of ids.entries())
        await tx.query
          .updateTable(NUMBERING_TABLES.series)
          .set({ sortOrder: (index + 1) * 10, updatedAt: new Date() })
          .where('id', '=', id)
          .execute();
      await this.audit()?.record(tx, {
        category: 'admin',
        action: 'numbering.seriesOrder',
        objectType: 'numbering.series',
        objectId: type.key,
        objectLabel: type.key,
        changes: {
          fields: {
            order: {
              from: others.map((item) => item.pattern),
              to: ids.map(
                (id) => others.find((item) => item.id === id)!.pattern,
              ),
            },
          },
        },
      });
    });
  }

  /**
   * Sets the number a pattern issues next in one period (and unit), such as 1000 after moving from another system.
   * It must be above the largest number already issued there, so nothing is issued twice.
   */
  async setNext(
    id: string,
    input: {
      readonly next: number;
      readonly at?: Date;
      readonly unitId?: string;
    },
  ): Promise<{ periodKey: string; unitKey: string; next: number }> {
    const series = await this.findSeries(id);
    const parsed = parsePattern(series.pattern);
    if (parsed.perUnit && !input.unitId)
      throw new NumberingError(
        'NUMBERING_UNIT_REQUIRED',
        `${series.pattern} counts per unit: name the unit.`,
        'unitId',
      );
    const context = {
      ...dateParts(input.at ?? new Date(), this.timeZone),
      unitId: input.unitId ?? null,
    };
    const period = periodKey(series.reset, context);
    const unitKey = parsed.perUnit ? (input.unitId ?? '') : '';
    return this.write(series.type, async (tx) => {
      // Raising the counter locks its row, so a number issued meanwhile is seen before the check.
      const current = (await this.next(tx, id, period, unitKey)) - 1;
      if (!Number.isSafeInteger(input.next) || input.next <= current)
        throw new NumberingError(
          'NUMBERING_NEXT_TOO_LOW',
          `The next number must be above ${current}, the largest already issued.`,
          'next',
        );
      await tx.query
        .updateTable(NUMBERING_TABLES.counters)
        .set({ lastValue: input.next - 1 })
        .where('seriesId', '=', id)
        .where('periodKey', '=', period)
        .where('unitKey', '=', unitKey)
        .execute();
      await this.audit()?.record(tx, {
        category: 'admin',
        action: 'numbering.counterSet',
        objectType: 'numbering.series',
        objectId: id,
        objectLabel: `${series.type}: ${series.pattern}`,
        changes: {
          fields: { next: { from: current + 1, to: input.next } },
          details: { periodKey: period, unitKey },
        },
      });
      return { periodKey: period, unitKey, next: input.next };
    });
  }

  /** Turns typing a number by hand on or off for a type; `null` goes back to the default. */
  async setManual(
    typeKey: string,
    manualNumber: boolean | null,
  ): Promise<void> {
    const type = this.type(typeKey);
    this.forget(type.key);
    const before = (await this.load(type)).manualSetting;
    if (before === manualNumber) return;
    await this.write(type.key, async (tx) => {
      await this.saveSettings(tx, type.key, { manualNumber });
      await this.audit()?.record(tx, {
        category: 'admin',
        action: 'numbering.settingsUpdate',
        objectType: 'numbering.series',
        objectId: type.key,
        objectLabel: type.key,
        changes: {
          fields: { manualNumber: { from: before, to: manualNumber } },
        },
      });
    });
  }
}

export const numberingServiceToken: ServiceToken<NumberingService> =
  createServiceToken<NumberingService>('erp2.numbering');
