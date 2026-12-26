import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createRepositoryLifecycleStore,
  LifecycleRuntime,
  SYSTEM_ACTOR,
  type EffectDispatcher,
  type GuardVerdict,
  type JsonObject,
  type LifecycleActor,
  type LifecycleLogger,
  type LifecycleRecord,
  type TransitionHookContext,
} from '@nocobase/lifecycle';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import type { DocumentChain } from '../documents/chain.js';
import {
  docKey,
  parseDocKey,
  type DocumentRegistry,
  type DocumentType,
} from '../documents/registry.js';
import { noteRuleLocation } from './rule-location.js';
import { NO_APPROVAL, type ApprovalGate, type SubmitPlan } from './approval.js';
import {
  COUNTED_STATUSES,
  progressColumnOf,
  type FollowUpDefinition,
  type ProcessVersionDefinition,
  type RuledTransition,
} from './declaration.js';
import {
  buildProcessLifecycle,
  DEFINITION_FIELD,
  lifecycleNameOf,
  type DocumentLifecycleTypes,
  type DocumentRecord as LifecycleDocument,
  type ProcessHooks,
} from './lifecycle.js';
import { ProcessEffectRuns } from './effect-runs.js';
import { ProcessParameters } from './parameters.js';
import { insideQueuedStep } from './queued-step.js';
import type { PostingGate } from './posting.js';
import type { WorkGate } from './work.js';
import {
  belowOf,
  directSources,
  lockEntries,
  round,
  type BelowRow,
  type LockedEntry,
} from './progress.js';

/** Whether a document below counts for a part (Đã duyệt or later): the document-level link, not a line's. */
const countedBelow = (rows: readonly BelowRow[]): boolean =>
  rows.some((row) => row.sourceLineId === null && row.counted > 0);

/** The document whose change moved another one: kept on the automatic step's log entry and its audit row. */
export interface ProcessCause {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  /** The document moving itself on after "Tiếp tục". */
  readonly resumed?: boolean;
}

/** What one source line still has room for, for a type created from it (process.md, "Còn lại"). */
export interface SourceLineRoom {
  readonly sourceKey: string;
  readonly lineId: string;
  /** The source line's tracked quantity. */
  readonly quantity: number;
  /** What the documents below of this type that are not cancelled already take, drafts included. */
  readonly allocated: number;
  /** `quantity - allocated`, never below 0: the default of a new document's line. */
  readonly remaining: number;
  /** With the source's overrun parameter: the most a new document may still take. */
  readonly limit: number;
  /** The source line's values, for copying. */
  readonly values: Readonly<Record<string, unknown>>;
  /** A service line, on a paper that takes goods only: nothing of it is copied. */
  readonly service?: boolean;
}

type Category = 'cancelled' | 'counted' | 'open';
const categoryOf = (status: string | null | undefined): Category =>
  status === 'cancelled'
    ? 'cancelled'
    : COUNTED_STATUSES.includes(String(status))
      ? 'counted'
      : 'open';

const isConnection = (value: unknown): value is DatabaseConnection =>
  !!value &&
  typeof value === 'object' &&
  'query' in value &&
  'transaction' in value;

const numberOf = (record: Readonly<Record<string, unknown>>) =>
  typeof record.number === 'string' && record.number ? record.number : null;

const VERSION_SUFFIX = /\.v(\d+)$/u;

/**
 * The process of every document type on `@nocobase/lifecycle` (docs/design/process.md; `.agents/rules/process.md`).
 * It builds one lifecycle per type and process version, keeps the registry, the audit trail and the documents above in
 * step with each transition inside its transaction, computes progress and fires the automatic steps as the system.
 */
export class ProcessEngine {
  readonly runtime: LifecycleRuntime;
  readonly parameters: ProcessParameters;
  /** The follow-up runs as the run history reads them. */
  readonly effectRuns: ProcessEffectRuns;
  private readonly hooks: ProcessHooks;
  private readonly work: () => WorkGate | undefined;
  private readonly posting: () => PostingGate | undefined;

