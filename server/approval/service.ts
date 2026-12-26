import { randomUUID } from 'node:crypto';

import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import {
  ancestors,
  canSave,
  descendants,
  isGraph,
  isReady,
  nearestDone,
  routeOf,
  type CheckFacts,
  type FlowGraph,
  type FlowIssue,
  type RoutePlan,
  type ApproverSource,
  nameSteps,
} from '@erp2/approval-graph';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import { SYSTEM_ACTOR } from '@nocobase/lifecycle';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type { AuditEventInput, AuditService } from '../audit/service.js';
import type { NoticeOutbox, QueuedNotice } from './outbox.js';
import { titleKeyFor } from '../documents/title-key.js';
import {
  docKey,
  fromTokens,
  toTokens,
  type DocumentRegistry,
  type DocumentType,
} from '../documents/registry.js';
import { shownRoundChanges } from '../documents/shown-changes.js';
import { isShortEntry } from '../features/short-entry.js';
import { DocumentError } from '../documents/service.js';
import type { OrganizationService } from '../organization/service.js';
import {
  companyTopUnit,
  deputiesAtLevel,
  headAtLevel,
  isWithin,
  primaryUnitOf,
  type OrgSnapshot,
} from '../organization/tree.js';
import type {
  ApprovalFlowSummary,
  ApprovalGate,
  SubmitPlan,
} from '../process/approval.js';
import type { ProcessEngine } from '../process/engine.js';
import {
  conditionFields,
  conditionsHold,
  FlowDefinitionError,
  normalizeFlow,
  type FlowDefinition,
} from './flow.js';
import {
  diagramIssues,
  EMPTY_GRAPH,
  graphOfLevels,
  normalizeDiagram,
  parseStored,
  summaryOf,
  type ApproverLoad,
  type FlowSummary,
} from './graph.js';
import {
  formatTime,
  type ApprovalNotifier,
  type Notice,
  type NoticeKind,
} from './notify.js';
import {
  candidatesOf,
  groupMembers,
  namesSelf,
  roleHolders,
} from './sources.js';
import { moneyFieldOf } from './money.js';
import {
  receiptCall,
  replayReceipt,
  runReceipt,
  transactionUnder,
  type OperationReceipt,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import {
  activeMember,
  decisionOf,
  groupOutcome,
  levelOf,
  levelOfStep,
  MEMBER_KINDS,
  OPEN_TASK,
  parseState,
  type RunGroup,
  type RunLevel,
  type RunState,
  type TaskRow,
} from './state.js';
import { changesOf, snapshotOf } from './changes.js';

export const APPROVAL_TABLES = {
  flows: 'approvalFlows',
  versions: 'approvalFlowVersions',
  runs: 'approvalRuns',
  tasks: 'approvalTasks',
  delegations: 'approvalDelegations',
} as const;
/** The run row is locked through the transaction's knex by its physical name (`.agents/rules/approval.md`). */
const RUNS_TABLE = 'approval_runs';
/** The default flow sorts after every other: "Mỗi loại chứng từ phải có đúng một luồng mặc định ... nằm cuối." */
const DEFAULT_SORT = 1_000_000;
const SWEEP_BATCH = 500;
/** The reason written on a task that "Thay hẳn một người" moved to someone else (the trail of the document shows it). */
const REPLACE_REASON = 'Thay hẳn người duyệt';
/** How many steps a diagram has (for the audit trail). */
const stepCount = (graph: FlowGraph): number =>
  graph.nodes.filter((node) => node.kind === 'step').length;
const HOUR_MS = 60 * 60 * 1000;
/** A notice still unsent this long after its task was created is sent again by the sweep. */
const RESEND_AFTER_MS = 60_000;

export type ApprovalErrorReason =
  | 'DOC_TYPE_NOT_FOUND'
  | 'DOC_NOT_FOUND'
  | 'TASK_NOT_FOUND'
  | 'TASK_NOT_PENDING'
  | 'NOT_ALLOWED'
  | 'SELF_APPROVAL'
  | 'USER_NOT_FOUND'
  | 'RETURN_TARGET_INVALID'
  | 'REASON_REQUIRED'
  | 'NOT_INVOLVED'
  | 'FLOW_NOT_FOUND'
  | 'FLOW_INVALID'
  | 'FLOW_CONFLICT'
  | 'FLOW_DEFAULT'
  | 'FLOW_USED'
  | 'FLOW_ORDER_INVALID'
  | 'DELEGATION_NOT_FOUND'
  | 'DELEGATION_INVALID'
  | 'DELEGATION_OVERLAP';

export class ApprovalError extends Error {
  constructor(
    readonly reason: ApprovalErrorReason,
    message: string,
    readonly field?: string,
    /** Further facts the API answers with: the node and code of a flow's first error. */
    readonly metadata?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = 'ApprovalError';
  }
}

export interface ApprovalDependencies {
  /** Types switched off: their tasks are not listed or opened (.agents/rules/features.md). */
  readonly closedTypes?: () => Promise<ReadonlySet<string>>;
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly organization: () => OrganizationService;
  readonly authz: () => AppAuthorization;
  readonly users: () => UserAdministrationService | undefined;
  readonly audit: () => AuditService | undefined;
  readonly engine: () => ProcessEngine;
  /** Told inside the transaction that approves a document at the end of its flow, before the approving step (`DocumentService.useBeforeFlowApproval`). */
  readonly beforeApproved?: (
    tx: DatabaseConnection,
    type: string,
    id: string,
    submitterId: string,
  ) => Promise<void>;
  /** The credit limit at a flow's end (bug #316): who may pass it, and whether an order is over it. */
  readonly credit?: {
    holders(): Promise<{
      ids: ReadonlySet<string>;
      people: readonly { id: string; name: string }[];
    }>;
    over(
      orderId: string,
    ): Promise<{ outstanding: number; limit: number } | undefined>;
  };
  readonly notifier: ApprovalNotifier;
  /** Where a step's notices wait for their job (perf-background.md, B1); without it they are sent after the commit. */
  readonly outbox?: NoticeOutbox;
}

interface FlowRow {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly sort: number;
  readonly isDefault: boolean;
  readonly active: boolean;
  readonly version: number;
  readonly versionId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Names by id for what a flow definition names (`getFlow`, `getFlowVersion`). */
export interface FlowRefs {
  readonly users: Readonly<Record<string, string>>;
  readonly units: Readonly<Record<string, string>>;
}

interface VersionRow {
  readonly id: string;
  readonly flowId: string;
  readonly version: number;
  readonly title: string;
  /** The levels of the version; for a diagram, its steps in reading order (what code that knows levels reads). */
  readonly definition: FlowDefinition;
  /** The diagram, when the version is one (schema 2). */
  readonly graph?: FlowGraph;
  readonly savedById: string | null;
  readonly savedAt: string;
}

interface RunRow {
  readonly id: string;
  readonly type: string;
  readonly recordId: string;
  readonly round: number;
  readonly number: string | null;
  readonly flowId: string | null;
  readonly flowVersionId: string | null;
  readonly flowTitle: string | null;
  state: RunState;
  /** The lowest step waiting now, so a filter or a sort by "where it is" still reads one number. */
  level: number | null;
  /** Every step waiting now (a parallel node opens several at once); null once the run ended. */
  active: number[] | null;
  status: string;
  readonly submitterId: string;
  readonly submittedAt: string;
  endedAt: Date | string | null;
  returnedLevel: number | null;
  readonly notifiedAt: string | null;
}

/** What Gửi duyệt was planned to open, carried from `prepareSubmit` to `openRun`. */
/** The read-only answer of `previewApprovers`: who would approve at each level, delegations in force shown. */
export interface ApproverPreview {
  readonly flow: {
    readonly id: string;
    readonly title: string;
    /** The key of the lane taken, when the lanes came from a draft. */
    readonly key?: string;
  } | null;
  readonly submitter?: { readonly id: string; readonly name: string | null };
  readonly levels: readonly {
    readonly index: number;
    readonly title: string;
    readonly status: 'waiting' | 'skipped' | 'error';
    readonly reason?: 'condition' | 'empty';
    readonly groups: readonly {
      readonly mode: string;
      readonly members: readonly {
        readonly id: string;
        readonly name: string | null;
        readonly delegate?: {
          readonly id: string;
          readonly name: string | null;
        };
      }[];
    }[];
  }[];
}

export interface ApprovalPlan extends SubmitPlan {
  readonly approval: {
    readonly type: string;
    readonly recordId: string;
    /** The maker of the document: the root of the run, whoever sends it. */
    readonly submitterId: string;
    /** Who sends it, when not the maker. */
    readonly sentBy?: string;
    /** The head of the company confirms their own paper: nobody stands above to ask. */
    readonly selfConfirmed?: boolean;
    readonly updatedAt: string | null;
    /** The round it opens: the latest one's next. The unique index refuses a second writer of the same round. */
    readonly round: number;
    readonly number: string | null;
    readonly flow: RunState['flow'];
    readonly levels: RunLevel[];
    readonly route?: RunState['route'];
  } | null;
}

interface NoticeSpec {
  readonly key: string;
  readonly kind: NoticeKind;
  readonly userId: string;
  readonly type: string;
  readonly number: string | null;
  readonly submitterId: string;
  readonly actorId?: string;
  /** Who the document waits for after a step passed. */
  readonly nextIds?: readonly string[];
  /** Any one of them is enough: "A hoặc B", else "A và B". */
  readonly nextAny?: boolean;
  readonly fromId?: string;
  readonly start?: Date;
  readonly end?: Date;
  readonly path: string;
  readonly taskId?: string;
  readonly runId?: string;
  readonly delegationId?: string;
}

/** One change to a run, inside its transaction: what to write back and what to tell afterwards. */
interface Work {
  readonly tx: DatabaseConnection;
  readonly type: DocumentType;
  readonly run: RunRow;
  readonly now: Date;
  readonly notices: NoticeSpec[];
  readonly approvers: Set<string>;
  /** Levels started in this change whose tasks are not written yet: nothing to read for them. */
  readonly fresh: Set<string>;
  /** The document, when the change already read it (Gửi duyệt). */
  document?: Record<string, unknown>;
  transition?: 'approve' | 'return' | 'reject';
  /** Who approved last, for the submitter's notice of the end. */
  approvedBy?: string;
  /** Who returned it, for the submitter's notice. */
  returnedBy?: string;
  /** Who may approve past a credit limit, read before the transaction. */
  credit?: {
    ids: ReadonlySet<string>;
    people: readonly { id: string; name: string }[];
  };
}

const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);
const isoOrNull = (value: unknown): string | null =>
  value === null || value === undefined ? null : iso(value);
const time = (value: unknown): number =>
  value === null || value === undefined ? Number.NaN : Date.parse(iso(value));
const json = (value: unknown): unknown =>
  typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
const bool = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 'true';

function flowOf(row: Record<string, unknown>): FlowRow {
  return {
    id: String(row.id),
    type: String(row.type),
    title: String(row.title),
    sort: Number(row.sort),
    isDefault: bool(row.isDefault),
    active: bool(row.active),
    version: Number(row.version),
    versionId: String(row.versionId),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function versionOf(row: Record<string, unknown>): VersionRow {
  return {
    id: String(row.id),
    flowId: String(row.flowId),
    version: Number(row.version),
    title: String(row.title),
    ...parseStored(row.definition),
    savedById: typeof row.savedById === 'string' ? row.savedById : null,
    savedAt: iso(row.savedAt),
  };
}

/** What would refuse Gửi duyệt, gathered by a reading of the path (`prepareSubmit` with `report`). */
export interface PlanReport {
  readonly problems: {
    /** The place of the step in the plan; null when it is not one step's. */
    readonly level: number | null;
    readonly node: string | null;
    readonly code:
      'APPROVERS_NOT_FOUND' | 'APPROVAL_REFUSED' | 'NOBODY_APPROVES';
    readonly message: string;
  }[];
}

function refuse(
  report: PlanReport | undefined,
  level: number | null,
  node: string | null,
  code: 'APPROVERS_NOT_FOUND' | 'NOBODY_APPROVES',
  message: string,
): void {
  if (!report)
    throw new DocumentError(
      code,
      message,
      undefined,
      undefined,
      node ? { node } : undefined,
    );
  report.problems.push({ level, node, code, message });
}

/** Whether this person made or sent the round: they never decide on it. */
function isOwn(
  run: { readonly submitterId: string; readonly state: RunState },
  userId: string,
): boolean {
  return userId === run.submitterId || userId === run.state.sentBy;
}

/** For each place a flow can name in the maker's chain, the units (by title) where it finds nobody. */
function chainGaps(snapshot: OrgSnapshot): Record<string, string[]> {
  const gaps: Record<string, string[]> = {};
  const units = [...snapshot.effective].map((id) => snapshot.units.get(id)!);
  for (let level = 1; level <= 5; level += 1)
    for (const unit of units) {
      if (!headAtLevel(snapshot, unit.id, level, '').length)
        (gaps[`head:${level}`] ??= []).push(unit.title);
      if (!deputiesAtLevel(snapshot, unit.id, level, '').length)
        (gaps[`deputy:${level}`] ??= []).push(unit.title);
    }
  return gaps;
}

/** The head of the company: nobody stands above them to approve their own paper. */
function isCompanyHead(snapshot: OrgSnapshot, userId: string): boolean {
  const top = companyTopUnit(snapshot);
  return top !== undefined && snapshot.units.get(top)?.headId === userId;
}

/**
 * A flow is on, steps lie on the document's path, and none of them found anybody: nobody would approve it, so it is
 * not sent (steps left out by a condition are not such). The head of the company alone passes, and the log says so.
 */
function nobodyAsked(
  report: PlanReport | undefined,
  levels: readonly RunLevel[],
  snapshot: OrgSnapshot,
  context: { readonly submitterId: string },
): boolean {
  if (
    levels.some(
      (level) => level.status === 'waiting' || level.status === 'carried',
    ) ||
    !levels.some((level) => level.skipReason === 'empty')
  )
    return false;
  if (isCompanyHead(snapshot, context.submitterId)) return true;
  if (!report?.problems.length)
    refuse(
      report,
      null,
      null,
      'NOBODY_APPROVES',
      'Nobody would approve this document; ask an administrator to check the approval flow.',
    );
  return false;
}

function runOf(row: Record<string, unknown>): RunRow {
  return {
    id: String(row.id),
    type: String(row.type),
    recordId: String(row.recordId),
    round: Number(row.round),
    number: typeof row.number === 'string' ? row.number : null,
    flowId: typeof row.flowId === 'string' ? row.flowId : null,
    flowVersionId:
      typeof row.flowVersionId === 'string' ? row.flowVersionId : null,
    flowTitle: typeof row.flowTitle === 'string' ? row.flowTitle : null,
    state: parseState(row.state),
    level:
      row.level === null || row.level === undefined ? null : Number(row.level),
    active: activeOf(row.active),
    status: String(row.status),
    submitterId: String(row.submitterId),
    submittedAt: iso(row.submittedAt),
    endedAt: (row.endedAt as Date | string | null) ?? null,
    returnedLevel:
      row.returnedLevel === null || row.returnedLevel === undefined
        ? null
        : Number(row.returnedLevel),
    notifiedAt: isoOrNull(row.notifiedAt),
  };
}

function activeOf(value: unknown): number[] | null {
  if (value === null || value === undefined) return null;
  const parsed = json(value);
  return Array.isArray(parsed) ? parsed.map(Number) : null;
}

function taskOf(row: Record<string, unknown>): TaskRow {
  return {
    ...(row as unknown as TaskRow),
    level: Number(row.level),
    pass: Number(row.pass),
  };
}

const taskPath = (taskId: string) => `/inbox?approvalTask=${taskId}`;
/** A round I sent, in the Inbox's approval view: `run:<type>:<record>:<run>`, so the page reads its progress at once. */
/**
 * The Inbox address of a round. A notice of the round's end adds `result` (`returned` or `approved`), so the Inbox can
 * draw its icon without guessing from the words of the title (inbox.md, rule 22).
 */
const runPath = (
  run: {
    readonly id: string;
    readonly type: string;
    readonly recordId: string;
  },
  result?: 'returned' | 'approved',
) =>
  `/inbox?kind=approval&approvalItem=${encodeURIComponent(`run:${run.type}:${run.recordId}:${run.id}`)}${result ? `&result=${result}` : ''}`;

/**
 * The approval engine (approval.md; build-plan.md, phase 9), behind the process's `ApprovalGate`: the flows an
 * administrator configures per document type, the run each Gửi duyệt opens with its snapshot of levels and approvers,
 * the tasks of each person, their decisions and the steps they cause on the document, delegation, deadlines and the
 * notices. Every change to a run holds the document's registry row and then the run's row until it commits, so two
 * decisions on one run, or a decision and a Huỷ, take turns.
 */
export class ApprovalService implements ApprovalGate {
  /** Flow versions never change, so one read per process is enough. */
  private readonly versionCache = new Map<string, VersionRow>();

  constructor(private readonly deps: ApprovalDependencies) {}

  /** The sender of the notices, for the provider's template directory and push hook. */
  get notifier(): ApprovalNotifier {
    return this.deps.notifier;
  }

  private get database() {
    return this.deps.database;
  }

  private documentType(key: string): DocumentType {
    const type = this.deps.registry.get(key);
    if (!type || type.kind !== 'document')
      throw new ApprovalError(
        'DOC_TYPE_NOT_FOUND',
        `There is no document type ${key}.`,
      );
    return type;
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Flows (System settings › Quy trình, tab Luồng duyệt)
  // ---------------------------------------------------------------------------------------------------------------

  private async flowRows(
    connection: DatabaseConnection,
    typeKey: string,
  ): Promise<FlowRow[]> {
    const rows = await connection.query
      .selectFrom(APPROVAL_TABLES.flows)
      .selectAll()
      .where('type', '=', typeKey)
      .where('archivedAt', 'is', null)
      .orderBy('sort')
      .orderBy('id')
      .execute<Record<string, unknown>>();
    return rows.map(flowOf);
  }

  private async versionsById(
    connection: DatabaseConnection,
    ids: readonly string[],
  ): Promise<Map<string, VersionRow>> {
    const result = new Map<string, VersionRow>();
    const missing: string[] = [];
    for (const id of ids) {
      const cached = this.versionCache.get(id);
      if (cached) result.set(id, cached);
      else missing.push(id);
    }
    if (missing.length) {
      const rows = await connection.query
        .selectFrom(APPROVAL_TABLES.versions)
        .selectAll()
        .where('id', 'in', missing)
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const version = versionOf(row);
        this.versionCache.set(version.id, version);
        result.set(version.id, version);
      }
    }
    return result;
  }

  /** The header fields any active flow of the type reads: the screen asks for the path again when one of them changes. */
  async flowFields(typeKey: string): Promise<string[]> {
    const connection = this.database.connection();
    const flows = (await this.flowRows(connection, typeKey)).filter(
      (flow) => flow.active,
    );
    const versions = await this.versionsById(
      connection,
      flows.map((flow) => flow.versionId),
    );
    const fields = new Set<string>();
    const sources = (list: readonly ApproverSource[]) => {
      for (const source of list)
        if (source.kind === 'field') fields.add(source.field);
        else if (
          source.kind === 'head' ||
          source.kind === 'deputy' ||
          source.kind === 'headChain'
        )
          fields.add('unitId');
    };
    for (const version of versions.values()) {
      for (const node of version.graph?.nodes ?? []) {
        if (node.kind === 'step') sources(node.who);
        if (node.kind !== 'condition') continue;
        if (node.rule.kind === 'ranges') fields.add(node.rule.field);
        for (const branch of node.branches)
          for (const condition of branch.when ?? [])
            fields.add(condition.field);
      }
      if (version.graph) continue;
      for (const condition of version.definition.conditions)
        fields.add(condition.field);
      for (const level of version.definition.levels) {
        for (const condition of level.conditions) fields.add(condition.field);
        for (const group of level.groups) sources(group.sources);
      }
    }
    return [...fields];
  }

  /** What each round of a document keeps besides its steps: its flow version, the return and the resubmission. */
  async roundNotes(typeKey: string, recordId: string) {
    const rows = await this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.runs)
      .selectAll()
      .where('type', '=', typeKey)
      .where('recordId', '=', recordId)
      .orderBy('round', 'desc')
      .execute<Record<string, unknown>>();
    const short = await isShortEntry(this.database.connection());
    return rows.map(runOf).map((run) => ({
      runId: run.id,
      versionId: run.state.flow.versionId,
      message: run.state.message ?? null,
      changes: run.state.changes
        ? shownRoundChanges(
            this.deps.registry.get(typeKey),
            run.state.changes,
            short,
          )
        : null,
      returned: run.state.returned
        ? {
            byId: run.state.returned.byId,
            at: run.state.returned.at,
            reason: run.state.returned.reason,
            lineIds: run.state.returned.lineIds,
          }
        : null,
    }));
  }

  /** The diagrams of these flow versions, as each run took them (a flow of the first shape has none). */
  async versionGraphs(
    versionIds: readonly string[],
  ): Promise<ReadonlyMap<string, FlowGraph | null>> {
    const versions = await this.versionsById(this.database.connection(), [
      ...new Set(versionIds),
    ]);
    return new Map(
      [...versions].map(([id, version]) => [id, version.graph ?? null]),
    );
  }

  /** Whom each person's tasks go to today, and until when ("Duyệt thay … tới …"). One read. */
  async delegatesNow(
    typeKey: string,
    userIds: readonly string[],
    submitterId: string,
  ): Promise<ReadonlyMap<string, { userId: string; until: string }>> {
    const result = new Map<string, { userId: string; until: string }>();
    const people = [...new Set(userIds)];
    if (!people.length) return result;
    const now = new Date();
    const rows = await this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.delegations)
      .select(['fromUserId', 'toUserId', 'types', 'endsAt'])
      .where('fromUserId', 'in', people)
      .where('cancelledAt', 'is', null)
      .where('startsAt', '<=', now)
      .where('endsAt', '>', now)
      .orderBy('createdAt')
      .execute<Record<string, unknown>>();
    for (const row of rows) {
      const types = json(row.types);
      if (Array.isArray(types) && !types.includes(typeKey)) continue;
      if (String(row.toUserId) === submitterId) continue;
      result.set(String(row.fromUserId), {
        userId: String(row.toUserId),
        until: new Date(row.endsAt as string).toISOString(),
      });
    }
    return result;
  }

  /** The flows of a type in the order they are tried, each with its current definition. */
  async listFlows(typeKey: string): Promise<
    (FlowRow & {
      readonly definition: FlowDefinition;
      readonly levelCount: number;
    })[]
  > {
    this.documentType(typeKey);
    if ((await this.closedTypes()).includes(typeKey)) return [];
    const connection = this.database.connection();
    const flows = await this.flowRows(connection, typeKey);
    const versions = await this.versionsById(
      connection,
      flows.map((flow) => flow.versionId),
    );
    return flows.map((flow) => {
      const definition = versions.get(flow.versionId)?.definition ?? {
        conditions: [],
        levels: [],
      };
      return { ...flow, definition, levelCount: definition.levels.length };
    });
  }

  /**
   * The active flows of several types with their current definitions, in two statements however many types there
   * are (the suggestions and role hints of Quy trình duyệt read the flows of a whole subsystem).
   */
  async activeDefinitions(typeKeys: readonly string[]): Promise<
    readonly {
      readonly type: string;
      readonly flowId: string;
      readonly title: string;
      readonly isDefault: boolean;
      readonly definition: FlowDefinition;
    }[]
  > {
    if (!typeKeys.length) return [];
    const connection = this.database.connection();
    const rows = await connection.query
      .selectFrom(APPROVAL_TABLES.flows)
      .selectAll()
      .where('type', 'in', [...typeKeys])
      .where('active', '=', true)
      .where('archivedAt', 'is', null)
      .orderBy('sort')
      .orderBy('id')
      .limit(2000)
      .execute<Record<string, unknown>>();
    const flows = rows.map(flowOf);
    const versions = await this.versionsById(
      connection,
      flows.map((flow) => flow.versionId),
    );
    return flows.flatMap((flow) => {
      const version = versions.get(flow.versionId);
      return version
        ? [
            {
              type: flow.type,
              flowId: flow.id,
              title: flow.title,
              isDefault: flow.isDefault,
              definition: version.definition,
            },
          ]
        : [];
    });
  }

  async getFlow(id: string): Promise<
    FlowRow & {
      readonly definition: FlowDefinition;
      readonly versions: readonly Omit<VersionRow, 'definition'>[];
      readonly used: boolean;
      readonly refs: FlowRefs;
    }
  > {
    const connection = this.database.connection();
    const row = await connection.query
      .selectFrom(APPROVAL_TABLES.flows)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row || (await this.closedTypes()).includes(String(row.type)))
      throw new ApprovalError('FLOW_NOT_FOUND', 'This flow no longer exists.');
    const flow = flowOf(row);
    const versions = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.versions)
        .selectAll()
        .where('flowId', '=', id)
        .orderBy('version', 'desc')
        .execute<Record<string, unknown>>()
    ).map(versionOf);
    const used = !!(await connection.query
      .selectFrom(APPROVAL_TABLES.runs)
      .select(['id'])
      .where('flowId', '=', id)
      .limit(1)
      .executeTakeFirst());
    const definition = versions.find((version) => version.id === flow.versionId)
      ?.definition ?? { conditions: [], levels: [] };
    const savers = await this.names(
      versions.flatMap((version) =>
        version.savedById ? [version.savedById] : [],
      ),
    );
    return {
      ...flow,
      definition,
      versions: versions.map(({ definition: _definition, ...rest }) => ({
        ...rest,
        savedByName: rest.savedById
          ? (savers.get(rest.savedById) ?? null)
          : null,
      })),
      used,
      refs: await this.flowRefs(definition, flow.type),
    };
  }

  /**
   * The names the editor shows for the people and units a definition names by id (user sources, unit sources, the
   * chain's stop, unit and person conditions), so it reads "Phòng Kế toán" rather than an id.
   */
  async flowRefs(
    definition: FlowDefinition,
    typeKey: string,
  ): Promise<FlowRefs> {
    const userIds = new Set<string>();
    const unitIds = new Set<string>();
    const type = this.deps.registry.get(typeKey);
    const fields = type ? conditionFields(type) : {};
    const conditions = [
      ...definition.conditions,
      ...definition.levels.flatMap((level) => level.conditions),
    ];
    for (const condition of conditions) {
      const values = Array.isArray(condition.value)
        ? condition.value
        : condition.value === undefined
          ? []
          : [condition.value];
      for (const value of values)
        if (typeof value === 'string') {
          const ref = fields[condition.field]?.ref;
          if (ref === 'unit') unitIds.add(value);
          if (ref === 'user') userIds.add(value);
        }
    }
    for (const level of definition.levels)
      for (const group of level.groups)
        for (const source of group.sources) {
          if (source.kind === 'user')
            for (const id of source.userIds) userIds.add(id);
          if (source.kind === 'unitHead' || source.kind === 'unitDeputies')
            unitIds.add(source.unitId);
          if (source.kind === 'headChain' && source.stopAt)
            unitIds.add(source.stopAt);
        }
    const names = await this.names([...userIds]);
    const units = unitIds.size
      ? (await this.deps.organization().snapshot()).units
      : new Map<string, { readonly title: string }>();
    return {
      users: Object.fromEntries(names),
      units: Object.fromEntries(
        [...unitIds].flatMap((id) => {
          const unit = units.get(id);
          return unit ? [[id, unit.title]] : [];
        }),
      ),
    };
  }

  async getFlowVersion(
    flowId: string,
    version: number,
  ): Promise<VersionRow & { readonly refs: FlowRefs }> {
    const row = await this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.versions)
      .selectAll()
      .where('flowId', '=', flowId)
      .where('version', '=', version)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row)
      throw new ApprovalError(
        'FLOW_NOT_FOUND',
        'This flow version does not exist.',
      );
    const found = versionOf(row);
    // A version row does not repeat its flow's type.
    const type = (
      await this.database
        .connection()
        .query.selectFrom(APPROVAL_TABLES.flows)
        .select(['type'])
        .where('id', '=', flowId)
        .executeTakeFirst<{ type: string }>()
    )?.type;
    return {
      ...found,
      refs: await this.flowRefs(found.definition, type ?? ''),
    };
  }

  private normalize(
    type: DocumentType,
    definition: unknown,
    isDefault: boolean,
  ): FlowDefinition {
    try {
      if (isGraph(definition))
        throw new FlowDefinitionError(
          'A diagram is saved with PUT /approvals/types/:type/flow.',
          'schema',
        );
      return normalizeFlow(definition, type, { isDefault });
    } catch (error) {
      if (error instanceof FlowDefinitionError)
        throw new ApprovalError(
          'FLOW_INVALID',
          error.message,
          error.field ? `definition.${error.field}` : 'definition',
        );
      throw error;
    }
  }

  private async insertVersion(
    tx: DatabaseConnection,
    flowId: string,
    version: number,
    title: string,
    definition: FlowDefinition | FlowGraph,
    userId: string,
  ): Promise<string> {
    const id = randomUUID();
    await tx.query
      .insertInto(APPROVAL_TABLES.versions)
      .values({
        id,
        flowId,
        version,
        title,
        definition: JSON.stringify(definition),
        savedById: userId,
        savedAt: new Date(),
      })
      .execute();
    return id;
  }

  private async insertFlow(
    tx: DatabaseConnection,
    input: {
      readonly type: string;
      readonly title: string;
      readonly sort: number;
      readonly isDefault: boolean;
      readonly definition: FlowDefinition | FlowGraph;
      readonly userId: string;
    },
  ): Promise<string> {
    const id = randomUUID();
    const versionId = await this.insertVersion(
      tx,
      id,
      1,
      input.title,
      input.definition,
      input.userId,
    );
    const now = new Date();
    await tx.query
      .insertInto(APPROVAL_TABLES.flows)
      .values({
        id,
        type: input.type,
        title: input.title,
        sort: input.sort,
        isDefault: input.isDefault,
        active: true,
        version: 1,
        versionId,
        createdById: input.userId,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    return id;
  }

  private flowAudit(
    tx: DatabaseConnection,
    action: string,
    flow: {
      readonly id: string;
      readonly title: string;
      readonly type: string;
    },
    userId: string,
    changes: AuditEventInput['changes'],
  ) {
    return this.deps.audit()?.record(tx, {
      category: 'admin',
      action,
      objectType: 'approval.flow',
      objectId: flow.id,
      objectLabel: `${flow.type}: ${flow.title}`,
      actor: { type: 'user', id: userId },
      ...(changes ? { changes } : {}),
    });
  }

  /**
   * A new flow of a type, tried before the default. The type's first flow brings its default along (no conditions, no
   * levels: documents still approve at once until an administrator gives it levels). Saving `isDefault` edits the
   * default's levels instead: the default exists once per type.
   */
  async createFlow(
    userId: string,
    input: {
      readonly type: string;
      readonly title: string;
      readonly definition: unknown;
    },
    receipt?: OperationReceipt,
  ): Promise<string> {
    const call = receiptCall(receipt, {
      operation: `approval.flowCreate:${input.type}`,
      input,
    });
    const prior = await replayReceipt<string>(this.database.connection(), call);
    if (prior) return prior.data;
    const type = this.documentType(input.type);
    const definition = this.normalize(type, input.definition, false);
    const defaultTitle = await this.defaultTitle();
    return transactionUnder(this.database.connection(), call, async (tx) => {
      const flows = await this.flowRows(tx, type.key);
      if (!flows.some((flow) => flow.isDefault)) {
        const id = await this.insertFlow(tx, {
          type: type.key,
          title: defaultTitle,
          sort: DEFAULT_SORT,
          isDefault: true,
          definition: { conditions: [], levels: [] },
          userId,
        });
        await this.flowAudit(
          tx,
          'approval.flowCreate',
          { id, title: defaultTitle, type: type.key },
          userId,
          { details: { isDefault: true, levels: 0 } },
        );
      }
      const sort =
        Math.max(
          0,
          ...flows.filter((flow) => !flow.isDefault).map((flow) => flow.sort),
        ) + 10;
      const id = await this.insertFlow(tx, {
        type: type.key,
        title: input.title,
        sort,
        isDefault: false,
        definition,
        userId,
      });
      await this.flowAudit(
        tx,
        'approval.flowCreate',
        { id, title: input.title, type: type.key },
        userId,
        {
          details: {
            levels: definition.levels.length,
            conditions: definition.conditions.length,
          },
        },
      );
      return id;
    });
  }

  /** The default flow of a type, created (empty) when the type has none yet. */
  async ensureDefaultFlow(userId: string, typeKey: string): Promise<string> {
    const type = this.documentType(typeKey);
    const defaultTitle = await this.defaultTitle();
    return this.database.connection().transaction(async (tx) => {
      const found = (await this.flowRows(tx, type.key)).find(
        (flow) => flow.isDefault,
      );
      if (found) return found.id;
      const id = await this.insertFlow(tx, {
        type: type.key,
        title: defaultTitle,
        sort: DEFAULT_SORT,
        isDefault: true,
        definition: { conditions: [], levels: [] },
        userId,
      });
      await this.flowAudit(
        tx,
        'approval.flowCreate',
        { id, title: defaultTitle, type: type.key },
        userId,
        { details: { isDefault: true, levels: 0 } },
      );
      return id;
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The flow of a type as a diagram (docs/design/luong-duyet-dag.md, 8): one flow per type, saved as a whole.
  // ---------------------------------------------------------------------------------------------------------------

  /** Who holds each role the diagram names, for `checkFlow` (the codes roleNobody and roleEmpty). */
  private roleFacts(graph: FlowGraph): Promise<CheckFacts> {
    return this.roleFactsOf([graph]);
  }

  /** The people who hold each role any of the diagrams names, every role read once. */
  private async roleFactsOf(graphs: readonly FlowGraph[]): Promise<CheckFacts> {
    const roles = new Set<string>();
    for (const graph of graphs)
      for (const node of graph.nodes)
        if (node.kind === 'step')
          for (const source of node.who)
            if (source.kind === 'role' && source.role) roles.add(source.role);
    if (!roles.size) return {};
    const snapshot = await this.deps.organization().snapshot();
    const facts: Record<string, { total: number }> = {};
    for (const role of roles)
      facts[role] = {
        total: (await roleHolders(this.deps.authz(), snapshot, role)).size,
      };
    return { roleHolders: facts };
  }

  /**
   * Who stands in now for each of these people on this type: the delegations in force (not cancelled, started, not
   * ended, for every type or this one), the one ending last when there are two. The step panel says "Đang uỷ quyền cho …
   * đến …" from it.
   */
  private async activeDelegates(
    typeKey: string,
    ids: readonly string[],
  ): Promise<
    Map<
      string,
      { readonly id: string; readonly name: string; readonly until: string }
    >
  > {
    const out = new Map<string, { id: string; name: string; until: string }>();
    if (!ids.length) return out;
    const now = new Date();
    const rows = await this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.delegations)
      .select(['fromUserId', 'toUserId', 'endsAt', 'types'])
      .where('fromUserId', 'in', [...new Set(ids)])
      .where('cancelledAt', 'is', null)
      .where('startsAt', '<=', now)
      .where('endsAt', '>', now)
      .execute<{
        fromUserId: string;
        toUserId: string;
        endsAt: Date | string;
        types: unknown;
      }>();
    const found = rows.filter((row) => {
      const types = json(row.types) as string[] | null;
      return !types || types.includes(typeKey);
    });
    const names = await this.names(found.map((row) => row.toUserId));
    for (const row of found) {
      const until = iso(row.endsAt);
      const known = out.get(row.fromUserId);
      if (known && known.until >= until) continue;
      out.set(row.fromUserId, {
        id: row.toUserId,
        name: names.get(row.toUserId) ?? row.toUserId,
        until,
      });
    }
    return out;
  }

  /**
   * `GET /process/types/:type/roleHolders`: for every role the saved diagram names, how many people hold it now and the
   * first three (the step card's second line), and, under `user:<id>`, each person a "người cụ thể" source names. A
   * person standing in for another through a delegation in force is told as `delegate` (id, name, until).
   */
  async roleHoldersOf(typeKey: string): Promise<
    Record<
      string,
      {
        readonly total: number;
        readonly people: readonly {
          readonly id: string;
          readonly name: string;
          readonly delegate?: {
            readonly id: string;
            readonly name: string;
            readonly until: string;
          };
        }[];
      }
    >
  > {
    const { graph } = await this.getTypeFlow(typeKey);
    const roles = new Set<string>();
    const users = new Set<string>();
    for (const node of graph.nodes)
      if (node.kind === 'step')
        for (const source of node.who) {
          if (source.kind === 'role' && source.role) roles.add(source.role);
          if (source.kind === 'user')
            for (const id of source.userIds) users.add(id);
        }
    if (!roles.size && !users.size) return {};
    const snapshot = roles.size
      ? await this.deps.organization().snapshot()
      : undefined;
    const held = new Map<string, string[]>();
    for (const role of roles)
      held.set(role, [
        ...(await roleHolders(this.deps.authz(), snapshot!, role)),
      ]);
    for (const id of users) held.set(`user:${id}`, [id]);
    const shown = [...held.values()].flatMap((ids) => ids.slice(0, 3));
    const names = await this.names(shown);
    const delegates = await this.activeDelegates(typeKey, shown);
    return Object.fromEntries(
      [...held].map(([key, ids]) => [
        key,
        {
          total: ids.length,
          people: ids.slice(0, 3).map((id) => {
            const delegate = delegates.get(id);
            return {
              id,
              name: names.get(id) ?? id,
              ...(delegate ? { delegate } : {}),
            };
          }),
        },
      ]),
    );
  }

  private async currentFlowRow(
    connection: DatabaseConnection,
    typeKey: string,
  ): Promise<FlowRow | undefined> {
    const rows = await this.flowRows(connection, typeKey);
    return rows.find((flow) => flow.isDefault) ?? rows[0];
  }

  /**
   * The flow of a type: the diagram, its version, whether it is in use and what `checkFlow` finds in it. A type with
   * no flow yet reads as the empty diagram (a document is approved at once). `legacy` is true while the flow is
   * still of the first shape (levels) and has not been converted.
   */
  async getTypeFlow(typeKey: string): Promise<{
    readonly flowId: string | null;
    readonly version: number;
    readonly active: boolean;
    readonly legacy: boolean;
    readonly graph: FlowGraph;
    readonly issues: readonly FlowIssue[];
    readonly refs: FlowRefs;
    /** `CheckFacts.gaps`: the units a place in the chain finds nobody for. */
    readonly gaps: Readonly<Record<string, readonly string[]>>;
  }> {
    const type = this.documentType(typeKey);
    const connection = this.database.connection();
    const gaps = chainGaps(await this.deps.organization().snapshot());
    const row = await this.currentFlowRow(connection, type.key);
    if (!row)
      return {
        flowId: null,
        version: 0,
        active: true,
        legacy: false,
        graph: EMPTY_GRAPH,
        issues: [],
        refs: { users: {}, units: {} },
        gaps,
      };
    const version = (await this.versionsById(connection, [row.versionId])).get(
      row.versionId,
    );
    const graph = version?.graph ?? EMPTY_GRAPH;
    return {
      flowId: row.id,
      version: row.version,
      active: row.active,
      legacy: !version?.graph,
      graph,
      issues: diagramIssues(graph, type, {
        ...(await this.roleFacts(graph)),
        gaps,
      }),
      refs: await this.graphRefs(graph, type.key),
      gaps,
    };
  }

  /**
   * What the Luồng duyệt table shows of every type, in three statements however many types there are: whether the
   * type needs approval, how many steps its flow has, who approves in a line (a chain of step titles, or the field
   * its first Điều kiện splits on and its branches) and how many errors and notes the checker finds (the people who
   * hold each role read once). No figure about documents (docs/design/luong-duyet-dag.md, 8).
   */
  async flowSummaries(
    typeKeys: readonly string[],
  ): Promise<Map<string, FlowSummary>> {
    const result = new Map<string, FlowSummary>();
    if (!typeKeys.length) return result;
    const connection = this.database.connection();
    const rows = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.flows)
        .selectAll()
        .where('type', 'in', [...typeKeys])
        .where('archivedAt', 'is', null)
        .orderBy('sort')
        .orderBy('id')
        .limit(2000)
        .execute<Record<string, unknown>>()
    ).map(flowOf);
    const current = new Map<string, FlowRow>();
    for (const row of rows) {
      const known = current.get(row.type);
      if (!known || (row.isDefault && !known.isDefault))
        current.set(row.type, row);
    }
    const versions = await this.versionsById(
      connection,
      [...current.values()].map((flow) => flow.versionId),
    );
    const graphs = new Map<string, FlowGraph>();
    for (const [type, flow] of current) {
      const version = versions.get(flow.versionId);
      graphs.set(type, version?.graph ?? graphOfLevels(version?.definition));
    }
    const facts = await this.roleFactsOf([...graphs.values()]);
    for (const [type, flow] of current) {
      const graph = graphs.get(type)!;
      const documentType = this.deps.registry.get(type);
      const issues = documentType
        ? diagramIssues(graph, documentType, facts)
        : [];
      result.set(type, {
        active: flow.active,
        version: flow.version,
        steps: graph.nodes.filter((node) => node.kind === 'step').length,
        summary: summaryOf(graph),
        issues: {
          errors: issues.filter((issue) => issue.level === 'error').length,
          warnings: issues.filter((issue) => issue.level === 'warning').length,
        },
        savedAt: flow.updatedAt,
      });
    }
    for (const type of typeKeys)
      if (!result.has(type))
        result.set(type, {
          active: false,
          version: 0,
          steps: 0,
          summary: { kind: 'none', titles: [], field: null, branches: 0 },
          issues: { errors: 0, warnings: 0 },
          savedAt: null,
        });
    return result;
  }

  /** The saved versions of a type's flow, newest first, with who saved each and when (the Nhật ký tab). */
  async typeFlowVersions(typeKey: string): Promise<
    readonly {
      readonly version: number;
      readonly savedAt: string;
      readonly savedById: string | null;
      readonly savedByName: string | null;
      readonly steps: number;
      readonly schema: 1 | 2;
    }[]
  > {
    const type = this.documentType(typeKey);
    const connection = this.database.connection();
    const flow = await this.currentFlowRow(connection, type.key);
    if (!flow) return [];
    const rows = await connection.query
      .selectFrom(APPROVAL_TABLES.versions)
      .selectAll()
      .where('flowId', '=', flow.id)
      .orderBy('version', 'desc')
      .limit(200)
      .execute<Record<string, unknown>>();
    const versions = rows.map(versionOf);
    const names = await this.names(
      versions.flatMap((version) =>
        version.savedById ? [version.savedById] : [],
      ),
    );
    return versions.map((version) => ({
      version: version.version,
      savedAt: version.savedAt,
      savedById: version.savedById,
      savedByName: version.savedById
        ? (names.get(version.savedById) ?? null)
        : null,
      steps: version.graph
        ? version.graph.nodes.filter((node) => node.kind === 'step').length
        : version.definition.levels.length,
      schema: version.graph ? 2 : 1,
    }));
  }

  /**
   * Who is still counted on: the people a "người cụ thể" source names in the current flows and the people with a
   * pending task, by id. The tab Uỷ quyền looks for locked accounts among them (`GET /approvals/admin/lockedApprovers`).
   */
  async approverLoads(): Promise<ReadonlyMap<string, ApproverLoad>> {
    const connection = this.database.connection();
    const loads = new Map<string, ApproverLoad>();
    const load = (id: string): ApproverLoad => {
      const known = loads.get(id);
      if (known) return known;
      const fresh: ApproverLoad = { tasks: 0, steps: [] };
      loads.set(id, fresh);
      return fresh;
    };
    const pending = await connection.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select((eb) => ['assigneeId', eb.fn.countAll().as('n')])
      .where('status', '=', 'pending')
      .where('kind', 'in', [...MEMBER_KINDS])
      .groupBy('assigneeId')
      .limit(5000)
      .execute<{ assigneeId: string; n: number | string }>();
    for (const row of pending) load(row.assigneeId).tasks = Number(row.n);
    const flows = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.flows)
        .selectAll()
        .where('archivedAt', 'is', null)
        .where('active', '=', true)
        .limit(2000)
        .execute<Record<string, unknown>>()
    ).map(flowOf);
    const versions = await this.versionsById(
      connection,
      flows.map((flow) => flow.versionId),
    );
    for (const flow of flows) {
      const graph = versions.get(flow.versionId)?.graph;
      if (!graph) continue;
      for (const node of graph.nodes)
        if (node.kind === 'step')
          for (const source of node.who)
            if (source.kind === 'user')
              for (const id of source.userIds)
                load(id).steps.push({
                  type: flow.type,
                  node: node.id,
                  title: node.title,
                });
    }
    return loads;
  }

  /** Names for the people and units a diagram mentions (in its sources and its conditions). */
  private async graphRefs(
    graph: FlowGraph,
    typeKey: string,
  ): Promise<FlowRefs> {
    const type = this.deps.registry.get(typeKey);
    const fields = type ? conditionFields(type) : {};
    const userIds = new Set<string>();
    const unitIds = new Set<string>();
    const conditions = graph.nodes.flatMap((node) =>
      node.kind === 'condition'
        ? node.branches.flatMap((branch) => branch.when ?? [])
        : [],
    );
    for (const condition of conditions) {
      const values = Array.isArray(condition.value)
        ? condition.value
        : condition.value === undefined
          ? []
          : [condition.value];
      for (const value of values)
        if (typeof value === 'string') {
          const ref = fields[condition.field]?.ref;
          if (ref === 'unit') unitIds.add(value);
          if (ref === 'user') userIds.add(value);
        }
    }
    for (const node of graph.nodes)
      if (node.kind === 'step')
        for (const source of node.who) {
          if (source.kind === 'user')
            for (const id of source.userIds) userIds.add(id);
          if (source.kind === 'unitHead' || source.kind === 'unitDeputies')
            unitIds.add(source.unitId);
          if (source.kind === 'headChain' && source.stopAt)
            unitIds.add(source.stopAt);
        }
    const names = await this.names([...userIds]);
    const units = unitIds.size
      ? (await this.deps.organization().snapshot()).units
      : new Map<string, { readonly title: string }>();
    return {
      users: Object.fromEntries(names),
      units: Object.fromEntries(
        [...unitIds].flatMap((id) => {
          const unit = units.get(id);
          return unit ? [[id, unit.title]] : [];
        }),
      ),
    };
  }

  /** The diagram with its unnamed steps named after their approvers (`nameSteps`), as it is stored and shown. */
  private async namedSteps(graph: FlowGraph): Promise<FlowGraph> {
    const userIds: string[] = [];
    let needsRole = false;
    let needsUnit = false;
    for (const node of graph.nodes)
      if (node.kind === 'step' && (!node.title || node.autoTitle))
        for (const source of node.who) {
          if (source.kind === 'user') userIds.push(...source.userIds);
          if (source.kind === 'role') needsRole = true;
          if (source.kind === 'unitHead' || source.kind === 'unitDeputies')
            needsUnit = true;
        }
    const users = await this.names(userIds);
    const roles = new Map<string, string>();
    if (needsRole)
      for (const set of await this.deps.authz().permissionSets.list())
        if (typeof set.title === 'string' && set.title)
          roles.set(set.key, set.title);
    const units = needsUnit
      ? (await this.deps.organization().snapshot()).units
      : undefined;
    return nameSteps(graph, {
      role: (key) => roles.get(key) ?? key,
      user: (id) => users.get(id),
      unit: (id) => units?.get(id)?.title,
    });
  }

  /** What a save of a diagram refuses: its shape (`normalizeGraph`), then everything `checkFlow` calls an error. */
  private async checkedGraph(
    type: DocumentType,
    input: unknown,
  ): Promise<FlowGraph> {
    let graph: FlowGraph;
    try {
      graph = await this.namedSteps(normalizeDiagram(input, type));
    } catch (error) {
      if (error instanceof FlowDefinitionError)
        throw new ApprovalError(
          'FLOW_INVALID',
          error.message,
          error.field ? `definition.${error.field}` : 'definition',
          { code: 'schema' },
        );
      throw error;
    }
    const issues = diagramIssues(graph, type, await this.roleFacts(graph));
    if (!canSave(issues)) {
      const first = issues.find((issue) => issue.level === 'error')!;
      throw new ApprovalError('FLOW_INVALID', first.message, 'definition', {
        ...(first.node ? { node: first.node } : {}),
        ...(first.branch ? { branch: first.branch } : {}),
        code: first.code,
        issues: issues.filter((issue) => issue.level === 'error'),
      });
    }
    return graph;
  }

  /**
   * What an AI proposal (the chat's `approval_flow_propose`, the draft route) says about itself before anyone sees it:
   * its shape (`normalizeGraph`, a `FlowDefinitionError` when it does not hold together) and everything `checkFlow`
   * finds, the same as a save. Nothing is written.
   */
  async checkProposal(
    typeKey: string,
    input: unknown,
  ): Promise<{ readonly graph: FlowGraph; readonly issues: FlowIssue[] }> {
    const type = this.documentType(typeKey);
    const graph = await this.namedSteps(normalizeDiagram(input, type));
    return {
      graph,
      issues: diagramIssues(graph, type, await this.roleFacts(graph)),
    };
  }

  /**
   * `PUT /approvals/types/:type/flow`: saves the whole diagram as the next version (docs/design/luong-duyet-dag.md,
   * 8). A type with no flow yet gets one (version 1). `expectedVersion` is the version the editor loaded, 0 for none.
   */
  async putTypeFlow(
    userId: string,
    typeKey: string,
    input: {
      readonly definition?: unknown;
      readonly active?: boolean;
      readonly expectedVersion: number;
    },
    receipt?: OperationReceipt,
  ): Promise<{ readonly version: number; readonly flowId: string }> {
    const call = receiptCall(receipt, {
      operation: `approval.typeFlowPut:${typeKey}`,
      input,
    });
    const prior = await replayReceipt<{ version: number; flowId: string }>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const type = this.documentType(typeKey);
    const graph =
      input.definition === undefined
        ? undefined
        : await this.checkedGraph(type, input.definition);
    const defaultTitle = await this.defaultTitle();
    return transactionUnder(this.database.connection(), call, async (tx) => {
      const flow = await this.currentFlowRow(tx, type.key);
      if ((flow?.version ?? 0) !== input.expectedVersion)
        throw new ApprovalError(
          'FLOW_CONFLICT',
          'The flow was changed meanwhile. Reload it.',
        );
      if (!flow) {
        const id = await this.insertFlow(tx, {
          type: type.key,
          title: defaultTitle,
          sort: DEFAULT_SORT,
          isDefault: true,
          definition: graph ?? EMPTY_GRAPH,
          userId,
        });
        if (input.active === false)
          await tx.query
            .updateTable(APPROVAL_TABLES.flows)
            .set({ active: false })
            .where('id', '=', id)
            .execute();
        await this.flowAudit(
          tx,
          'approval.flowCreate',
          { id, title: defaultTitle, type: type.key },
          userId,
          {
            details: {
              isDefault: true,
              steps: stepCount(graph ?? EMPTY_GRAPH),
            },
          },
        );
        return { version: 1, flowId: id };
      }
      let version = flow.version;
      let versionId = flow.versionId;
      if (graph) {
        version += 1;
        versionId = await this.insertVersion(
          tx,
          flow.id,
          version,
          flow.title,
          graph,
          userId,
        );
      }
      const active = input.active ?? flow.active;
      const updated = await tx.query
        .updateTable(APPROVAL_TABLES.flows)
        .set({ active, version, versionId, updatedAt: new Date() })
        .where('id', '=', flow.id)
        .where('version', '=', flow.version)
        .execute();
      if ((updated.updatedCount ?? 1) === 0)
        throw new ApprovalError(
          'FLOW_CONFLICT',
          'The flow was changed meanwhile. Reload it.',
        );
      await this.flowAudit(
        tx,
        'approval.flowUpdate',
        { id: flow.id, title: flow.title, type: flow.type },
        userId,
        {
          ...(active !== flow.active
            ? { fields: { active: { from: flow.active, to: active } } }
            : {}),
          details: {
            version,
            previous: flow.version,
            ...(graph ? { steps: stepCount(graph) } : {}),
          },
        },
      );
      return { version, flowId: flow.id };
    });
  }

  /**
   * `POST /process/resolve` for a diagram: the path a document takes, who approves each step and, for `rejectAt`
   * (id of a step), where a rejection there goes and which steps start again. The diagram is the one in the editor
   * (`graph`) or, without it, the type's saved flow. Used by the editor's "Thử với một phiếu" and by the AI tools.
   */
  async resolve(input: {
    readonly type: string;
    readonly record: Readonly<Record<string, unknown>>;
    readonly submitterId: string;
    readonly graph?: FlowGraph;
    readonly rejectAt?: string;
  }): Promise<{
    readonly submitter: { readonly id: string; readonly name: string | null };
    readonly route: RoutePlan['route'];
    readonly refused: {
      readonly node: string;
      readonly message: string;
    } | null;
    readonly steps: readonly {
      readonly index: number;
      readonly node: string;
      readonly title: string;
      readonly after: readonly number[];
      readonly status: 'waiting' | 'skipped' | 'error';
      readonly reason?: 'empty';
      readonly members: readonly {
        readonly id: string;
        readonly name: string | null;
        readonly delegate?: {
          readonly id: string;
          readonly name: string | null;
        };
      }[];
    }[];
    readonly rejected: {
      /** `submitter`, `end`, `choose` (the rejecter picks, see `candidates`) or the id of a step. */
      readonly target: string;
      readonly resubmit: 'restart' | 'resume';
      readonly reset: readonly string[];
      readonly candidates?: readonly string[];
    } | null;
  }> {
    const type = this.documentType(input.type);
    const connection = this.database.connection();
    const graph = input.graph
      ? await this.namedSteps(input.graph)
      : (await this.getTypeFlow(type.key)).graph;
    const snapshot = await this.deps.organization().snapshot();
    const context = this.sourceContext(
      snapshot,
      input.record,
      input.submitterId,
    );
    const plan = routeOf(graph, input.record, (unit, root) =>
      isWithin(snapshot, unit, root),
    );
    const eligible = await this.eligibility(
      (
        await Promise.all(
          plan.steps.map((step) =>
            candidatesOf({ sources: step.node.who } as never, context),
          ),
        )
      ).flat(),
    );
    const steps: {
      index: number;
      node: string;
      title: string;
      after: readonly number[];
      status: 'waiting' | 'skipped' | 'error';
      reason?: 'empty';
      members: string[];
    }[] = [];
    for (const [index, step] of plan.steps.entries()) {
      const node = step.node;
      const members = await groupMembers(
        {
          sources: node.who,
          mode: node.decide,
          ...(node.quorum !== undefined ? { quorum: node.quorum } : {}),
          whenEmpty: node.whenEmpty,
        },
        context,
        eligible,
      );
      steps.push({
        index,
        node: node.id,
        title: node.title,
        after: step.after,
        status: members.length
          ? 'waiting'
          : node.whenEmpty === 'error'
            ? 'error'
            : 'skipped',
        ...(members.length ? {} : { reason: 'empty' as const }),
        members,
      });
    }
    const people = [...new Set(steps.flatMap((step) => step.members))];
    const delegates = new Map<string, string>();
    if (people.length) {
      const now = new Date();
      const rows = await connection.query
        .selectFrom(APPROVAL_TABLES.delegations)
        .select(['fromUserId', 'toUserId', 'types'])
        .where('fromUserId', 'in', people)
        .where('cancelledAt', 'is', null)
        .where('startsAt', '<=', now)
        .where('endsAt', '>', now)
        .orderBy('createdAt')
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const types = json(row.types);
        if (Array.isArray(types) && !types.includes(type.key)) continue;
        if (String(row.toUserId) === input.submitterId) continue;
        delegates.set(String(row.fromUserId), String(row.toUserId));
      }
    }
    const names = await this.names([
      ...people,
      ...delegates.values(),
      input.submitterId,
    ]);
    const person = (id: string) => ({ id, name: names.get(id) ?? null });
    let rejected: Awaited<ReturnType<ApprovalService['resolve']>>['rejected'] =
      null;
    const at = input.rejectAt
      ? steps.findIndex((step) => step.node === input.rejectAt)
      : -1;
    if (at >= 0) {
      const planned = plan.steps[at];
      const node = planned.node;
      const levels = steps.map((step) => ({
        index: step.index,
        status: step.status === 'skipped' ? 'skipped' : 'passed',
        after: step.after,
      }));
      const near = (index: number) => nearestDone(levels, index);
      let target: string;
      let from: number[] = [];
      if (node.returnTo === 'end') target = 'end';
      else if (node.returnTo === 'choose') {
        target = 'choose';
        from = [];
      } else {
        from =
          node.returnTo === 'step' && planned.returnIndex !== undefined
            ? levels[planned.returnIndex]?.status === 'passed'
              ? [planned.returnIndex]
              : near(planned.returnIndex)
            : node.returnTo === 'previous'
              ? near(at)
              : [];
        target = from.length ? steps[from[0]].node : 'submitter';
      }
      const reset = !from.length
        ? target === 'submitter' && node.resubmit === 'restart'
          ? steps
              .filter((step) => step.status !== 'skipped')
              .map((step) => step.node)
          : target === 'submitter'
            ? [...descendants(levels, [at])]
                .sort((a, b) => a - b)
                .filter((index) => steps[index].status !== 'skipped')
                .map((index) => steps[index].node)
            : []
        : [...descendants(levels, from)]
            .sort((a, b) => a - b)
            .filter((index) => steps[index].status !== 'skipped')
            .map((index) => steps[index].node);
      rejected = {
        target,
        resubmit: node.resubmit,
        reset,
        ...(target === 'choose'
          ? {
              candidates: [...ancestors(levels, at)]
                .sort((a, b) => a - b)
                .filter((index) => steps[index].status !== 'skipped')
                .map((index) => steps[index].node),
            }
          : {}),
      };
    }
    return {
      submitter: person(input.submitterId),
      route: plan.route,
      refused: plan.refused
        ? {
            node: plan.refused.node,
            message: plan.refused.message ?? 'This document cannot be sent.',
          }
        : null,
      steps: steps.map((step) => ({
        ...step,
        members: step.members.map((id) => ({
          ...person(id),
          ...(delegates.has(id)
            ? { delegate: person(delegates.get(id)!) }
            : {}),
        })),
      })),
      rejected,
    };
  }

  private async defaultTitle(): Promise<string> {
    return (await this.deps.notifier.translator())(
      'approval.flows.defaultTitle',
    );
  }

  /**
   * Saves a flow. A new definition is a new version ("Mỗi lần quản trị lưu một luồng là tạo một phiên bản mới"); runs
   * already open keep the version they took. `expectedVersion` is the version the page showed: a newer one is 409.
   */
  async updateFlow(
    userId: string,
    id: string,
    input: {
      readonly title?: string;
      readonly active?: boolean;
      readonly definition?: unknown;
      readonly expectedVersion: number;
    },
    receipt?: OperationReceipt,
  ): Promise<{ readonly version: number }> {
    // Before the version check: the first save moved the version past `expectedVersion`.
    const call = receiptCall(receipt, {
      operation: `approval.flowUpdate:${id}`,
      input,
    });
    const prior = await replayReceipt<{ version: number }>(
      this.database.connection(),
      call,
    );
    if (prior) return prior.data;
    const current = await this.getFlow(id);
    const type = this.documentType(current.type);
    if (current.isDefault && input.active === false)
      throw new ApprovalError(
        'FLOW_DEFAULT',
        'The default flow is always in use.',
        'active',
      );
    const definition =
      input.definition === undefined
        ? undefined
        : this.normalize(type, input.definition, current.isDefault);
    return transactionUnder(this.database.connection(), call, async (tx) => {
      const row = await tx.query
        .selectFrom(APPROVAL_TABLES.flows)
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      if (!row)
        throw new ApprovalError(
          'FLOW_NOT_FOUND',
          'This flow no longer exists.',
        );
      const flow = flowOf(row);
      if (flow.version !== input.expectedVersion)
        throw new ApprovalError(
          'FLOW_CONFLICT',
          'The flow was changed meanwhile. Reload it.',
        );
      const title = input.title?.trim() || flow.title;
      const before = this.versionCache.get(flow.versionId)?.definition;
      let version = flow.version;
      let versionId = flow.versionId;
      if (definition || title !== flow.title) {
        version += 1;
        versionId = await this.insertVersion(
          tx,
          id,
          version,
          title,
          definition ?? before ?? current.definition,
          userId,
        );
      }
      const active = input.active ?? flow.active;
      const updated = await tx.query
        .updateTable(APPROVAL_TABLES.flows)
        .set({ title, active, version, versionId, updatedAt: new Date() })
        .where('id', '=', id)
        .where('version', '=', flow.version)
        .execute();
      if ((updated.updatedCount ?? 1) === 0)
        throw new ApprovalError(
          'FLOW_CONFLICT',
          'The flow was changed meanwhile. Reload it.',
        );
      const fields: Record<string, { from: unknown; to: unknown }> = {};
      if (title !== flow.title) fields.title = { from: flow.title, to: title };
      if (active !== flow.active)
        fields.active = { from: flow.active, to: active };
      await this.flowAudit(
        tx,
        'approval.flowUpdate',
        { id, title, type: flow.type },
        userId,
        {
          fields,
          details: {
            version,
            previous: flow.version,
            ...(definition
              ? {
                  levels: {
                    from: current.definition.levels.length,
                    to: definition.levels.length,
                  },
                }
              : {}),
          },
        },
      );
      return { version };
    });
  }

  /** The order flows are tried in: every flow of the type but the default, each once. */
  async orderFlows(
    userId: string,
    typeKey: string,
    ids: readonly string[],
  ): Promise<void> {
    const type = this.documentType(typeKey);
    await this.database.connection().transaction(async (tx) => {
      const flows = (await this.flowRows(tx, type.key)).filter(
        (flow) => !flow.isDefault,
      );
      const known = new Set(flows.map((flow) => flow.id));
      if (
        ids.length !== flows.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !known.has(id))
      )
        throw new ApprovalError(
          'FLOW_ORDER_INVALID',
          'List every flow of the type except the default, each once.',
          'ids',
        );
      for (const [index, id] of ids.entries())
        await tx.query
          .updateTable(APPROVAL_TABLES.flows)
          .set({ sort: (index + 1) * 10, updatedAt: new Date() })
          .where('id', '=', id)
          .execute();
      await this.deps.audit()?.record(tx, {
        category: 'admin',
        action: 'approval.flowOrder',
        objectType: 'approval.flow',
        objectId: type.key,
        objectLabel: type.key,
        actor: { type: 'user', id: userId },
        changes: {
          details: {
            from: flows.map((flow) => flow.id),
            to: [...ids],
          },
        },
      });
    });
  }

  /** A flow never used is deleted; one that ran is turned off instead. The default stays. */
  async deleteFlow(userId: string, id: string): Promise<void> {
    const flow = await this.getFlow(id);
    if (flow.isDefault)
      throw new ApprovalError('FLOW_DEFAULT', 'The default flow stays.');
    if (flow.used)
      throw new ApprovalError(
        'FLOW_USED',
        'Documents went through this flow; turn it off instead.',
      );
    await this.database.connection().transaction(async (tx) => {
      await tx.query
        .deleteFrom(APPROVAL_TABLES.versions)
        .where('flowId', '=', id)
        .execute();
      await tx.query
        .deleteFrom(APPROVAL_TABLES.flows)
        .where('id', '=', id)
        .execute();
      await this.flowAudit(tx, 'approval.flowDelete', flow, userId, {
        details: { version: flow.version },
      });
    });
  }

  async flowsOf(typeKey: string): Promise<readonly ApprovalFlowSummary[]> {
    if (!this.deps.registry.get(typeKey)) return [];
    return (await this.flowRows(this.database.connection(), typeKey)).map(
      (flow) => ({ id: flow.id, title: flow.title, active: flow.active }),
    );
  }

  /** "Xác nhận" while no flow in use has a level: then Gửi duyệt approves at once whatever the document holds. */
  async submitLabel(typeKey: string): Promise<'submit' | 'confirm'> {
    if (!this.deps.registry.get(typeKey)) return 'confirm';
    const flows = await this.listFlows(typeKey);
    return flows.some((flow) => flow.active && flow.levelCount > 0)
      ? 'submit'
      : 'confirm';
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Gửi duyệt: plan before the transaction, open the run inside it
  // ---------------------------------------------------------------------------------------------------------------

  private async eligibility(
    ids: readonly string[],
  ): Promise<(userId: string) => boolean> {
    const users = this.deps.users();
    if (!users) return () => true;
    const unique = [...new Set(ids)];
    const enabled = new Set<string>();
    for (let at = 0; at < unique.length; at += 100) {
      const page = await users.list({
        userIds: unique.slice(at, at + 100),
        pageSize: 100,
        kind: 'person',
      });
      for (const user of page.items) if (!user.disabledAt) enabled.add(user.id);
    }
    return (id) => enabled.has(id);
  }

  private async latestRun(
    connection: DatabaseConnection,
    typeKey: string,
    recordId: string,
  ): Promise<RunRow | undefined> {
    const row = await connection.query
      .selectFrom(APPROVAL_TABLES.runs)
      .selectAll()
      .where('type', '=', typeKey)
      .where('recordId', '=', recordId)
      .orderBy('round', 'desc')
      .limit(1)
      .executeTakeFirst<Record<string, unknown>>();
    return row ? runOf(row) : undefined;
  }

  private sourceContext(
    snapshot: OrgSnapshot,
    record: Readonly<Record<string, unknown>>,
    submitterId: string,
    senderId?: string,
  ) {
    const holders = new Map<string, Promise<ReadonlySet<string>>>();
    return {
      snapshot,
      record,
      submitterId,
      ...(senderId && senderId !== submitterId ? { senderId } : {}),
      holders: (role: string) => {
        let found = holders.get(role);
        if (!found) {
          found = roleHolders(this.deps.authz(), snapshot, role);
          holders.set(role, found);
        }
        return found;
      },
    };
  }

  /**
   * The plan of a flow that is a diagram (docs/design/luong-duyet-dag.md, 6.1 and 6.4): `routeOf` walks it with the
   * document as submitted, then each step on the path gets its approvers. The run keeps the steps with the ones
   * right before them (`after`), the path and the values read, and needs the diagram no more. A resubmission set to
   * "gửi lại thì duyệt tiếp" keeps the steps before the one that rejected, and the passed ones beside it.
   */
  private async planGraph(input: {
    readonly type: DocumentType;
    readonly record: Readonly<Record<string, unknown>>;
    readonly userId: string;
    readonly recordId: string;
    readonly snapshot: OrgSnapshot;
    readonly context: ReturnType<ApprovalService['sourceContext']>;
    readonly flow: RunState['flow'];
    readonly graph: FlowGraph;
    readonly previous: RunRow | undefined;
    readonly resumeAt: number | undefined;
    readonly report?: PlanReport;
  }): Promise<ApprovalPlan> {
    const { snapshot, context, previous } = input;
    const plan = routeOf(input.graph, input.record, (unit, root) =>
      isWithin(snapshot, unit, root),
    );
    if (plan.refused) {
      const message =
        plan.refused.message ??
        'The approval flow does not let this document be sent.';
      if (!input.report)
        throw new DocumentError(
          'APPROVAL_REFUSED',
          message,
          undefined,
          undefined,
          { node: plan.refused.node, branch: plan.refused.branch },
        );
      input.report.problems.push({
        level: null,
        node: plan.refused.node,
        code: 'APPROVAL_REFUSED',
        message,
      });
    }
    // Resume: what stays as it was, by the place of each step in the new plan.
    const kept = new Map<number, RunLevel>();
    let restartReason: 'pathChanged' | undefined;
    if (input.resumeAt !== undefined && previous) {
      const rejected = previous.state.levels[input.resumeAt]?.node;
      const at = plan.steps.findIndex((step) => step.node.id === rejected);
      if (rejected === undefined || at < 0) restartReason = 'pathChanged';
      else {
        const later = descendants(
          plan.steps.map((step, index) => ({
            index,
            status: '',
            after: step.after,
          })),
          [at],
        );
        for (const [index, step] of plan.steps.entries()) {
          if (later.has(index)) continue;
          const before = previous.state.levels.find(
            (level) => level.node === step.node.id,
          );
          if (
            before &&
            (before.status === 'passed' ||
              before.status === 'carried' ||
              before.status === 'skipped')
          )
            kept.set(index, before);
        }
      }
    }
    const candidates: string[] = [];
    for (const [index, step] of plan.steps.entries())
      if (!kept.has(index))
        candidates.push(
          ...(await candidatesOf({ sources: step.node.who } as never, context)),
        );
    const eligible = await this.eligibility(candidates);
    const levels: RunLevel[] = [];
    for (const [index, step] of plan.steps.entries()) {
      const before = kept.get(index);
      const returnStep =
        step.returnIndex === undefined ? {} : { returnStep: step.returnIndex };
      if (before) {
        levels.push({
          ...before,
          index,
          after: [...step.after],
          ...returnStep,
          status: before.status === 'skipped' ? 'skipped' : 'carried',
        });
        continue;
      }
      const node = step.node;
      const members = await groupMembers(
        {
          sources: node.who,
          mode: node.decide,
          ...(node.quorum !== undefined ? { quorum: node.quorum } : {}),
          whenEmpty: node.whenEmpty,
        },
        context,
        eligible,
      );
      if (
        !members.length &&
        node.whenEmpty === 'error' &&
        !(
          isCompanyHead(snapshot, context.submitterId) &&
          (await namesSelf({ sources: node.who } as never, context))
        )
      )
        refuse(
          input.report,
          index,
          node.id,
          'APPROVERS_NOT_FOUND',
          `Step “${node.title}”: nobody can approve it.`,
        );
      const groups: RunGroup[] = [
        {
          index: 0,
          mode: node.decide,
          ...(node.quorum !== undefined ? { quorum: node.quorum } : {}),
          members,
          status: members.length ? 'open' : 'skipped',
        },
      ];
      const made = levelOfStep(
        node,
        index,
        step.after,
        groups,
        members.length ? 'waiting' : 'skipped',
        members.length ? undefined : 'empty',
      );
      levels.push({ ...made, ...returnStep });
    }
    for (const parallel of plan.parallels) {
      const inside = levels.slice(parallel.from, parallel.to);
      if (
        inside.length &&
        parallel.whenAllEmpty === 'error' &&
        inside.every((level) => level.skipReason === 'empty')
      )
        refuse(
          input.report,
          null,
          parallel.node,
          'APPROVERS_NOT_FOUND',
          `Parallel node ${parallel.node}: nobody can approve any branch.`,
        );
    }
    const selfConfirmed = nobodyAsked(input.report, levels, snapshot, context);
    return {
      target: levels.some((level) => level.status === 'waiting')
        ? 'review'
        : 'approved',
      approval: {
        type: input.type.key,
        recordId: input.recordId,
        submitterId: context.submitterId,
        ...(context.senderId ? { sentBy: context.senderId } : {}),
        ...(selfConfirmed ? { selfConfirmed } : {}),
        updatedAt: isoOrNull(input.record.updatedAt),
        number:
          typeof input.record.number === 'string' ? input.record.number : null,
        round: (previous?.round ?? 0) + 1,
        flow: input.flow,
        levels,
        route: {
          ...plan.route,
          ...(restartReason ? { restartReason } : {}),
        },
      },
    };
  }

  /**
   * Which flow applies, which of its levels, and who approves at each (approval.md, "Chọn luồng", "Điều kiện xét lúc
   * nào", "Chụp luồng"). A resubmission after a level set to "tới thẳng cấp này" returned it keeps the flow version
   * and the levels before that one as they were. Reads through the root connection: it runs before the transaction.
   */
  async prepareSubmit(input: {
    readonly type: string;
    readonly record: Readonly<Record<string, unknown>>;
    readonly userId: string;
    /** For reading the path before sending: what would refuse Gửi duyệt is collected here instead of thrown. */
    readonly report?: PlanReport;
  }): Promise<ApprovalPlan> {
    const type = this.deps.registry.get(input.type);
    const recordId = String(input.record.id);
    if (!type || type.kind !== 'document')
      return { target: 'approved', approval: null };
    const connection = this.database.connection();
    const flows = (await this.flowRows(connection, type.key)).filter(
      (flow) => flow.active,
    );
    if (!flows.length) return { target: 'approved', approval: null };
    const snapshot = await this.deps.organization().snapshot();
    const previous = await this.latestRun(connection, type.key, recordId);
    let resumeAt: number | undefined;
    let chosen:
      | {
          flow: RunState['flow'];
          definition: FlowDefinition;
          graph?: FlowGraph;
        }
      | undefined;
    if (
      previous &&
      previous.status === 'returned' &&
      previous.returnedLevel !== null &&
      previous.flowVersionId &&
      previous.state.levels[previous.returnedLevel]?.resubmit === 'resume'
    ) {
      const version = (
        await this.versionsById(connection, [previous.flowVersionId])
      ).get(previous.flowVersionId);
      if (version) {
        resumeAt = previous.returnedLevel;
        chosen = {
          flow: previous.state.flow,
          definition: version.definition,
          ...(version.graph ? { graph: version.graph } : {}),
        };
      }
    }
    if (!chosen) {
      const versions = await this.versionsById(
        connection,
        flows.map((flow) => flow.versionId),
      );
      for (const flow of flows) {
        const version = versions.get(flow.versionId);
        if (!version) continue;
        // A diagram carries its own choices; a flow of the first shape is chosen by its conditions.
        if (
          version.graph ||
          flow.isDefault ||
          conditionsHold(version.definition.conditions, input.record, snapshot)
        ) {
          chosen = {
            flow: {
              id: flow.id,
              title: flow.title,
              version: flow.version,
              versionId: flow.versionId,
            },
            definition: version.definition,
            ...(version.graph ? { graph: version.graph } : {}),
          };
          break;
        }
      }
    }
    if (!chosen) return { target: 'approved', approval: null };
    // Approvers are found as the maker's, whoever sends it; neither of the two decides on it.
    const maker =
      typeof input.record.createdById === 'string' && input.record.createdById
        ? input.record.createdById
        : input.userId;
    const context = this.sourceContext(
      snapshot,
      input.record,
      maker,
      input.userId,
    );
    if (chosen.graph)
      return this.planGraph({
        type,
        record: input.record,
        userId: input.userId,
        recordId,
        snapshot,
        context,
        flow: chosen.flow,
        graph: chosen.graph,
        previous,
        resumeAt,
        ...(input.report ? { report: input.report } : {}),
      });
    const definitions = chosen.definition.levels;
    // One directory read for everybody any running level could name.
    const candidates: string[] = [];
    for (const [index, level] of definitions.entries())
      if (
        (resumeAt === undefined || index >= resumeAt) &&
        conditionsHold(level.conditions, input.record, snapshot)
      )
        for (const group of level.groups)
          candidates.push(...(await candidatesOf(group, context)));
    const eligible = await this.eligibility(candidates);
    const levels: RunLevel[] = [];
    for (const [index, definition] of definitions.entries()) {
      if (resumeAt !== undefined && index < resumeAt) {
        const before = previous!.state.levels[index];
        levels.push(
          before
            ? {
                ...before,
                status: before.status === 'skipped' ? 'skipped' : 'carried',
              }
            : levelOf(definition, index, [], 'skipped', 'condition'),
        );
        continue;
      }
      if (!conditionsHold(definition.conditions, input.record, snapshot)) {
        levels.push(levelOf(definition, index, [], 'skipped', 'condition'));
        continue;
      }
      const groups: RunGroup[] = [];
      for (const [g, group] of definition.groups.entries()) {
        const members = await groupMembers(group, context, eligible);
        if (
          !members.length &&
          group.whenEmpty === 'error' &&
          !(isCompanyHead(snapshot, maker) && (await namesSelf(group, context)))
        )
          refuse(
            input.report,
            levels.length,
            null,
            'APPROVERS_NOT_FOUND',
            `Level “${definition.title}”, group ${g + 1}: nobody can approve it.`,
          );
        groups.push({
          index: g,
          ...(group.title ? { title: group.title } : {}),
          mode: group.mode,
          ...(group.quorum !== undefined ? { quorum: group.quorum } : {}),
          members,
          status: members.length ? 'open' : 'skipped',
        });
      }
      if (groups.every((group) => group.status === 'skipped')) {
        if (definition.whenEmpty === 'error' && !isCompanyHead(snapshot, maker))
          refuse(
            input.report,
            levels.length,
            null,
            'APPROVERS_NOT_FOUND',
            `Level “${definition.title}”: nobody can approve it.`,
          );
        levels.push(levelOf(definition, index, groups, 'skipped', 'empty'));
        continue;
      }
      levels.push(levelOf(definition, index, groups, 'waiting'));
    }
    const selfConfirmed = nobodyAsked(input.report, levels, snapshot, context);
    return {
      target: levels.some((level) => level.status === 'waiting')
        ? 'review'
        : 'approved',
      approval: {
        type: type.key,
        recordId,
        submitterId: maker,
        ...(context.senderId ? { sentBy: context.senderId } : {}),
        ...(selfConfirmed ? { selfConfirmed } : {}),
        updatedAt: isoOrNull(input.record.updatedAt),
        number:
          typeof input.record.number === 'string' ? input.record.number : null,
        round: (previous?.round ?? 0) + 1,
        flow: chosen.flow,
        levels,
      },
    };
  }

  /**
   * "Với chứng từ mẫu này, ai sẽ duyệt?" (docs/design/vong-3-quy-trinh-danh-so.md): the plan `prepareSubmit` would
   * make for `record` sent by `submitterId`, read-only: nothing is written, nobody is told, a level nobody can take
   * is reported (`status: 'error'`) rather than thrown. `flowId` pins the flow instead of letting the conditions
   * choose; `definition` stands in for that flow's saved levels (the step being edited in a drawer). Delegations in
   * force now are shown as `delegate`, the person the task would go to.
   */
  async previewApprovers(input: {
    readonly type: string;
    readonly record: Readonly<Record<string, unknown>>;
    readonly submitterId: string;
    readonly flowId?: string;
    readonly definition?: FlowDefinition;
    /** The lanes being designed, in the order they are tried, in place of the saved flows (the default last). */
    readonly draft?: readonly {
      readonly key: string;
      readonly id: string | null;
      readonly title: string;
      readonly isDefault: boolean;
      readonly definition: FlowDefinition;
    }[];
  }): Promise<ApproverPreview> {
    const type = this.documentType(input.type);
    const connection = this.database.connection();
    const flows = input.draft
      ? []
      : (await this.flowRows(connection, type.key)).filter(
          (flow) => flow.active,
        );
    const snapshot = await this.deps.organization().snapshot();
    const versions = await this.versionsById(
      connection,
      flows.map((flow) => flow.versionId),
    );
    let chosen:
      | {
          flow: {
            readonly id: string;
            readonly title: string;
            readonly key?: string;
          };
          definition: FlowDefinition;
        }
      | undefined;
    for (const lane of input.draft ?? []) {
      if (
        lane.isDefault ||
        conditionsHold(lane.definition.conditions, input.record, snapshot)
      ) {
        chosen = {
          flow: { id: lane.id ?? lane.key, title: lane.title, key: lane.key },
          definition: lane.definition,
        };
        break;
      }
    }
    for (const flow of flows) {
      if (input.flowId ? flow.id !== input.flowId : false) continue;
      const version = versions.get(flow.versionId);
      if (!version) continue;
      if (
        input.flowId ||
        flow.isDefault ||
        conditionsHold(version.definition.conditions, input.record, snapshot)
      ) {
        chosen = {
          flow,
          definition: input.definition ?? version.definition,
        };
        break;
      }
    }
    if (!chosen) return { flow: null, levels: [] };
    const holders = new Map<string, Promise<ReadonlySet<string>>>();
    const context = {
      snapshot,
      record: input.record,
      submitterId: input.submitterId,
      holders: (role: string) => {
        let found = holders.get(role);
        if (!found) {
          found = roleHolders(this.deps.authz(), snapshot, role);
          holders.set(role, found);
        }
        return found;
      },
    };
    const definitions = chosen.definition.levels;
    const candidates: string[] = [];
    for (const level of definitions)
      if (conditionsHold(level.conditions, input.record, snapshot))
        for (const group of level.groups)
          candidates.push(...(await candidatesOf(group, context)));
    const eligible = await this.eligibility(candidates);
    const resolved: {
      index: number;
      title: string;
      status: 'waiting' | 'skipped' | 'error';
      reason?: 'condition' | 'empty';
      groups: { mode: string; members: string[] }[];
    }[] = [];
    for (const [index, definition] of definitions.entries()) {
      if (!conditionsHold(definition.conditions, input.record, snapshot)) {
        resolved.push({
          index,
          title: definition.title,
          status: 'skipped',
          reason: 'condition',
          groups: [],
        });
        continue;
      }
      const groups: { mode: string; members: string[] }[] = [];
      let broken = false;
      for (const group of definition.groups) {
        const members = await groupMembers(group, context, eligible);
        if (!members.length && group.whenEmpty === 'error') broken = true;
        groups.push({ mode: group.mode, members });
      }
      const empty = groups.every((group) => group.members.length === 0);
      resolved.push({
        index,
        title: definition.title,
        status:
          broken || (empty && definition.whenEmpty === 'error')
            ? 'error'
            : empty
              ? 'skipped'
              : 'waiting',
        ...(empty && !broken ? { reason: 'empty' as const } : {}),
        groups,
      });
    }
    // Delegations in force now, one query for every named person (never one per person).
    const people = [
      ...new Set(resolved.flatMap((l) => l.groups.flatMap((g) => g.members))),
    ];
    const delegates = new Map<string, string>();
    if (people.length) {
      const now = new Date();
      const rows = await connection.query
        .selectFrom(APPROVAL_TABLES.delegations)
        .select(['fromUserId', 'toUserId', 'types'])
        .where('fromUserId', 'in', people)
        .where('cancelledAt', 'is', null)
        .where('startsAt', '<=', now)
        .where('endsAt', '>', now)
        .orderBy('createdAt')
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const types = json(row.types);
        if (Array.isArray(types) && !types.includes(type.key)) continue;
        if (String(row.toUserId) === input.submitterId) continue;
        delegates.set(String(row.fromUserId), String(row.toUserId));
      }
    }
    const names = await this.names([
      ...people,
      ...delegates.values(),
      input.submitterId,
    ]);
    const person = (id: string) => ({ id, name: names.get(id) ?? null });
    return {
      flow: {
        id: chosen.flow.id,
        title: chosen.flow.title,
        ...(chosen.flow.key ? { key: chosen.flow.key } : {}),
      },
      submitter: person(input.submitterId),
      levels: resolved.map((level) => ({
        ...level,
        groups: level.groups.map((group) => ({
          mode: group.mode,
          members: group.members.map((id) => ({
            ...person(id),
            ...(delegates.has(id)
              ? { delegate: person(delegates.get(id)!) }
              : {}),
          })),
        })),
      })),
    };
  }

  /** Writes the run Gửi duyệt planned, in its transaction, and starts its first level. */
  async openRun(
    tx: DatabaseConnection,
    plan: SubmitPlan,
    step: {
      readonly type: string;
      readonly id: string;
      readonly userId: string;
    },
  ): Promise<void> {
    const approval = (plan as ApprovalPlan).approval;
    if (!approval) return;
    const type = this.documentType(step.type);
    const document = await tx.query
      .selectFrom(type.collection)
      .selectAll()
      .where('id', '=', step.id)
      .executeTakeFirst<Record<string, unknown>>();
    // The plan read the document before the transaction: an edit in between would make its conditions stale.
    if (!document || isoOrNull(document.updatedAt) !== approval.updatedAt)
      throw new DocumentError(
        'CONFLICT',
        'The document changed meanwhile; reload it.',
      );
    const now = new Date();
    const running = plan.target === 'review';
    const run: RunRow = {
      id: randomUUID(),
      type: type.key,
      recordId: step.id,
      round: approval.round,
      number:
        typeof document.number === 'string' ? document.number : approval.number,
      flowId: approval.flow.id,
      flowVersionId: approval.flow.versionId,
      flowTitle: approval.flow.title,
      state: {
        flow: approval.flow,
        levels: approval.levels,
        ...(approval.route ? { route: approval.route } : {}),
        ...(approval.sentBy ? { sentBy: approval.sentBy } : {}),
        ...(await this.resubmission(tx, type, step)),
      },
      level: null,
      active: null,
      status: running ? 'running' : 'approved',
      submitterId: approval.submitterId,
      submittedAt: now.toISOString(),
      endedAt: running ? null : now,
      returnedLevel: null,
      notifiedAt: running ? null : now.toISOString(),
    };
    await tx.query
      .insertInto(APPROVAL_TABLES.runs)
      .values({
        ...run,
        state: JSON.stringify(run.state),
        active: null,
        submittedAt: now,
        // Approved at once: nobody to tell.
        notifiedAt: running ? null : now,
      })
      .execute();
    if (approval.selfConfirmed)
      await this.recordAction(
        this.work(tx, type, run, now),
        'approval.selfConfirm',
        undefined,
        { userId: step.userId },
        {},
      );
    if (!running) return;
    const work = this.work(tx, type, run, now);
    work.document = document;
    // `progress` opens every step with nothing before it.
    await this.progress(work);
    await this.finish(work);
  }

  /** The message of a resubmission and what changed since the round before sent it back. */
  private async resubmission(
    tx: DatabaseConnection,
    type: DocumentType,
    step: { readonly id: string; readonly message?: string },
  ): Promise<Pick<RunState, 'message' | 'changes'>> {
    const message = step.message?.trim().slice(0, 500);
    const previous = await this.latestRun(tx, type.key, step.id);
    const returned = previous?.state.returned;
    return {
      ...(message ? { message } : {}),
      ...(returned
        ? {
            changes: changesOf(
              returned.snapshot,
              await snapshotOf(tx, type, step.id),
            ),
          }
        : {}),
    };
  }

  async standsIn(
    type: string,
    id: string,
    makerId: string,
    userId: string,
  ): Promise<boolean> {
    const connection = this.database.connection();
    const run = await this.latestRun(connection, type, id);
    if (run?.state.returned?.byId === userId) return false;
    if (!(await this.eligibility([makerId]))(makerId)) return true;
    const now = new Date();
    return !!(await connection.query
      .selectFrom(APPROVAL_TABLES.delegations)
      .select(['id'])
      .where('fromUserId', '=', makerId)
      .where('cancelledAt', 'is', null)
      .where('startsAt', '<=', now)
      .where('endsAt', '>', now)
      .limit(1)
      .executeTakeFirst());
  }

  /** Rút lại: only the submitter, and only while nobody at any level decided (approval.md, "Luật chung"). */
  async guard(
    connection: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly transition: string;
      readonly actorId: string;
    },
  ): Promise<true | { readonly code: string; readonly message: string }> {
    if (step.transition !== 'withdraw') return true;
    const run = await this.latestRun(connection, step.type, step.id);
    if (!run || run.status !== 'running') return true;
    if (!isOwn(run, step.actorId))
      return {
        code: 'NOT_SUBMITTER',
        message: 'Only the person who sent it may withdraw it.',
      };
    const decided = await connection.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select(['id'])
      .where('runId', '=', run.id)
      .where('status', 'in', ['approved', 'rejected'])
      .limit(1)
      .executeTakeFirst();
    return decided
      ? {
          code: 'APPROVAL_DECIDED',
          message:
            'Someone has decided already; it can no longer be withdrawn.',
        }
      : true;
  }

  /** As an approver's "Trả lại" to the submitter, by the system and whatever was decided already. */
  async sendBack(
    tx: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly actorId: string;
    },
  ): Promise<void> {
    const run = await this.latestRun(tx, step.type, step.id);
    if (!run || run.status !== 'running') return;
    await this.lockRun(tx, run.id);
    const work = this.work(tx, this.documentType(step.type), run, new Date());
    await this.closeOpen(tx, run.id, 'notNeeded');
    for (const level of run.state.levels)
      if (level.status === 'active') level.status = 'waiting';
    run.returnedLevel = run.level ?? 0;
    run.level = null;
    run.endedAt = work.now;
    run.status = 'returned';
    work.transition = 'return';
    work.notices.push({
      key: `approval:run:${run.id}:returned`,
      kind: 'returned',
      userId: run.submitterId,
      type: step.type,
      number: run.number,
      submitterId: run.submitterId,
      actorId: step.actorId,
      path: runPath(run, 'returned'),
      runId: run.id,
    });
    await this.finish(work);
  }

  /** Rút lại and Huỷ while the run is open end it: its open tasks become "Không cần quyết", or "Đã huỷ" on Huỷ. */
  async afterStep(
    tx: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly transition: string;
      readonly from: string | null;
      readonly to: string;
    },
  ): Promise<void> {
    if (step.transition !== 'withdraw' && step.transition !== 'cancel') return;
    if (step.from !== 'review') return;
    const run = await this.latestRun(tx, step.type, step.id);
    if (!run || run.status !== 'running') return;
    await this.lockRun(tx, run.id);
    const withdrawn = step.transition === 'withdraw';
    await this.closeOpen(tx, run.id, withdrawn ? 'notNeeded' : 'cancelled');
    for (const level of run.state.levels)
      if (level.status === 'active') level.status = 'waiting';
    await tx.query
      .updateTable(APPROVAL_TABLES.runs)
      .set({
        status: withdrawn ? 'withdrawn' : 'cancelled',
        level: null,
        active: null,
        endedAt: new Date(),
        state: JSON.stringify(run.state),
      })
      .where('id', '=', run.id)
      .execute();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The engine: levels, groups, tasks
  // ---------------------------------------------------------------------------------------------------------------

  private work(
    tx: DatabaseConnection,
    type: DocumentType,
    run: RunRow,
    now: Date,
  ): Work {
    return {
      tx,
      type,
      run,
      now,
      notices: [],
      approvers: new Set(),
      fresh: new Set(),
    };
  }

  private async lockRun(tx: DatabaseConnection, runId: string): Promise<void> {
    if (tx.dialect === 'sqlite') return;
    const knex = await tx.client<Knex>();
    await knex(RUNS_TABLE).select('id').where('id', runId).forUpdate();
  }

  /**
   * Runs `change` on a run inside one transaction: the document's registry row, then the run's row, are locked first,
   * and the run is read again under the lock. What the change decided is written back, the document moved, and the
   * notices sent once it commits.
   */
  private async withRun<T>(
    head: {
      readonly runId: string;
      readonly type: string;
      readonly recordId: string;
      /** A person's decision under their operation key: the receipt's transaction holds this one as a savepoint. */
      readonly call?: ReceiptCall;
    },
    change: (work: Work) => Promise<T>,
  ): Promise<T> {
    const type = this.documentType(head.type);
    const { call } = head;
    return transactionUnder(this.database.connection(), call, async (tx) => {
      await this.deps.engine().lock(tx, [docKey(type.key, head.recordId)]);
      await this.lockRun(tx, head.runId);
      const row = await tx.query
        .selectFrom(APPROVAL_TABLES.runs)
        .selectAll()
        .where('id', '=', head.runId)
        .executeTakeFirst<Record<string, unknown>>();
      if (!row)
        throw new ApprovalError(
          'TASK_NOT_FOUND',
          'This task no longer exists.',
        );
      const work = this.work(tx, type, runOf(row), new Date());
      const result = await change(work);
      await this.finish(work);
      return result;
    });
  }

  /**
   * The call of a decision on one of the caller's tasks, and whether it was answered already: `ownTask` checked the
   * task is the caller's, for the first attempt and a replay alike.
   */
  private async taskCall(
    action: string,
    taskId: string,
    input: unknown,
    receipt: OperationReceipt | undefined,
  ): Promise<{ call?: ReceiptCall; done: boolean }> {
    const call = receiptCall(receipt, {
      operation: `approval.${action}:${taskId}`,
      input,
    });
    return {
      call,
      done: !!(await replayReceipt(this.database.connection(), call)),
    };
  }

  private async levelTasks(work: Work, level: RunLevel): Promise<TaskRow[]> {
    if (work.fresh.has(`${level.index}:${level.pass}`)) return [];
    const rows = await work.tx.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .selectAll()
      .where('runId', '=', work.run.id)
      .where('level', '=', level.index)
      .where('pass', '=', level.pass)
      .orderBy('createdAt')
      .orderBy('id')
      .execute<Record<string, unknown>>();
    return rows.map(taskOf);
  }

  private activate(work: Work, level: RunLevel): void {
    level.status = 'active';
    level.pass += 1;
    level.approved = [];
    for (const group of level.groups)
      if (group.members.length) group.status = 'open';
    work.fresh.add(`${level.index}:${level.pass}`);
  }

  /** Who each person's new tasks go to now: their delegate, one step, unless the delegate sent the document. */
  private async delegates(
    work: Work,
    userIds: readonly string[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (!userIds.length) return result;
    const rows = await work.tx.query
      .selectFrom(APPROVAL_TABLES.delegations)
      .select(['fromUserId', 'toUserId', 'types', 'createdAt'])
      .where('fromUserId', 'in', [...new Set(userIds)])
      .where('cancelledAt', 'is', null)
      .where('startsAt', '<=', work.now)
      .where('endsAt', '>', work.now)
      .orderBy('createdAt')
      .execute<Record<string, unknown>>();
    for (const row of rows) {
      const types = json(row.types);
      if (Array.isArray(types) && !types.includes(work.type.key)) continue;
      const to = String(row.toUserId);
      // "Vẫn giữ luật không tự duyệt. Nếu X chính là người gửi chứng từ thì việc giữ lại cho người uỷ quyền."
      if (isOwn(work.run, to)) continue;
      result.set(String(row.fromUserId), to);
    }
    return result;
  }

  private replaceMember(level: RunLevel, from: string, to: string): void {
    for (const group of level.groups) {
      const at = group.members.indexOf(from);
      if (at < 0) continue;
      if (group.members.includes(to)) group.members.splice(at, 1);
      else group.members[at] = to;
    }
  }

  private approvedBefore(work: Work, level: RunLevel): Set<string> {
    // Only a step before this one on its own way counts: two parallel branches are two separate opinions.
    const result = new Set<string>();
    const before = ancestors(work.run.state.levels, level.index);
    for (const other of work.run.state.levels)
      if (
        before.has(other.index) &&
        (other.status === 'passed' || other.status === 'carried')
      )
        for (const id of other.approved) result.add(id);
    return result;
  }

  /**
   * Creates tasks at a level: delegation applied (approval.md, "Uỷ quyền duyệt"), a person who approved an earlier
   * level approved at once ("Người duyệt trùng"), the reminder and deadline of the level set, and the notice staged.
   */
  private async createTasks(
    work: Work,
    level: RunLevel,
    entries: readonly {
      readonly assigneeId: string;
      readonly kind: string;
      readonly parentId?: string;
      readonly addedById?: string;
      readonly status?: 'queued';
      readonly delegatedFromId?: string;
    }[],
    existing: readonly TaskRow[],
  ): Promise<TaskRow[]> {
    if (!entries.length) return [];
    const delegates = await this.delegates(
      work,
      entries
        .filter((entry) => !entry.delegatedFromId)
        .map((entry) => entry.assigneeId),
    );
    const approvedBefore = this.approvedBefore(work, level);
    const holders = new Set(
      existing
        .filter(
          (task) =>
            (MEMBER_KINDS as readonly string[]).includes(task.kind) &&
            task.status !== 'transferred',
        )
        .map((task) => task.assigneeId),
    );
    const created: TaskRow[] = [];
    for (const entry of entries) {
      let assigneeId = entry.assigneeId;
      let delegatedFromId = entry.delegatedFromId ?? null;
      const delegate = delegates.get(assigneeId);
      if (delegate && !entry.delegatedFromId) {
        delegatedFromId = assigneeId;
        if ((MEMBER_KINDS as readonly string[]).includes(entry.kind))
          this.replaceMember(level, assigneeId, delegate);
        assigneeId = delegate;
      }
      const member = (MEMBER_KINDS as readonly string[]).includes(entry.kind);
      if (member && holders.has(assigneeId)) continue;
      if (member) holders.add(assigneeId);
      const auto =
        member && approvedBefore.has(assigneeId) ? 'previousLevel' : null;
      const status = auto ? 'approved' : (entry.status ?? 'pending');
      const due = status === 'pending';
      const task: TaskRow = {
        id: randomUUID(),
        runId: work.run.id,
        type: work.type.key,
        recordId: work.run.recordId,
        level: level.index,
        pass: level.pass,
        assigneeId,
        kind: entry.kind,
        parentId: entry.parentId ?? null,
        addedById: entry.addedById ?? null,
        delegatedFromId,
        status,
        comment: null,
        auto,
        decidedAt: auto ? work.now : null,
        dueAt:
          due && level.dueAfterHours !== null
            ? new Date(work.now.getTime() + level.dueAfterHours * HOUR_MS)
            : null,
        remindAt:
          due && level.remindAfterHours !== null
            ? new Date(work.now.getTime() + level.remindAfterHours * HOUR_MS)
            : null,
        remindedAt: null,
        overdueHandledAt: null,
        notifiedAt: null,
        createdAt: work.now,
      };
      created.push(task);
      work.approvers.add(assigneeId);
      if (status === 'pending') this.stageTask(work, task);
    }
    if (created.length) {
      await work.tx.query
        .insertInto(APPROVAL_TABLES.tasks)
        .values(created.map((task) => ({ ...task })))
        .execute();
      work.fresh.delete(`${level.index}:${level.pass}`);
    }
    return created;
  }

  private stageTask(work: Work, task: TaskRow): void {
    const kind: NoticeKind =
      task.kind === 'consult'
        ? 'consulted'
        : task.kind === 'original'
          ? 'assigned'
          : 'forwarded';
    work.notices.push({
      key: `approval:task:${task.id}`,
      kind,
      userId: task.assigneeId,
      type: work.type.key,
      number: work.run.number,
      submitterId: work.run.submitterId,
      ...(task.addedById ? { actorId: task.addedById } : {}),
      ...(task.delegatedFromId ? { fromId: task.delegatedFromId } : {}),
      path: taskPath(task.id),
      taskId: task.id,
    });
  }

  /** The tasks a level owes now: every member of an open group, or the next of a sequential one. */
  private async ensureTasks(
    work: Work,
    level: RunLevel,
    tasks: readonly TaskRow[],
  ): Promise<TaskRow[]> {
    const wanted: string[] = [];
    for (const group of level.groups) {
      if (group.status !== 'open') continue;
      const members =
        group.mode === 'sequential'
          ? [activeMember(group, tasks)].filter(
              (id): id is string => id !== undefined,
            )
          : group.members;
      for (const member of members)
        if (decisionOf(member, tasks) === 'none' && !wanted.includes(member))
          wanted.push(member);
    }
    return this.createTasks(
      work,
      level,
      wanted.map((assigneeId) => ({ assigneeId, kind: 'original' })),
      tasks,
    );
  }

  private async setStatus(
    work: Work,
    ids: readonly string[],
    status: string,
  ): Promise<void> {
    if (!ids.length) return;
    await work.tx.query
      .updateTable(APPROVAL_TABLES.tasks)
      .set({ status, decidedAt: work.now })
      .where('id', 'in', [...ids])
      .execute();
  }

  /** Every open task of a run, ended: "Không cần quyết", or "Đã huỷ" when the document is cancelled. */
  private async closeOpen(
    tx: DatabaseConnection,
    runId: string,
    status: 'notNeeded' | 'cancelled',
    level?: { readonly index: number; readonly pass: number },
  ): Promise<void> {
    let query = tx.query
      .updateTable(APPROVAL_TABLES.tasks)
      .set({ status, decidedAt: new Date() })
      .where('runId', '=', runId)
      .where('status', 'in', [...OPEN_TASK]);
    if (level)
      query = query
        .where('level', '=', level.index)
        .where('pass', '=', level.pass);
    await query.execute();
  }

  /**
   * Moves the run on from where its tasks are (approval.md, "Luật của nhóm"; docs/design/luong-duyet-dag.md, 6.2): a
   * group passes or fails by its mode, a step passes when its group passed and fails as soon as it cannot pass any
   * more. Several steps can wait at once (a parallel node); a step that passed opens every step whose predecessors
   * are all done, and when nothing waits and nothing is left the document is approved. A failed step returns the
   * document as the step says. `decided` names the step a person just rejected and the place they chose.
   */
  private async progress(
    work: Work,
    decided?: {
      readonly level: number;
      readonly returnTo?: number | 'submitter';
    },
  ): Promise<void> {
    const levels = work.run.state.levels;
    for (let guard = 0; guard < 500; guard += 1) {
      if (work.run.status !== 'running') return;
      let changed = false;
      for (const level of levels.filter((item) => item.status === 'active')) {
        // An earlier rejection of this pass may have set it back.
        if (level.status !== 'active') continue;
        const outcome = await this.evaluate(work, level);
        if (outcome === 'open') continue;
        changed = true;
        if (outcome === 'passed') {
          const tasks = await this.levelTasks(work, level);
          level.status = 'passed';
          level.approved = [
            ...new Set(
              tasks
                .filter(
                  (task) =>
                    task.status === 'approved' && task.kind !== 'consult',
                )
                .map((task) => task.assigneeId),
            ),
          ];
          await this.closeOpen(work.tx, work.run.id, 'notNeeded', level);
          continue;
        }
        await this.rejectLevel(
          work,
          level,
          decided?.level === level.index ? decided.returnTo : undefined,
        );
        if (work.run.status !== 'running') return;
        // The steps waiting changed: look again from the start.
        break;
      }
      for (const level of levels)
        if (level.status === 'waiting' && isReady(levels, level.index)) {
          this.activate(work, level);
          changed = true;
        }
      if (!changed) break;
    }
    if (
      work.run.status === 'running' &&
      levels.every(
        (item) => item.status !== 'active' && item.status !== 'waiting',
      )
    ) {
      work.run.status = 'approved';
      work.run.level = null;
      work.run.endedAt = work.now;
      work.transition = 'approve';
      work.notices.push({
        key: `approval:run:${work.run.id}:approved`,
        kind: 'approved',
        userId: work.run.submitterId,
        type: work.type.key,
        number: work.run.number,
        submitterId: work.run.submitterId,
        ...(work.approvedBy ? { actorId: work.approvedBy } : {}),
        path: runPath(work.run, 'approved'),
        runId: work.run.id,
      });
    }
  }

  /** One pass over a level's groups; creates the tasks it owes and ends those no longer needed. */
  private async evaluate(
    work: Work,
    level: RunLevel,
  ): Promise<'passed' | 'rejected' | 'open'> {
    for (let guard = 0; guard < 50; guard += 1) {
      const tasks = await this.levelTasks(work, level);
      let open = false;
      for (const group of level.groups) {
        if (group.status === 'skipped' || !group.members.length) {
          group.status = 'skipped';
          continue;
        }
        const outcome = groupOutcome(
          group,
          group.members.map((member) => decisionOf(member, tasks)),
        );
        group.status = outcome;
        if (outcome === 'rejected') return 'rejected';
        if (outcome === 'open') open = true;
      }
      if (!open) return 'passed';
      const created = await this.ensureTasks(work, level, tasks);
      // "Nhóm qua sớm thì việc của người còn chờ trong nhóm sang Không cần quyết", unless another open group needs them.
      const needed = new Set(
        level.groups
          .filter((group) => group.status === 'open')
          .flatMap((group) => group.members),
      );
      const stale = tasks.filter(
        (task) =>
          (OPEN_TASK as readonly string[]).includes(task.status) &&
          (MEMBER_KINDS as readonly string[]).includes(task.kind) &&
          !needed.has(task.assigneeId),
      );
      const staleIds = new Set(stale.map((task) => task.id));
      const children = tasks.filter(
        (task) =>
          task.parentId !== null &&
          staleIds.has(task.parentId) &&
          (OPEN_TASK as readonly string[]).includes(task.status),
      );
      await this.setStatus(
        work,
        [...staleIds, ...children.map((task) => task.id)],
        'notNeeded',
      );
      if (!created.some((task) => task.auto)) return 'open';
    }
    return 'open';
  }

  /**
   * "Khi từ chối thì trả về" (docs/design/luong-duyet-dag.md, 6.3). `end` ends the run; `submitter` returns it to the
   * person who sent it; `previous`, `step` and `choose` go back to steps already passed, which and everything after
   * them start again (a parallel branch beside them too, when they come before the node that opened it).
   */
  private async rejectLevel(
    work: Work,
    level: RunLevel,
    returnTo?: number | 'submitter',
  ): Promise<void> {
    const levels = work.run.state.levels;
    level.status = 'rejected';
    const settle = () => {
      // Whatever else was waiting beside it goes back to waiting: the run is no longer at any step.
      for (const other of levels)
        if (other.status === 'active') other.status = 'waiting';
      work.run.level = null;
      work.run.endedAt = work.now;
    };
    if (level.returnTo === 'end') {
      await this.closeOpen(work.tx, work.run.id, 'cancelled');
      settle();
      work.run.status = 'rejected';
      work.transition = 'reject';
      return;
    }
    const done = (other: RunLevel) =>
      other.status === 'passed' || other.status === 'carried';
    let targets: number[] = [];
    if (level.returnTo === 'previous')
      targets = nearestDone(levels, level.index);
    else if (level.returnTo === 'step' && level.returnStep !== undefined) {
      const wanted = levels[level.returnStep];
      // A target that was skipped (nobody to ask) gives way to the nearest passed step before it.
      targets = !wanted
        ? []
        : done(wanted)
          ? [wanted.index]
          : nearestDone(levels, wanted.index);
    } else if (level.returnTo === 'choose' && typeof returnTo === 'number') {
      const chosen = levels[returnTo];
      if (
        chosen &&
        done(chosen) &&
        ancestors(levels, level.index).has(returnTo)
      )
        targets = [returnTo];
    }
    if (!targets.length) {
      await this.closeOpen(work.tx, work.run.id, 'notNeeded');
      settle();
      work.run.status = 'returned';
      work.run.returnedLevel = level.index;
      work.transition = 'return';
      work.notices.push({
        key: `approval:run:${work.run.id}:returned`,
        kind: 'returned',
        userId: work.run.submitterId,
        type: work.type.key,
        number: work.run.number,
        submitterId: work.run.submitterId,
        ...(work.returnedBy ? { actorId: work.returnedBy } : {}),
        path: runPath(work.run, 'returned'),
        runId: work.run.id,
      });
      return;
    }
    for (const index of descendants(levels, targets)) {
      const other = levels[index];
      if (other.status === 'skipped') continue;
      if (other.status === 'active' || other.index === level.index)
        await this.closeOpen(work.tx, work.run.id, 'notNeeded', other);
      other.status = 'waiting';
      other.approved = [];
    }
  }

  /** Writes the run back, adds the new approvers to the document's view list, moves the document, schedules notices. */
  private async finish(work: Work): Promise<void> {
    // The steps waiting now: `level` is the lowest, `active` all of them; neither once the run ended.
    const waiting =
      work.run.status === 'running'
        ? work.run.state.levels
            .filter((item) => item.status === 'active')
            .map((item) => item.index)
        : [];
    work.run.level = waiting.length ? waiting[0] : null;
    work.run.active = waiting.length ? waiting : null;
    await work.tx.query
      .updateTable(APPROVAL_TABLES.runs)
      .set({
        state: JSON.stringify(work.run.state),
        level: work.run.level,
        active: work.run.active ? JSON.stringify(work.run.active) : null,
        status: work.run.status,
        endedAt: work.run.endedAt,
        returnedLevel: work.run.returnedLevel,
      })
      .where('id', '=', work.run.id)
      .execute();
    if (work.approvers.size || work.transition) {
      const document =
        work.document ??
        (await work.tx.query
          .selectFrom(work.type.collection)
          .selectAll()
          .where('id', '=', work.run.recordId)
          .executeTakeFirst<Record<string, unknown>>());
      if (document && work.approvers.size) {
        // "Người đang hoặc đã được giao duyệt tự động xem được chứng từ": the list only grows.
        const current = fromTokens(document.approverUsers);
        const next = toTokens([...current, ...work.approvers]);
        if (next !== (document.approverUsers ?? ''))
          await work.tx.query
            .updateTable(work.type.collection)
            .set({ approverUsers: next })
            .where('id', '=', work.run.recordId)
            .execute();
      }
      if (document && work.transition === 'approve')
        await this.deps.beforeApproved?.(
          work.tx,
          work.type.key,
          work.run.recordId,
          work.run.submitterId,
        );
      if (document && work.transition)
        await this.deps
          .engine()
          .fire(work.tx, work.type, document, work.transition, {
            actor: SYSTEM_ACTOR,
            input: {
              approvalRun: work.run.id,
              ...(await this.creditInput(work)),
            },
          });
    }
    const notices = work.notices.splice(0);
    await this.queue(work.tx, `approval:run:${work.run.id}`, notices);
  }

  /**
   * One approval of this round by someone who may pass the credit limit passes it: they saw the warning when they
   * approved. An approval by time alone does not count.
   */
  private async creditInput(
    work: Work,
  ): Promise<Record<string, boolean | string>> {
    if (!work.credit || work.transition !== 'approve') return {};
    const approved = await work.tx.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select(['assigneeId', 'auto', 'status'])
      .where('runId', '=', work.run.id)
      .where('status', 'in', ['approved', 'pending'])
      .execute<{ assigneeId: string; auto: string | null; status: string }>();
    if (
      approved.some(
        (row) =>
          row.status === 'approved' &&
          !row.auto &&
          work.credit!.ids.has(String(row.assigneeId)),
      )
    )
      return { $creditPassed: true };
    // Who the refusal names: those still asked to approve this paper first, and never its sender, who cannot (#316).
    const asked = new Set(
      approved
        .filter((row) => row.status === 'pending')
        .map((row) => String(row.assigneeId)),
    );
    const others = work.credit.people.filter(
      (person) => !isOwn(work.run, person.id),
    );
    const named = others.length ? others : work.credit.people;
    return {
      $creditNames: [
        ...named.filter((person) => asked.has(person.id)),
        ...named.filter((person) => !asked.has(person.id)),
      ]
        .map((person) => person.name)
        .join(', '),
    };
  }

  /**
   * The notices of a change, written to the outbox inside its transaction: they leave once it commits, in a job, so
   * the person who acted does not wait for them and a crash after the commit does not lose them. Nothing is written
   * when no channel is configured (the resend sweep then finds them unsent, as before).
   */
  private async queue(
    tx: DatabaseConnection,
    scope: string,
    notices: readonly NoticeSpec[],
  ): Promise<void> {
    if (!notices.length || !this.deps.notifier.configured) return;
    const outbox = this.deps.outbox;
    if (outbox) {
      await outbox.write(tx, 'approval', scope, notices);
      return;
    }
    tx.afterCommit(async () => {
      await this.deliver(notices);
    });
  }

  /** The outbox's handler: notices read back from a row (dates are text there); answers the keys handed over. */
  async deliverQueued(notices: readonly QueuedNotice[]): Promise<string[]> {
    const specs = (
      notices as unknown as readonly (Omit<NoticeSpec, 'start' | 'end'> & {
        readonly start?: string;
        readonly end?: string;
      })[]
    ).map((notice): NoticeSpec => ({
      ...notice,
      start: notice.start ? new Date(notice.start) : undefined,
      end: notice.end ? new Date(notice.end) : undefined,
    }));
    return this.deliver(specs);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // What an approver does (approval.md, "Thao tác của người duyệt")
  // ---------------------------------------------------------------------------------------------------------------

  private async taskHead(taskId: string): Promise<TaskRow | undefined> {
    const row = await this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.tasks)
      .selectAll()
      .where('id', '=', taskId)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row || (await this.closedTypes()).includes(String(row.type)))
      return undefined;
    return taskOf(row);
  }

  /** The caller's own task; anybody else's reads as not found ("Server kiểm theo việc duyệt, không theo vai trò"). */
  private async ownTask(userId: string, taskId: string): Promise<TaskRow> {
    const task = await this.taskHead(taskId);
    if (!task || task.assigneeId !== userId)
      throw new ApprovalError('TASK_NOT_FOUND', 'This task is not yours.');
    return task;
  }

  /** The task read again under the run's lock, still pending at the level running now. */
  private async liveTask(
    work: Work,
    taskId: string,
    statuses: readonly string[] = ['pending'],
  ): Promise<{ task: TaskRow; level: RunLevel }> {
    const row = await work.tx.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .selectAll()
      .where('id', '=', taskId)
      .executeTakeFirst<Record<string, unknown>>();
    const task = row ? taskOf(row) : undefined;
    const level = task ? work.run.state.levels[task.level] : undefined;
    if (
      !task ||
      !level ||
      work.run.status !== 'running' ||
      !statuses.includes(task.status) ||
      level.status !== 'active' ||
      task.pass !== level.pass
    )
      throw await this.notPending(work, task);
    return { task, level };
  }

  /** `TASK_NOT_PENDING`, naming who decided the step when somebody did, so a second approver is told who was first. */
  private async notPending(
    work: Work,
    task: TaskRow | undefined,
  ): Promise<ApprovalError> {
    const decided = task
      ? await work.tx.query
          .selectFrom(APPROVAL_TABLES.tasks)
          .select(['assigneeId'])
          .where('runId', '=', work.run.id)
          .where('level', '=', task.level)
          .where('status', 'in', ['approved', 'rejected'])
          .orderBy('decidedAt', 'desc')
          .limit(1)
          .executeTakeFirst<{ assigneeId: string }>()
      : undefined;
    const by = decided ? String(decided.assigneeId) : null;
    const page = by
      ? await this.deps
          .users()
          ?.withConnection(work.tx)
          .list({ userIds: [by], pageSize: 1, kind: 'all' })
      : undefined;
    const name = page?.items[0]?.name;
    // What happened to the paper, so a list of many decisions can say it of each one.
    const why =
      work.run.status !== 'running'
        ? work.run.status
        : name
          ? 'decided'
          : 'changed';
    return new ApprovalError(
      'TASK_NOT_PENDING',
      name
        ? `${name} has already decided this step.`
        : 'This task has been decided or is no longer needed.',
      undefined,
      { why, ...(name ? { decidedById: by, decidedByName: name } : {}) },
    );
  }

  private async markTask(
    work: Work,
    task: TaskRow,
    status: string,
    comment: string | null,
    auto: string | null = null,
  ): Promise<void> {
    const result = await work.tx.query
      .updateTable(APPROVAL_TABLES.tasks)
      .set({
        status,
        comment,
        decidedAt: work.now,
        ...(auto ? { auto } : {}),
      })
      .where('id', '=', task.id)
      .where('status', '=', task.status)
      .execute();
    // Two clicks on one task: the second finds it decided ("chỉ một lần có hiệu lực").
    if ((result.updatedCount ?? 1) === 0)
      throw await this.notPending(work, task);
    task.status = status;
  }

  private async recordAction(
    work: Work,
    action: string,
    task: TaskRow | undefined,
    actor: { readonly userId?: string },
    details: Record<string, unknown>,
    reason?: string | null,
  ): Promise<void> {
    const level =
      task === undefined ? undefined : work.run.state.levels[task.level];
    await this.deps.audit()?.record(work.tx, {
      category: 'data',
      action,
      objectType: work.type.key,
      objectId: work.run.recordId,
      ...(work.run.number ? { objectLabel: work.run.number } : {}),
      ...(reason ? { reason: reason.slice(0, 500) } : {}),
      actor: actor.userId
        ? { type: 'user', id: actor.userId }
        : { type: 'system' },
      ...(task?.delegatedFromId && actor.userId
        ? { onBehalfOf: { id: task.delegatedFromId } }
        : {}),
      changes: {
        details: {
          runId: work.run.id,
          round: work.run.round,
          ...(level ? { level: level.index, levelTitle: level.title } : {}),
          ...(task ? { taskId: task.id } : {}),
          ...details,
        },
      },
    });
  }

  /** Duyệt, kèm ý kiến tuỳ ý. */
  async approve(
    userId: string,
    taskId: string,
    input: { readonly comment?: string },
    receipt?: OperationReceipt,
  ): Promise<void> {
    const head = await this.ownTask(userId, taskId);
    const { call, done } = await this.taskCall(
      'approve',
      taskId,
      input,
      receipt,
    );
    if (done) return;
    const credit =
      head.type === 'salesOrder'
        ? await this.deps.credit?.holders()
        : undefined;
    await this.withRun({ ...head, call }, async (work) => {
      work.credit = credit;
      const { task } = await this.liveTask(work, taskId);
      if (task.kind === 'consult')
        throw new ApprovalError(
          'NOT_ALLOWED',
          'Answer a consultation with Đồng ý or Không đồng ý.',
        );
      if (isOwn(work.run, userId))
        throw new ApprovalError(
          'SELF_APPROVAL',
          'Nobody approves a document they made or sent.',
        );
      await this.decide(work, task, 'approved', input.comment?.trim() || null, {
        userId,
      });
    });
  }

  /** Từ chối, bắt ghi lý do; `returnTo` picks the level when the level lets the rejecter choose. */
  async reject(
    userId: string,
    taskId: string,
    input: {
      readonly reason: string;
      readonly returnTo?: number | 'submitter';
      /** The lines the submitter is asked to fix, by line id. */
      readonly lineIds?: readonly string[];
    },
    receipt?: OperationReceipt,
  ): Promise<void> {
    const reason = input.reason?.trim();
    if (!reason)
      throw new ApprovalError('REASON_REQUIRED', 'Give a reason.', 'reason');
    const head = await this.ownTask(userId, taskId);
    const { call, done } = await this.taskCall(
      'reject',
      taskId,
      input,
      receipt,
    );
    if (done) return;
    await this.withRun({ ...head, call }, async (work) => {
      const { task, level } = await this.liveTask(work, taskId);
      if (task.kind === 'consult')
        throw new ApprovalError(
          'NOT_ALLOWED',
          'Answer a consultation with Đồng ý or Không đồng ý.',
        );
      if (input.returnTo !== undefined && input.returnTo !== 'submitter') {
        const target = work.run.state.levels[input.returnTo];
        if (
          level.returnTo !== 'choose' ||
          !target ||
          !ancestors(work.run.state.levels, level.index).has(target.index) ||
          (target.status !== 'passed' && target.status !== 'carried')
        )
          throw new ApprovalError(
            'RETURN_TARGET_INVALID',
            'Return it to the submitter or to a level it passed.',
            'returnTo',
          );
      }
      work.returnedBy = userId;
      // What the document was like when it was sent back, so the next round can tell what changed.
      work.run.state.returned = {
        byId: userId,
        at: work.now.toISOString(),
        reason,
        lineIds: [...new Set(input.lineIds ?? [])],
        snapshot: await snapshotOf(work.tx, work.type, work.run.recordId),
      };
      await this.decide(
        work,
        task,
        'rejected',
        reason,
        { userId },
        input.returnTo,
      );
    });
  }

  private async decide(
    work: Work,
    task: TaskRow,
    status: 'approved' | 'rejected',
    comment: string | null,
    actor: { readonly userId?: string },
    returnTo?: number | 'submitter',
    auto: string | null = null,
  ): Promise<void> {
    const level = work.run.state.levels[task.level];
    await this.markTask(work, task, status, comment, auto);
    // "Thêm người sau tôi": once I approved, it is their turn.
    if (status === 'approved') {
      const queued = (await this.levelTasks(work, level)).filter(
        (other) => other.parentId === task.id && other.status === 'queued',
      );
      for (const next of queued) {
        const dueAt =
          level.dueAfterHours !== null
            ? new Date(work.now.getTime() + level.dueAfterHours * HOUR_MS)
            : null;
        const remindAt =
          level.remindAfterHours !== null
            ? new Date(work.now.getTime() + level.remindAfterHours * HOUR_MS)
            : null;
        await work.tx.query
          .updateTable(APPROVAL_TABLES.tasks)
          .set({ status: 'pending', dueAt, remindAt, createdAt: work.now })
          .where('id', '=', next.id)
          .execute();
        this.stageTask(work, { ...next, status: 'pending' });
      }
    }
    await this.recordAction(
      work,
      status === 'approved' ? 'approval.approve' : 'approval.reject',
      task,
      actor,
      {
        ...(auto ? { auto } : {}),
        ...(returnTo !== undefined ? { returnTo } : {}),
        // The log words it "từ chối" only when the flow ends here; otherwise the paper is sent back.
        ...(status === 'rejected' && level.returnTo === 'end'
          ? { ends: true }
          : {}),
      },
      status === 'rejected' ? comment : null,
    );
    if (status === 'approved' && actor.userId) work.approvedBy = actor.userId;
    await this.progress(work, { level: task.level, returnTo });
    if (status === 'approved' && actor.userId)
      await this.tellStepApproved(work, level, actor.userId);
  }

  /**
   * The submitter hears of every step that passes while the document still waits (the end has its own notice):
   * once per step and pass, when the whole step is through, and never about their own approval.
   */
  private async tellStepApproved(
    work: Work,
    level: RunLevel,
    actorId: string,
  ): Promise<void> {
    if (level.status !== 'passed' || work.run.status !== 'running') return;
    if (actorId === work.run.submitterId) return;
    const waiting = work.run.state.levels
      .filter((item) => item.status === 'active')
      .map((item) => item.index);
    if (!waiting.length) return;
    const tasks = await work.tx.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select(['assigneeId'])
      .where('runId', '=', work.run.id)
      .where('level', 'in', waiting)
      .where('status', '=', 'pending')
      .where('kind', '!=', 'consult')
      .execute<{ assigneeId: string }>();
    const nextIds = [...new Set(tasks.map((task) => String(task.assigneeId)))];
    if (!nextIds.length) return;
    const open = work.run.state.levels
      .filter((item) => item.status === 'active')
      .flatMap((item) => item.groups)
      .filter((group) => group.status === 'open');
    const nextAny = open.length === 1 && open[0].mode === 'one';
    // No `runId`: that marks the notice of the round's end as sent.
    work.notices.push({
      key: `approval:run:${work.run.id}:step:${level.index}:${level.pass}`,
      kind: 'stepApproved',
      userId: work.run.submitterId,
      type: work.type.key,
      number: work.run.number,
      submitterId: work.run.submitterId,
      actorId,
      nextIds,
      nextAny,
      path: runPath(work.run),
    });
  }

  private async eligibleTargets(
    userIds: readonly string[],
    task: TaskRow,
    runOwners: () => Promise<readonly string[]>,
  ): Promise<string[]> {
    const unique = [...new Set(userIds)];
    const owners = await runOwners();
    for (const id of unique) {
      if (owners.includes(id))
        throw new ApprovalError(
          'SELF_APPROVAL',
          'The person who sent the document never approves it.',
          'userIds',
        );
      if (id === task.assigneeId)
        throw new ApprovalError(
          'NOT_ALLOWED',
          'You hold this task already.',
          'userIds',
        );
    }
    const eligible = await this.eligibility(unique);
    const missing = unique.filter((id) => !eligible(id));
    if (missing.length)
      throw new ApprovalError(
        'USER_NOT_FOUND',
        'Someone chosen does not exist or is turned off.',
        'userIds',
      );
    return unique;
  }

  /** The maker and the sender of a run: the two who never decide on it. */
  private submitterOf(runId: string) {
    return async () => {
      const row = await this.database
        .connection()
        .query.selectFrom(APPROVAL_TABLES.runs)
        .selectAll()
        .where('id', '=', runId)
        .executeTakeFirst<Record<string, unknown>>();
      if (!row) return [];
      const run = runOf(row);
      return [run.submitterId, run.state.sentBy ?? run.submitterId];
    };
  }

  /** Thêm người "trước tôi": they give an opinion, Đồng ý or Không đồng ý; my task waits until they all answered. */
  async consult(
    userId: string,
    taskId: string,
    input: { readonly userIds: readonly string[]; readonly comment?: string },
    receipt?: OperationReceipt,
  ): Promise<void> {
    const head = await this.ownTask(userId, taskId);
    const { call, done } = await this.taskCall(
      'consult',
      taskId,
      input,
      receipt,
    );
    if (done) return;
    const targets = await this.eligibleTargets(
      input.userIds,
      head,
      this.submitterOf(head.runId),
    );
    await this.withRun({ ...head, call }, async (work) => {
      const { task, level } = await this.liveTask(work, taskId);
      if (!level.allowAdd || task.kind === 'consult')
        throw new ApprovalError(
          'NOT_ALLOWED',
          'This level does not let you add people.',
        );
      await this.markTask(work, task, 'waiting', input.comment?.trim() || null);
      await this.createTasks(
        work,
        level,
        targets.map((assigneeId) => ({
          assigneeId,
          kind: 'consult',
          parentId: task.id,
          addedById: userId,
        })),
        [],
      );
      await this.recordAction(
        work,
        'approval.consult',
        task,
        { userId },
        {
          userIds: targets,
        },
        input.comment,
      );
    });
  }

  /** The answer of a consultation; the asker's task comes back once every answer is in. */
  async answer(
    userId: string,
    taskId: string,
    input: { readonly agree: boolean; readonly comment?: string },
    receipt?: OperationReceipt,
  ): Promise<void> {
    const head = await this.ownTask(userId, taskId);
    const { call, done } = await this.taskCall(
      'answer',
      taskId,
      input,
      receipt,
    );
    if (done) return;
    await this.withRun({ ...head, call }, async (work) => {
      const { task, level } = await this.liveTask(work, taskId);
      if (task.kind !== 'consult')
        throw new ApprovalError(
          'NOT_ALLOWED',
          'This task is not a consultation.',
        );
      await this.markTask(
        work,
        task,
        input.agree ? 'agreed' : 'disagreed',
        input.comment?.trim() || null,
      );
      const tasks = await this.levelTasks(work, level);
      const waiting = tasks.some(
        (other) =>
          other.parentId === task.parentId &&
          other.kind === 'consult' &&
          other.status === 'pending',
      );
      if (!waiting && task.parentId)
        await work.tx.query
          .updateTable(APPROVAL_TABLES.tasks)
          .set({ status: 'pending' })
          .where('id', '=', task.parentId)
          .where('status', '=', 'waiting')
          .execute();
      await this.recordAction(
        work,
        'approval.answer',
        task,
        { userId },
        {
          agree: input.agree,
        },
        input.comment,
      );
    });
  }

  /** Thêm người "sau tôi": a step right after me in the same level; their turn comes when I approve. */
  async addAfter(
    userId: string,
    taskId: string,
    input: { readonly userId: string },
    receipt?: OperationReceipt,
  ): Promise<void> {
    const head = await this.ownTask(userId, taskId);
    const { call, done } = await this.taskCall(
      'addAfter',
      taskId,
      input,
      receipt,
    );
    if (done) return;
    const [target] = await this.eligibleTargets(
      [input.userId],
      head,
      this.submitterOf(head.runId),
    );
    await this.withRun({ ...head, call }, async (work) => {
      const { task, level } = await this.liveTask(work, taskId);
      if (!level.allowAdd || task.kind === 'consult')
        throw new ApprovalError(
          'NOT_ALLOWED',
          'This level does not let you add people.',
        );
      await this.createTasks(
        work,
        level,
        [
          {
            assigneeId: target,
            kind: 'after',
            parentId: task.id,
            addedById: userId,
            status: 'queued',
          },
        ],
        [],
      );
      await this.recordAction(
        work,
        'approval.addAfter',
        task,
        { userId },
        {
          userId: target,
        },
      );
    });
  }

  /** Thêm người "cùng tôi": they join my groups and decide by each group's mode. */
  async addWith(
    userId: string,
    taskId: string,
    input: { readonly userIds: readonly string[] },
    receipt?: OperationReceipt,
  ): Promise<void> {
    const head = await this.ownTask(userId, taskId);
    const { call, done } = await this.taskCall(
      'addWith',
      taskId,
      input,
      receipt,
    );
    if (done) return;
    const targets = await this.eligibleTargets(
      input.userIds,
      head,
      this.submitterOf(head.runId),
    );
    await this.withRun({ ...head, call }, async (work) => {
      const { task, level } = await this.liveTask(work, taskId);
      if (
        !level.allowAdd ||
        !(MEMBER_KINDS as readonly string[]).includes(task.kind)
      )
        throw new ApprovalError(
          'NOT_ALLOWED',
          'This level does not let you add people.',
        );
      const groups = level.groups.filter(
        (group) => group.status === 'open' && group.members.includes(userId),
      );
      for (const group of groups) {
        let at = group.members.indexOf(userId) + 1;
        for (const target of targets)
          if (!group.members.includes(target))
            group.members.splice(at++, 0, target);
      }
      const tasks = await this.levelTasks(work, level);
      const parallel = groups.some((group) => group.mode !== 'sequential');
      if (parallel)
        await this.createTasks(
          work,
          level,
          targets.map((assigneeId) => ({
            assigneeId,
            kind: 'with',
            addedById: userId,
          })),
          tasks,
        );
      await this.recordAction(
        work,
        'approval.addWith',
        task,
        { userId },
        {
          userIds: targets,
        },
      );
      await this.progress(work);
    });
  }

  /** Chuyển: the task goes to someone else for good; mine reads "Đã chuyển", with who and why. */
  async transfer(
    userId: string,
    taskId: string,
    input: { readonly userId: string; readonly reason: string },
    receipt?: OperationReceipt,
  ): Promise<void> {
    const reason = input.reason?.trim();
    if (!reason)
      throw new ApprovalError('REASON_REQUIRED', 'Give a reason.', 'reason');
    const head = await this.ownTask(userId, taskId);
    const { call, done } = await this.taskCall(
      'transfer',
      taskId,
      input,
      receipt,
    );
    if (done) return;
    const [target] = await this.eligibleTargets(
      [input.userId],
      head,
      this.submitterOf(head.runId),
    );
    await this.withRun({ ...head, call }, async (work) => {
      const { task, level } = await this.liveTask(work, taskId);
      if (
        !level.allowTransfer ||
        !(MEMBER_KINDS as readonly string[]).includes(task.kind)
      )
        throw new ApprovalError(
          'NOT_ALLOWED',
          'This level does not let you transfer.',
        );
      await this.moveTask(work, level, task, target, 'transfer', reason, {
        userId,
      });
      await this.recordAction(
        work,
        'approval.transfer',
        task,
        { userId },
        {
          to: target,
        },
        reason,
      );
      await this.progress(work);
    });
  }

  private async moveTask(
    work: Work,
    level: RunLevel,
    task: TaskRow,
    target: string,
    kind: 'transfer' | 'escalate',
    reason: string | null,
    actor: { readonly userId?: string },
    delegatedFromId?: string,
  ): Promise<void> {
    await this.markTask(work, task, 'transferred', reason);
    const tasks = await this.levelTasks(work, level);
    await this.setStatus(
      work,
      tasks
        .filter(
          (other) =>
            other.parentId === task.id &&
            (OPEN_TASK as readonly string[]).includes(other.status),
        )
        .map((other) => other.id),
      'notNeeded',
    );
    this.replaceMember(level, task.assigneeId, target);
    await this.createTasks(
      work,
      level,
      [
        {
          assigneeId: target,
          kind,
          ...(actor.userId ? { addedById: actor.userId } : {}),
          ...(delegatedFromId ? { delegatedFromId } : {}),
        },
      ],
      tasks.filter((other) => other.id !== task.id),
    );
  }

  /** Cho ý kiến: a note without a decision, in the document's activity. People of its approval only. */
  async comment(
    userId: string,
    typeKey: string,
    recordId: string,
    text: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    const call = receiptCall(receipt, {
      operation: `approval.comment:${typeKey}:${recordId}`,
      input: { comment: text },
    });
    // The caller's view of the record was checked by the route; being involved does not end.
    if (await replayReceipt(this.database.connection(), call)) return;
    const type = this.documentType(typeKey);
    const comment = text.trim();
    if (!comment)
      throw new ApprovalError(
        'REASON_REQUIRED',
        'Write the comment.',
        'comment',
      );
    const connection = this.database.connection();
    const run = await this.latestRun(connection, type.key, recordId);
    const involved =
      run &&
      (isOwn(run, userId) ||
        !!(await connection.query
          .selectFrom(APPROVAL_TABLES.tasks)
          .select(['id'])
          .where('type', '=', type.key)
          .where('recordId', '=', recordId)
          .where('assigneeId', '=', userId)
          .limit(1)
          .executeTakeFirst()));
    if (!run || !involved)
      throw new ApprovalError(
        'NOT_INVOLVED',
        'Only the people of its approval comment here.',
      );
    const event: AuditEventInput = {
      category: 'data',
      action: 'approval.comment',
      objectType: type.key,
      objectId: recordId,
      ...(run.number ? { objectLabel: run.number } : {}),
      reason: comment.slice(0, 500),
      actor: { type: 'user', id: userId },
      changes: { details: { runId: run.id, round: run.round } },
    };
    // The comment is its audit row: under a key, written in the receipt's transaction so a retry writes no second one.
    if (!call) {
      await this.deps.audit()?.recordStandalone(event);
      return;
    }
    // `record` inside a transaction reads the person's units from the organisation snapshot in memory; load it first,
    // as `recordStandalone` does, so the row carries them.
    await this.deps.organization().snapshot();
    await runReceipt(connection, call, async (tx) => {
      await this.deps.audit()?.record(tx, event);
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Delegation (approval.md, "Uỷ quyền duyệt")
  // ---------------------------------------------------------------------------------------------------------------

  async listDelegations(filter: {
    readonly userId?: string;
    readonly includeEnded?: boolean;
  }): Promise<Record<string, unknown>[]> {
    let query = this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.delegations)
      .selectAll()
      .orderBy('startsAt', 'desc')
      .orderBy('id')
      .limit(200);
    if (filter.userId)
      query = query.where((eb) =>
        eb.or([
          eb('fromUserId', '=', filter.userId!),
          eb('toUserId', '=', filter.userId!),
        ]),
      );
    if (!filter.includeEnded)
      query = query
        .where('cancelledAt', 'is', null)
        .where('endsAt', '>', new Date());
    const rows = await query.execute<Record<string, unknown>>();
    const names = await this.names(
      rows.flatMap((row) => [String(row.fromUserId), String(row.toUserId)]),
    );
    const now = Date.now();
    return rows.map((row) => ({
      id: String(row.id),
      fromUserId: String(row.fromUserId),
      fromName: names.get(String(row.fromUserId)) ?? null,
      toUserId: String(row.toUserId),
      toName: names.get(String(row.toUserId)) ?? null,
      startsAt: iso(row.startsAt),
      endsAt: iso(row.endsAt),
      types: (json(row.types) as string[] | null) ?? null,
      typeTitles: ((json(row.types) as string[] | null) ?? []).map(
        (type) => this.deps.registry.get(type)?.title ?? type,
      ),
      moveExisting: bool(row.moveExisting),
      createdById: String(row.createdById),
      startedAt: isoOrNull(row.startedAt),
      cancelledAt: isoOrNull(row.cancelledAt),
      state: row.cancelledAt
        ? 'cancelled'
        : time(row.endsAt) <= now
          ? 'ended'
          : time(row.startsAt) <= now
            ? 'active'
            : 'scheduled',
    }));
  }

  /**
   * "Từ ngày giờ A đến ngày giờ B, việc duyệt của tôi giao cho X", by the person or, with `delegations`, by an
   * administrator for them. Two delegations of one person never overlap. One that starts now starts at once.
   */
  async createDelegation(
    actorId: string,
    input: {
      readonly fromUserId: string;
      readonly toUserId: string;
      readonly startsAt: Date;
      readonly endsAt: Date;
      readonly types?: readonly string[] | null;
      readonly moveExisting?: boolean;
    },
    receipt?: OperationReceipt,
  ): Promise<string> {
    const call = receiptCall(receipt, {
      operation: `approval.delegationCreate:${input.fromUserId}`,
      input,
    });
    // The route checked who may delegate for `fromUserId`; a replay answers the delegation it created.
    const prior = await replayReceipt<string>(this.database.connection(), call);
    if (prior) return prior.data;
    if (input.fromUserId === input.toUserId)
      throw new ApprovalError(
        'DELEGATION_INVALID',
        'Delegate to someone else.',
        'toUserId',
      );
    if (
      Number.isNaN(input.startsAt.getTime()) ||
      Number.isNaN(input.endsAt.getTime()) ||
      input.endsAt <= input.startsAt ||
      input.endsAt.getTime() <= Date.now()
    )
      throw new ApprovalError(
        'DELEGATION_INVALID',
        'It ends after it starts, and in the future.',
        'endsAt',
      );
    for (const key of input.types ?? []) this.documentType(key);
    const eligible = await this.eligibility([input.fromUserId, input.toUserId]);
    if (!eligible(input.toUserId))
      throw new ApprovalError(
        'USER_NOT_FOUND',
        'There is no such person, or they are turned off.',
        'toUserId',
      );
    if (!eligible(input.fromUserId))
      throw new ApprovalError(
        'USER_NOT_FOUND',
        'There is no such person, or they are turned off.',
        'fromUserId',
      );
    const id = randomUUID();
    const created = await transactionUnder(
      this.database.connection(),
      call,
      async (tx) => {
        const overlap = await tx.query
          .selectFrom(APPROVAL_TABLES.delegations)
          .select(['id'])
          .where('fromUserId', '=', input.fromUserId)
          .where('cancelledAt', 'is', null)
          .where('startsAt', '<', input.endsAt)
          .where('endsAt', '>', input.startsAt)
          .limit(1)
          .executeTakeFirst();
        if (overlap)
          throw new ApprovalError(
            'DELEGATION_OVERLAP',
            'Another delegation of this person covers part of that time.',
            'startsAt',
          );
        await tx.query
          .insertInto(APPROVAL_TABLES.delegations)
          .values({
            id,
            fromUserId: input.fromUserId,
            toUserId: input.toUserId,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            types: input.types?.length
              ? JSON.stringify([...input.types])
              : null,
            moveExisting: input.moveExisting ?? false,
            createdById: actorId,
            createdAt: new Date(),
            startedAt: null,
            cancelledAt: null,
          })
          .execute();
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'approval.delegationCreate',
          objectType: 'approval.delegation',
          objectId: id,
          actor: { type: 'user', id: actorId },
          changes: {
            details: {
              fromUserId: input.fromUserId,
              toUserId: input.toUserId,
              startsAt: input.startsAt.toISOString(),
              endsAt: input.endsAt.toISOString(),
              types: input.types ?? null,
              moveExisting: input.moveExisting ?? false,
            },
          },
        });
        return id;
      },
    );
    // Once, on the first execution (a race lost to the same key answers the winner's); the sweep starts one this
    // request did not (`startedAt`).
    if (call?.receipt.replayed) return created;
    if (input.startsAt.getTime() <= Date.now())
      await this.startDelegation(created);
    return created;
  }

  /**
   * What a delegation would do, read-only ("Kết quả" of the drawer): the tasks pending for the person that would move
   * when `moveExisting` is on (the first five and how many in all), and whether it overlaps another delegation of the
   * same person. Nothing is written.
   */
  async previewDelegation(input: {
    readonly fromUserId: string;
    readonly toUserId: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly types?: readonly string[] | null;
  }): Promise<{
    readonly overlap: boolean;
    readonly moving: {
      readonly total: number;
      readonly items: readonly {
        readonly type: string;
        readonly recordId: string;
        readonly number: string | null;
      }[];
    };
  }> {
    if (input.fromUserId === input.toUserId)
      throw new ApprovalError(
        'DELEGATION_INVALID',
        'Delegate to someone else.',
        'toUserId',
      );
    if (
      Number.isNaN(input.startsAt.getTime()) ||
      Number.isNaN(input.endsAt.getTime()) ||
      input.endsAt <= input.startsAt
    )
      throw new ApprovalError(
        'DELEGATION_INVALID',
        'It ends after it starts.',
        'endsAt',
      );
    for (const key of input.types ?? []) this.documentType(key);
    const connection = this.database.connection();
    const overlap = await connection.query
      .selectFrom(APPROVAL_TABLES.delegations)
      .select(['id'])
      .where('fromUserId', '=', input.fromUserId)
      .where('cancelledAt', 'is', null)
      .where('startsAt', '<', input.endsAt)
      .where('endsAt', '>', input.startsAt)
      .limit(1)
      .executeTakeFirst();
    const pending = () => {
      let query = connection.query
        .selectFrom(APPROVAL_TABLES.tasks)
        .where('assigneeId', '=', input.fromUserId)
        .where('status', '=', 'pending')
        .where('kind', 'in', [...MEMBER_KINDS]);
      if (input.types?.length)
        query = query.where('type', 'in', [...input.types]);
      return query;
    };
    const counted = await pending()
      .select((eb) => [eb.fn.countAll().as('count')])
      .executeTakeFirst<{ count: number | string }>();
    const rows = await pending()
      .select(['runId', 'type', 'recordId'])
      .orderBy('createdAt')
      .limit(5)
      .execute<{ runId: string; type: string; recordId: string }>();
    const numbers = new Map<string, string | null>();
    if (rows.length) {
      const runs = await connection.query
        .selectFrom(APPROVAL_TABLES.runs)
        .select(['id', 'number'])
        .where(
          'id',
          'in',
          rows.map((row) => row.runId),
        )
        .execute<{ id: string; number: string | null }>();
      for (const run of runs) numbers.set(run.id, run.number);
    }
    return {
      overlap: Boolean(overlap),
      moving: {
        total: Number(counted?.count ?? 0),
        items: rows.map((row) => ({
          type: row.type,
          recordId: row.recordId,
          number: numbers.get(row.runId) ?? null,
        })),
      },
    };
  }

  async delegation(id: string): Promise<Record<string, unknown> | undefined> {
    return await this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.delegations)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
  }

  /** Ends a delegation now. Tasks it moved stay with X ("Hết hạn uỷ quyền: việc đã chuyển vẫn ở chỗ X"). */
  async cancelDelegation(
    actorId: string,
    id: string,
    receipt?: OperationReceipt,
  ): Promise<void> {
    const call = receiptCall(receipt, {
      operation: `approval.delegationCancel:${id}`,
      input: {},
    });
    // The route checked the delegation is the caller's or that they manage delegations.
    if (await replayReceipt(this.database.connection(), call)) return;
    await transactionUnder(this.database.connection(), call, async (tx) => {
      const result = await tx.query
        .updateTable(APPROVAL_TABLES.delegations)
        .set({ cancelledAt: new Date() })
        .where('id', '=', id)
        .where('cancelledAt', 'is', null)
        .execute();
      if ((result.updatedCount ?? 0) === 0)
        throw new ApprovalError(
          'DELEGATION_NOT_FOUND',
          'This delegation does not exist or ended already.',
        );
      await this.deps.audit()?.record(tx, {
        category: 'admin',
        action: 'approval.delegationCancel',
        objectType: 'approval.delegation',
        objectId: id,
        actor: { type: 'user', id: actorId },
      });
    });
  }

  /**
   * A delegation reaches its start: X is told, and when it says so the tasks pending for the person move to X, each
   * noted "uỷ quyền từ A" and told. Runs once (`startedAt`), from the request that created it or from the sweep.
   */
  async startDelegation(id: string): Promise<void> {
    const connection = this.database.connection();
    const row = await this.delegation(id);
    if (!row || row.startedAt || row.cancelledAt) return;
    const from = String(row.fromUserId);
    const to = String(row.toUserId);
    const notice: NoticeSpec = {
      key: `approval:delegation:${id}`,
      kind: 'delegation',
      userId: to,
      type: '',
      number: null,
      submitterId: from,
      fromId: from,
      start: new Date(iso(row.startsAt)),
      end: new Date(iso(row.endsAt)),
      path: '/inbox?kind=approval&approvalView=pending',
      delegationId: id,
    };
    // The start is claimed once, and X's notice is written with the claim: a crash after it does not lose the notice.
    const outbox = this.deps.outbox;
    const claimed = await connection.transaction(async (tx) => {
      const result = await tx.query
        .updateTable(APPROVAL_TABLES.delegations)
        .set({ startedAt: new Date() })
        .where('id', '=', id)
        .where('startedAt', 'is', null)
        .execute();
      if ((result.updatedCount ?? 0) === 0) return false;
      if (outbox) await this.queue(tx, `approval:delegation:${id}`, [notice]);
      return true;
    });
    if (!claimed) return;
    const types = json(row.types) as string[] | null;
    if (bool(row.moveExisting)) {
      let query = connection.query
        .selectFrom(APPROVAL_TABLES.tasks)
        .selectAll()
        .where('assigneeId', '=', from)
        .where('status', '=', 'pending')
        .where('kind', 'in', [...MEMBER_KINDS]);
      if (types?.length) query = query.where('type', 'in', types);
      const pending = (await query.execute<Record<string, unknown>>()).map(
        taskOf,
      );
      for (const head of pending) {
        await this.withRun(head, async (work) => {
          if (isOwn(work.run, to)) return;
          const { task, level } = await this.liveTask(work, head.id).catch(
            () => ({ task: undefined, level: undefined }),
          );
          if (!task || !level || task.assigneeId !== from) return;
          await this.moveTask(
            work,
            level,
            task,
            to,
            'transfer',
            null,
            {},
            from,
          );
          await this.recordAction(
            work,
            'approval.delegate',
            task,
            {},
            {
              from,
              to,
              delegationId: id,
            },
          );
          await this.progress(work);
        }).catch(() => undefined);
      }
    }
    if (!outbox) await this.deliver([notice]);
  }

  /**
   * Locking an account (build brief, "Đã chốt sau đợt 1"): the pending tasks of `userId` move at once, each to the place
   * `destinationOf` names for its document type (the delegate first, else the head of their unit; the rule is
   * `lockPlan` in `settings-figures/figures.ts`, which the dialog's preview reads too). A task nobody takes stays where
   * it is, and so does one whose new holder sent the document. Each move is one trail row on the document,
   * `approval.lockTransfer`, with the account, who it went to and by which rule. One document's refusal does not stop
   * the others. Read in pages by id, so a task that stays is not read again.
   */
  async transferForLock(input: {
    readonly userId: string;
    readonly actorId?: string;
    readonly destinationOf: (type: string) => {
      readonly kind: 'delegate' | 'head' | 'none';
      readonly userId: string | null;
    };
  }): Promise<{
    readonly moved: number;
    readonly kept: number;
    readonly byDestination: readonly {
      readonly userId: string;
      readonly kind: 'delegate' | 'head';
      readonly count: number;
    }[];
  }> {
    const connection = this.database.connection();
    const tally = new Map<
      string,
      { userId: string; kind: 'delegate' | 'head'; count: number }
    >();
    let moved = 0;
    let kept = 0;
    let after = '';
    for (;;) {
      const page = (
        await connection.query
          .selectFrom(APPROVAL_TABLES.tasks)
          .selectAll()
          .where('assigneeId', '=', input.userId)
          .where('status', '=', 'pending')
          .where('kind', 'in', [...MEMBER_KINDS])
          .where('id', '>', after)
          .orderBy('id')
          .limit(SWEEP_BATCH)
          .execute<Record<string, unknown>>()
      ).map(taskOf);
      if (!page.length) break;
      after = page[page.length - 1].id;
      for (const head of page) {
        const destination = input.destinationOf(head.type);
        const target = destination.userId;
        if (destination.kind === 'none' || !target) {
          kept += 1;
          continue;
        }
        const kind = destination.kind;
        const done = await this.withRun(head, async (work) => {
          if (isOwn(work.run, target)) return false;
          const { task, level } = await this.liveTask(work, head.id).catch(
            () => ({ task: undefined, level: undefined }),
          );
          if (!task || !level || task.assigneeId !== input.userId) return false;
          await this.moveTask(
            work,
            level,
            task,
            target,
            kind === 'delegate' ? 'transfer' : 'escalate',
            null,
            input.actorId ? { userId: input.actorId } : {},
            kind === 'delegate' ? input.userId : undefined,
          );
          await this.recordAction(
            work,
            'approval.lockTransfer',
            task,
            input.actorId ? { userId: input.actorId } : {},
            { from: input.userId, to: target, rule: kind },
          );
          await this.progress(work);
          return true;
        }).catch(() => false);
        if (!done) {
          kept += 1;
          continue;
        }
        moved += 1;
        const key = `${kind}:${target}`;
        const found = tally.get(key) ?? { userId: target, kind, count: 0 };
        found.count += 1;
        tally.set(key, found);
      }
    }
    return { moved, kept, byDestination: [...tally.values()] };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // "Thay hẳn một người" (docs/design/luong-duyet-dag.md, 5.8 and 8; mock 25)
  // ---------------------------------------------------------------------------------------------------------------

  /** The current flows that name `fromUserId` in a "người cụ thể" source, with the diagram as it would become. */
  private async replacementPlan(
    connection: DatabaseConnection,
    fromUserId: string,
    toUserId: string | undefined,
  ): Promise<
    readonly {
      readonly flow: FlowRow;
      readonly steps: readonly {
        readonly node: string;
        readonly title: string;
      }[];
      readonly graph: FlowGraph;
    }[]
  > {
    const flows = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.flows)
        .selectAll()
        .where('archivedAt', 'is', null)
        .limit(2000)
        .execute<Record<string, unknown>>()
    ).map(flowOf);
    const versions = await this.versionsById(
      connection,
      flows.map((flow) => flow.versionId),
    );
    const out: {
      flow: FlowRow;
      steps: { node: string; title: string }[];
      graph: FlowGraph;
    }[] = [];
    for (const flow of flows) {
      const graph = versions.get(flow.versionId)?.graph;
      if (!graph) continue;
      const steps: { node: string; title: string }[] = [];
      const nodes = graph.nodes.map((node) => {
        if (node.kind !== 'step') return node;
        let touched = false;
        const who = node.who.map((source) => {
          if (source.kind !== 'user' || !source.userIds.includes(fromUserId))
            return source;
          touched = true;
          const rest = source.userIds.filter((id) => id !== fromUserId);
          const userIds =
            toUserId && !rest.includes(toUserId) ? [...rest, toUserId] : rest;
          return { ...source, userIds };
        });
        if (!touched) return node;
        steps.push({ node: node.id, title: node.title });
        return { ...node, who };
      });
      if (steps.length) out.push({ flow, steps, graph: { ...graph, nodes } });
    }
    return out;
  }

  /**
   * What "Thay hẳn" would touch (`GET /approvals/admin/replaceApprover/preview`): the steps of the current flows that
   * name the person and the pending tasks they hold, by type. Writes nothing.
   */
  async replacePreview(fromUserId: string): Promise<{
    readonly steps: readonly {
      readonly type: string;
      readonly flowId: string;
      readonly node: string;
      readonly title: string;
    }[];
    readonly tasks: number;
    readonly taskTypes: readonly string[];
    /** Ids of the people who now approve the same types (most pending tasks first, at most twenty): mock 25 "Xếp đầu". */
    readonly peerIds: readonly string[];
  }> {
    const connection = this.database.connection();
    const plan = await this.replacementPlan(connection, fromUserId, undefined);
    const rows = await connection.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select((eb) => ['type', eb.fn.countAll().as('n')])
      .where('assigneeId', '=', fromUserId)
      .where('status', '=', 'pending')
      .where('kind', 'in', [...MEMBER_KINDS])
      .groupBy('type')
      .execute<{ type: string; n: number | string }>();
    const sameTypes = [
      ...new Set([
        ...plan.map(({ flow }) => flow.type),
        ...rows.map((row) => row.type),
      ]),
    ];
    const peers = sameTypes.length
      ? await connection.query
          .selectFrom(APPROVAL_TABLES.tasks)
          .select((eb) => ['assigneeId', eb.fn.countAll().as('n')])
          .where('type', 'in', sameTypes)
          .where('assigneeId', '!=', fromUserId)
          .where('status', '=', 'pending')
          .where('kind', 'in', [...MEMBER_KINDS])
          .groupBy('assigneeId')
          .orderBy('n', 'desc')
          .limit(20)
          .execute<{ assigneeId: string; n: number | string }>()
      : [];
    return {
      steps: plan.flatMap(({ flow, steps }) =>
        steps.map((step) => ({ type: flow.type, flowId: flow.id, ...step })),
      ),
      tasks: rows.reduce((sum, row) => sum + Number(row.n), 0),
      taskTypes: rows.map((row) => row.type).sort(),
      peerIds: peers.map((row) => row.assigneeId),
    };
  }

  /**
   * `POST /approvals/admin/replaceApprover`: the person is replaced by another in every current flow (one transaction;
   * each changed flow gets a new version saved by the actor, so its Nhật ký says who and when) and, with `moveOpen`,
   * their pending tasks go to the new person like a transfer, with a reason. A task whose new holder submitted the
   * document stays where it is (`kept`); one document's refusal never stops the others. Saved diagrams only: a run
   * already open keeps its own snapshot of the flow, so its steps that have not started are not changed.
   */
  async replaceApprover(
    actorId: string,
    input: {
      readonly fromUserId: string;
      readonly toUserId: string;
      readonly moveOpen: boolean;
    },
  ): Promise<{
    readonly flows: number;
    readonly steps: number;
    readonly moved: number;
    readonly kept: number;
  }> {
    if (input.fromUserId === input.toUserId)
      throw new ApprovalError(
        'DELEGATION_INVALID',
        'Pick two different people.',
        'toUserId',
      );
    const users = this.deps.users();
    if (users) {
      const target = await users.list({
        userIds: [input.toUserId],
        pageSize: 1,
        kind: 'person',
      });
      const person = target.items[0];
      if (!person || person.disabledAt)
        throw new ApprovalError(
          'USER_NOT_FOUND',
          'The new approver is not an active account.',
          'toUserId',
        );
    }
    const connection = this.database.connection();
    const plan = await this.replacementPlan(
      connection,
      input.fromUserId,
      input.toUserId,
    );
    let steps = 0;
    await connection.transaction(async (tx) => {
      for (const { flow, graph, steps: changed } of plan) {
        const version = flow.version + 1;
        const versionId = await this.insertVersion(
          tx,
          flow.id,
          version,
          flow.title,
          graph,
          actorId,
        );
        const updated = await tx.query
          .updateTable(APPROVAL_TABLES.flows)
          .set({ version, versionId, updatedAt: new Date() })
          .where('id', '=', flow.id)
          .where('version', '=', flow.version)
          .execute();
        if ((updated.updatedCount ?? 1) === 0)
          throw new ApprovalError(
            'FLOW_CONFLICT',
            'The flow was changed meanwhile. Try again.',
          );
        steps += changed.length;
        await this.flowAudit(
          tx,
          'approval.flowUpdate',
          { id: flow.id, title: flow.title, type: flow.type },
          actorId,
          {
            details: {
              version,
              previous: flow.version,
              steps: stepCount(graph),
              replacedApprover: {
                from: input.fromUserId,
                to: input.toUserId,
                nodes: changed.map((step) => step.node),
              },
            },
          },
        );
      }
    });
    let moved = 0;
    let kept = 0;
    if (input.moveOpen) {
      let after = '';
      for (;;) {
        const page = (
          await connection.query
            .selectFrom(APPROVAL_TABLES.tasks)
            .selectAll()
            .where('assigneeId', '=', input.fromUserId)
            .where('status', '=', 'pending')
            .where('kind', 'in', [...MEMBER_KINDS])
            .where('id', '>', after)
            .orderBy('id')
            .limit(SWEEP_BATCH)
            .execute<Record<string, unknown>>()
        ).map(taskOf);
        if (!page.length) break;
        after = page[page.length - 1].id;
        for (const head of page) {
          const done = await this.withRun(head, async (work) => {
            if (isOwn(work.run, input.toUserId)) return false;
            const live = await this.liveTask(work, head.id).catch(
              () => undefined,
            );
            if (!live || live.task.assigneeId !== input.fromUserId)
              return false;
            await this.moveTask(
              work,
              live.level,
              live.task,
              input.toUserId,
              'transfer',
              REPLACE_REASON,
              { userId: actorId },
            );
            await this.recordAction(
              work,
              'approval.transfer',
              live.task,
              { userId: actorId },
              { to: input.toUserId, replaced: true },
              REPLACE_REASON,
            );
            await this.progress(work);
            return true;
          }).catch(() => false);
          if (done) moved += 1;
          else kept += 1;
        }
      }
    }
    return { flows: plan.length, steps, moved, kept };
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The sweep: reminders, deadlines, unsent notices, delegations starting (every minute, 500 at a time)
  // ---------------------------------------------------------------------------------------------------------------

  async sweep(now = new Date()): Promise<{
    readonly reminded: number;
    readonly overdue: number;
    readonly resent: number;
    readonly delegations: number;
  }> {
    const connection = this.database.connection();
    const remind = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.tasks)
        .selectAll()
        .where('status', '=', 'pending')
        .where('remindAt', '<=', now)
        .where('remindedAt', 'is', null)
        .orderBy('remindAt')
        .limit(SWEEP_BATCH)
        .execute<Record<string, unknown>>()
    ).map(taskOf);
    const reminders: NoticeSpec[] = [];
    if (remind.length) {
      const runs = await this.runsById(remind.map((task) => task.runId));
      await connection.transaction(async (tx) => {
        await tx.query
          .updateTable(APPROVAL_TABLES.tasks)
          .set({ remindedAt: now })
          .where(
            'id',
            'in',
            remind.map((task) => task.id),
          )
          .where('remindedAt', 'is', null)
          .execute();
        for (const task of remind) {
          const run = runs.get(task.runId);
          if (!run) continue;
          reminders.push({
            key: `approval:task:${task.id}:remind`,
            kind: 'reminder',
            userId: task.assigneeId,
            type: task.type,
            number: run.number,
            submitterId: run.submitterId,
            path: taskPath(task.id),
            taskId: task.id,
          });
          await this.deps.audit()?.record(tx, {
            category: 'data',
            action: 'approval.remind',
            objectType: task.type,
            objectId: task.recordId,
            ...(run.number ? { objectLabel: run.number } : {}),
            actor: { type: 'system' },
            changes: {
              details: {
                runId: run.id,
                taskId: task.id,
                userId: task.assigneeId,
              },
            },
          });
        }
        // With the reminder marks: a crash after this commit no longer loses a reminder.
        if (this.deps.outbox)
          await this.queue(tx, 'approval:remind', reminders);
      });
      if (!this.deps.outbox) await this.deliver(reminders);
    }

    const due = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.tasks)
        .selectAll()
        .where('status', '=', 'pending')
        .where('dueAt', '<=', now)
        .where('overdueHandledAt', 'is', null)
        .orderBy('dueAt')
        .limit(SWEEP_BATCH)
        .execute<Record<string, unknown>>()
    ).map(taskOf);
    if (due.length) {
      const snapshot = await this.deps.organization().snapshot();
      for (const task of due)
        await this.overdue(task, snapshot, now).catch(() => undefined);
    }

    const unsent = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.tasks)
        .selectAll()
        .where('status', '=', 'pending')
        .where('notifiedAt', 'is', null)
        .where('createdAt', '<=', new Date(now.getTime() - RESEND_AFTER_MS))
        .limit(SWEEP_BATCH)
        .execute<Record<string, unknown>>()
    ).map(taskOf);
    const ended = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.runs)
        .selectAll()
        .where('status', 'in', ['approved', 'returned'])
        .where('notifiedAt', 'is', null)
        .where('endedAt', '<=', new Date(now.getTime() - RESEND_AFTER_MS))
        .limit(SWEEP_BATCH)
        .execute<Record<string, unknown>>()
    ).map(runOf);
    const resend: NoticeSpec[] = [];
    /** The run each notice is about, for the outbox check below. */
    const runOfNotice = new Map<string, string>();
    if (unsent.length) {
      const runs = await this.runsById(unsent.map((task) => task.runId));
      for (const task of unsent) {
        const run = runs.get(task.runId);
        if (!run) continue;
        resend.push({
          key: `approval:task:${task.id}`,
          kind:
            task.kind === 'consult'
              ? 'consulted'
              : task.kind === 'original'
                ? 'assigned'
                : 'forwarded',
          userId: task.assigneeId,
          type: task.type,
          number: run.number,
          submitterId: run.submitterId,
          ...(task.addedById ? { actorId: task.addedById } : {}),
          ...(task.delegatedFromId ? { fromId: task.delegatedFromId } : {}),
          path: taskPath(task.id),
          taskId: task.id,
        });
        runOfNotice.set(`approval:task:${task.id}`, run.id);
      }
    }
    for (const run of ended) {
      const last =
        run.status === 'approved'
          ? await connection.query
              .selectFrom(APPROVAL_TABLES.tasks)
              .select(['assigneeId'])
              .where('runId', '=', run.id)
              .where('status', '=', 'approved')
              .where('auto', 'is', null)
              .orderBy('decidedAt', 'desc')
              .limit(1)
              .executeTakeFirst<{ assigneeId: string }>()
          : undefined;
      resend.push({
        ...(last ? { actorId: String(last.assigneeId) } : {}),
        key: `approval:run:${run.id}:${run.status}`,
        kind: run.status === 'approved' ? 'approved' : 'returned',
        userId: run.submitterId,
        type: run.type,
        number: run.number,
        submitterId: run.submitterId,
        path: runPath(run, run.status === 'approved' ? 'approved' : 'returned'),
        runId: run.id,
      });
    }
    // A run whose notices are still in the outbox is left to its job, so the two never send at once.
    const scopeOf = (spec: NoticeSpec) =>
      `approval:run:${spec.runId ?? runOfNotice.get(spec.key) ?? ''}`;
    const waiting =
      this.deps.outbox && resend.length
        ? await this.deps.outbox.pendingScopes(resend.map(scopeOf))
        : new Set<string>();
    const resendNow = resend.filter((spec) => !waiting.has(scopeOf(spec)));
    if (resendNow.length) await this.deliver(resendNow);

    const starting = await connection.query
      .selectFrom(APPROVAL_TABLES.delegations)
      .select(['id'])
      .where('startedAt', 'is', null)
      .where('cancelledAt', 'is', null)
      .where('startsAt', '<=', now)
      .where('endsAt', '>', now)
      .limit(SWEEP_BATCH)
      .execute<{ id: string }>();
    for (const row of starting)
      await this.startDelegation(String(row.id)).catch(() => undefined);
    return {
      reminded: remind.length,
      overdue: due.length,
      resent: resendNow.length,
      delegations: starting.length,
    };
  }

  private async runsById(ids: readonly string[]): Promise<Map<string, RunRow>> {
    const result = new Map<string, RunRow>();
    const unique = [...new Set(ids)];
    for (let at = 0; at < unique.length; at += SWEEP_BATCH) {
      const rows = await this.database
        .connection()
        .query.selectFrom(APPROVAL_TABLES.runs)
        .selectAll()
        .where('id', 'in', unique.slice(at, at + SWEEP_BATCH))
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const run = runOf(row);
        result.set(run.id, run);
      }
    }
    return result;
  }

  /** "Quá M giờ thì làm một trong bốn việc": nothing, the approver's head, approve, or reject. */
  private async overdue(
    head: TaskRow,
    snapshot: OrgSnapshot,
    now: Date,
  ): Promise<void> {
    // The head of the approver's main unit, read before the transaction (organization.md, "Cấp trên").
    const unit = primaryUnitOf(snapshot, head.assigneeId);
    const [superior] = unit
      ? headAtLevel(snapshot, unit, 1, head.assigneeId)
      : [];
    const eligible = superior
      ? await this.eligibility([superior])
      : () => false;
    await this.withRun(head, async (work) => {
      const { task, level } = await this.liveTask(work, head.id);
      if (task.overdueHandledAt || time(task.dueAt) > now.getTime()) return;
      await work.tx.query
        .updateTable(APPROVAL_TABLES.tasks)
        .set({ overdueHandledAt: now })
        .where('id', '=', task.id)
        .execute();
      const action = level.onOverdue;
      if (action === 'approve')
        await this.decide(
          work,
          task,
          'approved',
          null,
          {},
          undefined,
          'overdue',
        );
      else if (action === 'reject')
        await this.decide(
          work,
          task,
          'rejected',
          null,
          {},
          undefined,
          'overdue',
        );
      else if (
        action === 'escalate' &&
        superior &&
        !isOwn(work.run, superior) &&
        eligible(superior)
      ) {
        await this.moveTask(work, level, task, superior, 'escalate', null, {});
        await this.recordAction(
          work,
          'approval.escalate',
          task,
          {},
          {
            to: superior,
          },
        );
        await this.progress(work);
      } else
        await this.recordAction(
          work,
          'approval.overdue',
          task,
          {},
          {
            action,
          },
        );
    });
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Notices
  // ---------------------------------------------------------------------------------------------------------------

  private async names(ids: readonly string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const users = this.deps.users();
    const unique = [...new Set(ids.filter(Boolean))];
    if (!users || !unique.length) return result;
    for (let at = 0; at < unique.length; at += 100) {
      const page = await users.list({
        userIds: unique.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page.items) result.set(user.id, user.name);
    }
    return result;
  }

  /** Builds the notices' text (names, the type's title) and hands them over; marks what was accepted as sent. */
  private async deliver(specs: readonly NoticeSpec[]): Promise<string[]> {
    if (!specs.length) return [];
    const notifier = this.deps.notifier;
    const names = await this.names(
      specs.flatMap((spec) => [
        spec.submitterId,
        spec.actorId ?? '',
        spec.fromId ?? '',
        ...(spec.nextIds ?? []),
      ]),
    );
    const titles = new Map<string, string>();
    const keyOf = (spec: NoticeSpec): string =>
      titleKeyFor(
        this.deps.registry.get(spec.type)?.title ?? spec.type,
        spec.number,
      );
    for (const spec of specs)
      if (spec.type && !titles.has(keyOf(spec))) {
        const type = this.deps.registry.get(spec.type);
        titles.set(
          keyOf(spec),
          type ? await notifier.typeTitle(keyOf(spec), type.key) : spec.type,
        );
      }
    const words = await notifier.plainTranslator();
    /** At most two names, then how many more; "hoặc" when any one of them is enough. */
    const nextNames = (list: readonly string[], any: boolean): string => {
      const join = any ? 'either' : 'both';
      if (list.length < 2) return list.join('');
      if (list.length === 2)
        return words(`approval.notices.${join}`, {
          first: list[0],
          second: list[1],
        });
      return words(`approval.notices.${any ? 'orMore' : 'andMore'}`, {
        names: list.slice(0, 2).join(', '),
        count: String(list.length - 2),
      });
    };
    const notices: Notice[] = specs.map((spec) => ({
      key: spec.key,
      kind: spec.kind,
      userId: spec.userId,
      path: spec.path,
      ...(spec.taskId ? { taskId: spec.taskId } : {}),
      variables: {
        type: titles.get(keyOf(spec)) ?? spec.type,
        number: spec.number ?? '',
        submitter: names.get(spec.submitterId) ?? '',
        ...(spec.actorId ? { actor: names.get(spec.actorId) ?? '' } : {}),
        ...(spec.fromId ? { from: names.get(spec.fromId) ?? '' } : {}),
        ...(spec.nextIds
          ? {
              next: nextNames(
                spec.nextIds.map((id) => names.get(id) ?? ''),
                spec.nextAny === true,
              ),
            }
          : {}),
        ...(spec.start
          ? { start: formatTime(spec.start, notifier.locale) }
          : {}),
        ...(spec.end ? { end: formatTime(spec.end, notifier.locale) } : {}),
      },
    }));
    const delivered = new Set(await notifier.deliver(notices));
    const now = new Date();
    const taskIds = specs
      .filter(
        (spec) =>
          spec.taskId &&
          delivered.has(spec.key) &&
          spec.key === `approval:task:${spec.taskId}`,
      )
      .map((spec) => spec.taskId!);
    const runIds = specs
      .filter((spec) => spec.runId && delivered.has(spec.key))
      .map((spec) => spec.runId!);
    const connection = this.database.connection();
    if (taskIds.length)
      await connection.query
        .updateTable(APPROVAL_TABLES.tasks)
        .set({ notifiedAt: now })
        .where('id', 'in', taskIds)
        .execute();
    if (runIds.length)
      await connection.query
        .updateTable(APPROVAL_TABLES.runs)
        .set({ notifiedAt: now })
        .where('id', 'in', runIds)
        .execute();
    return [...delivered];
  }

  /** The web push hook: a task notice is pushed only while the task is still the recipient's to decide. */
  async stillPending(taskId: string, userId: string): Promise<boolean> {
    const task = await this.taskHead(taskId);
    return !!task && task.assigneeId === userId && task.status === 'pending';
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Views (the Inbox's "Việc duyệt", the "Tiến trình duyệt" block)
  // ---------------------------------------------------------------------------------------------------------------

  /** `[]` when nothing is switched off; a type column is compared with it. */
  private async closedTypes(): Promise<string[]> {
    return [...((await this.deps.closedTypes?.()) ?? [])];
  }

  /** The number on the Inbox icon: one indexed count of the person's pending tasks. */
  async pendingCount(userId: string): Promise<number> {
    const closed = await this.closedTypes();
    let statement = this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.tasks)
      .select((eb) => [eb.fn.countAll().as('count')])
      .where('assigneeId', '=', userId)
      .where('status', '=', 'pending');
    if (closed.length) statement = statement.where('type', 'not in', closed);
    const row = await statement.executeTakeFirst<{ count: number | string }>();
    return Number(row?.count ?? 0);
  }

  /** Whether the person has ever been given an approval task: the home page shows the tab of approvals to those who have. */
  async everAssigned(userId: string): Promise<boolean> {
    const row = await this.database
      .connection()
      .query.selectFrom(APPROVAL_TABLES.tasks)
      .select('id')
      .where('assigneeId', '=', userId)
      .limit(1)
      .executeTakeFirst();
    return !!row;
  }

  /** How many tasks wait for the person and since when the oldest one has (the home page's first row). */
  async pendingSince(
    userId: string,
  ): Promise<{ count: number; oldest: string | null }> {
    const connection = this.database.connection();
    const count = await this.pendingCount(userId);
    if (!count) return { count, oldest: null };
    const closed = await this.closedTypes();
    let oldest = connection.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select('createdAt')
      .where('assigneeId', '=', userId)
      .where('status', '=', 'pending');
    if (closed.length) oldest = oldest.where('type', 'not in', closed);
    const first = await oldest
      .orderBy('createdAt', 'asc')
      .limit(1)
      .executeTakeFirst<{ createdAt: unknown }>();
    return { count, oldest: isoOrNull(first?.createdAt) };
  }

  /**
   * "Chờ tôi duyệt" (pending), "Tôi đã xử lý" (handled) and "Tôi đã gửi" (submitted), newest first, filtered by type
   * and by overdue. `cursor` is the opaque `meta.nextCursor` of the page before.
   */
  async inbox(
    userId: string,
    input: {
      readonly view: 'pending' | 'handled' | 'submitted';
      readonly type?: string;
      readonly overdue?: boolean;
      readonly limit?: number;
      readonly cursor?: string;
    },
    seesTotal: (type: string) => Promise<boolean> = async () => false,
  ): Promise<{
    items: Record<string, unknown>[];
    nextCursor: string | null;
  }> {
    const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
    const connection = this.database.connection();
    const now = new Date();
    const after = input.cursor ? decodeCursor(input.cursor) : undefined;
    const closed = await this.closedTypes();
    if (input.view === 'submitted') {
      let query = connection.query
        .selectFrom(APPROVAL_TABLES.runs)
        .selectAll()
        .where('submitterId', '=', userId)
        .orderBy('submittedAt', 'desc')
        .orderBy('id', 'desc')
        .limit(limit + 1);
      if (input.type) query = query.where('type', '=', input.type);
      if (closed.length) query = query.where('type', 'not in', closed);
      if (after)
        query = query.where((eb) =>
          eb.or([
            eb('submittedAt', '<', after.at),
            eb.and([eb('submittedAt', '=', after.at), eb('id', '<', after.id)]),
          ]),
        );
      const runs = (await query.execute<Record<string, unknown>>()).map(runOf);
      const page = runs.slice(0, limit);
      const pending = page.filter((run) => run.status === 'running');
      const shown = await this.shownWith(page);
      return {
        items: page.map((run) => ({
          ...shown(run),
          runId: run.id,
          type: run.type,
          typeTitle: titleKeyFor(
            this.deps.registry.get(run.type)?.title ?? run.type,
            run.number,
          ),
          recordId: run.recordId,
          number: run.number,
          round: run.round,
          flowTitle: run.flowTitle,
          status: run.status,
          level:
            run.level === null
              ? null
              : {
                  index: run.level,
                  title: run.state.levels[run.level]?.title ?? null,
                },
          // Every step waiting now: a parallel node waits for several at once.
          active: (run.active ?? (run.level === null ? [] : [run.level])).map(
            (index) => ({
              index,
              title: run.state.levels[index]?.title ?? null,
            }),
          ),
          submittedAt: run.submittedAt,
          endedAt: isoOrNull(run.endedAt),
          waiting: pending.includes(run),
        })),
        nextCursor:
          runs.length > limit
            ? encodeCursor(page.at(-1)!.submittedAt, page.at(-1)!.id)
            : null,
      };
    }
    const handled = input.view === 'handled';
    const order = handled ? 'decidedAt' : 'createdAt';
    let query = connection.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .selectAll()
      .where('assigneeId', '=', userId)
      .orderBy(order, 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1);
    query = handled
      ? query
          .where('status', 'in', [
            'approved',
            'rejected',
            'transferred',
            'agreed',
            'disagreed',
          ])
          .where('auto', 'is', null)
      : query.where('status', '=', 'pending');
    if (input.type) query = query.where('type', '=', input.type);
    if (closed.length) query = query.where('type', 'not in', closed);
    if (input.overdue) query = query.where('dueAt', '<', now);
    if (after)
      query = query.where((eb) =>
        eb.or([
          eb(order, '<', after.at),
          eb.and([eb(order, '=', after.at), eb('id', '<', after.id)]),
        ]),
      );
    const tasks = (await query.execute<Record<string, unknown>>()).map(taskOf);
    const page = tasks.slice(0, limit);
    const runs = await this.runsById(page.map((task) => task.runId));
    const shown = await this.shownWith([...runs.values()]);
    const names = await this.names([
      ...[...runs.values()].map((run) => run.submitterId),
      ...page.flatMap((task) => [
        task.delegatedFromId ?? '',
        task.addedById ?? '',
      ]),
    ]);
    const amounts = await this.amounts(page);
    // What waits for me carries its amount; of what I already dealt with, only the types whose money I may see.
    if (input.view === 'handled')
      for (const task of page)
        if (!(await seesTotal(task.type))) amounts.delete(task.recordId);
    return {
      items: page.map((task) => {
        const run = runs.get(task.runId);
        const level = run?.state.levels[task.level];
        return {
          ...(run ? shown(run) : {}),
          taskId: task.id,
          kind: task.kind,
          status: task.status,
          type: task.type,
          typeTitle: titleKeyFor(
            this.deps.registry.get(task.type)?.title ?? task.type,
            run?.number,
          ),
          recordId: task.recordId,
          number: run?.number ?? null,
          round: run?.round ?? null,
          runStatus: run?.status ?? null,
          level: level
            ? {
                index: level.index,
                title: level.title,
                returnTo: level.returnTo,
              }
            : null,
          submitter: run
            ? { id: run.submitterId, name: names.get(run.submitterId) ?? null }
            : null,
          delegatedFrom: task.delegatedFromId
            ? {
                id: task.delegatedFromId,
                name: names.get(task.delegatedFromId) ?? null,
              }
            : null,
          addedBy: task.addedById
            ? { id: task.addedById, name: names.get(task.addedById) ?? null }
            : null,
          comment: task.comment,
          amount: amounts.get(task.recordId) ?? null,
          dueAt: isoOrNull(task.dueAt),
          overdue:
            task.status === 'pending' &&
            task.dueAt !== null &&
            time(task.dueAt) < now.getTime(),
          createdAt: iso(task.createdAt),
          decidedAt: isoOrNull(task.decidedAt),
        };
      }),
      nextCursor:
        tasks.length > limit
          ? encodeCursor(iso(page.at(-1)![order]), page.at(-1)!.id)
          : null,
    };
  }

  /**
   * What a row of "Công việc › Duyệt" shows beside its task: who the document is with (customer, supplier, else the
   * unit) and the way it goes, the sender first, then each step with the first person of it. One query per document
   * type, one for the unit names, one for the people.
   */
  private async shownWith(
    runs: readonly RunRow[],
  ): Promise<(run: RunRow) => Record<string, unknown>> {
    const byType = new Map<string, string[]>();
    for (const run of runs)
      byType.set(run.type, [...(byType.get(run.type) ?? []), run.recordId]);
    const parties = new Map<string, { party?: string; unitId?: string }>();
    for (const [key, ids] of byType) {
      const type = this.deps.registry.get(key);
      if (!type) continue;
      const fields = ['customerName', 'supplierName', 'unitId'].filter(
        (field) => field in type.fields,
      );
      if (!fields.length) continue;
      const rows = await this.database
        .connection()
        .query.selectFrom(type.collection)
        .select(['id', ...fields])
        .where('id', 'in', [...new Set(ids)])
        .execute<Record<string, unknown>>();
      for (const row of rows) {
        const party = (row.customerName || row.supplierName) as string | null;
        const unitId = row.unitId as string | null;
        parties.set(row.id as string, {
          ...(party ? { party } : {}),
          ...(unitId ? { unitId } : {}),
        });
      }
    }
    const snapshot = await this.deps.organization().snapshot();
    const people = await this.names(
      runs.flatMap((run) => [
        run.submitterId,
        ...run.state.levels.flatMap((level) =>
          level.groups.flatMap((group) => group.members),
        ),
      ]),
    );
    const person = (id: string) => ({ id, name: people.get(id) ?? null });
    return (run) => {
      const found = parties.get(run.recordId);
      return {
        party:
          found?.party ??
          (found?.unitId
            ? (snapshot.units.get(found.unitId)?.title ?? null)
            : null),
        steps: [
          { status: 'done', who: person(run.submitterId), more: 0 },
          ...run.state.levels
            .filter((level) => level.status !== 'skipped')
            .map((level) => {
              const members = level.groups.flatMap((group) => group.members);
              return {
                status:
                  level.status === 'passed' || level.status === 'carried'
                    ? 'done'
                    : level.status === 'active'
                      ? 'current'
                      : level.status === 'rejected'
                        ? 'rejected'
                        : 'later',
                who: members[0] ? person(members[0]) : null,
                more: Math.max(members.length - 1, 0),
              };
            }),
        ],
      };
    };
  }

  /**
   * The amount of the documents of these tasks, by record id (the Inbox's amount chip and batch total): one query per
   * document type on the page, never one per task. A type without an amount field, or a record that is gone, has none.
   */
  private async amounts(
    tasks: readonly { readonly type: string; readonly recordId: string }[],
  ): Promise<Map<string, number>> {
    const byType = new Map<string, string[]>();
    for (const task of tasks)
      byType.set(task.type, [...(byType.get(task.type) ?? []), task.recordId]);
    const found = new Map<string, number>();
    for (const [key, ids] of byType) {
      const type = this.deps.registry.get(key);
      const field = type?.kind === 'document' ? moneyFieldOf(type) : null;
      if (!type || !field) continue;
      try {
        const rows = await this.database
          .connection()
          .query.selectFrom(type.collection)
          .select(['id', field])
          .where('id', 'in', [...new Set(ids)])
          .execute<Record<string, unknown>>();
        for (const row of rows) {
          const value = Number(row[field]);
          if (row[field] !== null && Number.isFinite(value))
            found.set(String(row.id), value);
        }
      } catch {
        // A table that cannot be read leaves its rows without an amount; the list still opens.
      }
    }
    return found;
  }

  /**
   * What my inbox says about the tasks that no longer wait for me (approval.md, "Thông báo"): read from the task and
   * its run when the list is read, so messages sent before read right too. A task still waiting is not in the answer.
   */
  async finishedNotices(
    userId: string,
    taskIds: readonly string[],
  ): Promise<Map<string, { title: string; body: string }>> {
    const result = new Map<string, { title: string; body: string }>();
    const tasks: TaskRow[] = [];
    const unique = [...new Set(taskIds)];
    for (let at = 0; at < unique.length; at += SWEEP_BATCH) {
      const rows = await this.database
        .connection()
        .query.selectFrom(APPROVAL_TABLES.tasks)
        .selectAll()
        .where('id', 'in', unique.slice(at, at + SWEEP_BATCH))
        .where('assigneeId', '=', userId)
        .where('status', '!=', 'pending')
        .execute<Record<string, unknown>>();
      tasks.push(...rows.map(taskOf));
    }
    if (!tasks.length) return result;
    const runIds = [...new Set(tasks.map((task) => task.runId))];
    const runs = await this.runsById(runIds);
    // Who approved the level for me, the latest first.
    const others: TaskRow[] = [];
    for (let at = 0; at < runIds.length; at += SWEEP_BATCH) {
      const rows = await this.database
        .connection()
        .query.selectFrom(APPROVAL_TABLES.tasks)
        .selectAll()
        .where('runId', 'in', runIds.slice(at, at + SWEEP_BATCH))
        .where('status', '=', 'approved')
        .where('kind', '!=', 'consulted')
        .orderBy('decidedAt', 'desc')
        .execute<Record<string, unknown>>();
      others.push(...rows.map(taskOf));
    }
    const names = await this.names(others.map((task) => task.assigneeId));
    const t = await this.deps.notifier.translator();
    const types = new Map<string, string>();
    for (const task of tasks) {
      const run = runs.get(task.runId);
      const type = this.deps.registry.get(task.type);
      if (!run || type?.kind !== 'document') continue;
      const titleKey = titleKeyFor(type.title, run.number);
      let typeTitle = types.get(titleKey);
      if (typeTitle === undefined) {
        typeTitle = await this.deps.notifier.typeTitle(titleKey, type.key);
        types.set(titleKey, typeTitle);
      }
      const other = others.find(
        (row) =>
          row.runId === task.runId &&
          row.level === task.level &&
          row.pass === task.pass &&
          row.assigneeId !== userId,
      );
      const [word, name] =
        task.status === 'approved' || task.status === 'rejected'
          ? [
              task.auto
                ? 'auto'
                : task.kind === 'consulted'
                  ? 'consulted'
                  : task.status === 'approved'
                    ? 'approved'
                    : 'returned',
              '',
            ]
          : run.status === 'returned'
            ? ['returned', '']
            : run.status === 'withdrawn'
              ? ['withdrawn', '']
              : run.status === 'cancelled'
                ? ['cancelled', '']
                : other && names.get(other.assigneeId)
                  ? ['other', names.get(other.assigneeId)!]
                  : ['gone', ''];
      result.set(task.id, {
        title: `${typeTitle} ${run.number ?? ''}`.trim(),
        body: t(`approval.notices.done.${word}`, { name }),
      });
    }
    return result;
  }

  /** One of my tasks with what I may do on it now; the document itself is read by the route, as me. */
  async task(userId: string, taskId: string): Promise<Record<string, unknown>> {
    const task = await this.ownTask(userId, taskId);
    const run = (await this.runsById([task.runId])).get(task.runId)!;
    const level = run.state.levels[task.level];
    const live =
      run.status === 'running' &&
      level?.status === 'active' &&
      level.pass === task.pass;
    const pending = live && task.status === 'pending';
    const member = (MEMBER_KINDS as readonly string[]).includes(task.kind);
    const names = await this.names(
      [run.submitterId, task.delegatedFromId, task.addedById].filter(
        (id): id is string => Boolean(id),
      ),
    );
    const person = (id: string | null) =>
      id ? { id, name: names.get(id) ?? null } : null;
    // Asked again before "Duyệt" of whoever may pass the limit.
    const overCredit =
      pending && task.type === 'salesOrder' && this.deps.credit
        ? (await this.deps.credit.holders()).ids.has(userId)
          ? await this.deps.credit.over(task.recordId)
          : undefined
        : undefined;
    return {
      ...(overCredit ? { overCredit } : {}),
      taskId: task.id,
      runId: run.id,
      type: task.type,
      typeTitle: titleKeyFor(this.documentType(task.type).title, run.number),
      round: run.round,
      submitter: person(run.submitterId),
      submittedAt: run.submittedAt,
      delegatedFrom: person(task.delegatedFromId),
      addedBy: person(task.addedById),
      decidedAt: isoOrNull(task.decidedAt),
      recordId: task.recordId,
      number: run.number,
      kind: task.kind,
      status: task.status,
      comment: task.comment,
      dueAt: isoOrNull(task.dueAt),
      level: level
        ? {
            index: level.index,
            title: level.title,
            returnTo: level.returnTo,
            allowAdd: level.allowAdd,
            allowTransfer: level.allowTransfer,
          }
        : null,
      actions: {
        approve: pending && task.kind !== 'consult',
        reject: pending && task.kind !== 'consult',
        answer: pending && task.kind === 'consult',
        consult: pending && !!level?.allowAdd && task.kind !== 'consult',
        addAfter: pending && !!level?.allowAdd && task.kind !== 'consult',
        addWith: pending && !!level?.allowAdd && member,
        transfer: pending && !!level?.allowTransfer && member,
      },
      // The levels a rejecter set to "chọn cấp" may send it back to.
      returnTargets:
        pending && level?.returnTo === 'choose'
          ? run.state.levels
              .filter(
                (other) =>
                  ancestors(run.state.levels, level.index).has(other.index) &&
                  (other.status === 'passed' || other.status === 'carried'),
              )
              .map((other) => ({ index: other.index, title: other.title }))
          : [],
    };
  }

  /** Whether the person holds or held a task on a document, or sent it: the progress block needs no other right. */
  async involved(
    userId: string,
    typeKey: string,
    recordId: string,
  ): Promise<boolean> {
    const connection = this.database.connection();
    const task = await connection.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select(['id'])
      .where('type', '=', typeKey)
      .where('recordId', '=', recordId)
      .where('assigneeId', '=', userId)
      .limit(1)
      .executeTakeFirst();
    return !!task;
  }

  /**
   * "Tiến trình duyệt": every round of a document, newest first, each level with its groups, every person with their
   * result and time, and the skipped levels with why. The caller checked the person may view the document.
   */
  /**
   * The approval facts a record page needs before drawing (phase 11, RecordPage): whether the document was ever sent
   * (`hasRuns`, so the "Tiến trình duyệt" block can stay hidden), and the caller's own pending task on its running round
   * (`taskId`, so the header offers Duyệt and Từ chối in place of the main button). Two indexed reads.
   */
  async documentSummary(
    userId: string,
    typeKey: string,
    recordId: string,
  ): Promise<{ readonly hasRuns: boolean; readonly taskId: string | null }> {
    const connection = this.database.connection();
    const run = await connection.query
      .selectFrom(APPROVAL_TABLES.runs)
      .select(['id', 'status'])
      .where('type', '=', typeKey)
      .where('recordId', '=', recordId)
      .orderBy('round', 'desc')
      .limit(1)
      .executeTakeFirst<{ id: string; status: string }>();
    if (!run) return { hasRuns: false, taskId: null };
    if (run.status !== 'running') return { hasRuns: true, taskId: null };
    const task = await connection.query
      .selectFrom(APPROVAL_TABLES.tasks)
      .select(['id'])
      .where('runId', '=', run.id)
      .where('assigneeId', '=', userId)
      .where('status', '=', 'pending')
      .orderBy('createdAt')
      .limit(1)
      .executeTakeFirst<{ id: string }>();
    return { hasRuns: true, taskId: task?.id ?? null };
  }

  async documentProgress(
    typeKey: string,
    recordId: string,
  ): Promise<Record<string, unknown>[]> {
    const connection = this.database.connection();
    const runs = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.runs)
        .selectAll()
        .where('type', '=', typeKey)
        .where('recordId', '=', recordId)
        .orderBy('round', 'desc')
        .execute<Record<string, unknown>>()
    ).map(runOf);
    if (!runs.length) return [];
    const tasks = (
      await connection.query
        .selectFrom(APPROVAL_TABLES.tasks)
        .selectAll()
        .where(
          'runId',
          'in',
          runs.map((run) => run.id),
        )
        .orderBy('createdAt')
        .orderBy('id')
        .execute<Record<string, unknown>>()
    ).map(taskOf);
    const names = await this.names([
      ...runs.map((run) => run.submitterId),
      ...runs.map((run) => run.state.sentBy ?? ''),
      ...runs.flatMap((run) =>
        run.state.levels.flatMap((level) =>
          level.groups.flatMap((group) => group.members),
        ),
      ),
      ...tasks.flatMap((task) => [
        task.assigneeId,
        task.addedById ?? '',
        task.delegatedFromId ?? '',
      ]),
    ]);
    const person = (id: string | null) =>
      id ? { id, name: names.get(id) ?? null } : null;
    return runs.map((run) => ({
      runId: run.id,
      round: run.round,
      flowTitle: run.flowTitle,
      flowVersion: run.state.flow.version,
      status: run.status,
      submitter: person(run.submitterId),
      sentBy: person(run.state.sentBy ?? null),
      submittedAt: run.submittedAt,
      endedAt: isoOrNull(run.endedAt),
      currentLevel: run.level,
      active: run.active ?? (run.level === null ? [] : [run.level]),
      route: run.state.route ?? null,
      levels: run.state.levels.map((level) => {
        const own = tasks.filter(
          (task) => task.runId === run.id && task.level === level.index,
        );
        return {
          index: level.index,
          key: level.key,
          node: level.node ?? null,
          after: level.after ?? (level.index === 0 ? [] : [level.index - 1]),
          title: level.title,
          status: level.status,
          skipReason: level.skipReason ?? null,
          pass: level.pass,
          groups: level.groups.map((group) => ({
            index: group.index,
            title: group.title ?? null,
            mode: group.mode,
            quorum: group.quorum ?? null,
            status: group.status,
            members: group.members.map((id) => person(id)),
          })),
          tasks: own.map((task) => ({
            taskId: task.id,
            pass: task.pass,
            assignee: person(task.assigneeId),
            kind: task.kind,
            parentId: task.parentId,
            addedBy: person(task.addedById),
            delegatedFrom: person(task.delegatedFromId),
            status: task.status,
            auto: task.auto,
            comment: task.comment,
            dueAt: isoOrNull(task.dueAt),
            decidedAt: isoOrNull(task.decidedAt),
            createdAt: iso(task.createdAt),
          })),
        };
      }),
    }));
  }
}

function encodeCursor(at: string, id: string): string {
  return Buffer.from(JSON.stringify([at, id])).toString('base64url');
}

function decodeCursor(cursor: string): { at: Date; id: string } | undefined {
  try {
    const [at, id] = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as [string, string];
    const date = new Date(at);
    if (typeof id !== 'string' || Number.isNaN(date.getTime()))
      return undefined;
    return { at: date, id };
  } catch {
    return undefined;
  }
}

export const approvalServiceToken: ServiceToken<ApprovalService> =
  createServiceToken<ApprovalService>('erp2.approval');
