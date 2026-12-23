import { createHash } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { AsyncLocalStorage } from 'node:async_hooks';

import { requestTelemetryStore } from '../telemetry/request-store.js';
import {
  classifyAudit,
  normalizeAuditSearch,
  type AuditPlace,
} from './modules.js';
import { parseUserAgent } from './user-agent.js';

/** The four groups of docs/design/audit.md: Dữ liệu, Lấy dữ liệu ra, Đăng nhập và bảo mật, Quản trị. */
export const AUDIT_CATEGORIES = [
  'data',
  'export',
  'security',
  'admin',
] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];
export const AUDIT_RESULTS = ['success', 'denied', 'error'] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];
export const AUDIT_SOURCES = ['ui', 'apiKey', 'import', 'system'] as const;
export type AuditSource = (typeof AUDIT_SOURCES)[number];

export interface AuditActor {
  readonly type: 'user' | 'system';
  readonly id?: string;
  readonly name?: string;
  /** The username or email, as it reads at write time. */
  readonly account?: string;
}

/** A unit the person belonged to when the row was written; the primary one first. */
export interface AuditActorUnit {
  readonly id: string;
  readonly name: string;
  readonly primary: boolean;
}

/**
 * Where a person was in the organisation, read from the organisation snapshot already in memory: `record` runs inside
 * the caller's transaction, where reading the tree again would wait forever on SQLite (`.agents/rules/documents.md`).
 * `warm` loads the snapshot, for writes outside a transaction.
 */
export interface AuditActorUnits {
  peek(userId: string): readonly AuditActorUnit[] | undefined;
  warm(): Promise<void>;
}