  constructor(
    private readonly database: DatabaseManager,
    private readonly registry: DocumentRegistry,
    private readonly chain: DocumentChain,
    private readonly audit: () => AuditService | undefined,
    private readonly approval: () => ApprovalGate = () => NO_APPROVAL,
    private readonly resolve: <T>(token: ServiceToken<T>) => T = () => {
      throw new Error('No service container.');
    },
    options: {
      readonly dispatcher?: EffectDispatcher;
      readonly logger?: LifecycleLogger;
      /** Work assignment (phase 10), when registered. */
      readonly work?: () => WorkGate | undefined;
      /** The ledger (accounting.md 3.4), when registered. */
      readonly posting?: () => PostingGate | undefined;
    } = {},
  ) {
    this.work = options.work ?? (() => undefined);
    this.posting = options.posting ?? (() => undefined);
    this.runtime = new LifecycleRuntime({
      store: createRepositoryLifecycleStore(database),
      ...(options.dispatcher ? { dispatcher: options.dispatcher } : {}),
      ...(options.logger ? { logger: options.logger } : {}),
    });
    this.parameters = new ProcessParameters(database, registry, audit);
    this.effectRuns = new ProcessEffectRuns(database);
    this.hooks = {
      afterTransition: (type, context) => this.afterTransition(type, context),
      effectiveBelow: (handle, type, id) =>
        this.effectiveBelow(this.connectionOf(handle), type, id),
      rule: (handle, type, transition, record, actor) =>
        this.rule(this.connectionOf(handle), type, transition, record, actor),
      runFollowUp: (type, followUp, context) =>
        Promise.resolve(
          followUp.run({
            type: type.key,
            record: context.record,
            transition: context.transition,
            from: context.from,
            to: context.to,
            attempt: context.attempt,
            idempotencyKey: context.idempotencyKey,
            signal: context.signal,
            resolve: <T>(token: ServiceToken<T>) => this.resolve(token),
          }),
        ),
    };
  }

  /** Registers every process version of a document type; the registry calls it for each type it adds. */
  register(type: DocumentType): void {
    if (type.kind !== 'document') return;
    for (const version of type.processModel.versions) {
      const name = lifecycleNameOf(type.key, version.version);
      if (this.runtime.names().includes(name)) continue;
      this.runtime.register(buildProcessLifecycle(type, version, this.hooks), {
        services: (handle: unknown) => ({ handle }),
      });
    }
  }

  private connectionOf(handle: unknown): DatabaseConnection {
    return isConnection(handle) ? handle : this.database.connection();
  }

  /** The lifecycle a document runs: the one that created it, or for a row older than the process, the first. */
  lifecycleOf(
    type: DocumentType,
    record: Readonly<Record<string, unknown>>,
  ): string {
    const bound = record[DEFINITION_FIELD];
    return typeof bound === 'string' && bound
      ? bound
      : lifecycleNameOf(type.key, type.processModel.version);
  }

  /** The declared version a document runs. */
  versionOf(
    type: DocumentType,
    record: Readonly<Record<string, unknown>>,
  ): ProcessVersionDefinition & { readonly version: number } {
    const match = VERSION_SUFFIX.exec(this.lifecycleOf(type, record));
    const number = match ? Number(match[1]) : type.processModel.version;
    return (
      type.processModel.versions.find((item) => item.version === number) ??
      type.processModel.versions[0]
    );
  }

  /**
   * Creates a document in its current process version, inside the caller's transaction: the status, its time, the
   * version counter and the definition are the lifecycle's to write.
   */
  async create(
    tx: DatabaseConnection,
    type: DocumentType,
    values: Readonly<Record<string, unknown>>,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const rest: Record<string, unknown> = { ...values };
    for (const field of [
      'status',
      'statusChangedAt',
      'lifecycleVersion',
      DEFINITION_FIELD,
    ])
      delete rest[field];
    const result = await this.runtime.create(
      lifecycleNameOf(type.key, type.processModel.version),
      rest,
      { actor: { id: userId }, transaction: tx },
    );
    return { ...rest, ...result.record };
  }

  /** Fires a step of a document inside the caller's transaction. */
  async fire(
    tx: DatabaseConnection,
    type: DocumentType,
    record: Readonly<Record<string, unknown>>,
    transition: string,
    options: {
      readonly actor: LifecycleActor;
      readonly input?: JsonObject;
      readonly expectVersion?: number;
      readonly requestId?: string;
    },
  ) {
    return this.runtime.fire(
      this.lifecycleOf(type, record),
      String(record.id),
      transition,
      {
        actor: options.actor,
        manual: !options.actor.system,
        ...(options.input ? { input: options.input } : {}),
        ...(options.expectVersion !== undefined
          ? { expect: { version: options.expectVersion } }
          : {}),
        ...(options.requestId ? { requestId: options.requestId } : {}),
        transaction: tx,
      },
    );
  }

