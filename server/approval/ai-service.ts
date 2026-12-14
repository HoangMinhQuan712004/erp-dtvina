import { randomBytes } from 'node:crypto';

import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection } from '@nocobase/db';
import type { FlowGraph, FlowIssue } from '@erp2/approval-graph';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { ASSISTANT_ACCESS } from '../agents/chat-access.js';
import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import type { DocumentService } from '../documents/service.js';
import type { ProcessEngine } from '../process/engine.js';
import { PROCESS_SETTINGS } from '../providers/process.js';
import { checkAnswer, fieldsForModel, rolesOf } from './ai-flow.js';
import { conditionFields } from './flow.js';
import type { ApprovalService } from './service.js';

/**
 * What the AI may ask about approval flows, in ONE place for both ways in: the chat tools of the application's own model agent
 * (`server/agents/approval-provider.ts`) and the commands `erp2 approval …` of an agent on a runner
 * (`server/routes/ai-approval.ts`). Both run with the rights of the person asking, answer the same, and neither saves a flow:
 * a proposal is kept for a short while for the person to open on the flow page (`ProposalStore`) and "Lưu luồng" is the
 * page's own button (`.agents/rules/approval.md`, "AI in the flow page").
 */

/** The business action the AI's flow tools and `erp2 approval …` commands name; offered to agents and on by default. */
export const APPROVAL_FLOW_ACTION = 'approval.flows';
const SETTINGS = { type: 'settings', id: PROCESS_SETTINGS.id } as const;
const NO_DOCUMENT =
  'Không tìm thấy chứng từ này, hoặc bạn không có quyền xem chứng từ này.';
/** How long a proposal can be opened. Long enough to read the answer, short enough that old ones never pile up. */
export const PROPOSAL_TTL_MS = 2 * 60 * 60_000;
export const PROPOSALS_TABLE = 'aiFlowProposals';

/** A time as a person in Vietnam reads it: "16:05 ngày 14/12/2026" (Asia/Ho_Chi_Minh, whatever the server's own zone). */
export function vietnamTime(at: Date): string {
  const part = new Map(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(at)
      .map((piece) => [piece.type, piece.value] as const),
  );
  return `${part.get('hour')}:${part.get('minute')} ngày ${part.get('day')}/${part.get('month')}/${part.get('year')}`;
}

/** A refusal in plain Vietnamese: the chat tool throws its message, the route turns it into a standard API error. */
export class FlowAiError extends Error {
  constructor(
    readonly kind: 'denied' | 'notFound' | 'invalid',
    message: string,
    readonly reason: string,
  ) {
    super(message);
    this.name = 'FlowAiError';
  }
}

/** The person asking: their authorization (rights, view scopes) and id. */
export interface FlowAiCaller {
  readonly authz: AuthorizationContext;
  readonly userId: string;
}

type Json = Record<string, unknown>;
const plain = (value: unknown, fallback = ''): string =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : fallback;
const iso = (value: unknown): string | null =>
  value instanceof Date
    ? value.toISOString()
    : typeof value === 'string' && value
      ? new Date(value).toISOString()
      : null;
/** Lower case without accents, for matching a name a person typed against the title of a type. */
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();

/** A row of `aiFlowProposals`. */
interface ProposalRow {
  readonly userId: string;
  readonly type: string;
  readonly body: string;
  readonly expiresAt: string | number | Date;
}

/** A proposal as stored. */
export interface StoredProposal {
  readonly type: string;
  readonly graph: FlowGraph;
  readonly issues: readonly FlowIssue[];
  readonly changes: readonly string[];
  readonly baseRevision: number | null;
  readonly expiresAt: string;
}

/**
 * The proposals of AI agents, in the table `aiFlowProposals` so that whichever process serves the page finds what another
 * process stored (`.agents/rules/architecture.md`). A row is readable only by the person it was made for, only for its
 * type, and only until it expires; anything else answers "not found", never saying that it exists.
 */
export class ProposalStore {
  constructor(
    private readonly connection: () => DatabaseConnection,
    private readonly now: () => number = Date.now,
  ) {}

  async save(
    userId: string,
    type: string,
    body: Omit<StoredProposal, 'type' | 'expiresAt'>,
  ): Promise<{ readonly id: string; readonly expiresAt: Date }> {
    const connection = this.connection();
    const at = new Date(this.now());
    const expiresAt = new Date(at.getTime() + PROPOSAL_TTL_MS);
    const id = randomBytes(18).toString('base64url');
    // Expired rows go with the next write, by their own index; nothing else needs a sweep.
    await connection.query
      .deleteFrom(PROPOSALS_TABLE)
      .where('expiresAt', '<', at)
      .execute();
    await connection.query
      .insertInto(PROPOSALS_TABLE)
      .values({
        id,
        userId,
        type,
        body: JSON.stringify(body),
        createdAt: at,
        expiresAt,
      })
      .execute();
    return { id, expiresAt };
  }