/** One change, as stored in `changes`. Field values of a secret are never stored: only that it changed. */
export interface AuditChanges {
  /** Field name → value before and after. */
  readonly fields?: Readonly<
    Record<string, { readonly from: unknown; readonly to: unknown }>
  >;
  /** Child rows by relation name: added and removed rows, and changed fields of the rows that stayed. */
  readonly rows?: Readonly<
    Record<
      string,
      {
        readonly added: readonly unknown[];
        readonly removed: readonly unknown[];
        readonly changed: readonly {
          readonly id: string;
          readonly fields: AuditChanges['fields'];
          /** What names the line to a person, such as its item. */
          readonly label?: unknown;
        }[];
        /** Changes past the ones kept. */
        readonly more?: number;
      }
    >
  >;
  /** The whole record, taken when it was deleted, for reference only (no restore button, audit.md). */
  readonly snapshot?: Readonly<Record<string, unknown>>;
  /** Secrets that changed, such as a password: the fact only. */
  readonly secrets?: readonly string[];
  /** Anything else the action wants to keep, such as the filter of an export or the row count of a purge. */
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface AuditEventInput {
  readonly category: AuditCategory;
  /** A stable code such as `record.create`, `auth.signIn`, `permission.roleUpdate`. */
  readonly action: string;
  readonly result?: AuditResult;
  readonly reason?: string;
  readonly objectType?: string;
  readonly objectId?: string;
  /** The number or name of the object as it reads now, so a deleted or renamed record stays readable. */
  readonly objectLabel?: string;
  readonly changes?: AuditChanges;
  /** Defaults to the signed-in caller of the current request, or the system outside a request. */
  readonly actor?: AuditActor;
  /** The person the actor acts for, when approving through a delegation. */
  readonly onBehalfOf?: { readonly id: string; readonly name?: string };
  /** Defaults to the user interface, or API key when the request carried one, or system outside a request. */
  readonly source?: AuditSource;
  readonly importId?: string;
  /** Defaults to the caller's session; a sign-in passes the session it has just created. */
  readonly sessionId?: string;
  /**
   * Other objects the row is about, written to `auditLinks` with it: a direct role assignment sits on the person and
   * links the role, so a query on the role with `includeLinked` lists it too (migration 202611211700).
   */
  readonly links?: readonly { readonly type: string; readonly id: string }[];
}

/**
 * Where the rows written inside {@link withAuditOrigin} come from: an Excel import marks every row its records write
 * with `source: 'import'` and its id (permissions.md, "Mỗi thay đổi được ghi vào Hoạt động … từ lần nhập #12"), without
 * the document service knowing it runs for an import.
 */
interface AuditOrigin {
  readonly source: AuditSource;
  readonly importId?: string;
}
const auditOriginStore = new AsyncLocalStorage<AuditOrigin>();

/** Runs `work` so that every audit row it writes carries this source and import, unless the row names its own. */
export function withAuditOrigin<T>(
  origin: AuditOrigin,
  work: () => Promise<T>,
): Promise<T> {
  return auditOriginStore.run(origin, work);
}

/** The rows that name an object besides their own (`AuditEventInput.links`). */
export const AUDIT_LINKS_TABLE = 'auditLinks';

export interface AuditEventRow {
  readonly id: string;
  readonly occurredAt: string;
  readonly category: AuditCategory;
  readonly actorType: AuditActor['type'];
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly onBehalfOfId: string | null;
  readonly onBehalfOfName: string | null;
  readonly action: string;
  readonly objectType: string | null;
  readonly objectId: string | null;
  readonly objectLabel: string | null;
  readonly changes: AuditChanges | null;
  readonly result: AuditResult;
  readonly reason: string | null;
  readonly source: AuditSource;
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly deviceType: string | null;
  readonly os: string | null;
  readonly browser: string | null;
  readonly sessionId: string | null;
  readonly requestId: string | null;
  readonly importId: string | null;
  readonly subsystem: string | null;
  readonly module: string | null;
  readonly actorAccount: string | null;
  /** The primary unit at the time; null when unknown (rows before version 2) or the person had none. */
  readonly actorUnitId: string | null;
  readonly actorUnitName: string | null;
  readonly actorUnits: readonly AuditActorUnit[] | null;
  readonly apiKeyId: string | null;
  readonly apiKeyName: string | null;
}

/**
 * What the audit trail knows about one kind of object: which fields belong to a sensitive information group, so a
 * viewer without the group reads "changed" instead of the values (audit.md, "Nhóm thông tin nhạy cảm").
 */
export interface AuditObjectType {
  readonly type: string;
  /** Field name → information group key. */
  readonly fieldGroups?: Readonly<Record<string, string>>;
  /** The same for the fields of each line table, by relation name; a table without an entry reads `fieldGroups`. */
  readonly lineFieldGroups?: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
  /** The subsystem and module of its rows (document types: the type's subsystem, `doc.<key>`). */
  readonly subsystem?: string;
  readonly module?: string;
}

/** The columns a list sorts by (audit.md, "Bảng"; build-plan.md, phase 6j); each has a (column, time, id) index. */
export const AUDIT_SORTS = {
  time: 'occurredAt',
  module: 'module',
  actor: 'actorName',
  unit: 'actorUnitName',
  action: 'action',
  object: 'objectLabel',
  result: 'result',
  source: 'source',
  ip: 'ip',
  device: 'deviceType',
  category: 'category',
} as const;
export type AuditSort = keyof typeof AUDIT_SORTS;

export interface AuditQuery {
  readonly category?: AuditCategory;
  /** "Loại thao tác": any of these groups. */
  readonly categories?: readonly AuditCategory[];
  readonly actorId?: string;
  readonly actorIds?: readonly string[];
  readonly action?: string;
  readonly actions?: readonly string[];
  /** Actions starting with this, such as `permission.` for the permission trail. */
  readonly actionPrefix?: string;
  /**
   * Leaves out the routine rows: a successful sign-in, sign-out or print (`print.render`). A failed one stays (a person reading the trail for
   * something odd must still see it). docs/design/soat-phien-truoc-lam.md, Nhật ký: "Thay đổi" is the list's default view.
   */
  readonly hideRoutine?: boolean;
  readonly objectType?: string;
  readonly objectId?: string;
  /**
   * With `objectType` instead of `objectId`: rows on any of these objects of that type, at most
   * `AUDIT_MAX_OBJECT_IDS` (a branch of the organisation, organization-ui.md "Tab Tổng quan"); empty matches nothing.
   * Read through the (objectType, objectId, occurredAt) index, and with `includeLinked` the links' primary key.
   */
  readonly objectIds?: readonly string[];
  /** With `objectType` and `objectId` (or `objectIds`): also rows on other objects that link them (`AuditEventInput.links`). */
  readonly includeLinked?: boolean;
  readonly ip?: string;
  readonly result?: AuditResult;
  /** Any of these results. */
  readonly results?: readonly AuditResult[];
  readonly source?: AuditSource;
  /** Any of these sources. */
  readonly sources?: readonly AuditSource[];
  readonly sessionId?: string;
  /** Every module of the subsystem; for document types also the modules the registry places in it. */
  readonly subsystem?: string;
  /** Modules of `subsystem` that rows written before version 2 carry without the subsystem. */
  readonly subsystemModules?: readonly string[];
  readonly module?: string;
  /** Primary units at the time, already widened to sub-units by the caller when asked. */
  readonly unitIds?: readonly string[];
  /** Rows of these actions are left out. */
  readonly withoutActions?: readonly string[];
  /** Words, each contained in the search text (name, account, API key, object label, IP). */
  readonly q?: string;
  readonly from?: Date;
  readonly to?: Date;
  readonly sort?: AuditSort;
  readonly order?: 'asc' | 'desc';
  readonly cursor?: string;
  /** `next` (default) reads after the cursor, `prev` before it; `last` reads the end without a cursor. */
  readonly direction?: 'next' | 'prev' | 'last';
  readonly limit?: number;
  /**
   * Count the matching rows up to `AUDIT_TOTAL_CAP` (perf-database.md 6). Off by default: the list asks on its first
   * page and keeps that total while it turns pages.
   */
  readonly count?: boolean;
}

export interface AuditPage {
  readonly data: AuditEventRow[];
  readonly nextCursor: string | null;
  readonly prevCursor: string | null;
  /** Counted up to `AUDIT_TOTAL_CAP`, only when the query asked (`count`). */
  readonly total?: number;
  readonly totalCapped?: boolean;
}

export class AuditCursorError extends Error {
  constructor() {
    super(
      'The cursor belongs to another sort or filter; start from the first page.',
    );
    this.name = 'AuditCursorError';
  }
}

/** Decides whether the viewer may read values of an information group on an object type. */
export type AuditGroupVisibility = (
  objectType: string,
  group: string,
) => boolean | Promise<boolean>;

type Select = ReturnType<DatabaseConnection['query']['selectFrom']>;

export const AUDIT_TABLE = 'auditEvents';
/** Notes of plugin-answered actions not yet in the trail (migration 202611221200). */
export const AUDIT_OUTBOX_TABLE = 'auditOutbox';
/** A note younger than this may still be settled by its own request; the sweep leaves it alone. */
export const OUTBOX_GRACE_MS = 2 * 60_000;
/** The reason of a row the sweep wrote without the plugin's answer: the action was asked, its outcome is not known. */
export const OUTCOME_UNKNOWN = 'OUTCOME_UNKNOWN';

/** One row as the outbox keeps it: the built `auditEvents` row and its links. */
export interface AuditOutboxEntry {
  readonly row: AuditEventRow;
  readonly links: readonly { readonly type: string; readonly id: string }[];
}

/** A note {@link AuditService.prepare} wrote, to be settled after the plugin answers. */
export interface AuditPending {
  readonly id: string;
  readonly occurredAt: string;
}
export const AUDIT_RETENTION_TABLE = 'auditRetention';
const MAX_PAGE = 100;
export const AUDIT_TOTAL_CAP = 1000;
/** At most this many values in one list filter. */
export const AUDIT_MAX_VALUES = 100;
/** The most objects `AuditQuery.objectIds` names in one query; more are cut off. */
export const AUDIT_MAX_OBJECT_IDS = 500;
const API_KEY_TTL_MS = 5 * 60 * 1000;

/** Where a row sits in a sorted list: the sort, the filter it was read under, its part and its keys. */
interface CursorPosition {
  readonly sort: AuditSort;
  readonly order: 'asc' | 'desc';
  readonly filter: string;
  /** 0: rows with a value in the sort column; 1: rows without one, which come last in both directions. */
  readonly part: 0 | 1;
  readonly value: string | null;
  readonly occurredAt: Date;
  readonly id: string;
}

export function encodeCursor(position: CursorPosition): string {
  return Buffer.from(
    JSON.stringify([
      position.sort,
      position.order,
      position.filter,
      position.part,
      position.value,
      position.occurredAt.toISOString(),
      position.id,
    ]),
  ).toString('base64url');
}

export function decodeCursor(cursor: string): CursorPosition | undefined {
  try {
    const [sort, order, filter, part, value, time, id] = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as unknown[];
    const occurredAt = new Date(String(time));
    if (
      typeof sort !== 'string' ||
      !(sort in AUDIT_SORTS) ||
      (order !== 'asc' && order !== 'desc') ||
      typeof filter !== 'string' ||
      (part !== 0 && part !== 1) ||
      (value !== null && typeof value !== 'string') ||
      typeof id !== 'string' ||
      Number.isNaN(occurredAt.getTime())
    )
      return undefined;
    return {
      sort: sort as AuditSort,
      order,
      filter,
      part,
      value,
      occurredAt,
      id,
    };
  } catch {
    return undefined;
  }
}

const clip = (value: string | undefined, length: number) =>
  value === undefined ? null : value.slice(0, length);

/** Field-level differences between two versions of a record; `fields` limits which fields count. */
export function diffFields(
  before: Readonly<Record<string, unknown>> | undefined,
  after: Readonly<Record<string, unknown>> | undefined,
  fields?: readonly string[],
): Record<string, { from: unknown; to: unknown }> {
  const names = fields ?? [
    ...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]),
  ];
  const result: Record<string, { from: unknown; to: unknown }> = {};
  for (const name of names) {
    const from = before?.[name] ?? null;
    const to = after?.[name] ?? null;
    if (JSON.stringify(from) !== JSON.stringify(to) && !sameNumber(from, to))
      result[name] = { from, to };
  }
  return result;
}