  /** Where Gửi duyệt takes this document and the approval run it opens, planned before its transaction. */
  prepareSubmit(
    type: DocumentType,
    record: Readonly<Record<string, unknown>>,
    userId: string,
  ): Promise<SubmitPlan> {
    return this.approval().prepareSubmit({ type: type.key, record, userId });
  }

  approvalGate(): ApprovalGate {
    return this.approval();
  }

  /** Work assignment, when registered (`server/process/work.ts`). */
  workGate(): WorkGate | undefined {
    return this.work();
  }

  /**
   * What the ledger needs for a step a person fires (Gửi duyệt, Huỷ), read before the step's transaction and handed to it as
   * the input `$posting`; empty when the type posts nothing or no ledger is registered (`server/process/posting.ts`).
   */
  async preparePosting(
    type: DocumentType,
    userId: string,
  ): Promise<JsonObject> {
    const plan = await this.posting()?.prepare({ type: type.key, userId });
    return (plan ?? {}) as JsonObject;
  }

  /** Documents below that are not cancelled, of any type. One grouped statement. */
  async effectiveBelow(
    connection: DatabaseConnection,
    type: DocumentType,
    id: string,
  ): Promise<number> {
    const rows = await belowOf(connection, [docKey(type.key, id)]);
    return rows
      .filter((row) => row.sourceLineId === null)
      .reduce(
        (sum, row) =>
          sum +
          (type.processModel.draftsBelowDoNotCount
            ? row.submitted
            : row.effective),
        0,
      );
  }

  /** Locks the registry rows of the sources of a new or edited document; see `lockEntries`. */
  lock(
    tx: DatabaseConnection,
    keys: readonly string[],
  ): Promise<Map<string, LockedEntry>> {
    return lockEntries(tx, keys);
  }

  /**
   * What the lines of each source still have room for, for documents of `target`: the source line quantities less
   * every document of `target` below that is not cancelled, drafts included (process.md: "Số còn lại trừ cả bản
   * nháp"), and the limit with the source's overrun parameter of its own version. Call it after locking the sources.
   * `exclude` leaves out the document being edited. Two statements per source type plus one aggregate.
   */
  async room(
    connection: DatabaseConnection,
    target: DocumentType,
    sources: readonly { readonly type: string; readonly id: string }[],
    exclude?: string,
  ): Promise<SourceLineRoom[]> {
    const tracked = sources.filter(
      (source) => target.processModel.from[source.type]?.lines,
    );
    if (!tracked.length) return [];
    const below = await belowOf(
      connection,
      tracked.map((source) => docKey(source.type, source.id)),
      { type: target.key, ...(exclude ? { exclude } : {}) },
    );
    const allocated = new Map<string, number>();
    for (const row of below)
      if (row.sourceLineId)
        allocated.set(`${row.sourceKey}|${row.sourceLineId}`, row.allocated);
    const result: SourceLineRoom[] = [];
    const byType = new Map<string, string[]>();
    for (const source of tracked)
      byType.set(source.type, [...(byType.get(source.type) ?? []), source.id]);
    for (const [typeKey, ids] of byType) {
      const sourceType = this.registry.get(typeKey);
      const from = target.processModel.from[typeKey];
      const lines = from.lines!;
      const table = sourceType?.lines.find((line) => line.key === lines.from);
      if (!sourceType || !table) continue;
      const part = sourceType.processModel.parts.find(
        (item) => item.type === target.key,
      );
      const documents = await connection.query
        .selectFrom(sourceType.collection)
        .select(['id', 'paramVersionId'])
        .where('id', 'in', ids)
        .execute<{ id: string; paramVersionId: string | null }>();
      const overrun = new Map<string, number>();
      for (const document of documents) {
        const values = part?.overrun
          ? await this.parameters.valuesFor(
              connection,
              sourceType,
              document.paramVersionId,
            )
          : {};
        const percent = part?.overrun ? Number(values[part.overrun] ?? 0) : 0;
        overrun.set(String(document.id), percent);
      }
      const rows = await connection.query
        .selectFrom(table.collection)
        .selectAll()
        .where('documentId', 'in', ids)
        .orderBy('documentId')
        .orderBy('sort')
        .orderBy('id')
        .execute<Record<string, unknown>>();
      // Fixed assets are received too (they make cards), so only true services are marked.
      const services = new Set<string>();
      if (lines.goodsOnly && rows.length) {
        const items = await connection.query
          .selectFrom('items')
          .select(['id', 'isStockItem', 'isFixedAsset'])
          .where('id', 'in', [
            ...new Set(rows.map((row) => String(row.itemCode))),
          ])
          .execute<Record<string, unknown>>();
        for (const item of items)
          if (!Number(item.isStockItem) && !Number(item.isFixedAsset))
            services.add(String(item.id));
      }
      for (const row of rows) {
        const sourceKey = docKey(typeKey, String(row.documentId));
        const quantity = Number(row[lines.quantity.from] ?? 0);
        const taken = lines.takenFrom
          ? Number(row[lines.takenFrom] ?? 0)
          : (allocated.get(`${sourceKey}|${String(row.id)}`) ?? 0);
        const percent = overrun.get(String(row.documentId)) ?? 0;
        result.push({
          sourceKey,
          lineId: String(row.id),
          quantity,
          allocated: round(taken),
          remaining: round(Math.max(quantity - taken, 0)),
          limit:
            lines.takenFrom !== undefined
              ? Number.POSITIVE_INFINITY
              : round(Math.max(quantity * (1 + percent / 100) - taken, 0)),
          values: row,
          ...(services.has(String(row.itemCode)) ? { service: true } : {}),
        });
      }
    }
    return result;
  }

