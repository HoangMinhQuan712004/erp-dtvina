import { randomUUID } from 'node:crypto';

import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type {
  DatabaseConnection,
  DatabaseManager,
  Expression,
  ExpressionBuilder,
  SqlBool,
} from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import { formatTime } from '../approval/notify.js';
import type { NoticeOutbox } from '../approval/outbox.js';
import type { AuditService } from '../audit/service.js';
import {
  docKey,
  fromTokens,
  toTokens,
  type DocumentRegistry,
  type DocumentType,
} from '../documents/registry.js';
import { DocumentError } from '../documents/service.js';
import type { OrganizationService } from '../organization/service.js';
import {
  directMembers,
  dispatchedUnits,
  dispatchersOf,
  intakeOf,
  type IntakeMode,
  type OrgSnapshot,
} from '../organization/tree.js';
import {
  headsOver,
  isRoleQueue,
  headsAbove,
  leadersOf,
  readReceivers,
  RECEIVERS_TABLE,
  ROLE_QUEUE,
  roleQueue,
  withRoleQueues,
  type ReceiveMode,
  type RoleDirectory,
} from './receivers.js';
import type { ProcessPartDefinition } from '../process/declaration.js';
import type { ProcessEngine } from '../process/engine.js';
import { belowOf } from '../process/progress.js';
import type { WorkCreatePlan, WorkGate, WorkHolder } from '../process/work.js';
import type { WorkNotice, WorkNoticeKind, WorkNotifier } from './notify.js';
import {
  measureOf,
  sourcesOfDocument,
  sourcesInValues,
  WORK_STEPS,
  itemFacts,
  type ItemFacts,
  type Measure,
  type MeasureContext,
  type Ref,
  type WorkStepDeclaration,
} from './steps.js';
import { broughtIn, supplyOf, SUPPLIED_STEPS } from './supply.js';
import { viewerTokens } from './viewers.js';
import {
  receiptCall,
  replayReceipt,
  transactionUnder,
  type OperationReceipt,
  type ReceiptCall,
} from '../shared/operation-receipt.js';

export const WORK_TABLES = {
  steps: 'workSteps',
  versions: 'workStepVersions',
  items: 'workItems',
} as const;
/** The item row is locked through the transaction's knex by its physical name. */
const ITEMS_TABLE = 'work_items';
const DELEGATIONS = 'approvalDelegations';
const HOUR_MS = 60 * 60 * 1000;
const SWEEP_BATCH = 500;
/** At most this many hours for a deadline: a year. */
export const MAX_DUE_HOURS = 8760;

export const WORK_STATUSES = [
  'queued',
  'assigned',
  'done',
  'cancelled',
] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];
const OPEN: readonly WorkStatus[] = ['queued', 'assigned'];
export const TARGET_RULES = ['fixed', 'field', 'sourceUnit'] as const;
export type TargetRule = (typeof TARGET_RULES)[number];

export type WorkErrorReason =
  | 'ITEM_NOT_FOUND'
  | 'ITEM_TAKEN'
  | 'ITEM_NOT_OPEN'
  | 'NOT_ALLOWED'
  | 'REASON_REQUIRED'
  | 'TARGET_INVALID'
  | 'LINES_INVALID'
  | 'STEP_NOT_FOUND'
  | 'STEP_INVALID'
  | 'STEP_CONFLICT';

/** A step that exists here: a built-in one (steps.ts), or an execution part a type declares `work` on. */
export interface DeclaredStep {
  readonly id: string;
  readonly type: DocumentType;
  readonly partKey: string;
  readonly targetType: string;
  readonly title: string;
  readonly on: string;
  readonly splitLines: boolean;
  readonly may?: (values: Record<string, unknown>) => boolean;
  readonly applies?: WorkStepDeclaration['applies'];
  readonly ready?: WorkStepDeclaration['ready'];
  readonly measure: WorkStepDeclaration['measure'];
}

/** The papers whose approval may put goods on a shelf. */
const BRINGS_GOODS: ReadonlySet<string> = new Set([
  'purchaseReceipt',
  'purchaseInvoice',
  'stockEntry',
  'manufactureEntry',
  'stockReconciliation',
]);

/** A refusal the routes turn into an `ApiError` with this reason. */
export class WorkError extends Error {
  constructor(
    readonly reason: WorkErrorReason,
    message: string,
    readonly field?: string,
    /** What the screen may say beside the message (who took the work). */
    readonly details?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = 'WorkError';
  }
}

export interface WorkDependencies {
  /** Types switched off: their tasks are not listed or opened (.agents/rules/features.md). */
  readonly closedTypes?: () => Promise<ReadonlySet<string>>;
  /** Short edition: nothing creates a hand ToDo any more, so none is counted on "Công việc". */
  readonly handTodosOff?: () => Promise<boolean>;
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly organization: () => OrganizationService;
  /** Who holds a role, for work received by module (receivers.ts); without it only units take work. */
  readonly roles?: () => RoleDirectory;
  readonly users: () => UserAdministrationService | undefined;
  readonly audit: () => AuditService | undefined;
  readonly engine: () => ProcessEngine;
  readonly notifier: WorkNotifier;
  /** What the built-in steps need to measure what is left (steps.ts). */
  readonly measures?: MeasureContext;
  /** Where a change's notices wait for their job (perf-background.md, B1); without it they are sent after the commit. */
  readonly outbox?: NoticeOutbox;
}

/** What an administrator sets on a step in Quy trình › Phân việc. */
export interface StepSettings {
  readonly enabled: boolean;
  readonly targetRule: TargetRule;
  readonly targetUnitId: string | null;
  readonly targetField: string | null;
  readonly dispatchDueHours: number | null;
  readonly workDueHours: number | null;
}

/** A step as Quy trình lists it: what the module declared and what is set. */
export interface WorkStepView extends StepSettings {
  readonly id: string;
  readonly sourceType: string;
  readonly partKey: string;
  readonly targetType: string;
  readonly title: string;
  /** The source status that makes the work. */
  readonly on: string;
  readonly splitLines: boolean;
  /** 0 while never saved. */
  readonly version: number;
  readonly updatedAt: string | null;
  readonly updatedById: string | null;
  /** The title of the fixed unit, for the page. */
  readonly targetUnitTitle: string | null;
  /**
   * How the fixed unit takes work ("Phòng 1 nhận theo Điều phối", access-redesign.md, Quy trình › Phân việc); null for
   * a step without a fixed unit, or one naming a unit that no longer exists.
   */
  readonly targetUnitIntake: IntakeMode | null;
  /** The source's string fields that hold a unit id, for the rule "theo trường". */
  readonly unitFields: readonly {
    readonly name: string;
    readonly title: string;
  }[];
}

export interface WorkItem {
  id: string;
  stepId: string;
  stepVersionId: string;
  sourceType: string;
  sourceId: string;
  sourceNumber: string | null;
  targetType: string;
  lineIds: string[] | null;
  status: WorkStatus;
  queueKind: 'dispatch' | 'pool' | null;
  holderUnitId: string | null;
  assigneeId: string | null;
  unitPath: string[];
  seq: number;
  arrivedAt: Date;
  assignedAt: Date | null;
  /** Who gave it to the assignee; null when the machine did, or they took it themselves. */
  assignedById: string | null;
  dueAt: Date | null;
  escalateAt: Date | null;
  remindedAt: Date | null;
  escalatedAt: Date | null;
  downstreamType: string | null;
  downstreamId: string | null;
  doneById: string | null;
  doneAt: Date | null;
  cancelledAt: Date | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const DEFAULT_SETTINGS: StepSettings = {
  enabled: false,
  targetRule: 'sourceUnit',
  targetUnitId: null,
  targetField: null,
  dispatchDueHours: null,
  workDueHours: null,
};

/** A scalar column read back from the database as text, or `null` when empty; never `[object Object]`. */
const scalar = (value: unknown): string | null =>
  (typeof value === 'string' && value) ||
  typeof value === 'number' ||
  typeof value === 'bigint'
    ? String(value)
    : null;

const date = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  const text = scalar(value);
  return text === null ? null : new Date(text);
};

const json = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

const truthy = (value: unknown) =>
  value === true || value === 1 || value === '1';

function itemOf(row: Record<string, unknown>): WorkItem {
  const lines = json(row.lineIds);
  return {
    id: String(row.id),
    stepId: String(row.stepId),
    stepVersionId: String(row.stepVersionId),
    sourceType: String(row.sourceType),
    sourceId: String(row.sourceId),
    sourceNumber: scalar(row.sourceNumber),
    targetType: String(row.targetType),
    lineIds: Array.isArray(lines) ? lines.map(String) : null,
    status: String(row.status) as WorkStatus,
    queueKind:
      row.queueKind === 'dispatch' || row.queueKind === 'pool'
        ? row.queueKind
        : null,
    holderUnitId: scalar(row.holderUnitId),
    assigneeId: scalar(row.assigneeId),
    unitPath: fromTokens(row.unitPath),
    seq: Number(row.seq ?? 0),
    arrivedAt: date(row.arrivedAt) ?? new Date(0),
    assignedAt: date(row.assignedAt),
    assignedById: scalar(row.assignedById),
    dueAt: date(row.dueAt),
    escalateAt: date(row.escalateAt),
    remindedAt: date(row.remindedAt),
    escalatedAt: date(row.escalatedAt),
    downstreamType: scalar(row.downstreamType),
    downstreamId: scalar(row.downstreamId),
    doneById: scalar(row.doneById),
    doneAt: date(row.doneAt),
    cancelledAt: date(row.cancelledAt),
    note: typeof row.note === 'string' ? row.note : null,
    createdAt: date(row.createdAt) ?? new Date(0),
    updatedAt: date(row.updatedAt) ?? new Date(0),
  };
}

/** The columns written back on every change of an item (the rest never change). */
function mutable(item: WorkItem): Record<string, unknown> {
  return {
    lineIds: item.lineIds ? JSON.stringify(item.lineIds) : null,
    status: item.status,
    queueKind: item.queueKind,
    holderUnitId: item.holderUnitId,
    assigneeId: item.assigneeId,
    unitPath: pathTokens(item.unitPath),
    seq: item.seq,
    arrivedAt: item.arrivedAt,
    assignedAt: item.assignedAt,
    assignedById: item.assignedById,
    dueAt: item.dueAt,
    escalateAt: item.escalateAt,
    remindedAt: item.remindedAt,
    escalatedAt: item.escalatedAt,
    downstreamType: item.downstreamType,
    downstreamId: item.downstreamId,
    doneById: item.doneById,
    doneAt: item.doneAt,
    cancelledAt: item.cancelledAt,
    note: item.note,
    updatedAt: item.updatedAt,
  };
}

/** What one change of items needs: its transaction, the organisation, the time, and what it owes after commit. */
interface Change {
  readonly tx: DatabaseConnection;
  readonly snapshot: OrgSnapshot;
  readonly now: Date;
  readonly notices: WorkNotice[];
  /** Sources whose `viewerUsers` and `workUnits` follow the change. */
  readonly sources: Map<string, { type: string; id: string }>;
  /** Users found active (not disabled), memoised per change. */
  readonly active: Map<string, boolean>;
  readonly actorId: string | null;
  /** Step settings by version id, memoised per change. */
  readonly settings: Map<string, StepSettings>;
}

/**
 * The work of a document on hold ("Tạm dừng") waits, unchanged, and is shown to nobody until "Tiếp tục" brings it back
 * to the same people. One subquery inside the statement that reads or counts the items.
 */
const notOnHold = (eb: ExpressionBuilder): Expression<SqlBool> =>
  eb(
    'sourceId',
    'not in',
    eb
      .selectFrom('docRegistry')
      .select('recordId')
      .where('status', '=', 'paused'),
  );

/**
 * Work assignment, "Phân việc" (docs/design/assignment.md; build-plan.md, phase 10; `.agents/rules/assignment.md`).
 * A source reaching a step makes an item; the item goes to a unit, which takes it in one of four ways, nested through
 * its sub-units; it is done when the document below is created, cancelled with its source, and back in its queue when
 * its assignee returns it, leaves the unit or is disabled. Every change runs in one short transaction that locks the
 * source's registry row and then the item's row, writes the trail on the source and sends its notices after commit.
 */
export class AssignmentService implements WorkGate {
  constructor(private readonly deps: WorkDependencies) {}

  get notifier(): WorkNotifier {
    return this.deps.notifier;
  }