  async read(
    userId: string,
    type: string,
    id: string,
  ): Promise<StoredProposal> {
    const row: ProposalRow | undefined = await this.connection()
      .query.selectFrom(PROPOSALS_TABLE)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    const expires = row ? new Date(row.expiresAt) : null;
    if (
      !row ||
      row.userId !== userId ||
      row.type !== type ||
      !expires ||
      expires.getTime() <= this.now()
    )
      throw new FlowAiError(
        'notFound',
        'Đề xuất này đã hết hạn hoặc không dành cho bạn.',
        'PROPOSAL_NOT_FOUND',
      );
    const body = JSON.parse(row.body) as Omit<
      StoredProposal,
      'type' | 'expiresAt'
    >;
    return { ...body, type: row.type, expiresAt: expires.toISOString() };
  }
}

export interface ApprovalAiDependencies {
  readonly approvals: () => ApprovalService;
  readonly registry: () => DocumentRegistry;
  readonly documents: () => DocumentService;
  readonly engine: () => ProcessEngine;
  readonly roles: () => Parameters<typeof rolesOf>[0];
  readonly store: () => ProposalStore;
  /** The path the application is served under (`/main` on staging, empty in development): the chat opens links in a new tab, outside the router's base. */
  readonly basePath?: () => string;
}

export class ApprovalAiService {
  constructor(private readonly deps: ApprovalAiDependencies) {}

  /** `settings:process` read, the permission of the Luồng duyệt pages; every question starts here. */
  async requireRead(caller: FlowAiCaller): Promise<void> {
    if (!(await caller.authz.can({ resource: SETTINGS, action: 'read' })))
      throw new FlowAiError(
        'denied',
        'Bạn không có quyền xem luồng duyệt.',
        'PERMISSION_DENIED',
      );
  }

  /** A document type by its key or, for a person who types a name, by its title ("Hoá đơn mua"). */
  async documentType(input: string): Promise<DocumentType> {
    const registry = this.deps.registry();
    const direct = registry.get(input);
    if (direct?.kind === 'document') return direct;
    const wanted = fold(input);
    const types = registry.list().filter((type) => type.kind === 'document');
    const notifier = this.deps.approvals().notifier;
    const titled = await Promise.all(
      types.map(async (type) => ({
        type,
        title: fold(await notifier.typeTitle(type.title, type.key)),
      })),
    );
    const exact = titled.filter((item) => item.title === wanted);
    const near =
      exact.length > 0
        ? exact
        : wanted.length >= 3
          ? titled.filter((item) => item.title.includes(wanted))
          : [];
    if (near.length === 1 && near[0]) return near[0].type;
    throw new FlowAiError(
      'invalid',
      near.length > 1
        ? `Có nhiều loại chứng từ khớp "${input}": ${near.map((item) => `${item.type.key}`).join(', ')}. Hỏi lại người dùng loại nào, hoặc dùng khoá.`
        : `Không có loại chứng từ "${input}". Chạy lệnh liệt kê loại chứng từ để lấy khoá.`,
      'DOC_TYPE_NOT_FOUND',
    );
  }

  /** The types that have a flow page, with the name people read: so an agent finds the key from the words of the person. */
  async types(caller: FlowAiCaller): Promise<Json> {
    await this.requireRead(caller);
    const notifier = this.deps.approvals().notifier;
    const types = this.deps
      .registry()
      .list()
      .filter((type) => type.kind === 'document');
    return {
      types: await Promise.all(
        types.map(async (type) => ({
          key: type.key,
          title: await notifier.typeTitle(type.title, type.key),
        })),
      ),
    };
  }

  /** The document of a number among those the person may view: a number that does not exist and one they may not see answer the same. */
  private async documentOf(
    caller: FlowAiCaller,
    type: DocumentType,
    documentNo: string,
  ): Promise<Record<string, unknown>> {
    const wanted = documentNo.trim().toLowerCase();
    try {
      const page = await this.deps
        .documents()
        .list(caller, type.key, { q: documentNo.trim(), limit: 20 });
      const found = page.items.find(
        (item) => plain(item.number).trim().toLowerCase() === wanted,
      );
      if (found) return found;
    } catch {
      // No view permission on the type reads the same as no such document.
    }
    throw new FlowAiError('notFound', NO_DOCUMENT, 'DOCUMENT_NOT_FOUND');
  }