  /**
   * Brings the documents `keys` up to date with what is below them, inside the transaction that changed it: their
   * progress columns, and the automatic steps (process.md, "Phần thực hiện"), fired as the system with `cause` on the
   * log and the audit row. Each source is locked first, so two changes below one document never miss each other.
   * One lock statement, one grouped aggregate for every part of every source, one read of the sources and one of the
   * tracked lines per source type, whatever the number of documents below.
   */
  async settle(
    tx: DatabaseConnection,
    keys: readonly string[],
    cause?: ProcessCause,
  ): Promise<void> {
    const locked = await lockEntries(tx, keys);
    const sources = [...locked.values()].filter(
      (entry) => this.registry.get(entry.type)?.processModel.hasExecution,
    );
    if (!sources.length) return;
    const below = await belowOf(
      tx,
      sources.map((entry) => entry.key),
    );
    const byType = new Map<string, LockedEntry[]>();
    for (const entry of sources)
      byType.set(entry.type, [...(byType.get(entry.type) ?? []), entry]);
    for (const [typeKey, entries] of byType) {
      const type = this.registry.get(typeKey)!;
      const ids = entries.map((entry) => entry.recordId);
      const records = await tx.query
        .selectFrom(type.collection)
        .select([
          'id',
          'number',
          'status',
          DEFINITION_FIELD,
          ...type.processModel.progressColumns,
        ])
        .where('id', 'in', ids)
        .execute<Record<string, unknown>>();
      const quantities = await this.trackedQuantities(tx, type, ids);
      for (const record of records) {
        const key = docKey(type.key, String(record.id));
        await this.settleOne(
          tx,
          type,
          record,
          below.filter((row) => row.sourceKey === key),
          quantities,
          cause,
        );
      }
    }
  }

  /** Whether the documents of `below` take a tracked line quantity from documents of `type`. */
  private tracksLines(type: DocumentType, below: string): boolean {
    const lines = this.registry.get(below)?.processModel.from[type.key]?.lines;
    return !!lines && type.lines.some((line) => line.key === lines.from);
  }