  private get database(): DatabaseManager {
    return this.deps.database;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Steps (Quy trình › Phân việc)
  // ---------------------------------------------------------------------------------------------------------------

  /** The steps whose two types are registered, by step id `<sourceType>.<partKey>`. */
  /**
   * The organisation with one queue per role that receives work or still holds some (receivers.ts). Read through `tx`
   * inside a transaction.
   */
  async snapshot(tx?: DatabaseConnection): Promise<OrgSnapshot> {
    const base = tx
      ? await this.deps.organization().snapshotFor(tx)
      : await this.deps.organization().snapshot();
    const directory = this.deps.roles?.();
    if (!directory) return base;
    const connection = tx ?? this.database.connection();
    // Asked on every count of the menu: built once per state of what it is made of, which one statement reads, so
    // every process sees another's change (performance.md, "Nhớ đệm theo dấu trạng thái").
    const stamp = `${base.version}|${await this.queuesStamp(connection)}`;
    if (this.queues?.stamp === stamp) return this.queues.snapshot;
    const roles = new Map<string, { pool: boolean }>();
    for (const item of await readReceivers(connection))
      roles.set(item.roleKey, {
        pool: item.mode === 'pool' || Boolean(roles.get(item.roleKey)?.pool),
      });
    // Queues nobody receives into any more, still holding work. New work only enters a received role, and taking the
    // declaration away changes the stamp, so this is read only here.
    const held = await connection.query
      .selectFrom(WORK_TABLES.items)
      .select(['holderUnitId'])
      .where('holderUnitId', 'like', `${ROLE_QUEUE}%`)
      .where('status', 'in', [...OPEN])
      .groupBy('holderUnitId')
      .execute<{ holderUnitId: string }>();
    for (const row of held) {
      const key = String(row.holderUnitId).slice(ROLE_QUEUE.length);
      if (!roles.has(key)) roles.set(key, { pool: false });
    }
    const gone = roles.size
      ? await this.disabledOf(leadersOf(base), tx)
      : new Set<string>();
    const built = await withRoleQueues(base, roles, directory, gone, tx);
    // A transaction may not commit: what it sees is not kept.
    if (!tx) this.queues = { stamp, snapshot: built };
    return built;
  }

  private queues?: { readonly stamp: string; readonly snapshot: OrgSnapshot };

  /** What the roles' queues are built from, besides the organisation: who receives, the roles, the locked accounts. */
  private async queuesStamp(connection: DatabaseConnection): Promise<string> {
    const knex = await connection.client<Knex>();
    const one = (table: string, column: string, how: 'count' | 'max' | 'sum') =>
      knex(table)
        .select(knex.raw(`${how}(??)`, [column]))
        .as(`${how}_${table}_${column}`);
    // A role's revision is a random text, new on every save: only all of them together say whether one changed.
    const revisions = knex('authorization_permission_sets')
      .select(
        connection.dialect === 'postgres'
          ? knex.raw(`string_agg(??, ',' order by ??)`, ['revision', 'key'])
          : knex.raw(`group_concat(??)`, ['revision']),
      )
      .as('revisions');
    const row = await knex.select(
      one('work_receivers', 'doc_type', 'count'),
      one('work_receivers', 'version', 'sum'),
      one('work_receivers', 'updated_at', 'max'),
      one('authorization_permission_sets', 'key', 'count'),
      revisions,
      one('authorization_permission_sets', 'updated_at', 'max'),
      one('authorization_permission_set_assignments', 'id', 'count'),
      one('authorization_permission_set_assignments', 'updated_at', 'max'),
      one('user', 'disabled_at', 'count'),
      one('user', 'disabled_at', 'max'),
      one('user', 'deleted_at', 'count'),
    );
    return Object.values(row[0] as Record<string, unknown>).join('|');
  }

  /** Which of these accounts may no longer sign in. */
  private async disabledOf(
    ids: readonly string[],
    tx?: DatabaseConnection,
  ): Promise<Set<string>> {
    const gone = new Set<string>();
    const service = this.deps.users?.();
    const users = service && tx ? service.withConnection(tx) : service;
    for (let at = 0; users && at < ids.length; at += 100) {
      const page = await users.list({
        userIds: ids.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page.items) if (user.disabledAt) gone.add(user.id);
    }
    return gone;
  }

  /** Who may be given work of a queue: a role's queue only its holders, a unit its people and dispatchers. */
  private assignable(snapshot: OrgSnapshot, unitId: string): Set<string> {
    return new Set([
      ...directMembers(snapshot, unitId),
      ...(isRoleQueue(unitId) ? [] : dispatchersOf(snapshot, unitId)),
    ]);
  }

  /**
   * Whether work already with this person stays theirs: they may be given it, or they share the queue out and took it
   * themselves ("Tự làm" by a head or an administrator who does not hold the role).
   */
  private keeps(snapshot: OrgSnapshot, unitId: string, userId: string) {
    return (
      this.assignable(snapshot, unitId).has(userId) ||
      dispatchersOf(snapshot, unitId).includes(userId)
    );
  }

  declaredSteps(sourceType?: string): DeclaredStep[] {
    const { registry } = this.deps;
    const result = new Map<string, DeclaredStep>();
    for (const step of WORK_STEPS) {
      const type = registry.get(step.sourceType);
      if (type?.kind !== 'document' || !registry.get(step.targetType)) continue;
      const id = `${step.sourceType}.${step.partKey}`;
      result.set(id, {
        id,
        type,
        partKey: step.partKey,
        targetType: step.targetType,
        title: step.title,
        on: 'approved',
        splitLines: Boolean(step.splitLines),
        ...(step.may ? { may: step.may } : {}),
        ...(step.applies ? { applies: step.applies } : {}),
        ...(step.ready ? { ready: step.ready } : {}),
        measure: step.measure,
      });
    }
    for (const type of registry.list()) {
      if (type.kind !== 'document') continue;
      for (const part of type.processModel.parts) {
        const id = `${type.key}.${part.key}`;
        if (!part.work || !registry.get(part.type) || result.has(id)) continue;
        result.set(id, {
          id,
          type,
          partKey: part.key,
          targetType: part.type,
          title: part.title,
          on: part.work.on ?? 'approved',
          splitLines: Boolean(part.work.splitLines),
          measure: (tx, ids) => this.measurePart(tx, type, part, ids),
        });
      }
    }
    return [...result.values()].filter(
      (step) => !sourceType || step.type.key === sourceType,
    );
  }

  /**
   * A part a type declares: by the line quantity it tracks, counting only the documents below that are confirmed; a part
   * that tracks none is done once one of them is.
   */
  private async measurePart(
    tx: DatabaseConnection,
    type: DocumentType,
    part: ProcessPartDefinition,
    ids: readonly string[],
  ): Promise<Map<string, Measure>> {
    const tracked = this.deps.registry.get(part.type)?.processModel.from[
      type.key
    ]?.lines;
    const table = tracked
      ? type.lines.find((line) => line.key === tracked.from)
      : undefined;
    const below = await belowOf(
      tx,
      ids.map((id) => docKey(type.key, id)),
      { type: part.type },
    );
    const rows =
      tracked && table
        ? await tx.query
            .selectFrom(table.collection)
            .selectAll()
            .where('documentId', 'in', [...ids])
            .execute<Record<string, unknown>>()
        : [];
    return new Map(
      ids.map((id) => {
        const own = below.filter(
          (row) => row.sourceKey === docKey(type.key, id),
        );
        if (!tracked || !table) {
          const done = own.some((row) => row.counted > 0) ? 1 : 0;
          return [id, { done, left: 1 - done, lines: [] }];
        }
        return [
          id,
          measureOf(
            rows
              .filter((row) => String(row.documentId) === id)
              .map((row) => {
                const qty = Number(row[tracked.quantity.from] ?? 0);
                const done = own
                  .filter((item) => item.sourceLineId === String(row.id))
                  .reduce((sum, item) => sum + item.done, 0);
                return {
                  lineId: String(row.id),
                  name: scalar(row.itemName) ?? String(row.id),
                  qty,
                  done,
                  left: Math.max(qty - done, 0),
                  uomId: null,
                };
              }),
          ),
        ];
      }),
    );
  }

  /** What is done and left of each source for one step, as the step counts it. */
  async measure(
    stepId: string,
    sourceIds: readonly string[],
  ): Promise<ReadonlyMap<string, Measure>> {
    const step = this.declaredSteps().find((item) => item.id === stepId);
    return step
      ? step.measure(
          this.database.connection(),
          [...new Set(sourceIds)],
          this.measures,
        )
      : new Map();
  }

  /** What the goods of a paper not saved yet would give work for. */
  async itemFacts(itemIds: readonly string[]): Promise<ItemFacts> {
    return itemFacts(this.database.connection(), itemIds, this.measures);
  }

  /** What one item has done and has left: the whole source, or only the lines it was split to. */
  restrict(measure: Measure, lineIds: string[] | null): Measure {
    if (!lineIds || !measure.lines.length) return measure;
    const own = new Set(lineIds);
    return measureOf(measure.lines.filter((line) => own.has(line.lineId)));
  }

  private get measures(): MeasureContext {
    return this.deps.measures ?? { stockOff: () => Promise.resolve(false) };
  }

  private declared(stepId: string): DeclaredStep {
    const found = this.declaredSteps().find((step) => step.id === stepId);
    if (!found)
      throw new WorkError('STEP_NOT_FOUND', `No work step ${stepId}.`);
    return found;
  }

  private unitFields(type: DocumentType) {
    return Object.entries(type.fields)
      .filter(([, field]) => field.type === 'string' && field.ref === 'unit')
      .map(([name, field]) => ({ name, title: field.title }));
  }

  /** The work steps of a type (or of every type), with what is set on each. */
  async steps(sourceType?: string): Promise<WorkStepView[]> {
    const declared = this.declaredSteps(sourceType);
    if (!declared.length) return [];
    const rows = await this.database
      .connection()
      .query.selectFrom(WORK_TABLES.steps)
      .selectAll()
      .where(
        'id',
        'in',
        declared.map((step) => step.id),
      )
      .execute<Record<string, unknown>>();
    const byId = new Map(rows.map((row) => [String(row.id), row]));
    const snapshot = await this.snapshot();
    // A step nobody saved makes work as soon as a role receives its module (`make`), so it reads as on.
    const received = new Set(
      (await readReceivers(this.database.connection())).map(
        (item) => item.docType,
      ),
    );
    return declared.map((step) => {
      const { id, type } = step;
      const row = byId.get(id);
      const unit = scalar(row?.targetUnitId);
      return {
        targetUnitTitle: unit
          ? (snapshot.units.get(unit)?.title ?? unit)
          : null,
        targetUnitIntake:
          unit && snapshot.units.has(unit)
            ? intakeOf(snapshot, unit).mode
            : null,
        id,
        sourceType: type.key,
        partKey: step.partKey,
        targetType: step.targetType,
        title: step.title,
        on: step.on,
        splitLines: step.splitLines,
        ...(row
          ? settingsOf(row)
          : { ...DEFAULT_SETTINGS, enabled: received.has(step.targetType) }),
        version: Number(row?.version ?? 0),
        updatedAt: row ? (date(row.updatedAt)?.toISOString() ?? null) : null,
        updatedById: scalar(row?.updatedById),
        unitFields: this.unitFields(type),
      };
    });
  }

  /**
   * The steps switched on that send their work to this unit as their fixed receiver, for "Các bước gửi việc về đây" of
   * Tổ chức › Nhận việc (access-redesign.md). A step whose receiver is a field or the source's unit is left out: it
   * depends on each document.
   */
  async stepsTo(unitId: string): Promise<WorkStepView[]> {
    return (await this.steps()).filter(
      (step) =>
        step.enabled &&
        step.targetRule === 'fixed' &&
        step.targetUnitId === unitId,
    );
  }

  /**
   * Saves a step as a new version (assignment.md: "Mỗi lần lưu là một phiên bản"); items already made keep theirs.
   * `expectedVersion` guards two administrators saving at once.
   */
  async saveStep(
    userId: string,
    stepId: string,
    input: StepSettings,
    expectedVersion?: number,
    receipt?: OperationReceipt,
  ): Promise<WorkStepView> {
    const { type } = this.declared(stepId);
    // Before the version check: the first save moved the version past `expectedVersion`. The answer is the step as it
    // is now, read again either way.
    const call = receiptCall(receipt, {
      operation: `work.stepUpdate:${stepId}`,
      input: { ...input, expectedVersion: expectedVersion ?? null },
    });
    if (await replayReceipt(this.database.connection(), call))
      return (await this.steps(type.key)).find((step) => step.id === stepId)!;
    const settings = this.checkedSettings(type, input, await this.snapshot());
    await transactionUnder(this.database.connection(), call, (tx) =>
      this.writeStep(tx, userId, stepId, settings, expectedVersion),
    );
    return (await this.steps(type.key)).find((step) => step.id === stepId)!;
  }

  private checkedSettings(
    type: DocumentType,
    input: StepSettings,
    snapshot: OrgSnapshot,
  ): StepSettings {
    const settings: StepSettings = {
      enabled: input.enabled,
      targetRule: input.targetRule,
      targetUnitId:
        input.targetRule === 'fixed' ? (input.targetUnitId ?? null) : null,
      targetField:
        input.targetRule === 'field' ? (input.targetField ?? null) : null,
      dispatchDueHours: input.dispatchDueHours ?? null,
      workDueHours: input.workDueHours ?? null,
    };
    if (settings.targetRule === 'fixed') {
      if (!settings.targetUnitId || !snapshot.units.has(settings.targetUnitId))
        throw new WorkError(
          'STEP_INVALID',
          'Pick the unit the work is sent to.',
          'targetUnitId',
        );
    }
    if (
      settings.targetRule === 'field' &&
      !this.unitFields(type).some(
        (field) => field.name === settings.targetField,
      )
    )
      throw new WorkError(
        'STEP_INVALID',
        'Pick a unit field of the source.',
        'targetField',
      );
    for (const key of ['dispatchDueHours', 'workDueHours'] as const) {
      const value = settings[key];
      if (
        value !== null &&
        (!Number.isInteger(value) || value < 1 || value > MAX_DUE_HOURS)
      )
        throw new WorkError(
          'STEP_INVALID',
          `A deadline is a whole number of hours from 1 to ${MAX_DUE_HOURS}.`,
          key,
        );
    }
    return settings;
  }

  private async writeStep(
    tx: DatabaseConnection,
    userId: string,
    stepId: string,
    settings: StepSettings,
    expectedVersion: number | undefined,
  ): Promise<void> {
    const { type } = this.declared(stepId);
    const row = await tx.query
      .selectFrom(WORK_TABLES.steps)
      .selectAll()
      .where('id', '=', stepId)
      .executeTakeFirst<Record<string, unknown>>();
    const version = Number(row?.version ?? 0);
    if (expectedVersion !== undefined && expectedVersion !== version)
      throw new WorkError(
        'STEP_CONFLICT',
        'Someone saved this step meanwhile; reload it.',
      );
    const before = row ? settingsOf(row) : DEFAULT_SETTINGS;
    const fields: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of Object.keys(settings) as (keyof StepSettings)[])
      if (before[key] !== settings[key])
        fields[key] = { from: before[key], to: settings[key] };
    if (row && !Object.keys(fields).length) return;
    const now = new Date();
    const versionId = randomUUID();
    await tx.query
      .insertInto(WORK_TABLES.versions)
      .values({
        id: versionId,
        stepId,
        version: version + 1,
        definition: JSON.stringify(settings),
        savedById: userId,
        savedAt: now,
      })
      .execute();
    const values = {
      ...settings,
      version: version + 1,
      versionId,
      updatedById: userId,
      updatedAt: now,
    };
    if (row)
      await tx.query
        .updateTable(WORK_TABLES.steps)
        .set(values)
        .where('id', '=', stepId)
        .where('version', '=', version)
        .execute();
    else {
      const step = this.declared(stepId);
      await tx.query
        .insertInto(WORK_TABLES.steps)
        .values({
          id: stepId,
          sourceType: type.key,
          partKey: step.partKey,
          targetType: step.targetType,
          ...values,
        })
        .execute();
    }
    await this.deps.audit()?.record(tx, {
      category: 'admin',
      action: 'work.stepUpdate',
      objectType: 'work.step',
      objectId: stepId,
      objectLabel: stepId,
      changes: { fields, details: { version: version + 1 } },
    });
  }

  /** The current settings and version id of a step, read in `tx`; undefined while never saved. */
  private async currentStep(
    tx: DatabaseConnection,
    stepId: string,
  ): Promise<(StepSettings & { versionId: string }) | undefined> {
    const row = await tx.query
      .selectFrom(WORK_TABLES.steps)
      .selectAll()
      .where('id', '=', stepId)
      .executeTakeFirst<Record<string, unknown>>();
    return row
      ? { ...settingsOf(row), versionId: String(row.versionId) }
      : undefined;
  }

  /** The settings of the version an item was made under. */
  private async settingsFor(
    change: Change,
    versionId: string,
  ): Promise<StepSettings> {
    const known = change.settings.get(versionId);
    if (known) return known;
    const row = await change.tx.query
      .selectFrom(WORK_TABLES.versions)
      .select(['definition'])
      .where('id', '=', versionId)
      .executeTakeFirst<{ definition: unknown }>();
    const parsed = (json(row?.definition) ?? {}) as Partial<StepSettings>;
    const settings = { ...DEFAULT_SETTINGS, ...parsed };
    change.settings.set(versionId, settings);
    return settings;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Moving an item
  // ---------------------------------------------------------------------------------------------------------------

  private async change<T>(
    actorId: string | null,
    run: (change: Change) => Promise<T>,
    options: {
      readonly snapshot?: OrgSnapshot;
      /** A person's action under their operation key: this transaction is a savepoint of the receipt's. */
      readonly call?: ReceiptCall;
    } = {},
  ): Promise<T> {
    // The organisation is read before the transaction: on SQLite the transaction holds the only connection.
    const snapshot = options.snapshot ?? (await this.snapshot());
    return transactionUnder(
      this.database.connection(),
      options.call,
      async (tx) => {
        const change = this.newChange(tx, snapshot, actorId);
        const result = await run(change);
        await this.finish(change);
        return result;
      },
    );
  }

  /** {@link change} for a person's action under their operation key (none for an internal caller). */
  private changeUnder<T>(
    call: ReceiptCall | undefined,
    actorId: string,
    run: (change: Change) => Promise<T>,
  ): Promise<T> {
    return this.change(actorId, run, { call });
  }

  /**
   * The call of a person's action on work, and its earlier answer when the key was used already. Looked up before
   * anything else: the first attempt moved the item, so its checks would refuse the retry. A replay answers the caller's
   * own earlier result, which tells them nothing they were not told then.
   */
  private async workCall<T>(
    action: string,
    target: string,
    input: unknown,
    receipt: OperationReceipt | undefined,
  ): Promise<{ call?: ReceiptCall; prior?: { readonly data: T } }> {
    const call = receiptCall(receipt, {
      operation: `work.${action}:${target}`,
      input,
    });
    return {
      call,
      prior: await replayReceipt<T>(this.database.connection(), call),
    };
  }

  private newChange(
    tx: DatabaseConnection,
    snapshot: OrgSnapshot,
    actorId: string | null,
  ): Change {
    return {
      tx,
      snapshot,
      now: new Date(),
      notices: [],
      sources: new Map(),
      active: new Map(),
      actorId,
      settings: new Map(),
    };
  }

  /**
   * The sources' access columns, then the notices: written to the outbox inside the change's transaction, so they
   * leave in a job once it commits and a crash after the commit does not lose them (perf-background.md, B1).
   */
  private async finish(change: Change): Promise<void> {
    for (const source of change.sources.values())
      await this.syncSource(change.tx, source.type, source.id);
    change.sources.clear();
    const notices = change.notices.splice(0);
    if (!notices.length || !this.deps.notifier.configured) return;
    const outbox = this.deps.outbox;
    if (outbox) {
      const items = [...new Set(notices.map((notice) => notice.itemId))];
      await outbox.write(
        change.tx,
        'assignment',
        items.length === 1 ? `work:${items[0]}` : 'work:many',
        notices,
      );
      return;
    }
    change.tx.afterCommit(async () => {
      await this.deps.notifier.deliver(notices);
    });
  }

  /**
   * The source's `viewerUsers` (the people its unfinished work is assigned to) and `workUnits` (every unit its
   * unfinished work went through, which its dispatchers coordinate), rebuilt from its open items (data-scope.md, "Luật
   * tự động"). One read and at most one write.
   */
  private async syncSource(
    tx: DatabaseConnection,
    typeKey: string,
    id: string,
  ): Promise<void> {
    const type = this.deps.registry.get(typeKey);
    if (!type) return;
    const items = await tx.query
      .selectFrom(WORK_TABLES.items)
      .select(['status', 'assigneeId', 'unitPath'])
      .where('sourceType', '=', typeKey)
      .where('sourceId', '=', id)
      .where('status', 'in', [...OPEN])
      .execute<Record<string, unknown>>();
    // The people of its open ToDo (Assign To) may open it too: one list for both (viewers.ts).
    const viewers = await viewerTokens(tx, typeKey, id);
    const units = toTokens(items.flatMap((row) => fromTokens(row.unitPath)));
    const current = await tx.query
      .selectFrom(type.collection)
      .select(['viewerUsers', 'workUnits'])
      .where('id', '=', id)
      .executeTakeFirst<{ viewerUsers: unknown; workUnits: unknown }>();
    if (!current) return;
    if (
      (current.viewerUsers ?? '') === viewers &&
      (current.workUnits ?? '') === units
    )
      return;
    await tx.query
      .updateTable(type.collection)
      .set({ viewerUsers: viewers, workUnits: units })
      .where('id', '=', id)
      .execute();
  }

  private async lockItem(tx: DatabaseConnection, id: string): Promise<void> {
    if (tx.dialect === 'sqlite') return;
    const knex = await tx.client<Knex>();
    await knex(ITEMS_TABLE).select('id').where('id', id).forUpdate();
  }

  /** The item read again under the source's and its own lock, in that order everywhere (as approval runs). */
  private async lockedItem(change: Change, id: string): Promise<WorkItem> {
    const head = await change.tx.query
      .selectFrom(WORK_TABLES.items)
      .select(['sourceType', 'sourceId'])
      .where('id', '=', id)
      .executeTakeFirst<{ sourceType: string; sourceId: string }>();
    if (!head) throw new WorkError('ITEM_NOT_FOUND', 'This work is gone.');
    await this.deps
      .engine()
      .lock(change.tx, [docKey(head.sourceType, head.sourceId)]);
    await this.lockItem(change.tx, id);
    const row = await change.tx.query
      .selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) throw new WorkError('ITEM_NOT_FOUND', 'This work is gone.');
    const item = itemOf(row);
    // A person acting reads someone else's item as not found, whatever they try (as the routes read it).
    if (change.actorId && !this.canSee(change.snapshot, change.actorId, item))
      throw new WorkError('ITEM_NOT_FOUND', 'This work is not yours.');
    return item;
  }

  /**
   * Writes an item back; the update matches only the version read, so two people acting on one item at once see the
   * second one refused (`ITEM_TAKEN`: "đã có người nhận").
   */
  private async save(change: Change, item: WorkItem): Promise<void> {
    const seen = item.seq;
    item.seq = seen + 1;
    item.updatedAt = change.now;
    const result = await change.tx.query
      .updateTable(WORK_TABLES.items)
      .set(mutable(item))
      .where('id', '=', item.id)
      .where('seq', '=', seen)
      .execute();
    if ((result.updatedCount ?? 1) === 0) {
      const now = await change.tx.query
        .selectFrom(WORK_TABLES.items)
        .select(['assigneeId'])
        .where('id', '=', item.id)
        .executeTakeFirst<{ assigneeId: string | null }>();
      throw await this.taken(change, now?.assigneeId ?? null);
    }
    change.sources.set(docKey(item.sourceType, item.sourceId), {
      type: item.sourceType,
      id: item.sourceId,
    });
  }

  private async insert(change: Change, item: WorkItem): Promise<void> {
    await change.tx.query
      .insertInto(WORK_TABLES.items)
      .values({
        id: item.id,
        stepId: item.stepId,
        stepVersionId: item.stepVersionId,
        sourceType: item.sourceType,
        sourceId: item.sourceId,
        sourceNumber: item.sourceNumber,
        targetType: item.targetType,
        createdAt: item.createdAt,
        ...mutable(item),
      })
      .execute();
    change.sources.set(docKey(item.sourceType, item.sourceId), {
      type: item.sourceType,
      id: item.sourceId,
    });
  }

  /** Whether each person exists and is not disabled; one read per change for the people not seen yet. */
  private async activeUsers(
    change: Change,
    ids: readonly string[],
  ): Promise<Set<string>> {
    const missing = [...new Set(ids)].filter((id) => !change.active.has(id));
    const service = this.deps.users()?.withConnection(change.tx);
    if (missing.length && service)
      for (let at = 0; at < missing.length; at += 100) {
        const page = await service.list({
          userIds: missing.slice(at, at + 100),
          pageSize: 100,
          kind: 'all',
        });
        const found = new Map(page.items.map((user) => [user.id, user]));
        for (const id of missing.slice(at, at + 100))
          change.active.set(id, !!found.get(id) && !found.get(id)!.disabledAt);
      }
    else for (const id of missing) change.active.set(id, true);
    return new Set(ids.filter((id) => change.active.get(id)));
  }

  private record(
    change: Change,
    item: WorkItem,
    action: string,
    details: Record<string, unknown>,
    reason?: string | null,
  ): Promise<unknown> {
    return (
      this.deps.audit()?.record(change.tx, {
        category: 'data',
        action,
        objectType: item.sourceType,
        objectId: item.sourceId,
        ...(item.sourceNumber ? { objectLabel: item.sourceNumber } : {}),
        ...(reason ? { reason: reason.slice(0, 500) } : {}),
        actor: change.actorId
          ? { type: 'user', id: change.actorId }
          : { type: 'system' },
        changes: {
          details: {
            workItemId: item.id,
            targetType: item.targetType,
            ...(item.lineIds ? { lineIds: item.lineIds } : {}),
            ...details,
          },
        },
      }) ?? Promise.resolve()
    );
  }

  private async notice(
    change: Change,
    item: WorkItem,
    kind: WorkNoticeKind,
    userIds: readonly string[],
    extra: { actorName?: string } = {},
  ): Promise<void> {
    const people = [...new Set(userIds)].filter(
      (id) => id && id !== change.actorId,
    );
    if (!people.length) return;
    const notifier = this.deps.notifier;
    const target = this.deps.registry.get(item.targetType);
    const source = this.deps.registry.get(item.sourceType);
    const variables = {
      target: target
        ? await notifier.typeTitle(target.title, target.key)
        : item.targetType,
      source: source
        ? await notifier.typeTitle(source.title, source.key)
        : item.sourceType,
      number: item.sourceNumber ?? '',
      unit: item.holderUnitId
        ? (change.snapshot.units.get(item.holderUnitId)?.title ??
          item.holderUnitId)
        : '',
      due: item.dueAt ? formatTime(item.dueAt, notifier.locale) : '',
      actor: extra.actorName ?? '',
    };
    const inbox =
      kind === 'queued' || kind === 'assigned'
        ? await this.inboxWords(change, item, kind, variables)
        : undefined;
    for (const userId of people)
      change.notices.push({
        ...(inbox ? { inbox } : {}),
        // "The goods are here" is said once in the life of an item, whoever it has passed to meanwhile.
        key: `work:${item.id}:${kind === 'supplied' ? 0 : item.seq}:${kind}:${userId}`,
        kind,
        userId,
        variables,
        path: `/inbox?workItem=${encodeURIComponent(item.id)}`,
        itemId: item.id,
      });
  }

  /**
   * "Nhận hàng từ Nhựa Đại Phát" and "Hạt nhựa PP và 1 mặt hàng nữa, DMH-…": the act and the other party, then the
   * goods. Nothing when the source names no party and no goods: the template's words stay.
   */
  private async inboxWords(
    change: Change,
    item: WorkItem,
    kind: 'queued' | 'assigned',
    variables: { readonly number: string; readonly unit: string },
  ): Promise<{ title: string; body: string } | undefined> {
    const source = this.deps.registry.get(item.sourceType);
    const columns = ['customerName', 'supplierName'].filter(
      (field) => source && field in source.fields,
    );
    const row =
      source && columns.length
        ? await change.tx.query
            .selectFrom(source.collection)
            .select(columns)
            .where('id', '=', item.sourceId)
            .executeTakeFirst<Record<string, unknown>>()
        : undefined;
    const party = columns
      .map((field) => row?.[field])
      .find((value) => typeof value === 'string' && value) as
      string | undefined;
    const step = this.declaredSteps().find((entry) => entry.id === item.stepId);
    const whole = step
      ? (await step.measure(change.tx, [item.sourceId], this.measures)).get(
          item.sourceId,
        )
      : undefined;
    const lines = whole
      ? this.restrict(whole, item.lineIds).lines.filter((line) => line.left > 0)
      : [];
    if (!party && !lines.length) return undefined;
    const t = await this.deps.notifier.plainTranslator();
    const act = t(`assignment.acts.${item.targetType}`, {
      defaultValue: '',
    });
    if (!act) return undefined;
    const goods = !lines.length
      ? ''
      : lines.length === 1
        ? lines[0].name
        : t('assignment.acts.more', {
            name: lines[0].name,
            count: String(lines.length - 1),
          });
    const where =
      kind === 'queued' && variables.unit
        ? t('assignment.acts.waiting', { unit: variables.unit })
        : variables.number;
    return {
      title: `${act} ${party ?? variables.number}`,
      body: [goods, where].filter(Boolean).join(', '),
    };
  }

  /** The person's name for a notice, from the users service; the id when unknown. */
  private async nameOf(change: Change, userId: string): Promise<string> {
    const service = this.deps.users()?.withConnection(change.tx);
    const page = await service?.list({
      userIds: [userId],
      pageSize: 1,
      kind: 'all',
    });
    return page?.items[0]?.name ?? userId;
  }

  private deadline(now: Date, hours: number | null) {
    if (!hours) return { dueAt: null, escalateAt: null };
    return {
      dueAt: new Date(now.getTime() + hours * HOUR_MS),
      escalateAt: new Date(now.getTime() + 2 * hours * HOUR_MS),
    };
  }

  /** Puts an item in a unit's queue (`dispatch` or `pool`). */
  private async enqueue(
    change: Change,
    item: WorkItem,
    unitId: string,
    kind: 'dispatch' | 'pool',
    options: { readonly notify?: boolean } = {},
  ): Promise<void> {
    const settings = await this.settingsFor(change, item.stepVersionId);
    const due = this.deadline(change.now, settings.dispatchDueHours);
    item.status = 'queued';
    item.queueKind = kind;
    item.holderUnitId = unitId;
    item.assigneeId = null;
    item.assignedAt = null;
    item.assignedById = null;
    if (!item.unitPath.includes(unitId)) item.unitPath.push(unitId);
    item.arrivedAt = change.now;
    item.dueAt = due.dueAt;
    item.escalateAt = due.escalateAt;
    item.remindedAt = null;
    item.escalatedAt = null;
    if (options.notify === false) return;
    await this.notice(
      change,
      { ...item, seq: item.seq + 1 },
      'queued',
      kind === 'pool'
        ? [
            ...directMembers(change.snapshot, unitId),
            ...dispatchersOf(change.snapshot, unitId),
          ]
        : dispatchersOf(change.snapshot, unitId),
    );
  }

  /** Gives an item to a person; `unitId` is the unit that gives it. */
  private async give(
    change: Change,
    item: WorkItem,
    unitId: string,
    userId: string,
  ): Promise<void> {
    const settings = await this.settingsFor(change, item.stepVersionId);
    const due = this.deadline(change.now, settings.workDueHours);
    item.status = 'assigned';
    item.queueKind = null;
    item.holderUnitId = unitId;
    item.assigneeId = userId;
    if (!item.unitPath.includes(unitId)) item.unitPath.push(unitId);
    item.assignedAt = change.now;
    item.assignedById = change.actorId === userId ? null : change.actorId;
    item.dueAt = due.dueAt;
    item.escalateAt = due.escalateAt;
    item.remindedAt = null;
    item.escalatedAt = null;
    await this.notice(change, { ...item, seq: item.seq + 1 }, 'assigned', [
      userId,
    ]);
  }

  /** Who a person's new work goes to while they are away: their approval delegate, one step (build-decisions.md). */
  private async delegateOf(
    change: Change,
    userId: string,
    item: WorkItem,
  ): Promise<string> {
    const rows = await change.tx.query
      .selectFrom(DELEGATIONS)
      .select(['toUserId', 'types', 'createdAt'])
      .where('fromUserId', '=', userId)
      .where('cancelledAt', 'is', null)
      .where('startsAt', '<=', change.now)
      .where('endsAt', '>', change.now)
      .orderBy('createdAt')
      .execute<Record<string, unknown>>();
    let to = userId;
    for (const row of rows) {
      const types = json(row.types);
      if (
        Array.isArray(types) &&
        !types.includes(item.sourceType) &&
        !types.includes(item.targetType)
      )
        continue;
      to = String(row.toUserId);
    }
    return to;
  }

  /**
   * Sends an item to a queue, which takes it its own way (assignment.md, "Ba cách nhận việc"): Trưởng phòng chia and Ai
   * rảnh thì nhận queue it, Luôn giao một người gives it to that person (or their delegate). A queue that cannot give it
   * to anyone leaves it to its dispatchers. A role's queue takes the way declared for the module.
   */
  /** How the queue the work sits in receives it: the module's receiver for a role's queue, else the unit's intake. */
  private async intakeFor(change: Change, item: WorkItem, unitId: string) {
    return isRoleQueue(unitId)
      ? (await readReceivers(change.tx)).find(
          (receiver) =>
            receiver.docType === item.targetType &&
            roleQueue(receiver.roleKey) === unitId,
        )
      : intakeOf(change.snapshot, unitId);
  }

  private async route(
    change: Change,
    item: WorkItem,
    unitId: string,
  ): Promise<{ how: string; to: string | null }> {
    const intake = await this.intakeFor(change, item, unitId);
    if (intake?.mode === 'pool') {
      await this.enqueue(change, item, unitId, 'pool');
      return { how: 'pool', to: null };
    }
    if (intake?.mode === 'direct' && intake.assigneeId) {
      const person = await this.delegateOf(change, intake.assigneeId, item);
      // Who lost the role, or whose stand-in does not hold it, gets nothing: the heads share it out.
      if (
        (!isRoleQueue(unitId) ||
          this.assignable(change.snapshot, unitId).has(person)) &&
        (await this.activeUsers(change, [person])).has(person)
      ) {
        await this.give(change, item, unitId, person);
        return {
          how: person === intake.assigneeId ? 'direct' : 'delegate',
          to: person,
        };
      }
    }
    await this.enqueue(change, item, unitId, 'dispatch');
    return { how: 'dispatch', to: null };
  }

  /** Unfinished items assigned to each person, of any kind. One grouped statement on (assigneeId, status). */
  async openCounts(
    connection: DatabaseConnection,
    userIds: readonly string[],
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (!userIds.length) return result;
    const rows = await connection.query
      .selectFrom(WORK_TABLES.items)
      .select((eb) => ['assigneeId', eb.fn.countAll().as('count')])
      .where('assigneeId', 'in', [...new Set(userIds)])
      .where('status', '=', 'assigned')
      .groupBy('assigneeId')
      .execute<{ assigneeId: string; count: unknown }>();
    for (const row of rows)
      result.set(String(row.assigneeId), Number(row.count));
    return result;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The process's side (WorkGate)
  // ---------------------------------------------------------------------------------------------------------------

  async roleQueuesOf(userId: string): Promise<readonly string[]> {
    // Asked on every read of documents: only a head or a deputy shares a role's work out (an administrator reads
    // everything anyway), and for anybody else nothing is queried.
    if (!leadersOf(await this.deps.organization().snapshot()).includes(userId))
      return [];
    const snapshot = await this.snapshot();
    return (snapshot.dispatcherOf.get(userId) ?? []).filter(isRoleQueue);
  }

  async afterStep(
    tx: DatabaseConnection,
    step: Parameters<WorkGate['afterStep']>[1],
  ): Promise<void> {
    const type = this.deps.registry.get(step.type);
    if (!type || type.kind !== 'document') return;
    if (step.to !== 'cancelled' && step.to !== 'closed') return;
    // Inside the step's transaction: the version is read through it, never through the root connection; the tree
    // comes from memory while that version is current (perf-database.md, 3a).
    const snapshot = await this.snapshot(tx);
    const change = this.newChange(tx, snapshot, null);
    await this.cancelOf(change, step.type, step.id, step.to);
    await this.finish(change);
  }

  /**
   * At the very end of a step, when the ledger and the type have written their columns: a source reaching its step makes
   * work, a source reopened takes its work back, and whatever this document took from is measured again.
   */
  async settled(
    tx: DatabaseConnection,
    step: Parameters<WorkGate['afterStep']>[1],
  ): Promise<void> {
    const type = this.deps.registry.get(step.type);
    if (!type || type.kind !== 'document') return;
    const declared = this.declaredSteps();
    const own = declared.filter((item) => item.type.key === type.key);
    const makes = own.filter((item) => item.on === step.to);
    const reopened = step.from === 'closed' && step.to !== 'cancelled';
    const below = declared.some((item) => item.targetType === type.key);
    const refs: Ref[] = below
      ? await sourcesOfDocument(tx, this.deps.registry, type.key, step.id)
      : [];
    // A return takes from a document of its own type, and through it from that one's sources.
    for (const ref of [...refs])
      if (ref.type === type.key)
        refs.push(
          ...(await sourcesOfDocument(
            tx,
            this.deps.registry,
            ref.type,
            ref.id,
          )),
        );
    if (own.length) refs.push({ type: type.key, id: step.id });
    const arrival = step.to === 'approved' && BRINGS_GOODS.has(type.key);
    if (!makes.length && !refs.length && !arrival) return;
    const snapshot = await this.snapshot(tx);
    const change = this.newChange(tx, snapshot, null);
    for (const item of makes) await this.make(change, item, step);
    if (reopened) await this.revive(change, type.key, step.id);
    const done = new Set<string>();
    for (const ref of refs) {
      const key = docKey(ref.type, ref.id);
      if (done.has(key)) continue;
      done.add(key);
      // The step that just made the work measured it already.
      if (makes.length && key === docKey(type.key, step.id)) continue;
      await this.sync(change, ref);
    }
    // Work that waited for this paper: its source has the step behind it and can have the work now.
    for (const ref of refs) await this.makeWaiting(change, declared, ref, step);
    if (arrival) await this.tellSupplied(change, step.id);
    await this.finish(change);
  }

  /**
   * Goods came in: the open work that could not be done for want of them and now can is told once, to who holds it or
   * to who may take it. The notice's key names the item and the person, so no paper and no second process repeats it.
   */
  private async tellSupplied(change: Change, paperId: string): Promise<void> {
    const gained = await broughtIn(change.tx, paperId);
    if (!gained.size) return;
    for (const stepId of SUPPLIED_STEPS) {
      const rows = await change.tx.query
        .selectFrom(WORK_TABLES.items)
        .selectAll()
        .where('stepId', '=', stepId)
        .where('status', 'in', [...OPEN])
        .execute<Record<string, unknown>>();
      const items = rows.map(itemOf);
      const ids = [...new Set(items.map((item) => item.sourceId))];
      const now = await supplyOf(change.tx, stepId, ids);
      const ready = ids.filter((id) => now.get(id)?.ready);
      if (!ready.length) continue;
      const before = await supplyOf(change.tx, stepId, ready, gained);
      for (const item of items) {
        if (!now.get(item.sourceId)?.ready) continue;
        if (before.get(item.sourceId)?.ready) continue;
        const queue = item.holderUnitId;
        await this.notice(
          change,
          item,
          'supplied',
          item.status === 'assigned' && item.assigneeId
            ? [item.assigneeId]
            : !queue
              ? []
              : item.queueKind === 'pool'
                ? [...this.assignable(change.snapshot, queue)]
                : dispatchersOf(change.snapshot, queue),
        );
      }
    }
  }

  private async makeWaiting(
    change: Change,
    declared: readonly DeclaredStep[],
    ref: Ref,
    step: Parameters<WorkGate['afterStep']>[1],
  ): Promise<void> {
    const waiting = declared.filter(
      (item) => item.ready && item.type.key === ref.type,
    );
    if (!waiting.length || ref.id === step.id) return;
    const source = await change.tx.query
      .selectFrom(waiting[0].type.collection)
      .selectAll()
      .where('id', '=', ref.id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!['approved', 'active', 'paused'].includes(String(source?.status)))
      return;
    for (const item of waiting)
      await this.make(change, item, {
        ...step,
        type: ref.type,
        id: ref.id,
        record: source!,
      });
  }

  /** A source reached a step: its item, once, when something is left to do, sent where the step says. */
  private async make(
    change: Change,
    declared: DeclaredStep,
    step: Parameters<WorkGate['afterStep']>[1],
  ): Promise<void> {
    const { type, id: stepId } = declared;
    const receiver = (await readReceivers(change.tx)).find(
      (item) => item.docType === declared.targetType,
    );
    // No role receives this module: whoever may create from the source does, as without assignment.
    if (!receiver) return;
    // The step's own settings keep its deadlines and may turn it off; one never saved runs without deadlines.
    const settings = (await this.currentStep(change.tx, stepId)) ?? {
      ...DEFAULT_SETTINGS,
      enabled: true,
      versionId: 'default',
    };
    if (!settings.enabled) return;
    const existing = await change.tx.query
      .selectFrom(WORK_TABLES.items)
      .select(['id'])
      .where('sourceType', '=', type.key)
      .where('sourceId', '=', step.id)
      .where('stepId', '=', stepId)
      .executeTakeFirst();
    // A source coming back to the step (a document below cancelled) does not make its work again.
    if (existing) return;
    if (declared.ready && !(await declared.ready(change.tx, step.id))) return;
    const measure = (
      await declared.measure(change.tx, [step.id], this.measures)
    ).get(step.id);
    if (!measure || measure.left <= 0) return;
    change.settings.set(settings.versionId, settings);
    const number =
      typeof step.record.number === 'string' && step.record.number
        ? step.record.number
        : null;
    const item: WorkItem = {
      id: randomUUID(),
      stepId,
      stepVersionId: settings.versionId,
      sourceType: type.key,
      sourceId: step.id,
      sourceNumber: number,
      targetType: declared.targetType,
      lineIds: null,
      status: 'queued',
      queueKind: 'dispatch',
      holderUnitId: null,
      assigneeId: null,
      unitPath: [],
      seq: 0,
      arrivedAt: change.now,
      assignedAt: null,
      assignedById: null,
      dueAt: null,
      escalateAt: null,
      remindedAt: null,
      escalatedAt: null,
      downstreamType: null,
      downstreamId: null,
      doneById: null,
      doneAt: null,
      cancelledAt: null,
      note: null,
      createdAt: change.now,
      updatedAt: change.now,
    };
    const unitId = roleQueue(receiver.roleKey);
    const routed = await this.route(change, item, unitId);
    await this.insert(change, item);
    await this.record(change, item, 'work.create', {
      stepId,
      unitId,
      // Kept as said then, for the record's Nhật ký: who got it (a person, else the queue) and what the job is.
      receiver: routed.to
        ? await this.nameOf(change, routed.to)
        : (change.snapshot.units.get(unitId)?.title ?? receiver.roleKey),
      task: declared.title,
      how: routed.how,
      ...(routed.to ? { assigneeId: routed.to } : {}),
    });
  }

  /** A source opened again after being closed: what its closing cancelled is work again; `sync` judges what is left. */
  private async revive(
    change: Change,
    typeKey: string,
    id: string,
  ): Promise<void> {
    const rows = await change.tx.query
      .selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('sourceType', '=', typeKey)
      .where('sourceId', '=', id)
      .where('status', '=', 'cancelled')
      .execute<Record<string, unknown>>();
    for (const item of rows.map(itemOf)) {
      await this.lockItem(change.tx, item.id);
      item.cancelledAt = null;
      await this.restore(change, item);
      await this.save(change, item);
      await this.record(change, item, 'work.reopen', {});
    }
  }

  /** An item no longer done or cancelled: its person's again, else back in the queue of the unit that held it. */
  private async restore(change: Change, item: WorkItem): Promise<void> {
    const held = item.holderUnitId;
    // Work of a role goes back to whoever receives the module now, not to a role that has since lost it.
    const receiver =
      held && isRoleQueue(held)
        ? (await readReceivers(change.tx)).find(
            (entry) => entry.docType === item.targetType,
          )
        : undefined;
    const unit = receiver ? roleQueue(receiver.roleKey) : held;
    const person = item.assigneeId ?? item.doneById;
    item.doneAt = null;
    item.doneById = null;
    if (person && unit && this.keeps(change.snapshot, unit, person))
      await this.give(change, item, unit, person);
    else if (unit) {
      item.assigneeId = null;
      await this.route(change, item, unit);
    }
  }

  /**
   * Measures one source again: work with nothing left is done (cancelled when nothing was ever done), done work with
   * something left again — a cancelled or returned document below — is open.
   */
  private async sync(change: Change, ref: Ref): Promise<void> {
    const found = await change.tx.query
      .selectFrom(WORK_TABLES.items)
      .select(['id'])
      .where('sourceType', '=', ref.type)
      .where('sourceId', '=', ref.id)
      .where('status', '<>', 'cancelled')
      .executeTakeFirst();
    if (!found) return;
    const type = this.deps.registry.get(ref.type);
    if (!type) return;
    await this.deps.engine().lock(change.tx, [docKey(ref.type, ref.id)]);
    const source = await change.tx.query
      .selectFrom(type.collection)
      .select(['status'])
      .where('id', '=', ref.id)
      .executeTakeFirst<{ status: string }>();
    if (!source || source.status === 'cancelled' || source.status === 'closed')
      return;
    const rows = await change.tx.query
      .selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('sourceType', '=', ref.type)
      .where('sourceId', '=', ref.id)
      .where('status', '<>', 'cancelled')
      .orderBy('createdAt')
      .orderBy('id')
      .execute<Record<string, unknown>>();
    const steps = new Map(
      this.declaredSteps(ref.type).map((step) => [step.id, step]),
    );
    const measures = new Map<string, Measure | undefined>();
    for (const item of rows.map(itemOf)) {
      const step = steps.get(item.stepId);
      if (!step) continue;
      if (!measures.has(step.id))
        measures.set(
          step.id,
          (await step.measure(change.tx, [ref.id], this.measures)).get(ref.id),
        );
      const whole = measures.get(step.id);
      if (!whole) continue;
      const measure = this.restrict(whole, item.lineIds);
      const open = OPEN.includes(item.status);
      if (open && measure.left > 0) continue;
      if (!open && measure.left <= 0) continue;
      await this.lockItem(change.tx, item.id);
      if (!open) {
        await this.restore(change, item);
        await this.save(change, item);
        await this.record(change, item, 'work.reopen', {
          left: measure.left,
        });
        continue;
      }
      const finished = measure.done > 0;
      item.status = finished ? 'done' : 'cancelled';
      if (finished) {
        item.doneById = item.assigneeId;
        item.doneAt = change.now;
      } else item.cancelledAt = change.now;
      item.queueKind = null;
      item.dueAt = null;
      item.escalateAt = null;
      await this.save(change, item);
      await this.record(
        change,
        item,
        finished ? 'work.done' : 'work.cancel',
        item.downstreamType && item.downstreamId
          ? {
              downstream: {
                type: item.downstreamType,
                id: item.downstreamId,
              },
            }
          : {},
      );
    }
  }

  /** The unfinished work generated from one source document. */
  private async openItemsOf(
    tx: DatabaseConnection,
    sourceType: string,
    sourceId: string,
  ): Promise<WorkItem[]> {
    const rows = await tx.query
      .selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('status', 'in', [...OPEN])
      .where('sourceType', '=', sourceType)
      .where('sourceId', '=', sourceId)
      .execute<Record<string, unknown>>();
    return rows.map(itemOf);
  }

  /** The source was cancelled or closed: its unfinished work is cancelled and whoever held it told. */
  private async cancelOf(
    change: Change,
    typeKey: string,
    id: string,
    status: string,
  ): Promise<void> {
    const items = await this.openItemsOf(change.tx, typeKey, id);
    for (const item of items) {
      await this.lockItem(change.tx, item.id);
      const holders =
        item.status === 'assigned' && item.assigneeId
          ? [item.assigneeId]
          : item.holderUnitId
            ? dispatchersOf(change.snapshot, item.holderUnitId)
            : [];
      item.status = 'cancelled';
      item.cancelledAt = change.now;
      item.dueAt = null;
      item.escalateAt = null;
      await this.save(change, item);
      await this.notice(change, item, 'cancelled', holders);
      await this.record(change, item, 'work.cancel', { sourceStatus: status });
    }
  }

  /** A draft below was deleted: the item no longer points at it. A draft never counted, so nothing else moves. */
  async removed(
    tx: DatabaseConnection,
    document: { readonly type: string; readonly id: string },
  ): Promise<void> {
    const rows = await tx.query
      .selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('downstreamType', '=', document.type)
      .where('downstreamId', '=', document.id)
      .execute<Record<string, unknown>>();
    if (!rows.length) return;
    const change = this.newChange(tx, await this.snapshot(tx), null);
    for (const item of rows.map(itemOf)) {
      await this.lockItem(tx, item.id);
      item.downstreamType = null;
      item.downstreamId = null;
      await this.save(change, item);
    }
    await this.finish(change);
  }

  /** The sources a document being typed names by field, for the gate of types without a chain (invoices, work orders). */
  namedSources(
    type: string,
    values: Readonly<Record<string, unknown>>,
    lines?: Readonly<Record<string, unknown>>,
  ): readonly Ref[] {
    if (values.isReturn === true) return [];
    const targets = new Set(
      this.declaredSteps()
        .filter((step) => step.targetType === type)
        .map((step) => step.type.key),
    );
    return sourcesInValues(
      this.deps.registry,
      type,
      values as Record<string, unknown>,
      lines,
    ).filter((ref) => targets.has(ref.type));
  }

  /** Whether the person may create `target` from this item: its assignee, or a dispatcher of the unit queuing it. */
  private holds(snapshot: OrgSnapshot, userId: string, item: WorkItem) {
    if (item.status === 'assigned' || item.status === 'done')
      return item.assigneeId === userId;
    if (item.status === 'queued' && item.holderUnitId)
      return dispatchersOf(snapshot, item.holderUnitId).includes(userId);
    return false;
  }

  /**
   * Whether the person may make the document for this item: they hold it, or it waits in a shared queue they belong
   * to, and pressing on the document itself takes it ("Nhận hàng" without a detour through "Nhận việc").
   */
  private takes(snapshot: OrgSnapshot, userId: string, item: WorkItem) {
    return (
      this.holds(snapshot, userId, item) ||
      (item.status === 'queued' &&
        item.queueKind === 'pool' &&
        item.holderUnitId !== null &&
        directMembers(snapshot, item.holderUnitId).includes(userId))
    );
  }

  /** Why not: who has the work, or that the head has yet to hand it out. */
  private async heldBy(
    connection: DatabaseConnection,
    items: readonly WorkItem[],
  ): Promise<Readonly<Record<string, string>> | undefined> {
    const holder = (
      items.find((item) => item.status === 'assigned') ??
      items.find((item) => item.status === 'done')
    )?.assigneeId;
    if (!holder)
      return items.some(
        (item) => item.status === 'queued' && item.queueKind === 'dispatch',
      )
        ? { context: 'waiting' }
        : undefined;
    const user = await connection.query
      .selectFrom('user')
      .select(['name'])
      .where('id', '=', holder)
      .executeTakeFirst<{ name: string | null }>();
    // `context` picks the sentence that names the holder.
    return user?.name ? { context: 'held', holder: user.name } : undefined;
  }

  private async itemsOf(
    connection: DatabaseConnection,
    source: { readonly type: string; readonly id: string },
    target: string,
  ): Promise<WorkItem[]> {
    const rows = await connection.query
      .selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('sourceType', '=', source.type)
      .where('sourceId', '=', source.id)
      .where('targetType', '=', target)
      .execute<Record<string, unknown>>();
    return rows.map(itemOf);
  }

  /** A system administrator is never held back by who has the work, as ERPNext's assignments restrict nobody. */
  private async administers(
    snapshot: OrgSnapshot,
    userId: string,
  ): Promise<boolean> {
    return Boolean(
      (await this.deps.roles?.()?.administrators(snapshot))?.includes(userId),
    );
  }

  async prepareCreate(input: {
    readonly userId: string;
    readonly type: string;
    readonly sources: readonly { readonly type: string; readonly id: string }[];
    readonly workItemId?: string;
  }): Promise<WorkCreatePlan | undefined> {
    const snapshot = await this.snapshot();
    const connection = this.database.connection();
    const itemIds: string[] = [];
    const chosenLines: (string[] | null)[] = [];
    let admin: boolean | undefined;
    for (const source of input.sources) {
      const items = await this.itemsOf(connection, source, input.type);
      if (!items.length) continue;
      const mine = items.filter((item) =>
        this.takes(snapshot, input.userId, item),
      );
      const open = mine.filter((item) => OPEN.includes(item.status));
      // An administrator writes the document beside work that is not theirs: it stays with who holds it.
      if (!mine.length) {
        admin ??= await this.administers(snapshot, input.userId);
        if (admin) continue;
      }
      if (
        input.workItemId &&
        items.some((item) => item.id === input.workItemId)
      ) {
        const chosen = open.find((item) => item.id === input.workItemId);
        if (!chosen)
          throw new DocumentError(
            'WORK_NOT_ASSIGNED',
            'This work is not yours to do.',
            undefined,
            undefined,
            await this.heldBy(connection, items),
          );
        itemIds.push(chosen.id);
        chosenLines.push(chosen.lineIds);
        continue;
      }
      // Assigned to me first, then a queue I dispatch (doing it myself, "Tự làm").
      const chosen = open.find((item) => item.status === 'assigned') ?? open[0];
      if (chosen) {
        itemIds.push(chosen.id);
        chosenLines.push(chosen.lineIds);
      } else if (!mine.length)
        throw new DocumentError(
          'WORK_NOT_ASSIGNED',
          `Only the person assigned may create ${input.type} from this document.`,
          undefined,
          undefined,
          await this.heldBy(connection, items),
        );
    }
    if (!itemIds.length) return undefined;
    // Items split by lines bound what the document takes; an item of the whole source does not.
    const covered = chosenLines.every((lines) => lines !== null)
      ? [...new Set(chosenLines.flatMap((lines) => lines ?? []))]
      : undefined;
    return {
      itemIds,
      userId: input.userId,
      ...(covered && input.sources.length === 1 ? { lineIds: covered } : {}),
    };
  }

  async created(
    tx: DatabaseConnection,
    plan: WorkCreatePlan,
    document: {
      readonly type: string;
      readonly id: string;
      readonly number: string | null;
    },
  ): Promise<void> {
    const snapshot = await this.snapshot(tx);
    const change = this.newChange(tx, snapshot, plan.userId);
    for (const id of plan.itemIds) {
      await this.lockItem(tx, id);
      const row = await tx.query
        .selectFrom(WORK_TABLES.items)
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      const item = row ? itemOf(row) : undefined;
      // The document confirmed at once may have finished the item already.
      if (item?.status === 'done' && item.assigneeId === plan.userId) continue;
      if (
        !item ||
        !OPEN.includes(item.status) ||
        !this.takes(snapshot, plan.userId, item)
      )
        throw new DocumentError(
          'WORK_NOT_ASSIGNED',
          'This work was given to someone else meanwhile.',
          undefined,
          undefined,
          item ? await this.heldBy(tx, [item]) : undefined,
        );
      // The item stays open until what it asks for is confirmed; creating only takes it and remembers the draft.
      const self = item.status === 'queued';
      if (self && item.holderUnitId)
        await this.give(change, item, item.holderUnitId, plan.userId);
      item.downstreamType = document.type;
      item.downstreamId = document.id;
      await this.save(change, item);
      if (self)
        await this.record(change, item, 'work.selfAssign', {
          unitId: item.holderUnitId,
          downstream: { type: document.type, id: document.id },
        });
    }
    await this.finish(change);
  }

  async creatable(
    userId: string,
    source: { readonly type: string; readonly id: string },
    target: string,
  ): Promise<boolean> {
    const items = await this.itemsOf(
      this.database.connection(),
      source,
      target,
    );
    if (!items.length) return true;
    const snapshot = await this.snapshot();
    return (
      items.some(
        (item) =>
          item.status !== 'cancelled' && this.takes(snapshot, userId, item),
      ) || this.administers(snapshot, userId)
    );
  }

  async holders(
    userId: string,
    sourceType: string,
    sourceIds: readonly string[],
    target: string,
  ) {
    const found = new Map<string, WorkHolder>();
    if (!sourceIds.length) return found;
    const connection = this.database.connection();
    const items = (
      await connection.query
        .selectFrom(WORK_TABLES.items)
        .selectAll()
        .where('sourceType', '=', sourceType)
        .where('sourceId', 'in', [...sourceIds])
        .where('targetType', '=', target)
        .execute<Record<string, unknown>>()
    )
      .map(itemOf)
      .filter((item) => item.status !== 'cancelled');
    if (!items.length) return found;
    const snapshot = await this.snapshot();
    const admin = await this.administers(snapshot, userId);
    for (const id of sourceIds) {
      const own = items.filter((item) => item.sourceId === id);
      if (!own.length) continue;
      const mine = own.filter((item) => this.takes(snapshot, userId, item));
      // Work of the person's own: nothing to say. Work all done holds nobody back any more: the form says what is left.
      if (mine.some((item) => item.assigneeId === userId)) continue;
      if (!own.some((item) => OPEN.includes(item.status))) continue;
      const held = await this.heldBy(connection, own);
      const may = admin || mine.some((item) => OPEN.includes(item.status));
      const open = own.find(
        (item) =>
          OPEN.includes(item.status) &&
          item.holderUnitId !== null &&
          dispatchersOf(snapshot, item.holderUnitId).includes(userId),
      );
      const reassign = open
        ? { reassign: { itemId: open.id, unitId: open.holderUnitId! } }
        : {};
      if (held?.holder)
        found.set(id, { holder: held.holder, may, ...reassign });
      else if (!may) found.set(id, { may, ...reassign });
    }
    return found;
  }

  async holdsOpen(
    userId: string,
    source: { readonly type: string; readonly id: string },
    target: string,
  ): Promise<boolean> {
    const items = (
      await this.itemsOf(this.database.connection(), source, target)
    ).filter((item) => OPEN.includes(item.status));
    if (!items.length) return false;
    const snapshot = await this.snapshot();
    return items.some((item) => this.takes(snapshot, userId, item));
  }

  async itemLines(
    userId: string,
    workItemId: string,
    source: { readonly type: string; readonly id: string },
  ): Promise<readonly string[] | undefined> {
    const row = await this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('id', '=', workItemId)
      .executeTakeFirst<Record<string, unknown>>();
    const item = row ? itemOf(row) : undefined;
    if (
      !item ||
      item.sourceType !== source.type ||
      item.sourceId !== source.id ||
      !this.holds(await this.snapshot(), userId, item)
    )
      return undefined;
    return item.lineIds ?? undefined;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // What people do (the Inbox and its queue)
  // ---------------------------------------------------------------------------------------------------------------

  /** Whether the person may see an item: its assignee, a dispatcher of a unit on its way, or a member of its pool. */
  canSee(snapshot: OrgSnapshot, userId: string, item: WorkItem): boolean {
    if (item.assigneeId === userId || item.doneById === userId) return true;
    const led = new Set(dispatchedUnits(snapshot, userId));
    if (item.unitPath.some((unit) => led.has(unit))) return true;
    if (item.holderUnitId && led.has(item.holderUnitId)) return true;
    // A shared queue's members see its work, so the second to press Nhận is told who was first.
    return (
      !!item.holderUnitId &&
      (item.queueKind === 'pool' ||
        intakeOf(snapshot, item.holderUnitId).mode === 'pool') &&
      directMembers(snapshot, item.holderUnitId).includes(userId)
    );
  }

  /** The item if the person may see it; anybody else's reads as not found. */
  async visibleItem(userId: string, id: string): Promise<WorkItem> {
    const row = await this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    const item = row ? itemOf(row) : undefined;
    if (!item || !this.canSee(await this.snapshot(), userId, item))
      throw new WorkError('ITEM_NOT_FOUND', 'This work is not yours.');
    return item;
  }

  private assertDispatcher(
    snapshot: OrgSnapshot,
    userId: string,
    unitId: string | null,
  ): void {
    if (!unitId || !dispatchersOf(snapshot, unitId).includes(userId))
      throw new WorkError(
        'NOT_ALLOWED',
        'Only a dispatcher of the unit holding this work may do that.',
      );
  }

  /** `ITEM_TAKEN` names who has it, so the second to press is told who was first. */
  private async taken(change: Change, assigneeId: string | null) {
    const name = assigneeId ? await this.nameOf(change, assigneeId) : null;
    return new WorkError(
      'ITEM_TAKEN',
      name
        ? `${name} has already taken this work.`
        : 'Someone else acted on this work meanwhile.',
      undefined,
      name ? { takenById: assigneeId, takenByName: name } : undefined,
    );
  }

  private async assertQueued(change: Change, item: WorkItem): Promise<void> {
    if (item.status === 'queued') return;
    if (item.status === 'assigned')
      throw await this.taken(change, item.assigneeId);
    throw new WorkError('ITEM_NOT_OPEN', 'This work is no longer open.');
  }

  /** "Chia cho…": to a member (or dispatcher) of the unit holding it, or to a sub-unit, which takes it its own way. */
  async dispatch(
    userId: string,
    itemIds: readonly string[],
    target: { readonly userId?: string; readonly unitId?: string },
    receipt?: OperationReceipt,
    /** "Người làm" changed on work already given: the person holding it is told it was taken back. */
    reassign = false,
  ): Promise<void> {
    if (!target.userId === !target.unitId)
      throw new WorkError(
        'TARGET_INVALID',
        'Give the work to one person or one unit.',
      );
    const { call, prior } = await this.workCall(
      'dispatch',
      userId,
      { itemIds, ...target, ...(reassign ? { reassign } : {}) },
      receipt,
    );
    if (prior) return;
    await this.changeUnder(call, userId, async (change) => {
      for (const id of [...new Set(itemIds)]) {
        const item = await this.lockedItem(change, id);
        const held =
          reassign && target.userId && item.status === 'assigned'
            ? item.assigneeId
            : null;
        if (!held) await this.assertQueued(change, item);
        this.assertDispatcher(change.snapshot, userId, item.holderUnitId);
        const unit = item.holderUnitId!;
        if (target.userId) {
          if (held === target.userId) continue;
          const allowed = this.assignable(change.snapshot, unit);
          if (
            !allowed.has(target.userId) ||
            !(await this.activeUsers(change, [target.userId])).has(
              target.userId,
            )
          )
            throw new WorkError(
              'TARGET_INVALID',
              'The person is not an active member of the unit.',
              'userId',
            );
          if (held)
            await this.notice(
              change,
              { ...item, seq: item.seq + 1 },
              'takenBack',
              [held],
              { actorName: await this.nameOf(change, userId) },
            );
          await this.give(change, item, unit, target.userId);
          await this.save(change, item);
          await this.record(change, item, 'work.dispatch', {
            from: held ? { userId: held } : unit,
            to: { userId: target.userId },
          });
        } else {
          const child = target.unitId!;
          if (
            change.snapshot.units.get(child)?.parentId !== unit ||
            !change.snapshot.effective.has(child)
          )
            throw new WorkError(
              'TARGET_INVALID',
              'The unit is not an active unit directly under this one.',
              'unitId',
            );
          const routed = await this.route(change, item, child);
          await this.save(change, item);
          await this.record(change, item, 'work.dispatch', {
            from: unit,
            to: { unitId: child },
            how: routed.how,
            ...(routed.to ? { assigneeId: routed.to } : {}),
          });
        }
      }
    });
  }

  /** "Tự làm": a dispatcher takes the work. */
  async selfAssign(
    userId: string,
    itemIds: readonly string[],
    receipt?: OperationReceipt,
  ): Promise<void> {
    const { call, prior } = await this.workCall(
      'selfAssign',
      userId,
      { itemIds },
      receipt,
    );
    if (prior) return;
    await this.changeUnder(call, userId, async (change) => {
      for (const id of [...new Set(itemIds)]) {
        const item = await this.lockedItem(change, id);
        await this.assertQueued(change, item);
        this.assertDispatcher(change.snapshot, userId, item.holderUnitId);
        await this.give(change, item, item.holderUnitId!, userId);
        await this.save(change, item);
        await this.record(change, item, 'work.selfAssign', {
          unitId: item.holderUnitId,
        });
      }
    });
  }

  /** "Nhận" in a shared queue: the first to click gets it; the second is told it is taken. */
  async claim(
    userId: string,
    itemId: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    const { call, prior } = await this.workCall('claim', itemId, {}, receipt);
    if (prior) return;
    await this.changeUnder(call, userId, async (change) => {
      const item = await this.lockedItem(change, itemId);
      // Anybody outside the unit reads it as not found; a member who comes second is told it is taken.
      if (
        !item.holderUnitId ||
        !directMembers(change.snapshot, item.holderUnitId).includes(userId)
      )
        throw new WorkError('ITEM_NOT_FOUND', 'This work is not yours.');
      await this.assertQueued(change, item);
      const unit = item.holderUnitId;
      if (
        item.queueKind !== 'pool' ||
        !unit ||
        !directMembers(change.snapshot, unit).includes(userId)
      )
        throw new WorkError(
          'NOT_ALLOWED',
          'Only a member of a shared queue may claim its work.',
        );
      await this.give(change, item, unit, userId);
      // Taken by the person, not handed out by the machine: the road says "Tự nhận".
      item.assignedById = userId;
      await this.save(change, item);
      await this.record(change, item, 'work.claim', { unitId: unit });
    });
  }

  /** "Trả lại": back to the queue of the unit that gave it, with a reason; its dispatchers split it by hand. */
  async giveBack(
    userId: string,
    itemId: string,
    reason: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    const text = reason.trim();
    if (!text) throw new WorkError('REASON_REQUIRED', 'Say why.', 'reason');
    const { call, prior } = await this.workCall(
      'return',
      itemId,
      { reason },
      receipt,
    );
    if (prior) return;
    await this.changeUnder(call, userId, async (change) => {
      const item = await this.lockedItem(change, itemId);
      if (item.status !== 'assigned' || item.assigneeId !== userId)
        throw new WorkError(
          'ITEM_NOT_OPEN',
          'This work is no longer yours to return.',
        );
      const unit = item.holderUnitId!;
      item.note = text.slice(0, 500);
      await this.enqueue(change, item, unit, 'dispatch', { notify: false });
      await this.notice(
        change,
        { ...item, seq: item.seq + 1 },
        'returned',
        dispatchersOf(change.snapshot, unit),
        { actorName: await this.nameOf(change, userId) },
      );
      await this.save(change, item);
      await this.record(change, item, 'work.return', { unitId: unit }, text);
    });
  }

  /**
   * "Chia lại": a dispatcher of a unit the work went through takes it back into that unit's queue, from the person or
   * sub-unit holding it, to give it again.
   */
  async takeBack(
    userId: string,
    itemId: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    const { call, prior } = await this.workCall(
      'takeBack',
      itemId,
      {},
      receipt,
    );
    if (prior) return;
    await this.changeUnder(call, userId, async (change) => {
      const item = await this.lockedItem(change, itemId);
      if (!OPEN.includes(item.status))
        throw new WorkError('ITEM_NOT_OPEN', 'This work is no longer open.');
      const led = new Set(dispatchedUnits(change.snapshot, userId));
      // The highest unit of its way the person dispatches: a head takes it back from below.
      const unit = item.unitPath.find((id) => led.has(id));
      if (!unit || (item.status === 'queued' && item.holderUnitId === unit))
        throw new WorkError(
          'NOT_ALLOWED',
          'Only a dispatcher of a unit above the work may take it back.',
        );
      const holders =
        item.status === 'assigned' && item.assigneeId
          ? [item.assigneeId]
          : item.holderUnitId
            ? dispatchersOf(change.snapshot, item.holderUnitId)
            : [];
      const from = {
        unitId: item.holderUnitId,
        userId: item.status === 'assigned' ? item.assigneeId : null,
      };
      item.unitPath = item.unitPath.slice(0, item.unitPath.indexOf(unit) + 1);
      await this.enqueue(change, item, unit, 'dispatch', { notify: false });
      await this.notice(
        change,
        { ...item, seq: item.seq + 1 },
        'takenBack',
        holders,
        {
          actorName: await this.nameOf(change, userId),
        },
      );
      await this.save(change, item);
      await this.record(change, item, 'work.takeBack', { from, to: unit });
    });
  }

  /** The source lines an item covers, in the source's order. */
  private async linesOf(
    connection: DatabaseConnection,
    item: WorkItem,
  ): Promise<{ id: string; position: number }[]> {
    const step = this.declaredSteps(item.sourceType).find(
      (candidate) => candidate.id === item.stepId,
    );
    const measure = step
      ? (await step.measure(connection, [item.sourceId], this.measures)).get(
          item.sourceId,
        )
      : undefined;
    const own = item.lineIds ? new Set(item.lineIds) : undefined;
    // `position`: the line's place among all the source's lines, 1-based, which is how people name it ("Dòng 2").
    return (measure?.lines ?? [])
      .map((row, index) => ({ id: row.lineId, position: index + 1 }))
      .filter((row) => !own || own.has(row.id));
  }

  /** "Tách dòng": the lines picked become an item of their own, in the same queue; the rest stay on this one. */
  async split(
    userId: string,
    itemId: string,
    lineIds: readonly string[],
    receipt?: OperationReceipt,
  ): Promise<string> {
    const { call, prior } = await this.workCall<string>(
      'split',
      itemId,
      { lineIds },
      receipt,
    );
    if (prior) return prior.data;
    return this.changeUnder(call, userId, async (change) => {
      const item = await this.lockedItem(change, itemId);
      await this.assertQueued(change, item);
      this.assertDispatcher(change.snapshot, userId, item.holderUnitId);
      const step = this.declaredSteps(item.sourceType).find(
        (candidate) => candidate.id === item.stepId,
      );
      if (!step?.splitLines)
        throw new WorkError(
          'LINES_INVALID',
          'This work cannot be split by lines.',
        );
      const lines = (await this.linesOf(change.tx, item)).map(
        (line) => line.id,
      );
      const picked = [...new Set(lineIds)];
      if (
        !picked.length ||
        picked.length >= lines.length ||
        picked.some((id) => !lines.includes(id))
      )
        throw new WorkError(
          'LINES_INVALID',
          'Pick some, not all, of the lines of this work.',
          'lineIds',
        );
      const rest = lines.filter((id) => !picked.includes(id));
      const piece: WorkItem = {
        ...item,
        id: randomUUID(),
        lineIds: picked,
        unitPath: [...item.unitPath],
        seq: 0,
        createdAt: change.now,
        updatedAt: change.now,
      };
      item.lineIds = rest;
      await this.save(change, item);
      await this.insert(change, piece);
      await this.record(change, item, 'work.split', {
        newItemId: piece.id,
        lineIds: rest,
        splitLineIds: picked,
      });
      return piece.id;
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Reading
  // ---------------------------------------------------------------------------------------------------------------

  /** The Inbox icon's work counts: assigned to me, and waiting in the queues I work. Indexed counts, no transaction. */
  async counts(userId: string): Promise<{ assigned: number; queue: number }> {
    const snapshot = await this.snapshot();
    const { dispatch, pool } = this.queueUnits(snapshot, userId);
    const closed = [...((await this.deps.closedTypes?.()) ?? [])];
    // One grouped statement: mine on (assigneeId, status), the queues on (holderUnitId, status).
    let items = this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .where(notOnHold);
    if (closed.length)
      items = items
        .where('sourceType', 'not in', closed)
        .where('targetType', 'not in', closed);
    const rows = await items
      .select((eb) => ['status', eb.fn.countAll().as('count')])
      .where((eb) =>
        eb.or([
          eb.and([
            eb('assigneeId', '=', userId),
            eb('status', '=', 'assigned'),
          ]),
          ...(dispatch.length
            ? [
                eb.and([
                  eb('status', '=', 'queued'),
                  eb('holderUnitId', 'in', dispatch),
                ]),
              ]
            : []),
          ...(pool.length
            ? [
                eb.and([
                  eb('status', '=', 'queued'),
                  eb('holderUnitId', 'in', pool),
                  eb('queueKind', '=', 'pool'),
                ]),
              ]
            : []),
        ]),
      )
      .groupBy('status')
      .execute<{ status: string; count: unknown }>();
    const of = (status: string) =>
      Number(rows.find((row) => row.status === status)?.count ?? 0);
    return { assigned: of('assigned'), queue: of('queued') };
  }

  /**
   * The number on "Công việc": my open work and ToDo, what waits for my decision, and work of my units nobody has
   * (only for who may give or take it). One statement.
   */
  async badge(userId: string): Promise<{
    mine: number;
    approvals: number;
    unclaimed: number;
    total: number;
  }> {
    const snapshot = await this.snapshot();
    const { dispatch, pool } = this.queueUnits(snapshot, userId);
    const closed = [...((await this.deps.closedTypes?.()) ?? [])];
    const knex = await this.database.connection().client<Knex>();
    const work = () => {
      const query = knex(ITEMS_TABLE)
        .count('*')
        .whereNotIn(
          'source_id',
          knex('doc_registry').select('record_id').where('status', 'paused'),
        );
      if (closed.length)
        void query
          .whereNotIn('source_type', closed)
          .whereNotIn('target_type', closed);
      return query;
    };
    const todos = knex('todos')
      .count('*')
      .where({ allocated_to: userId, status: 'open' });
    const approvals = knex('approval_tasks')
      .count('*')
      .where({ assignee_id: userId, status: 'pending' });
    if (await this.deps.handTodosOff?.()) void todos.whereRaw('1 = 0');
    if (closed.length) {
      void todos.whereNotIn('reference_type', closed);
      void approvals.whereNotIn('type', closed);
    }
    const unclaimed = work()
      .where('status', 'queued')
      .where((where) => {
        void where.whereIn('holder_unit_id', dispatch).orWhere((inner) => {
          void inner
            .whereIn('holder_unit_id', pool)
            .where('queue_kind', 'pool');
        });
      });
    const rows = await knex.select<Record<string, unknown>[]>(
      work().where({ assignee_id: userId, status: 'assigned' }).as('assigned'),
      todos.as('todos'),
      approvals.as('approvals'),
      unclaimed.as('unclaimed'),
    );
    const of = (key: string) => Number(rows[0]?.[key] ?? 0);
    const mine = of('assigned') + of('todos');
    return {
      mine,
      approvals: of('approvals'),
      unclaimed: of('unclaimed'),
      total: mine + of('approvals') + of('unclaimed'),
    };
  }

  /** Units whose queue the person works: the ones they dispatch, and the shared queues they are a member of. */
  queueUnits(
    snapshot: OrgSnapshot,
    userId: string,
  ): { dispatch: string[]; pool: string[] } {
    const dispatch = [...dispatchedUnits(snapshot, userId)];
    const pool = (snapshot.membershipsOf.get(userId) ?? [])
      .map((row) => row.unitId)
      .filter((id) => snapshot.effective.has(id) && !dispatch.includes(id));
    return { dispatch, pool };
  }

  /**
   * A page of items: `mine` (assigned to me, open), `done` (done or cancelled, that I held), `queue` (waiting in the
   * queues I work, optionally of one unit). Newest arrival first, by cursor.
   */
  async list(
    userId: string,
    options: {
      readonly view: 'mine' | 'queue' | 'done' | 'unit' | 'unitDone';
      readonly unitId?: string;
      readonly limit?: number;
      readonly cursor?: string;
    },
  ): Promise<{ items: WorkItem[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
    const snapshot = await this.snapshot();
    let query = this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .selectAll();
    if (options.view === 'mine')
      query = query
        .where('assigneeId', '=', userId)
        .where('status', '=', 'assigned');
    else if (options.view === 'done')
      query = query
        .where('assigneeId', '=', userId)
        .where('status', 'in', ['done', 'cancelled']);
    else if (options.view === 'unit' || options.view === 'unitDone') {
      // Everything a unit holds ("việc của phòng"): for its dispatchers, and for the members of a shared queue, who
      // see who has what (mockup dv-q13).
      this.assertUnitReader(snapshot, userId, options.unitId ?? null);
      query = query
        .where('holderUnitId', '=', options.unitId!)
        .where(
          'status',
          'in',
          options.view === 'unit' ? [...OPEN] : ['done', 'cancelled'],
        );
    } else {
      const units = this.queueUnits(snapshot, userId);
      const wanted = options.unitId;
      const dispatch = units.dispatch.filter((id) => !wanted || id === wanted);
      const pool = units.pool.filter((id) => !wanted || id === wanted);
      if (!dispatch.length && !pool.length)
        return { items: [], nextCursor: null };
      query = query
        .where('status', '=', 'queued')
        .where((eb) =>
          eb.or([
            ...(dispatch.length ? [eb('holderUnitId', 'in', dispatch)] : []),
            ...(pool.length
              ? [
                  eb.and([
                    eb('holderUnitId', 'in', pool),
                    eb('queueKind', '=', 'pool'),
                  ]),
                ]
              : []),
          ]),
        );
    }
    const closed = [...((await this.deps.closedTypes?.()) ?? [])];
    if (closed.length)
      query = query
        .where('sourceType', 'not in', closed)
        .where('targetType', 'not in', closed);
    if (options.view !== 'done' && options.view !== 'unitDone')
      query = query.where(notOnHold);
    const column = options.view === 'queue' ? 'arrivedAt' : 'updatedAt';
    const cursor = parseCursor(options.cursor);
    if (cursor)
      query = query.where((eb) =>
        eb.or([
          eb(column, '<', cursor.at),
          eb.and([eb(column, '=', cursor.at), eb('id', '<', cursor.id)]),
        ]),
      );
    const rows = await query
      .orderBy(column, 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1)
      .execute<Record<string, unknown>>();
    const items = rows.slice(0, limit).map(itemOf);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        rows.length > limit && last
          ? `${(options.view === 'queue' ? last.arrivedAt : last.updatedAt).toISOString()}|${last.id}`
          : null,
    };
  }

  /**
   * Who "Chia cho…" offers for one unit: its active members and dispatchers with their unfinished work, and its active
   * sub-units with their intake. One grouped count.
   */
  async candidates(
    userId: string,
    unitId: string,
  ): Promise<{
    people: {
      id: string;
      name: string;
      open: number;
      dispatcher: boolean;
      role: 'head' | 'deputy' | 'dispatcher' | 'member';
    }[];
    units: { id: string; title: string; mode: string }[];
  }> {
    const snapshot = await this.snapshot();
    this.assertDispatcher(snapshot, userId, unitId);
    const dispatchers = dispatchersOf(snapshot, unitId);
    const ids = [...this.assignable(snapshot, unitId)];
    const connection = this.database.connection();
    const service = this.deps.users();
    const people: { id: string; name: string; disabled: boolean }[] = [];
    for (let at = 0; at < ids.length; at += 100) {
      const page = await service?.list({
        userIds: ids.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page?.items ?? [])
        people.push({
          id: user.id,
          name: user.name,
          disabled: !!user.disabledAt,
        });
    }
    const counts = await this.openCounts(
      connection,
      people.map((person) => person.id),
    );
    return {
      people: people
        .filter((person) => !person.disabled)
        .map((person) => ({
          id: person.id,
          name: person.name,
          open: counts.get(person.id) ?? 0,
          dispatcher: dispatchers.includes(person.id),
          role:
            snapshot.units.get(unitId)?.headId === person.id
              ? ('head' as const)
              : snapshot.deputies.get(unitId)?.includes(person.id)
                ? ('deputy' as const)
                : dispatchers.includes(person.id)
                  ? ('dispatcher' as const)
                  : ('member' as const),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
      units: (snapshot.children.get(unitId) ?? [])
        .filter((id) => snapshot.effective.has(id))
        .map((id) => ({
          id,
          title: snapshot.units.get(id)!.title,
          mode: intakeOf(snapshot, id).mode,
        })),
    };
  }

  /** The unit's work is read by its dispatchers, and by the members of a shared queue. */
  private assertUnitReader(
    snapshot: OrgSnapshot,
    userId: string,
    unitId: string | null,
  ): void {
    if (
      unitId &&
      intakeOf(snapshot, unitId).mode === 'pool' &&
      directMembers(snapshot, unitId).includes(userId)
    )
      return;
    this.assertDispatcher(snapshot, userId, unitId);
  }

  /**
   * The tabs of "Công việc": each unit the person gives work in or shares a queue of, with what waits there. A unit that
   * no step sends work to and that holds nothing has no tab.
   */
  async tabs(userId: string): Promise<
    {
      id: string;
      title: string;
      role: 'dispatch' | 'pool';
      mode: IntakeMode;
      queued: number;
      open: number;
    }[]
  > {
    const snapshot = await this.snapshot();
    const { dispatch, pool } = this.queueUnits(snapshot, userId);
    const shared = pool.filter((id) => intakeOf(snapshot, id).mode === 'pool');
    const ids = [...new Set([...dispatch, ...shared])];
    if (!ids.length) return [];
    const closed = [...((await this.deps.closedTypes?.()) ?? [])];
    let items = this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .where(notOnHold);
    if (closed.length)
      items = items
        .where('sourceType', 'not in', closed)
        .where('targetType', 'not in', closed);
    const rows = await items
      .select((eb) => ['holderUnitId', 'status', eb.fn.countAll().as('count')])
      .where('holderUnitId', 'in', ids)
      .where('status', 'in', [...OPEN])
      .groupBy(['holderUnitId', 'status'])
      .execute<{ holderUnitId: string; status: string; count: unknown }>();
    const count = (unit: string, status?: string) =>
      rows
        .filter(
          (row) =>
            row.holderUnitId === unit && (!status || row.status === status),
        )
        .reduce((sum, row) => sum + Number(row.count), 0);
    return ids
      .filter((id) => isRoleQueue(id) || count(id) > 0)
      .map((id) => ({
        id,
        title: snapshot.units.get(id)!.title,
        role: dispatch.includes(id) ? ('dispatch' as const) : ('pool' as const),
        mode: intakeOf(snapshot, id).mode,
        queued: count(id, 'queued'),
        open: count(id),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'vi'));
  }

  /**
   * "Chia từng món": every line of an item's source for its step that still has something left, with the open piece
   * holding it. For the dispatchers of the unit holding the item, and whoever holds a piece.
   */
  async splitLinesOf(userId: string, itemId: string) {
    const item = await this.visibleItem(userId, itemId);
    const measure = (await this.measure(item.stepId, [item.sourceId])).get(
      item.sourceId,
    );
    const pieces = (
      await this.database
        .connection()
        .query.selectFrom(WORK_TABLES.items)
        .selectAll()
        .where('sourceType', '=', item.sourceType)
        .where('sourceId', '=', item.sourceId)
        .where('stepId', '=', item.stepId)
        .where('status', 'in', [...OPEN])
        .execute<Record<string, unknown>>()
    ).map(itemOf);
    return (measure?.lines ?? [])
      .filter((line) => line.left > 0)
      .map((line) => ({
        line,
        piece: pieces.find(
          (piece) => !piece.lineIds || piece.lineIds.includes(line.lineId),
        ),
      }))
      .filter((row) => row.piece);
  }

  /** One item for the Inbox: what the person may do with it now, its lines and the source's state. */
  async detail(userId: string, id: string) {
    const item = await this.visibleItem(userId, id);
    const snapshot = await this.snapshot();
    const connection = this.database.connection();
    const source = this.deps.registry.get(item.sourceType);
    const sourceRow = source
      ? await connection.query
          .selectFrom(source.collection)
          .select(['status'])
          .where('id', '=', item.sourceId)
          .executeTakeFirst<{ status: string }>()
      : undefined;
    const step = this.declaredSteps(item.sourceType).find(
      (candidate) => candidate.id === item.stepId,
    );
    const dispatcher =
      !!item.holderUnitId &&
      dispatchersOf(snapshot, item.holderUnitId).includes(userId);
    const led = new Set(dispatchedUnits(snapshot, userId));
    const takeBackUnit = item.unitPath.find((unit) => led.has(unit));
    const open = OPEN.includes(item.status);
    const sourceStatus = sourceRow?.status ?? null;
    const sourceReady =
      sourceStatus === 'approved' || sourceStatus === 'active';
    const lines = await this.linesOf(connection, item);
    return {
      item,
      sourceStatus,
      splitLines: Boolean(step?.splitLines),
      lines,
      actions: {
        create:
          open &&
          sourceReady &&
          (item.status === 'assigned'
            ? item.assigneeId === userId
            : dispatcher),
        giveBack: item.status === 'assigned' && item.assigneeId === userId,
        dispatch: item.status === 'queued' && dispatcher,
        // "Người làm" may still be changed on work already given.
        reassign: item.status === 'assigned' && dispatcher,
        selfAssign: item.status === 'queued' && dispatcher,
        split:
          item.status === 'queued' &&
          dispatcher &&
          Boolean(step?.splitLines) &&
          lines.length > 1,
        claim:
          item.status === 'queued' &&
          item.queueKind === 'pool' &&
          !!item.holderUnitId &&
          directMembers(snapshot, item.holderUnitId).includes(userId),
        takeBack:
          open &&
          !!takeBackUnit &&
          !(item.status === 'queued' && item.holderUnitId === takeBackUnit),
      },
    };
  }

  /** The work of one source, for its page's "Chứng từ liên quan" (unfinished first), when the person may view it. */
  async ofSource(typeKey: string, id: string): Promise<WorkItem[]> {
    const rows = await this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('sourceType', '=', typeKey)
      .where('sourceId', '=', id)
      .orderBy('createdAt')
      .orderBy('id')
      .execute<Record<string, unknown>>();
    return rows.map(itemOf);
  }

  /** Whether a work notice should still be pushed: the item is open and the person still concerned. */
  async stillOpenFor(itemId: string, userId: string): Promise<boolean> {
    const row = await this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .selectAll()
      .where('id', '=', itemId)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) return false;
    const item = itemOf(row);
    return (
      item.status === 'cancelled' ||
      (OPEN.includes(item.status) &&
        this.canSee(await this.snapshot(), userId, item))
    );
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The sweep: deadlines, and people who left or were disabled
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * Every minute (assignment.md, "Hạn và nhắc"; build-plan.md: "mỗi lần tối đa 500 việc"): past its deadline an item
   * reminds its dispatchers (queued) or its assignee (assigned); one deadline later it goes to the head of the unit
   * above (queued) or the dispatchers (assigned). An assigned item whose person left the unit or was disabled goes
   * back to the unit's queue. Each item its own short transaction.
   */
  async sweep(now = new Date()): Promise<{
    reminded: number;
    escalated: number;
    requeued: number;
  }> {
    const connection = this.database.connection();
    const due = await connection.query
      .selectFrom(WORK_TABLES.items)
      .select(['id'])
      .where('status', 'in', [...OPEN])
      .where('dueAt', '<=', now)
      .where('remindedAt', 'is', null)
      .orderBy('dueAt')
      .limit(SWEEP_BATCH)
      .execute<{ id: string }>();
    let reminded = 0;
    for (const { id } of due)
      reminded += await this.change(null, async (change) => {
        const item = await this.lockedItem(change, id);
        if (!OPEN.includes(item.status) || item.remindedAt || !item.dueAt)
          return 0;
        if (item.dueAt > now) return 0;
        item.remindedAt = now;
        await this.notice(
          change,
          { ...item, seq: item.seq + 1 },
          item.status === 'queued' ? 'dispatchOverdue' : 'workOverdue',
          item.status === 'queued'
            ? item.holderUnitId
              ? dispatchersOf(change.snapshot, item.holderUnitId)
              : []
            : item.assigneeId
              ? [item.assigneeId]
              : [],
        );
        await this.save(change, item);
        await this.record(change, item, 'work.overdue', {
          stage: item.status === 'queued' ? 'dispatch' : 'work',
        });
        return 1;
      });
    const late = await connection.query
      .selectFrom(WORK_TABLES.items)
      .select(['id'])
      .where('status', 'in', [...OPEN])
      .where('escalateAt', '<=', now)
      .where('escalatedAt', 'is', null)
      .orderBy('escalateAt')
      .limit(SWEEP_BATCH)
      .execute<{ id: string }>();
    let escalated = 0;
    for (const { id } of late)
      escalated += await this.change(null, async (change) => {
        const item = await this.lockedItem(change, id);
        if (
          !OPEN.includes(item.status) ||
          item.escalatedAt ||
          !item.escalateAt ||
          item.escalateAt > now
        )
          return 0;
        item.escalatedAt = now;
        item.remindedAt ??= now;
        const unit = item.holderUnitId;
        const parent = unit
          ? change.snapshot.units.get(unit)?.parentId
          : undefined;
        const recipients =
          item.status === 'queued' && unit && isRoleQueue(unit)
            ? await this.aboveQueue(change, unit)
            : item.status === 'queued'
              ? parent
                ? [change.snapshot.units.get(parent)?.headId ?? '']
                : []
              : unit
                ? dispatchersOf(change.snapshot, unit)
                : [];
        await this.notice(
          change,
          { ...item, seq: item.seq + 1 },
          'escalated',
          recipients.filter(Boolean),
        );
        await this.save(change, item);
        await this.record(change, item, 'work.escalate', {
          stage: item.status === 'queued' ? 'dispatch' : 'work',
          to: recipients.filter(Boolean),
        });
        return 1;
      });
    return { reminded, escalated, requeued: await this.requeueDeparted() };
  }

  /**
   * A role's queue still not shared out a second deadline later: the heads above those who share it out, else the
   * administrators (assignment.md, "Nhận việc theo module").
   */
  private async aboveQueue(change: Change, queue: string): Promise<string[]> {
    const holders = directMembers(change.snapshot, queue);
    const above = headsAbove(
      change.snapshot,
      holders,
      await this.disabledOf(leadersOf(change.snapshot), change.tx),
    );
    if (above.length) return above;
    return (
      (await this.deps.roles?.()?.administrators(change.snapshot, change.tx)) ??
      []
    );
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Which role receives each module (set on the role page)
  // ---------------------------------------------------------------------------------------------------------------

  /** The document types a work step makes: the modules a role can receive. */
  async receivableTypes(): Promise<
    { type: string; source: string; title: DocumentType['title'] }[]
  > {
    const closed = (await this.deps.closedTypes?.()) ?? new Set<string>();
    const seen = new Set<string>();
    return this.declaredSteps().flatMap((step) => {
      const target = this.deps.registry.get(step.targetType);
      if (!target || seen.has(target.key) || closed.has(target.key)) return [];
      seen.add(target.key);
      return [{ type: target.key, source: step.type.key, title: target.title }];
    });
  }

  /**
   * One change of who receives a module, as a part of the caller's transaction (the role page saves it with the levels,
   * which `roleMayCreate` then reads). `roleKey` null: nobody receives it. `version` is the one read, 0 when nobody did.
   */
  async saveReceiverIn(
    tx: DatabaseConnection,
    userId: string,
    change: {
      readonly type: string;
      readonly roleKey: string | null;
      readonly mode: ReceiveMode;
      readonly assigneeId?: string | null;
      readonly version: number;
    },
  ): Promise<void> {
    const directory = this.deps.roles?.();
    if (
      !directory ||
      !this.declaredSteps().some((step) => step.targetType === change.type)
    )
      throw new WorkError(
        'STEP_INVALID',
        `No work step makes ${change.type}.`,
        'type',
      );
    const current = (await readReceivers(tx)).find(
      (item) => item.docType === change.type,
    );
    if ((current?.version ?? 0) !== change.version)
      throw new WorkError(
        'STEP_CONFLICT',
        'Someone saved who receives this meanwhile; reload it.',
      );
    let assigneeId: string | null = null;
    if (change.roleKey !== null) {
      if (!(await directory.roleMayCreate(change.roleKey, change.type, tx)))
        throw new WorkError(
          'STEP_INVALID',
          'The role must at least be able to make these records.',
          'roleKey',
          { refusal: 'receiverNeeds', type: change.type },
        );
      if (change.mode === 'direct') {
        const held = await directory.roleHolders(
          change.roleKey,
          await this.deps.organization().snapshotFor(tx),
          tx,
        );
        assigneeId = change.assigneeId ?? null;
        if (!assigneeId || !held?.holders.includes(assigneeId))
          throw new WorkError(
            'TARGET_INVALID',
            'Pick a person who holds the role.',
            'assigneeId',
            { refusal: 'receiverPerson', type: change.type },
          );
      }
    }
    await tx.query
      .deleteFrom(RECEIVERS_TABLE)
      .where('docType', '=', change.type)
      .execute();
    if (change.roleKey !== null)
      await tx.query
        .insertInto(RECEIVERS_TABLE)
        .values({
          docType: change.type,
          roleKey: change.roleKey,
          mode: change.mode,
          assigneeId,
          version: change.version + 1,
          updatedById: userId,
          updatedAt: new Date(),
        })
        .execute();
    await this.deps.audit()?.record(tx, {
      category: 'admin',
      action: 'work.stepUpdate',
      objectType: 'work.receiver',
      objectId: change.type,
      objectLabel: change.type,
      changes: {
        fields: {
          roleKey: { from: current?.roleKey ?? null, to: change.roleKey },
          mode: {
            from: current?.mode ?? null,
            to: change.roleKey === null ? null : change.mode,
          },
          assigneeId: { from: current?.assigneeId ?? null, to: assigneeId },
        },
      },
    });
  }

  /**
   * The role page's "Nhận việc", in the transaction that saves the levels: `on` gives the module to this role (taking
   * it from another), off leaves it to nobody. A role that receives a module must still be able to make its records.
   */
  async saveRoleReceiversIn(
    tx: DatabaseConnection,
    userId: string,
    roleKey: string,
    changes: readonly {
      readonly type: string;
      readonly on: boolean;
      readonly mode?: ReceiveMode;
      readonly assigneeId?: string | null;
      readonly version: number;
    }[],
  ): Promise<{ type: string; from: string | null; to: string | null }[]> {
    const saved: { type: string; from: string | null; to: string | null }[] =
      [];
    for (const change of changes) {
      const current = (await readReceivers(tx)).find(
        (item) => item.docType === change.type,
      );
      if (!change.on && current?.roleKey !== roleKey) continue;
      const mode = change.mode ?? current?.mode ?? 'dispatch';
      await this.saveReceiverIn(tx, userId, {
        type: change.type,
        roleKey: change.on ? roleKey : null,
        mode,
        assigneeId: change.assigneeId ?? null,
        version: change.version,
      });
      const from = current?.roleKey === roleKey ? current.mode : null;
      const to = change.on ? mode : null;
      if (
        from !== to ||
        (to === 'direct' && current?.assigneeId !== (change.assigneeId ?? null))
      )
        saved.push({ type: change.type, from, to });
    }
    const directory = this.deps.roles?.();
    if (!directory) return saved;
    for (const receiver of await readReceivers(tx))
      if (
        receiver.roleKey === roleKey &&
        !(await directory.roleMayCreate(roleKey, receiver.docType, tx))
      )
        throw new WorkError(
          'STEP_INVALID',
          `The role receives ${receiver.docType}: keep it able to make those records, or stop receiving them.`,
          'receivers',
          { refusal: 'receiverKeeps', type: receiver.docType },
        );
    return saved;
  }

  /**
   * Who receives each module, and what is wrong with it. With `roleKey`, also who holds that role and who would share
   * its work out (their heads and deputies, the administrators when there is none).
   */
  async receiversView(roleKey?: string): Promise<Record<string, unknown>> {
    const directory = this.deps.roles?.();
    const types = await this.receivableTypes();
    if (!directory) return { role: null, modules: [] };
    const [snapshot, receivers] = await Promise.all([
      this.deps.organization().snapshot(),
      readReceivers(this.database.connection()),
    ]);
    const held = new Map<
      string,
      { title: string; holders: string[] } | undefined
    >();
    const keys = new Set(receivers.map((item) => item.roleKey));
    if (roleKey) keys.add(roleKey);
    for (const key of keys)
      held.set(key, await directory.roleHolders(key, snapshot));
    const administrators = await directory.administrators(snapshot);
    const everyone = [
      ...administrators,
      ...receivers.flatMap((item) => item.assigneeId ?? []),
      ...[...held.values()].flatMap((item) => [...(item?.holders ?? [])]),
      ...leadersOf(snapshot),
    ];
    const ids = [...new Set(everyone)];
    const names = new Map<string, string>();
    const gone = new Set<string>();
    const users = this.deps.users?.();
    for (let at = 0; users && at < ids.length; at += 100) {
      const page = await users.list({
        userIds: ids.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page.items) {
        names.set(user.id, user.name);
        if (user.disabledAt) gone.add(user.id);
      }
    }
    const active = (list: readonly string[]) =>
      list.filter((id) => !gone.has(id));
    const person = (id: string) => ({ id, name: names.get(id) ?? id });
    const modules = [];
    for (const { type, source, title } of types) {
      const receiver = receivers.find((item) => item.docType === type);
      const holders = active(
        receiver ? (held.get(receiver.roleKey)?.holders ?? []) : [],
      );
      const warnings: string[] = [];
      if (receiver) {
        if (!holders.length) warnings.push('noHolder');
        else if (
          receiver.mode === 'dispatch' &&
          !headsOver(snapshot, holders, gone).length
        )
          warnings.push('noHead');
        if (
          receiver.mode === 'direct' &&
          !holders.includes(receiver.assigneeId ?? '')
        )
          warnings.push('assigneeGone');
        if (!(await directory.roleMayCreate(receiver.roleKey, type)))
          warnings.push('cannotCreate');
      }
      modules.push({
        type,
        /** The record whose arrival makes the work. */
        source,
        title,
        /** 0 when nobody receives it; sent back on save. */
        version: receiver?.version ?? 0,
        ...(roleKey
          ? { mayCreate: await directory.roleMayCreate(roleKey, type) }
          : {}),
        receiver: receiver
          ? {
              roleKey: receiver.roleKey,
              roleTitle: held.get(receiver.roleKey)?.title ?? receiver.roleKey,
              mode: receiver.mode,
              assignee: receiver.assigneeId
                ? person(receiver.assigneeId)
                : null,
            }
          : null,
        warnings,
      });
    }
    const own = roleKey ? held.get(roleKey) : undefined;
    const holders = active(own?.holders ?? []);
    const heads = headsOver(snapshot, holders, gone);
    /** The two are one unit's head and its deputy: the second stands in for the first. */
    const headsCover =
      heads.length === 2 &&
      [...snapshot.units.values()].some(
        (unit) =>
          unit.headId === heads[0] &&
          (snapshot.deputies.get(unit.id) ?? []).includes(heads[1]),
      );
    return {
      role:
        roleKey && own
          ? {
              key: roleKey,
              title: own.title,
              holders: holders.map(person),
              /** Who shares "Trưởng phòng chia" work out. */
              heads: (heads.length ? heads : active(administrators)).map(
                person,
              ),
              headsCover,
              /** True: no head anywhere, so it goes to the administrators (orange warning). */
              noHead: !heads.length,
            }
          : null,
      modules,
    };
  }

  /** Every change at once, or none. */
  async saveReceivers(
    userId: string,
    changes: readonly Parameters<AssignmentService['saveReceiverIn']>[2][],
  ): Promise<void> {
    await this.database.connection().transaction(async (tx) => {
      for (const change of changes)
        await this.saveReceiverIn(tx, userId, change);
    });
  }

  /**
   * What "Cho nghỉ" asks about before it locks: how many items of each task the person holds, and who could be given
   * at least one of them ({@link handOver} moves only what its new person may hold; the rest goes back to its queue).
   */
  async takeover(userId: string): Promise<{
    kinds: { stepId: string; title: string | null; count: number }[];
    eligible: { id: string; name: string }[];
  }> {
    const rows = await this.database
      .connection()
      .query.selectFrom(WORK_TABLES.items)
      .select(['stepId', 'holderUnitId'])
      .where('assigneeId', '=', userId)
      .where('status', '=', 'assigned')
      .orderBy('id')
      .limit(SWEEP_BATCH)
      .execute<{ stepId: string; holderUnitId: string | null }>();
    if (!rows.length) return { kinds: [], eligible: [] };
    const snapshot = await this.snapshot();
    const steps = new Map(
      this.declaredSteps().map((step) => [step.id, step.title]),
    );
    const counts = new Map<string, number>();
    const ids = new Set<string>();
    for (const row of rows) {
      counts.set(row.stepId, (counts.get(row.stepId) ?? 0) + 1);
      if (row.holderUnitId)
        for (const id of this.assignable(snapshot, row.holderUnitId))
          ids.add(id);
    }
    ids.delete(userId);
    const eligible: { id: string; name: string }[] = [];
    const users = this.deps.users();
    const all = [...ids];
    for (let at = 0; users && at < all.length; at += 100) {
      const page = await users.list({
        userIds: all.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page.items)
        if (!user.disabledAt) eligible.push({ id: user.id, name: user.name });
    }
    return {
      kinds: [...counts]
        .map(([stepId, count]) => ({
          stepId,
          title: steps.get(stepId) ?? null,
          count,
        }))
        .sort((a, b) => b.count - a.count),
      eligible: eligible.sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    };
  }

  /**
   * The open items assigned to one person go to another, where that one belongs to the unit holding each. With `outer`
   * every move is part of that transaction (Cho nghỉ: the disable and the handover are saved together or not at all);
   * without it each item is its own.
   */
  async handOver(
    actorId: string,
    fromUserId: string,
    toUserId: string,
    outer?: DatabaseConnection,
  ): Promise<number> {
    if (fromUserId === toUserId) return 0;
    const snapshot = await this.snapshot(outer);
    const rows = await (outer ?? this.database.connection()).query
      .selectFrom(WORK_TABLES.items)
      .select(['id'])
      .where('assigneeId', '=', fromUserId)
      .where('status', '=', 'assigned')
      .orderBy('id')
      .limit(SWEEP_BATCH)
      .execute<{ id: string }>();
    const move = async (change: Change, id: string): Promise<number> => {
      // Read without the visibility of a person on work: the right to lock the account is what allows this.
      const item = await this.lockedItem({ ...change, actorId: null }, id);
      const unit = item.holderUnitId;
      if (
        !unit ||
        item.status !== 'assigned' ||
        item.assigneeId !== fromUserId ||
        !this.assignable(snapshot, unit).has(toUserId) ||
        !(await this.activeUsers(change, [toUserId])).has(toUserId)
      )
        return 0;
      await this.give(change, item, unit, toUserId);
      await this.save(change, item);
      await this.record(change, item, 'work.dispatch', {
        from: { userId: fromUserId },
        to: { userId: toUserId },
      });
      return 1;
    };
    let moved = 0;
    if (outer) {
      const change = this.newChange(outer, snapshot, actorId);
      for (const { id } of rows) moved += await move(change, id);
      await this.finish(change);
      return moved;
    }
    for (const { id } of rows)
      moved += await this.change(actorId, (change) => move(change, id), {
        snapshot,
      });
    return moved;
  }

  /**
   * Assigned work whose person is no longer a member or dispatcher of the unit that gave it, or is disabled, goes back
   * to that unit's queue (assignment.md). One grouped read of who holds what, then one transaction per item moved.
   */
  async requeueDeparted(): Promise<number> {
    const snapshot = await this.snapshot();
    const connection = this.database.connection();
    const pairs = await connection.query
      .selectFrom(WORK_TABLES.items)
      .select(['assigneeId', 'holderUnitId'])
      .where('status', '=', 'assigned')
      .groupBy(['assigneeId', 'holderUnitId'])
      .execute<{ assigneeId: string; holderUnitId: string | null }>();
    if (!pairs.length) return 0;
    const people = [...new Set(pairs.map((pair) => String(pair.assigneeId)))];
    const disabled = new Set<string>();
    const service = this.deps.users();
    if (service)
      for (let at = 0; at < people.length; at += 100) {
        const page = await service.list({
          userIds: people.slice(at, at + 100),
          pageSize: 100,
          kind: 'all',
        });
        const found = new Map(page.items.map((user) => [user.id, user]));
        for (const id of people.slice(at, at + 100))
          if (!found.get(id) || found.get(id)!.disabledAt) disabled.add(id);
      }
    const gone = pairs.filter((pair) => {
      const unit = pair.holderUnitId;
      if (!unit) return false;
      if (disabled.has(String(pair.assigneeId))) return true;
      return !this.keeps(snapshot, unit, String(pair.assigneeId));
    });
    let moved = 0;
    for (const pair of gone) {
      const ids = await connection.query
        .selectFrom(WORK_TABLES.items)
        .select(['id'])
        .where('assigneeId', '=', pair.assigneeId)
        .where('holderUnitId', '=', pair.holderUnitId)
        .where('status', '=', 'assigned')
        .limit(SWEEP_BATCH)
        .execute<{ id: string }>();
      for (const { id } of ids)
        moved += await this.change(
          null,
          async (change) => {
            const item = await this.lockedItem(change, id);
            if (
              item.status !== 'assigned' ||
              item.assigneeId !== pair.assigneeId
            )
              return 0;
            // A shared queue stays shared: whoever else holds the role takes it without waiting for a head.
            const unit = item.holderUnitId!;
            const intake = await this.intakeFor(change, item, unit);
            await this.enqueue(
              change,
              item,
              unit,
              intake?.mode === 'pool' ? 'pool' : 'dispatch',
            );
            await this.save(change, item);
            await this.record(change, item, 'work.requeue', {
              from: { userId: pair.assigneeId },
              reason: disabled.has(String(pair.assigneeId))
                ? 'disabled'
                : 'left',
            });
            return 1;
          },
          { snapshot },
        );
    }
    return moved;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Tổ chức › Tổng quan and Lưu trữ… (organization-ui.md, "Phiên T-S")
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * How many steps switched on send their work to each unit as their fixed receiver, as {@link stepsTo} counts them,
   * for many units at once: one read of the steps whatever the number of units. Units without a step are left out.
   */
  async stepCountsTo(
    unitIds: Iterable<string>,
  ): Promise<ReadonlyMap<string, number>> {
    const wanted = new Set(unitIds);
    const counts = new Map<string, number>();
    if (!wanted.size) return counts;
    for (const step of await this.steps())
      if (
        step.enabled &&
        step.targetRule === 'fixed' &&
        step.targetUnitId &&
        wanted.has(step.targetUnitId)
      )
        counts.set(step.targetUnitId, (counts.get(step.targetUnitId) ?? 0) + 1);
    return counts;
  }

  /**
   * The steps switched on that send work to these units as their fixed receiver, one entry each, in the order of
   * `unitIds` and then of the declaration: the names "Lưu trữ…" tells before it switches the receivers off. `title` and
   * `typeTitle` are translation keys, as everywhere a step is shown. One read of the steps whatever the number of units.
   */
  async stepListTo(unitIds: readonly string[]): Promise<
    readonly {
      readonly unitId: string;
      readonly id: string;
      readonly sourceType: string;
      readonly title: string;
      readonly typeTitle: string;
    }[]
  > {
    const order = new Map(unitIds.map((id, index) => [id, index]));
    if (!order.size) return [];
    return (await this.steps())
      .filter(
        (step) =>
          step.enabled &&
          step.targetRule === 'fixed' &&
          step.targetUnitId !== null &&
          order.has(step.targetUnitId),
      )
      .map((step, index) => ({ step, index }))
      .sort(
        (a, b) =>
          order.get(a.step.targetUnitId!)! - order.get(b.step.targetUnitId!)! ||
          a.index - b.index,
      )
      .map(({ step }) => ({
        unitId: step.targetUnitId!,
        id: step.id,
        sourceType: step.sourceType,
        title: step.title,
        typeTitle:
          this.deps.registry.get(step.sourceType)?.title ?? step.sourceType,
      }));
  }
}

function settingsOf(row: Record<string, unknown>): StepSettings {
  const rule = String(row.targetRule);
  const hours = (value: unknown) =>
    value === null || value === undefined ? null : Number(value);
  return {
    enabled: truthy(row.enabled),
    targetRule: (TARGET_RULES as readonly string[]).includes(rule)
      ? (rule as TargetRule)
      : 'sourceUnit',
    targetUnitId: scalar(row.targetUnitId),
    targetField: scalar(row.targetField),
    dispatchDueHours: hours(row.dispatchDueHours),
    workDueHours: hours(row.workDueHours),
  };
}

/** The units an item went through, in order (the way down matters to "Chia lại"); the same `|a|b|` form as tokens. */
function pathTokens(units: readonly string[]): string {
  const list = units.filter(Boolean);
  return list.length ? `|${list.join('|')}|` : '';
}

function parseCursor(
  cursor: string | undefined,
): { at: Date; id: string } | undefined {
  if (!cursor) return undefined;
  const at = cursor.indexOf('|');
  if (at < 0) return undefined;
  const time = new Date(cursor.slice(0, at));
  return Number.isNaN(time.getTime())
    ? undefined
    : { at: time, id: cursor.slice(at + 1) };
}

export const assignmentServiceToken: ServiceToken<AssignmentService> =
  createServiceToken<AssignmentService>('erp2.assignment');