  async read(caller: FlowAiCaller, typeInput: string): Promise<Json> {
    await this.requireRead(caller);
    const type = await this.documentType(typeInput);
    const approvals = this.deps.approvals();
    const saved = await approvals.getTypeFlow(type.key);
    return {
      type: type.key,
      version: saved.version,
      active: saved.active,
      saved: Boolean(saved.flowId),
      graph: saved.graph,
      issues: saved.issues,
      fields: fieldsForModel(type),
      roles: await rolesOf(this.deps.roles()),
      roleHolders: await approvals.roleHoldersOf(type.key),
      canPropose: await caller.authz.can({
        resource: SETTINGS,
        action: 'approvalFlows',
      }),
    };
  }

  async route(
    caller: FlowAiCaller,
    input: {
      readonly type: string;
      readonly documentNo?: string | undefined;
      readonly values?:
        Readonly<Record<string, string | number | boolean>> | undefined;
      readonly graph?: unknown;
    },
  ): Promise<Json> {
    await this.requireRead(caller);
    const type = await this.documentType(input.type);
    const approvals = this.deps.approvals();
    const names = new Set(Object.keys(conditionFields(type)));
    let record: Record<string, unknown> = {};
    let number: string | null = null;
    if (input.documentNo) {
      const found = await this.documentOf(caller, type, input.documentNo);
      record = found;
      number = plain(found.number, input.documentNo);
    } else if (!input.values)
      throw new FlowAiError(
        'invalid',
        'Cho số chứng từ hoặc giá trị cần thử.',
        'INVALID_ARGUMENT',
      );
    record = { ...record, ...(input.values ?? {}) };
    let graph: FlowGraph | undefined;
    if (input.graph !== undefined && input.graph !== null)
      try {
        graph = (await approvals.checkProposal(type.key, input.graph)).graph;
      } catch (error) {
        throw new FlowAiError(
          'invalid',
          `Bản đang sửa chưa hợp lệ để tính đường đi: ${error instanceof Error ? error.message : 'lỗi'}`,
          'INVALID_ARGUMENT',
        );
      }
    const resolved = await approvals.resolve({
      type: type.key,
      record,
      submitterId: plain(record.createdById, caller.userId),
      ...(graph ? { graph } : {}),
    });
    return {
      type: type.key,
      on: graph ? 'draft' : 'saved',
      document: number,
      /** The values the condition fields took, for "Xem trên sơ đồ". */
      values: Object.fromEntries(
        Object.entries(record).filter(
          ([key, value]) =>
            names.has(key) &&
            (typeof value === 'string' ||
              typeof value === 'number' ||
              typeof value === 'boolean'),
        ),
      ),
      ...resolved,
    };
  }

  async runStatus(
    caller: FlowAiCaller,
    input: { readonly type: string; readonly documentNo: string },
  ): Promise<Json> {
    await this.requireRead(caller);
    const type = await this.documentType(input.type);
    const found = await this.documentOf(caller, type, input.documentNo);
    const id = String(found.id);
    const rounds = await this.deps.approvals().documentProgress(type.key, id);
    const run = rounds[0] as
      | (Record<string, unknown> & {
          levels: {
            index: number;
            title: string;
            status: string;
            tasks: {
              assignee: { name: string | null } | null;
              delegatedFrom: { name: string | null } | null;
              status: string;
              createdAt: string;
              dueAt: string | null;
            }[];
          }[];
        })
      | undefined;
    const failed = await this.deps.engine().effectRuns.stuckCounts(type, [id]);
    const now = Date.now();
    const waiting = (run?.levels ?? []).flatMap((level) =>
      level.tasks
        .filter((task) => task.status === 'pending')
        .map((task) => ({
          step: level.title,
          person: task.assignee?.name ?? null,
          ...(task.delegatedFrom
            ? { delegatedFrom: task.delegatedFrom.name }
            : {}),
          since: iso(task.createdAt),
          waitingHours: Math.max(
            0,
            Math.round((now - new Date(task.createdAt).getTime()) / 3_600_000),
          ),
          dueAt: iso(task.dueAt),
          overdue: task.dueAt ? new Date(task.dueAt).getTime() < now : false,
        })),
    );
    return {
      type: type.key,
      document: plain(found.number, input.documentNo),
      status: found.status ?? null,
      run: run
        ? {
            round: run.round,
            status: run.status,
            flow: run.flowTitle,
            submittedAt: iso(run.submittedAt),
            endedAt: iso(run.endedAt),
          }
        : null,
      waiting,
      // A run waiting on nobody has nothing to move it: the stuck reasons of 6.6 build on this.
      stuck:
        run?.status === 'running' && waiting.length === 0
          ? 'nobodyWaiting'
          : waiting.some((item) => item.overdue)
            ? 'overdue'
            : null,
      failedFollowUps: failed.get(id) ?? 0,
    };
  }