  /** The tracked line quantities of `ids`, by `<part>|<document>`: one statement per line table a part tracks. */
  private async trackedQuantities(
    tx: DatabaseConnection,
    type: DocumentType,
    ids: readonly string[],
  ): Promise<Map<string, Map<string, number>>> {
    const result = new Map<string, Map<string, number>>();
    const reads = new Map<string, { table: string; field: string }>();
    for (const part of type.processModel.parts) {
      const lines = this.registry.get(part.type)?.processModel.from[type.key]
        ?.lines;
      const table = lines
        ? type.lines.find((line) => line.key === lines.from)
        : undefined;
      if (lines && table)
        reads.set(part.key, {
          table: table.collection,
          field: lines.quantity.from,
        });
    }
    const cache = new Map<string, Record<string, unknown>[]>();
    for (const [partKey, read] of reads) {
      let rows = cache.get(read.table);
      if (!rows) {
        rows = await tx.query
          .selectFrom(read.table)
          .selectAll()
          .where('documentId', 'in', [...ids])
          .execute<Record<string, unknown>>();
        cache.set(read.table, rows);
      }
      for (const row of rows) {
        const key = `${partKey}|${String(row.documentId)}`;
        const lines = result.get(key) ?? new Map<string, number>();
        lines.set(String(row.id), Number(row[read.field] ?? 0));
        result.set(key, lines);
      }
    }
    return result;
  }

  private async settleOne(
    tx: DatabaseConnection,
    type: DocumentType,
    record: Record<string, unknown>,
    below: readonly BelowRow[],
    quantities: Map<string, Map<string, number>>,
    cause: ProcessCause | undefined,
  ): Promise<void> {
    const version = this.versionOf(type, record);
    const parts = version.execution?.parts ?? [];
    const id = String(record.id);
    const progress: Record<string, number> = {};
    for (const part of parts) {
      const rows = below.filter((row) => row.type === part.type);
      if (part.progress) {
        progress[part.key] = (await part.progress(tx, [id])).get(id) ?? 0;
      } else if (this.tracksLines(type, part.type)) {
        // By quantity: what the counted documents below took of each line, at most the line's quantity. A document
        // with nothing to measure (no line, or all zero) is done as a part by count is: once a document below counts
        // (process.md, "Hoàn tất: mọi phần việc đã đủ"; the stored progress is 0 or 100).
        const lines = quantities.get(`${part.key}|${id}`);
        let total = 0;
        let done = 0;
        for (const [lineId, quantity] of lines ?? []) {
          total += quantity;
          const row = rows.find((item) => item.sourceLineId === lineId);
          done += Math.min(row?.done ?? 0, quantity);
        }
        progress[part.key] =
          total > 0
            ? round((done / total) * 100, 2)
            : countedBelow(rows)
              ? 100
              : 0;
      } else
        // By count: done once a document below counts.
        progress[part.key] = countedBelow(rows) ? 100 : 0;
    }
    const changed: Record<string, number> = {};
    for (const part of parts) {
      const column = progressColumnOf(part.key);
      if (Number(record[column] ?? NaN) !== progress[part.key])
        changed[column] = progress[part.key];
    }
    if (Object.keys(changed).length)
      await tx.query
        .updateTable(type.collection)
        .set(changed)
        .where('id', '=', id)
        .execute();
    if (!version.execution) return;
    const effective = below
      .filter((row) => row.sourceLineId === null)
      .reduce(
        (sum, row) =>
          sum +
          (type.processModel.draftsBelowDoNotCount
            ? row.submitted
            : row.effective),
        0,
      );
    const done =
      parts.length > 0 && parts.every((part) => progress[part.key] >= 100);
    const steps: string[] = [];
    let status = String(record.status);
    // approved → active → completed and back: each step the system's, in order.
    if (status === 'completed' && !done) {
      steps.push('reopen');
      status = 'active';
    }
    // An order of services billed by invoices has nothing below it in the chain and is still finished (#277).
    if (status === 'approved' && (effective > 0 || done)) {
      steps.push('start');
      status = 'active';
    }
    if (status === 'active' && done) steps.push('complete');
    else if (status === 'active' && effective === 0) steps.push('revert');
    const input: JsonObject = cause
      ? {
          cause: { type: cause.type, id: cause.id, number: cause.number },
          ...(cause.resumed ? { resumed: true } : {}),
        }
      : {};
    for (const step of steps)
      await this.runtime.fire(this.lifecycleOf(type, record), id, step, {
        actor: SYSTEM_ACTOR,
        input,
        transaction: tx,
      });
  }