/**
 * A decimal column comes back as text ("1.000000") while the saved value is a number (1): the
 * same amount, not a change. Without this a save logged "Tỷ giá từ 1 sang 1" (owner 2026-12-21).
 * Two texts with no decimal point stay text, so a code "007" against "7" is still a change.
 */
function sameNumber(from: unknown, to: unknown): boolean {
  const decimal = (value: unknown) =>
    typeof value === 'number' ||
    (typeof value === 'string' && /^-?\d+(\.\d+)?$/u.test(value));
  if (!decimal(from) || !decimal(to)) return false;
  if (typeof from === 'string' && typeof to === 'string' && !(from + to).includes('.'))
    return false;
  return Number(from) === Number(to);
}

/** Added, removed and changed child rows, matched by `id`. */
export function diffRows(
  before: readonly Readonly<Record<string, unknown>>[],
  after: readonly Readonly<Record<string, unknown>>[],
  fields?: readonly string[],
): NonNullable<AuditChanges['rows']>[string] {
  const key = (row: Readonly<Record<string, unknown>>) => String(row.id);
  const old = new Map(before.map((row) => [key(row), row]));
  const next = new Map(after.map((row) => [key(row), row]));
  const changed: {
    id: string;
    fields: Record<string, { from: unknown; to: unknown }>;
  }[] = [];
  for (const [id, row] of next) {
    const previous = old.get(id);
    if (!previous) continue;
    const difference = diffFields(previous, row, fields);
    if (Object.keys(difference).length)
      changed.push({ id, fields: difference });
  }
  return {
    added: after.filter((row) => !old.has(key(row))),
    removed: before.filter((row) => !next.has(key(row))),
    changed,
  };
}

/**
 * The single writer of the audit trail (audit.md, "Ghi thế nào cho tin được"). Business and administration routes call
 * `record` with the connection of their own transaction, so a change and its audit row commit or roll back together.
 * Refusals and failed sign-ins, which change nothing, use `recordStandalone`. Who, from where and which request come
 * from the server-side request context, never from the browser.
 */
export class AuditService {
  private readonly objectTypes = new Map<string, AuditObjectType>();

  constructor(
    private readonly database: DatabaseManager,
    private readonly nextId: () => string,
  ) {}

  registerObjectType(objectType: AuditObjectType): void {
    this.objectTypes.set(objectType.type, objectType);
  }

  objectType(type: string): AuditObjectType | undefined {
    return this.objectTypes.get(type);
  }

  private actorUnits?: AuditActorUnits;
  /** API key id → name, read once through the writing connection; a rename shows within `API_KEY_TTL_MS`. */
  private readonly apiKeyNames = new Map<
    string,
    { name: string | null; at: number }
  >();

  useActorUnits(resolver: AuditActorUnits): void {
    this.actorUnits = resolver;
  }

  /** The subsystem and module a row of this action and object belongs to. */
  placeOf(
    action: string,
    objectType?: string | null,
    objectId?: string | null,
  ): AuditPlace {
    return classifyAudit(action, objectType, objectId, (type) => {
      const declared = this.objectTypes.get(type);
      return declared?.module
        ? { subsystem: declared.subsystem ?? null, module: declared.module }
        : undefined;
    });
  }