  /**
   * The checked proposal: the same `normalizeGraph` and `checkFlow` as a save, an unknown role refused so the asker asks the
   * person. Needs `approvalFlows` AND "Dùng trợ lý AI". Stores nothing.
   */
  async propose(
    caller: FlowAiCaller,
    input: {
      readonly type: string;
      readonly graph: unknown;
      readonly changes: readonly string[];
      readonly baseRevision?: number | null | undefined;
    },
  ): Promise<{
    readonly type: string;
    readonly graph: FlowGraph;
    readonly issues: readonly FlowIssue[];
    readonly changes: readonly string[];
    readonly baseRevision: number | null;
  }> {
    await this.requireRead(caller);
    if (
      !(await caller.authz.can({
        resource: SETTINGS,
        action: 'approvalFlows',
      })) ||
      !(await caller.authz.can({
        resource: { type: 'settings', id: ASSISTANT_ACCESS.id },
        action: 'use',
      }))
    )
      throw new FlowAiError(
        'denied',
        'Bạn không có quyền sửa luồng duyệt, nên không đề xuất sửa được.',
        'PERMISSION_DENIED',
      );
    const type = await this.documentType(input.type);
    const roles = await rolesOf(this.deps.roles());
    const result = await checkAnswer(
      { question: null, changes: input.changes, graph: input.graph },
      roles,
      (graph) => this.deps.approvals().checkProposal(type.key, graph),
    );
    if (!result.ok || !result.draft.graph)
      throw new FlowAiError(
        'invalid',
        result.ok ? 'Không có sơ đồ.' : result.message,
        'PROPOSAL_INVALID',
      );
    return {
      type: type.key,
      graph: result.draft.graph,
      issues: result.draft.issues,
      changes: result.draft.changes,
      baseRevision: input.baseRevision ?? null,
    };
  }

  /** The command line's version of a proposal: checked as above, kept for the person, answered with the way to open it. */
  async proposeForPage(
    caller: FlowAiCaller,
    input: Parameters<ApprovalAiService['propose']>[1],
  ): Promise<{
    readonly proposalId: string;
    readonly path: string;
    readonly expiresAt: string;
    /** Whole minutes left, and the same moment in Vietnam's time: what an agent says to the person, never the UTC `expiresAt`. */
    readonly expiresInMinutes: number;
    readonly expiresAtLocal: string;
    readonly type: string;
    readonly changes: readonly string[];
    readonly issues: readonly FlowIssue[];
  }> {
    const checked = await this.propose(caller, input);
    const stored = await this.deps.store().save(caller.userId, checked.type, {
      graph: checked.graph,
      issues: checked.issues,
      changes: checked.changes,
      baseRevision: checked.baseRevision,
    });
    return {
      proposalId: stored.id,
      path: proposalPath(
        checked.type,
        stored.id,
        this.deps.basePath?.() ?? '',
      ),
      expiresAt: stored.expiresAt.toISOString(),
      expiresInMinutes: Math.max(
        0,
        Math.round((stored.expiresAt.getTime() - Date.now()) / 60_000),
      ),
      expiresAtLocal: vietnamTime(stored.expiresAt),
      type: checked.type,
      changes: checked.changes,
      issues: checked.issues,
    };
  }

  /** What the flow page loads for `?proposal=<id>`: the person it was made for, the type it was made for, and not expired. */
  async openProposal(
    caller: FlowAiCaller,
    typeInput: string,
    id: string,
  ): Promise<StoredProposal> {
    await this.requireRead(caller);
    const type = await this.documentType(typeInput);
    return this.deps.store().read(caller.userId, type.key, id);
  }
}

/**
 * The page that shows a proposal on the diagram; the client reads `proposal` from the address. With the application's base path in
 * front (`/main/settings/...`), because an agent's answer is opened in a new tab, where no router adds it; the page's own client
 * routes stay without it.
 */
export const proposalPath = (type: string, id: string, basePath = ''): string =>
  `${basePath.replace(/\/+$/u, '')}/settings/process/definitions/${encodeURIComponent(type)}?proposal=${encodeURIComponent(id)}`;

export const approvalAiServiceToken: ServiceToken<ApprovalAiService> =
  createServiceToken<ApprovalAiService>('app/approval-ai-service');