  /** The type's rule for a step, with its own parameters; `true` when it declares none. */
  private async rule(
    connection: DatabaseConnection,
    type: DocumentType,
    transition: RuledTransition,
    record: LifecycleDocument,
    actor: LifecycleActor,
  ): Promise<GuardVerdict> {
    // The approval flow's own refusals come first (approval.md, "Rút lại": not once someone decided).
    if (transition === 'submit' || transition === 'withdraw') {
      const gate = await this.approval().guard?.(connection, {
        type: type.key,
        id: String(record.id),
        transition,
        actorId: actor.id,
      });
      if (gate && gate !== true) return { ...gate, kind: 'precondition' };
    }
    const rule = this.versionOf(type, record).rules?.[transition];
    if (!rule) return true;
    const verdict = await rule({
      type: type.key,
      record,
      actor,
      parameters: await this.parameters.valuesFor(
        connection,
        type,
        record.paramVersionId,
      ),
      queued: insideQueuedStep(),
      lineCount: async (key) => {
        const line = type.lines.find((item) => item.key === key);
        if (!line) return 0;
        const rows = await connection.query
          .selectFrom(line.collection)
          .select(['id'])
          .where('documentId', '=', String(record.id))
          .execute<{ id: string }>();
        return rows.length;
      },
      below: async () => {
        const rows = await connection.query
          .selectFrom('docLinks')
          .innerJoin('docRegistry', 'docRegistry.key', 'docLinks.targetKey')
          .select([
            'docRegistry.type',
            'docRegistry.recordId',
            'docRegistry.number',
            'docRegistry.status',
          ])
          .where('docLinks.sourceKey', '=', docKey(type.key, String(record.id)))
          .where('docLinks.sourceLineId', 'is', null)
          .execute<Record<string, unknown>>();
        return rows.map((row) => ({
          type: String(row.type),
          id: String(row.recordId),
          number: typeof row.number === 'string' ? row.number : null,
          status: typeof row.status === 'string' ? row.status : null,
        }));
      },
    });
    if (verdict === true) return true;
    if (verdict === false)
      return {
        code: 'RULE_REJECTED',
        message: 'The rules of this document type do not allow it now.',
        kind: 'precondition',
      };
    if (verdict.field) noteRuleLocation(verdict.code, verdict.field);
    return {
      code: verdict.code,
      message: verdict.message,
      kind: 'precondition',
    };
  }

  /**
   * The documents this one came from, at any depth, and for a payment also what it pays: their Nhật ký says it was
   * confirmed or cancelled ("PGH-2026-00021 giao 1 Bộ…" on the order).
   */
  private async upstream(
    tx: DatabaseConnection,
    type: string,
    id: string,
  ): Promise<{ type: string; id: string }[]> {
    const keys = [docKey(type, id)];
    if (type === 'paymentEntry') {
      const paid = await tx.query
        .selectFrom('paymentEntryReferences')
        .select(['referenceDoctype', 'referenceName'])
        .where('documentId', '=', id)
        .execute<{ referenceDoctype: string; referenceName: string }>();
      keys.push(
        ...paid.map((row) => docKey(row.referenceDoctype, row.referenceName)),
      );
    }
    const found = await this.chain.ancestors(tx, keys);
    return [...new Set([...keys.slice(1), ...found.map((r) => r.ancestorKey)])]
      .filter((key) => key !== keys[0])
      .map(parseDocKey);
  }