  /** The row `record` would insert, with the request context filled in. Exposed for tests. */
  build(
    input: AuditEventInput,
    occurredAt = new Date(),
    apiKeyName?: string | null,
  ): AuditEventRow {
    const request = requestTelemetryStore.getStore();
    const caller = request?.caller?.();
    // A service that names its actor by id only (the permission and organisation services) gets the caller's name
    // when the actor is the caller, so the trail reads "who" without another query.
    const given = input.actor;
    const actor: AuditActor = given
      ? given.type === 'user' &&
        !given.name &&
        caller?.userId &&
        given.id === caller.userId
        ? { ...given, name: caller.userName }
        : given
      : caller?.userId
        ? {
            type: 'user',
            id: caller.userId,
            name: caller.userName,
            account: caller.account,
          }
        : { type: 'system' };
    const account =
      actor.account ??
      (actor.id && actor.id === caller?.userId ? caller.account : undefined);
    const units =
      actor.type === 'user' && actor.id
        ? this.actorUnits?.peek(actor.id)
        : undefined;
    const primary = units?.find((unit) => unit.primary);
    // A key's session is the key itself (Better Auth's API key plugin): its id is the key id.
    const apiKeyId =
      caller?.apiKey && caller.sessionId ? caller.sessionId : undefined;
    const place = this.placeOf(input.action, input.objectType, input.objectId);
    const agent = parseUserAgent(request?.userAgent);
    const origin = auditOriginStore.getStore();
    const source: AuditSource =
      input.source ??
      origin?.source ??
      (!request
        ? 'system'
        : caller?.apiKey
          ? 'apiKey'
          : actor.type === 'system'
            ? 'system'
            : 'ui');
    return {
      id: this.nextId(),
      occurredAt: occurredAt.toISOString(),
      category: input.category,
      actorType: actor.type,
      actorId: actor.id ?? null,
      actorName: clip(actor.name, 255),
      onBehalfOfId: input.onBehalfOf?.id ?? null,
      onBehalfOfName: clip(input.onBehalfOf?.name, 255),
      action: input.action.slice(0, 64),
      objectType: input.objectType ?? null,
      objectId: input.objectId ?? null,
      objectLabel: clip(input.objectLabel, 255),
      changes: input.changes ?? null,
      result: input.result ?? 'success',
      reason: input.reason ?? null,
      source,
      ip: request?.ip ?? null,
      userAgent: request?.userAgent ?? null,
      deviceType: request?.userAgent ? agent.deviceType : null,
      os: agent.os ?? null,
      browser: agent.browser ?? null,
      sessionId: input.sessionId ?? caller?.sessionId ?? null,
      requestId: request?.requestId ?? null,
      importId: input.importId ?? origin?.importId ?? null,
      subsystem: place.subsystem,
      module: place.module,
      actorAccount: clip(account, 255),
      actorUnitId: primary?.id ?? null,
      actorUnitName: clip(primary?.name, 255),
      actorUnits: units?.length ? units : null,
      apiKeyId: apiKeyId ?? null,
      apiKeyName: clip(apiKeyName ?? undefined, 255),
      searchText: `|${[
        actor.name,
        account,
        apiKeyName,
        input.objectLabel,
        request?.ip,
      ]
        .map((part) => normalizeAuditSearch(part ?? ''))
        .join('|')}|`,
    } as AuditEventRow;
  }

  /**
   * Writes one row with the caller's connection, normally the one of its transaction. One INSERT, no read; a request
   * made with an API key reads the key's name once per `API_KEY_TTL_MS`, through the same connection.
   */
  async record(
    connection: DatabaseConnection,
    input: AuditEventInput,
  ): Promise<string> {
    const row = await this.buildFor(connection, input);
    await this.insertRow(connection, { row, links: input.links ?? [] });
    return row.id;
  }

  /** {@link build} with the API key's name, read through `connection`. */
  private async buildFor(
    connection: DatabaseConnection,
    input: AuditEventInput,
    id?: string,
  ): Promise<AuditEventRow> {
    const caller = requestTelemetryStore.getStore()?.caller?.();
    const apiKeyName =
      caller?.apiKey && caller.sessionId
        ? await this.apiKeyName(connection, caller.sessionId)
        : undefined;
    const row = this.build(input, new Date(), apiKeyName);
    return id ? { ...row, id } : row;
  }

  private async insertRow(
    connection: DatabaseConnection,
    { row, links: given }: AuditOutboxEntry,
  ): Promise<void> {
    await connection.query
      .insertInto(AUDIT_TABLE)
      .values({
        ...row,
        occurredAt: new Date(row.occurredAt),
        actorUnits: row.actorUnits ? JSON.stringify(row.actorUnits) : null,
      })
      .execute();
    const links = [
      ...new Map(
        given
          .filter((link) => link.type && link.id)
          .map((link) => [
            `${link.type}\u0000${link.id}`,
            {
              objectType: link.type.slice(0, 64),
              objectId: link.id.slice(0, 128),
              eventId: row.id,
              occurredAt: new Date(row.occurredAt),
            },
          ]),
      ).values(),
    ];
    if (links.length)
      await connection.query
        .insertInto(AUDIT_LINKS_TABLE)
        .values(links)
        .execute();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // The outbox (decisions-summary.md #1): the trail of what a plugin answers on its own route
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * Notes, before a plugin handles a request, the row it will be recorded as (`provisional`, built now while the
   * request's caller, address and agent are known), so a crash or a failed write after the plugin's own commit still
   * leaves a trace the sweep moves to the trail. Throws when the note cannot be written.
   */
  async prepare(input: AuditEventInput): Promise<AuditPending> {
    await this.actorUnits?.warm().catch(() => undefined);
    const connection = this.database.connection();
    const row = await this.buildFor(connection, input);
    const provisional: AuditOutboxEntry = { row, links: input.links ?? [] };
    await connection.query
      .insertInto(AUDIT_OUTBOX_TABLE)
      .values({
        id: row.id,
        provisional: JSON.stringify(provisional),
        final: null,
        createdAt: new Date(row.occurredAt),
      })
      .execute();
    return { id: row.id, occurredAt: row.occurredAt };
  }

  /**
   * After the plugin answered: writes `inputs` (none when it changed nothing, as a refused admin write) and removes
   * the note, in one transaction. The first row takes the note's id. When that fails, the rows are kept on the note,
   * so the sweep writes them with their real outcome; when even that fails, the sweep writes the provisional row as
   * "outcome unknown". Never throws: the plugin's answer stands.
   */
  async settle(
    pending: AuditPending,
    inputs: readonly AuditEventInput[],
    onError?: (error: unknown) => void,
  ): Promise<void> {
    let entries: AuditOutboxEntry[] = [];
    let built = false;
    try {
      await this.actorUnits?.warm().catch(() => undefined);
      const connection = this.database.connection();
      entries = [];
      for (const [index, input] of inputs.entries())
        entries.push({
          row: await this.buildFor(
            connection,
            input,
            index === 0 ? pending.id : undefined,
          ),
          links: input.links ?? [],
        });
      built = true;
      await connection.transaction(async (tx) => {
        for (const entry of entries) await this.insertRow(tx, entry);
        await tx.query
          .deleteFrom(AUDIT_OUTBOX_TABLE)
          .where('id', '=', pending.id)
          .execute();
      });
    } catch (error) {
      onError?.(error);
      // Rows only partly built are not kept: the sweep then writes the provisional row as "outcome unknown".
      if (!built) return;
      await this.database
        .connection()
        .query.updateTable(AUDIT_OUTBOX_TABLE)
        .set({ final: JSON.stringify(entries) })
        .where('id', '=', pending.id)
        .execute()
        .catch((cause: unknown) => onError?.(cause));
    }
  }

  /**
   * Moves the notes older than `olderThanMs` to the trail, oldest first, each in its own transaction: the rows
   * recorded after the plugin answered, or the provisional row as `error` `OUTCOME_UNKNOWN` when the request never
   * got that far. A row already in the trail (moved before a crash) is not written twice. Returns how many notes were
   * moved.
   */
  async sweepOutbox(
    olderThanMs = OUTBOX_GRACE_MS,
    limit = 200,
  ): Promise<number> {
    const connection = this.database.connection();
    const notes = await connection.query
      .selectFrom(AUDIT_OUTBOX_TABLE)
      .select(['id', 'provisional', 'final'])
      .where('createdAt', '<', new Date(Date.now() - olderThanMs))
      .orderBy('createdAt')
      .orderBy('id')
      .limit(limit)
      .execute<{ id: string; provisional: string; final: string | null }>();
    for (const note of notes) {
      const final = note.final
        ? (JSON.parse(note.final) as AuditOutboxEntry[])
        : null;
      const provisional = JSON.parse(note.provisional) as AuditOutboxEntry;
      const entries: AuditOutboxEntry[] =
        final && final.length
          ? final
          : final
            ? []
            : [
                {
                  row: {
                    ...provisional.row,
                    result: 'error',
                    reason: OUTCOME_UNKNOWN,
                  },
                  links: provisional.links,
                },
              ];
      await connection.transaction(async (tx) => {
        const ids = entries.map((entry) => entry.row.id);
        const written = ids.length
          ? await tx.query
              .selectFrom(AUDIT_TABLE)
              .select(['id'])
              .where('id', 'in', ids)
              .execute<{ id: string }>()
          : [];
        const done = new Set(written.map((row) => row.id));
        for (const entry of entries)
          if (!done.has(entry.row.id)) await this.insertRow(tx, entry);
        await tx.query
          .deleteFrom(AUDIT_OUTBOX_TABLE)
          .where('id', '=', note.id)
          .execute();
      });
    }
    return notes.length;
  }

  /** Writes a row outside any business transaction: a refusal or a failed sign-in, which change nothing. */
  async recordStandalone(input: AuditEventInput): Promise<string> {
    // Outside a transaction the organisation snapshot may be read, so the row gets the person's units.
    await this.actorUnits?.warm().catch(() => undefined);
    return this.record(this.database.connection(), input);
  }

  /** The API Keys plugin's `apikey` table: its name column. Null when the key is gone. */
  private async apiKeyName(
    connection: DatabaseConnection,
    id: string,
  ): Promise<string | null> {
    const cached = this.apiKeyNames.get(id);
    if (cached && Date.now() - cached.at < API_KEY_TTL_MS) return cached.name;
    const row = await connection.query
      .selectFrom('apikey')
      .select(['name'])
      .where('id', '=', id)
      .executeTakeFirst<{ name: string | null }>()
      .catch(() => undefined);
    const name = row?.name ?? null;
    this.apiKeyNames.set(id, { name, at: Date.now() });
    return name;
  }

  /** The filter of a query as one string, so a cursor read under another filter is refused. */
  private fingerprint(query: AuditQuery): string {
    const {
      cursor: _c,
      direction: _d,
      limit: _l,
      sort: _s,
      order: _o,
      // Counting or not reads the same rows.
      count: _n,
      ...rest
    } = query;
    const sorted: Record<string, unknown> = Object.fromEntries(
      Object.entries(rest as Record<string, unknown>)
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([key, value]): [string, unknown] => [
          key,
          value instanceof Date
            ? value.toISOString()
            : Array.isArray(value)
              ? [...(value as string[])].sort()
              : value,
        ])
        .sort(([a], [b]) => a.localeCompare(b)),
    );
    return createHash('sha1')
      .update(JSON.stringify(sorted))
      .digest('base64url')
      .slice(0, 12);
  }

  /** The filter conditions, on a select of the table. */
  private filtered(query: AuditQuery): Select {
    let select = this.database.connection().query.selectFrom(AUDIT_TABLE);
    const equals: [keyof AuditQuery, string][] = [
      ['category', 'category'],
      ['actorId', 'actorId'],
      ['action', 'action'],
      ['objectType', 'objectType'],
      ['objectId', 'objectId'],
      ['ip', 'ip'],
      ['result', 'result'],
      ['source', 'source'],
      ['sessionId', 'sessionId'],
      ['module', 'module'],
    ];
    const linked =
      query.includeLinked && query.objectType && query.objectId
        ? { type: query.objectType, id: query.objectId }
        : undefined;
    const many =
      query.objectIds && query.objectType
        ? {
            type: query.objectType,
            ids: [...new Set(query.objectIds)].slice(0, AUDIT_MAX_OBJECT_IDS),
          }
        : undefined;
    for (const [key, column] of equals) {
      if ((linked || many) && (key === 'objectType' || key === 'objectId'))
        continue;
      const value = query[key];
      if (typeof value === 'string' && value)
        select = select.where(column, '=', value);
    }
    // The object's own rows (index on objectType, objectId, occurredAt) or a row linking it (primary key of links).
    if (linked)
      select = select.where((eb) =>
        eb.or([
          eb.and([
            eb('objectType', '=', linked.type),
            eb('objectId', '=', linked.id),
          ]),
          eb(
            'id',
            'in',
            eb
              .selectFrom(AUDIT_LINKS_TABLE)
              .select(`${AUDIT_LINKS_TABLE}.eventId`)
              .where(`${AUDIT_LINKS_TABLE}.objectType`, '=', linked.type)
              .where(`${AUDIT_LINKS_TABLE}.objectId`, '=', linked.id),
          ),
        ]),
      );
    // Several objects of one type: their own rows, and with `includeLinked` the rows linking any of them.
    if (many)
      select = !many.ids.length
        ? select.where('id', '=', '\u0000none')
        : query.includeLinked
          ? select.where((eb) =>
              eb.or([
                eb.and([
                  eb('objectType', '=', many.type),
                  eb('objectId', 'in', many.ids),
                ]),
                eb(
                  'id',
                  'in',
                  eb
                    .selectFrom(AUDIT_LINKS_TABLE)
                    .select(`${AUDIT_LINKS_TABLE}.eventId`)
                    .where(`${AUDIT_LINKS_TABLE}.objectType`, '=', many.type)
                    .where(`${AUDIT_LINKS_TABLE}.objectId`, 'in', many.ids),
                ),
              ]),
            )
          : select
              .where('objectType', '=', many.type)
              .where('objectId', 'in', many.ids);
    const lists: [keyof AuditQuery, string][] = [
      ['categories', 'category'],
      ['actorIds', 'actorId'],
      ['actions', 'action'],
      ['unitIds', 'actorUnitId'],
      ['results', 'result'],
      ['sources', 'source'],
    ];
    for (const [key, column] of lists) {
      const values = query[key] as readonly string[] | undefined;
      if (values)
        select = values.length
          ? select.where(
              column,
              'in',
              [...values].slice(0, AUDIT_MAX_VALUES * 50),
            )
          : select.where('id', '=', '\u0000none');
    }
    if (query.subsystem) {
      const subsystem = query.subsystem;
      const modules = query.subsystemModules ?? [];
      select = modules.length
        ? select.where((eb) =>
            eb.or([
              eb('subsystem', '=', subsystem),
              eb('module', 'in', [...modules]),
            ]),
          )
        : select.where('subsystem', '=', subsystem);
    }
    // A prefix of fixed codes (`permission.`): letters and dots only, so no LIKE wildcard needs escaping.
    if (query.actionPrefix && /^[a-z][A-Za-z.]*$/u.test(query.actionPrefix))
      select = select.where('action', 'like', `${query.actionPrefix}%`);
    if (query.withoutActions?.length)
      select = select.where('action', 'not in', [...query.withoutActions]);
    if (query.hideRoutine)
      select = select.where((eb) =>
        eb.not(
          eb.and([
            eb('action', 'in', ['auth.signIn', 'auth.signOut', 'print.render']),
            eb('result', '=', 'success'),
          ]),
        ),
      );
    // Words are normalized without `%`, `_` or `|`, so the pattern needs no escape on any database.
    for (const word of [
      ...new Set(
        normalizeAuditSearch((query.q ?? '').slice(0, 200)).split(' '),
      ),
    ]
      .filter(Boolean)
      .slice(0, 8))
      select = select.where('searchText', 'like', `%${word}%`);
    if (query.from) select = select.where('occurredAt', '>=', query.from);
    if (query.to) select = select.where('occurredAt', '<=', query.to);
    return select;
  }

  /**
   * One page by keyset, so a deep page costs what the first does (audit.md, "Phân trang"). The list is ordered by the
   * sort column, then time, then id, all in the chosen direction; rows without a value in the sort column form a
   * second part, newest first, after the others in both directions. `next` reads after the cursor, `prev` reads
   * before it in reverse and turns the result back, `last` reads the end in reverse without a cursor.
   */
  async list(
    query: AuditQuery,
    visible: AuditGroupVisibility,
  ): Promise<AuditPage> {
    const limit = Math.min(Math.max(query.limit ?? 50, 1), MAX_PAGE);
    const sort: AuditSort = query.sort ?? 'time';
    const order = query.order ?? 'desc';
    const filter = this.fingerprint(query);
    const direction = query.direction ?? 'next';
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
    if (
      query.cursor &&
      direction !== 'last' &&
      (!cursor ||
        cursor.sort !== sort ||
        cursor.order !== order ||
        cursor.filter !== filter)
    )
      throw new AuditCursorError();
    const column = AUDIT_SORTS[sort];
    const timeOnly = sort === 'time';
    /** The two parts in list order; each with its keys and their direction in list order. */
    const parts: { part: 0 | 1; keys: string[]; dir: 'asc' | 'desc' }[] =
      timeOnly
        ? [{ part: 0, keys: ['occurredAt', 'id'], dir: order }]
        : [
            { part: 0, keys: [column, 'occurredAt', 'id'], dir: order },
            { part: 1, keys: ['occurredAt', 'id'], dir: 'desc' },
          ];
    const valuesOf = (position: CursorPosition, keys: string[]) =>
      keys.map((key) =>
        key === 'occurredAt'
          ? position.occurredAt
          : key === 'id'
            ? position.id
            : position.value,
      );
    /** Rows of one part, strictly past `from` in reading order (`reverse` reads the list backwards). */
    const read = async (
      part: (typeof parts)[number],
      reverse: boolean,
      from: CursorPosition | undefined,
      take: number,
    ) => {
      const dir: 'asc' | 'desc' = reverse
        ? part.dir === 'asc'
          ? 'desc'
          : 'asc'
        : part.dir;
      const op = dir === 'asc' ? '>' : '<';
      let select = this.filtered(query).selectAll();
      if (!timeOnly)
        select = select.where(column, part.part === 0 ? 'is not' : 'is', null);
      if (from && from.part === part.part) {
        const values = valuesOf(from, part.keys);
        // The leading bound keeps the scan an index range (scripts/bench/audit-1m.sql); the OR picks the exact start.
        select = select.where(part.keys[0], `${op}=`, values[0]).where((eb) => {
          const after = (index: number): ReturnType<typeof eb.or> =>
            index === part.keys.length - 1
              ? eb(part.keys[index], op, values[index])
              : eb.or([
                  eb(part.keys[index], op, values[index]),
                  eb.and([
                    eb(part.keys[index], '=', values[index]),
                    after(index + 1),
                  ]),
                ]);
          return after(0);
        });
      }
      // Qualified with the table: the list selects every column under its own name (a time as text), and PostgreSQL binds an
      // unqualified ORDER BY name to that output column, so the time sort was over a computed text and never used an index.
      for (const key of part.keys)
        select = select.orderBy(`${AUDIT_TABLE}.${key}`, dir);
      return select.limit(take).execute<Record<string, unknown>>();
    };
    const position = (row: Record<string, unknown>): CursorPosition => {
      const value = timeOnly ? null : ((row[column] as string | null) ?? null);
      return {
        sort,
        order,
        filter,
        part: !timeOnly && value === null ? 1 : 0,
        value,
        occurredAt: new Date(row.occurredAt as string),
        id: String(row.id),
      };
    };
    /** Reads `take` rows across the parts from `from`, forwards or backwards. */
    const walk = async (
      reverse: boolean,
      from: CursorPosition | undefined,
      take: number,
    ) => {
      const ordered = reverse ? [...parts].reverse() : parts;
      const rows: Record<string, unknown>[] = [];
      let started = !from;
      for (const part of ordered) {
        if (!started && from && part.part !== from.part) continue;
        started = true;
        rows.push(
          ...(await read(
            part,
            reverse,
            from && from.part === part.part ? from : undefined,
            take - rows.length,
          )),
        );
        if (rows.length >= take) break;
      }
      return rows;
    };

    // The capped count, only when asked (perf-database.md 6: the list asks on its first page), runs beside the page:
    // with a rare search word each takes about 50 ms on a million rows (scripts/bench/audit-v2.mjs), one after the
    // other they would pass the 100 ms budget.
    const counting = query.count
      ? this.filtered(query)
          .select('id')
          .limit(AUDIT_TOTAL_CAP + 1)
          .execute<{ id: string }>()
      : undefined;
    counting?.catch(() => undefined);
    let rows: Record<string, unknown>[];
    let before: boolean;
    let after: boolean;
    if (direction === 'last') {
      const tail = await walk(true, undefined, limit + 1);
      before = tail.length > limit;
      after = false;
      rows = tail.slice(0, limit).reverse();
    } else if (direction === 'prev' && cursor) {
      const back = await walk(true, cursor, limit + 1);
      before = back.length > limit;
      after = true;
      rows = back.slice(0, limit).reverse();
    } else {
      const ahead = await walk(false, cursor, limit + 1);
      after = ahead.length > limit;
      before = Boolean(cursor);
      rows = ahead.slice(0, limit);
    }
    const counted = await counting;
    const page = rows.map(normalizeRow);
    // One permission check per object type and group for the whole page, however many rows carry it.
    const decided = new Map<string, Promise<boolean>>();
    const once: AuditGroupVisibility = (objectType, group) => {
      const key = `${objectType}\u0000${group}`;
      if (!decided.has(key))
        decided.set(key, Promise.resolve(visible(objectType, group)));
      return decided.get(key)!;
    };
    const data = await Promise.all(page.map((row) => this.mask(row, once)));
    const first = rows[0];
    const last = rows.at(-1);
    return {
      data,
      nextCursor: after && last ? encodeCursor(position(last)) : null,
      prevCursor: before && first ? encodeCursor(position(first)) : null,
      ...(counted
        ? {
            total: Math.min(counted.length, AUDIT_TOTAL_CAP),
            totalCapped: counted.length > AUDIT_TOTAL_CAP,
          }
        : {}),
    };
  }

  /**
   * The people who wrote the rows a query matches, at most `limit`, by name: the choices of the "Người làm" filter of a
   * record's Nhật ký (components.md, "A record's change log is its own Nhật ký tab"). Rows without a person (system,
   * anonymous) are left out. One grouped read on the query's own index.
   */
  async actors(
    query: AuditQuery,
    limit = 50,
  ): Promise<{ id: string; name: string | null }[]> {
    const rows = await this.filtered(query)
      .select(['actorId', 'actorName'])
      .where('actorId', 'is not', null)
      .groupBy(['actorId', 'actorName'])
      .limit(Math.min(Math.max(limit, 1), 200) * 2)
      .execute<{ actorId: string; actorName: string | null }>();
    const byId = new Map<string, string | null>();
    for (const row of rows) {
      const id = String(row.actorId);
      if (!byId.has(id) || (!byId.get(id) && row.actorName))
        byId.set(id, row.actorName);
    }
    return [...byId]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id))
      .slice(0, limit);
  }

  /**
   * Every row a query matches, newest first, with what is needed to sort it into a record's Nhật ký: at most `limit`.
   * One read, whatever the number of rows.
   */
  async trail(query: AuditQuery, limit = 5000): Promise<AuditEventRow[]> {
    const rows = await this.filtered(query)
      .select([
        'id',
        'occurredAt',
        'action',
        'actorType',
        'actorId',
        'actorName',
        'objectType',
        'objectId',
        'changes',
      ])
      .orderBy(`${AUDIT_TABLE}.occurredAt`, 'desc')
      .orderBy(`${AUDIT_TABLE}.id`, 'desc')
      .limit(limit)
      .execute<Record<string, unknown>>();
    return rows.map((row) => normalizeRow(row));
  }

  /** These rows, masked for the viewer, in one read; in the order of `ids`. */
  async byIds(
    ids: readonly string[],
    visible: AuditGroupVisibility,
  ): Promise<AuditEventRow[]> {
    if (!ids.length) return [];
    const rows = await this.database
      .connection()
      .query.selectFrom(AUDIT_TABLE)
      .selectAll()
      .where('id', 'in', [...ids])
      .execute<Record<string, unknown>>();
    const asked = new Map<string, Promise<boolean>>();
    const once: AuditGroupVisibility = (type, group) => {
      const key = `${type}\u0000${group}`;
      if (!asked.has(key))
        asked.set(key, Promise.resolve(visible(type, group)));
      return asked.get(key)!;
    };
    const found = new Map(
      await Promise.all(
        rows.map(async (row) => {
          const masked = await this.mask(normalizeRow(row), once);
          return [masked.id, masked] as const;
        }),
      ),
    );
    return ids.flatMap((id) => {
      const row = found.get(id);
      return row ? [row] : [];
    });
  }

  /** Whether a module has any row: one index probe (module, time). */
  async hasModule(module: string): Promise<boolean> {
    const row = await this.database
      .connection()
      .query.selectFrom(AUDIT_TABLE)
      .select('id')
      .where('module', '=', module)
      .limit(1)
      .executeTakeFirst<{ id: string }>();
    return Boolean(row);
  }

  async get(
    id: string,
    visible: AuditGroupVisibility,
  ): Promise<AuditEventRow | undefined> {
    const row = await this.database
      .connection()
      .query.selectFrom(AUDIT_TABLE)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Record<string, unknown>>();
    return row ? this.mask(normalizeRow(row), visible) : undefined;
  }

  /**
   * Values of fields in an information group the viewer lacks are replaced by `{ hidden: group }`; the viewer still
   * sees that the field changed (audit.md: "Đã đổi N1").
   */
  async mask(
    row: AuditEventRow,
    visible: AuditGroupVisibility,
  ): Promise<AuditEventRow> {
    const registered = row.objectType
      ? this.objectTypes.get(row.objectType)
      : undefined;
    const groups = registered?.fieldGroups ?? {};
    const lineGroups = registered?.lineFieldGroups;
    if (
      (!registered?.fieldGroups && !lineGroups) ||
      !row.changes ||
      !row.objectType
    )
      return row;
    const objectType = row.objectType;
    const allowed = new Map<string, boolean>();
    const canSee = async (group: string) => {
      if (!allowed.has(group))
        allowed.set(group, await visible(objectType, group));
      return allowed.get(group)!;
    };
    const hideFields = async (
      fields: AuditChanges['fields'],
      of: Readonly<Record<string, string>> = groups,
    ) => {
      if (!fields) return fields;
      const result: Record<string, { from: unknown; to: unknown }> = {};
      for (const [name, change] of Object.entries(fields)) {
        const group = of[name];
        result[name] =
          group && !(await canSee(group))
            ? { from: { hidden: group }, to: { hidden: group } }
            : change;
      }
      return result;
    };
    const hideRecord = async (
      record: Readonly<Record<string, unknown>> | undefined,
      of: Readonly<Record<string, string>> = groups,
    ) => {
      if (!record) return record;
      const result: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(record)) {
        const group = of[name];
        result[name] =
          group && !(await canSee(group)) ? { hidden: group } : value;
      }
      return result;
    };
    const rows: Record<string, NonNullable<AuditChanges['rows']>[string]> = {};
    for (const [relation, change] of Object.entries(row.changes.rows ?? {})) {
      const of = lineGroups?.[relation] ?? groups;
      rows[relation] = {
        added: await Promise.all(
          change.added.map((item) =>
            hideRecord(item as Record<string, unknown>, of),
          ),
        ),
        removed: await Promise.all(
          change.removed.map((item) =>
            hideRecord(item as Record<string, unknown>, of),
          ),
        ),
        changed: await Promise.all(
          change.changed.map(async (item) => ({
            ...item,
            fields: await hideFields(item.fields, of),
          })),
        ),
        ...(change.more ? { more: change.more } : {}),
      };
    }

    return {
      ...row,
      changes: {
        ...row.changes,
        fields: await hideFields(row.changes.fields),
        snapshot: await hideRecord(row.changes.snapshot),
        ...(row.changes.rows ? { rows } : {}),
      },
    };
  }

  async retention(
    connection: DatabaseConnection = this.database.connection(),
  ): Promise<
    {
      category: AuditCategory;
      days: number | null;
      updatedById: string | null;
      updatedAt: string | null;
    }[]
  > {
    const rows = await connection.query
      .selectFrom(AUDIT_RETENTION_TABLE)
      .selectAll()
      .execute<Record<string, unknown>>();
    const byCategory = new Map(
      rows.map((row) => [row.category as string, row]),
    );
    return AUDIT_CATEGORIES.map((category) => {
      const row = byCategory.get(category);
      return {
        category,
        days: row?.days == null ? null : Number(row.days),
        updatedById: (row?.updatedById as string | null | undefined) ?? null,
        updatedAt: row?.updatedAt
          ? new Date(row.updatedAt as string).toISOString()
          : null,
      };
    });
  }

  /** Sets the retention of the given groups and records the change, in one transaction. */
  async setRetention(
    changes: Partial<Record<AuditCategory, number | null>>,
    actorId: string | undefined,
  ): Promise<void> {
    await this.database.connection().transaction(async (transaction) => {
      const before = new Map(
        (await this.retention(transaction)).map((row) => [
          row.category,
          row.days,
        ]),
      );
      const fields: Record<string, { from: unknown; to: unknown }> = {};
      for (const category of AUDIT_CATEGORIES) {
        if (!(category in changes)) continue;
        const days = changes[category] ?? null;
        if ((before.get(category) ?? null) === days) continue;
        fields[category] = { from: before.get(category) ?? null, to: days };
        const values = {
          days,
          updatedById: actorId ?? null,
          updatedAt: new Date(),
        };
        const updated = await transaction.query
          .updateTable(AUDIT_RETENTION_TABLE)
          .set(values)
          .where('category', '=', category)
          .execute();
        if (!updated.updatedCount)
          await transaction.query
            .insertInto(AUDIT_RETENTION_TABLE)
            .values({ category, ...values })
            .execute();
      }
      if (Object.keys(fields).length)
        await this.record(transaction, {
          category: 'admin',
          action: 'audit.retentionUpdate',
          objectType: 'audit.retention',
          changes: { fields },
        });
    });
  }

  /**
   * Deletes rows past their group's retention, `batchSize` rows per transaction along the time index, so the table is
   * never locked for long, then records one row with the counts (audit.md, "Lưu giữ").
   */
  async purgeExpired(
    now = new Date(),
    batchSize = 1000,
    maxBatches = 1000,
    pauseMs = 50,
  ): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const { category, days } of await this.retention()) {
      if (days == null) continue;
      const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      let total = 0;
      for (let batch = 0; batch < maxBatches; batch += 1) {
        const removed = await this.database
          .connection()
          .transaction(async (transaction) => {
            const rows = await transaction.query
              .selectFrom(AUDIT_TABLE)
              .select('id')
              .where('category', '=', category)
              .where('occurredAt', '<', cutoff)
              .limit(batchSize)
              .execute<{ id: string }>();
            if (!rows.length) return 0;
            // A link goes with its row (index on eventId).
            await transaction.query
              .deleteFrom(AUDIT_LINKS_TABLE)
              .where(
                'eventId',
                'in',
                rows.map((row) => row.id),
              )
              .execute();
            await transaction.query
              .deleteFrom(AUDIT_TABLE)
              .where(
                'id',
                'in',
                rows.map((row) => row.id),
              )
              .execute();
            return rows.length;
          });
        total += removed;
        if (removed < batchSize) break;
        // Lets the business writes waiting on the table go between batches.
        if (pauseMs)
          await new Promise((resolve) => setTimeout(resolve, pauseMs));
      }
      if (total) counts[category] = total;
    }
    if (Object.keys(counts).length)
      await this.recordStandalone({
        category: 'admin',
        action: 'audit.purge',
        actor: { type: 'system' },
        source: 'system',
        objectType: 'audit.retention',
        changes: { details: { deleted: counts } },
      });
    return counts;
  }
}

function normalizeRow(row: Record<string, unknown>): AuditEventRow {
  const parse = (value: unknown) =>
    typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  const { searchText: _searchText, ...rest } = row;
  return {
    ...(rest as unknown as AuditEventRow),
    occurredAt: new Date(row.occurredAt as string).toISOString(),
    changes: (parse(row.changes) as AuditChanges | null) ?? null,
    actorUnits: (parse(row.actorUnits) as AuditActorUnit[] | null) ?? null,
  };
}

export const auditServiceToken: ServiceToken<AuditService> =
  createServiceToken<AuditService>('erp2.audit');