  /**
   * After every step, in its transaction: the registry's copy of the status, the audit row ("Hệ thống" with the
   * document that caused it, for the automatic ones), and when the document started or stopped counting below its
   * sources, those sources. A resumed document is moved on to where what is below it puts it.
   */
  private async afterTransition(
    type: DocumentType,
    context: TransitionHookContext<DocumentLifecycleTypes>,
  ): Promise<void> {
    const tx = context.transactionHandle as DatabaseConnection;
    const id = String(context.record.id);
    const key = docKey(type.key, id);
    const number = numberOf(context.record);
    await this.chain.touch(tx, key, { status: context.to });
    const transition = context.entry.transition;
    const cause = causeOf(context.input);
    const reason =
      typeof context.input.reason === 'string' && context.input.reason.trim()
        ? context.input.reason.slice(0, 500)
        : undefined;
    // "Tiếp tục" reads as one step in the Nhật ký: the move it makes on to where the document stood before is not a
    // second one, and its own row names that state.
    const resumedOn = context.input.resumed === true;
    const write = async (to: string): Promise<void> => {
      if (resumedOn) return;
      await this.audit()?.record(tx, {
        category: 'data',
        action: transition === 'cancel' ? 'record.cancel' : 'record.transition',
        objectType: type.key,
        objectId: id,
        ...(number ? { objectLabel: number } : {}),
        ...(reason ? { reason } : {}),
        actor: context.actor.system
          ? { type: 'system' }
          : { type: 'user', id: context.actor.id },
        changes: {
          fields: { status: { from: context.from, to } },
          details: {
            transition,
            ...(cause ? { cause: { ...cause } } : {}),
          },
        },
        links: [
          ...(cause && cause.type !== type.key
            ? [{ type: cause.type, id: cause.id }]
            : []),
          ...(context.to === 'approved' || transition === 'cancel'
            ? await this.upstream(tx, type.key, id)
            : []),
        ],
      });
    };
    if (transition !== 'resume') await write(context.to);
    await this.approval().afterStep?.(tx, {
      type: type.key,
      id,
      transition,
      from: context.from,
      to: context.to,
      actorId: context.actor.id,
      system: context.actor.system === true,
    });
    await this.work()?.afterStep(tx, {
      type: type.key,
      id,
      transition,
      from: context.from,
      to: context.to,
      record: context.record,
    });
    // The ledger: Đã duyệt posts the document, Đã huỷ reverses it; a refusal rolls this step back.
    await this.posting()?.afterStep(tx, {
      type: type.key,
      id,
      transition,
      from: context.from,
      to: context.to,
      actorId: context.actor.id,
      system: context.actor.system === true,
      record: context.record,
      input: context.input,
    });
    // What the type itself does after a step (Unreconcile Payment lets its vouchers go when it is approved).
    await type.onStep?.(tx, {
      id,
      transition,
      from: context.from,
      to: context.to,
      actorId: context.actor.id,
      system: context.actor.system === true,
    });
    const self: ProcessCause = { type: type.key, id, number };
    if (
      type.sources.length &&
      categoryOf(context.from) !== categoryOf(context.to)
    )
      await this.settle(tx, await directSources(tx, key), self);
    if (transition === 'resume') {
      await this.settle(tx, [key], { ...self, resumed: true });
      const now = await tx.query
        .selectFrom(type.collection)
        .select(['status'])
        .where('id', '=', id)
        .executeTakeFirst<{ status: string }>();
      await write(now?.status ?? context.to);
    }
    await this.work()?.settled?.(tx, {
      type: type.key,
      id,
      transition,
      from: context.from,
      to: context.to,
      record: context.record,
    });
  }

  /** The type and id of a lifecycle run's record, from its lifecycle name `doc.<type>.v<n>`. */
  documentOf(run: {
    readonly lifecycle: string;
    readonly recordId: string;
  }): { type: DocumentType; id: string } | undefined {
    const match = /^doc\.([A-Za-z][A-Za-z0-9_]*)\.v\d+$/u.exec(run.lifecycle);
    const type = match ? this.registry.get(match[1]) : undefined;
    return type ? { type, id: run.recordId } : undefined;
  }

  /** A follow-up of a type by its stored effect name `doc.<type>.<name>`. */
  followUpOf(
    type: DocumentType,
    effect: string,
  ): FollowUpDefinition | undefined {
    const prefix = `doc.${type.key}.`;
    if (!effect.startsWith(prefix)) return undefined;
    const name = effect.slice(prefix.length);
    for (const version of type.processModel.versions)
      for (const followUp of version.followUps ?? [])
        if (followUp.name === name) return followUp;
    return undefined;
  }

  /** For tests and diagnostics: the record as the lifecycle reads it. */
  async read(
    type: DocumentType,
    id: string,
  ): Promise<LifecycleRecord | undefined> {
    return await this.database
      .connection()
      .query.selectFrom(type.collection)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<LifecycleRecord>();
  }
}

function causeOf(input: JsonObject): ProcessCause | undefined {
  const cause = input.cause;
  if (!cause || typeof cause !== 'object' || Array.isArray(cause))
    return undefined;
  const { type, id, number } = cause as Record<string, unknown>;
  if (typeof type !== 'string' || typeof id !== 'string') return undefined;
  return { type, id, number: typeof number === 'string' ? number : null };
}

export const processEngineToken: ServiceToken<ProcessEngine> =
  createServiceToken<ProcessEngine>('erp2.process');
