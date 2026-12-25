import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { Knex } from 'knex';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { AuditService } from '../audit/service.js';
import { CODE_PATTERN, LEGACY_UNIT_CODE_PATTERN } from '../shared/codes.js';
import { memoizePerRequest } from '../telemetry/request-store.js';
import {
  grantorStore,
  type Grantor,
  type RoleGrants,
} from '../permissions/grantor-store.js';
import { readRoleUnitLimits } from './role-units.js';
import { ORG_SUBJECTS } from './subjects.js';
import { nameKey } from './same-name.js';
import {
  ancestorsOf,
  AUTO_MODES,
  buildSnapshot,
  INTAKE_MODES,
  type AutoMode,
  type IntakeMode,
  createsCycle,
  deputyUnits,
  descendantsOf,
  headedUnits,
  memberUnitsWithAncestors,
  intakeOf,
  type OrgMembership,
  type OrgSnapshot,
  type OrgUnit,
} from './tree.js';

export const ORG_TABLES = {
  units: 'orgUnits',
  deputies: 'orgUnitDeputies',
  memberships: 'orgMemberships',
  state: 'orgState',
  dispatchers: 'orgUnitDispatchers',
  autoAssignees: 'orgUnitAutoAssignees',
} as const;
/** The unit row is locked through the transaction's knex by its physical name (round robin's position). */
const UNITS_TABLE = 'org_units';

/**
 * A unit code as it may name an existing unit: codes made before the shared rule may hold capitals. A new code follows
 * `CODE_PATTERN` (server/shared/codes.ts); a code never changes once created.
 */
export const UNIT_CODE_PATTERN = LEGACY_UNIT_CODE_PATTERN;

export type OrgErrorReason =
  | 'UNIT_NOT_FOUND'
  | 'UNIT_EXISTS'
  | 'UNIT_NAME_EXISTS'
  | 'INVALID_UNIT_CODE'
  | 'PARENT_NOT_FOUND'
  | 'PARENT_CYCLE'
  | 'USER_NOT_FOUND'
  | 'MEMBER_NOT_FOUND'
  | 'HEAD_IS_DEPUTY'
  | 'MOVE_TARGET_INVALID'
  | 'PRIMARY_NOT_UNIQUE'
  | 'INTAKE_INVALID'
  | 'TRANSFER_TARGET_INVALID'
  | 'TRANSFER_SEAT_INVALID'
  | 'TRANSFER_UNDO_STALE';

/** A refusal the routes turn into an `ApiError` with this reason, which the page translates. */
export class OrgError extends Error {
  constructor(
    readonly reason: OrgErrorReason,
    message: string,
    /** The input field the refusal is about, for a field violation. */
    readonly field?: string,
  ) {
    super(message);
    this.name = 'OrgError';
  }
}

export interface CreateUnitInput {
  readonly id: string;
  readonly title: string;
  readonly parentId?: string | null;
  readonly headId?: string | null;
  readonly deputyIds?: readonly string[];
  readonly sortOrder?: number;
  /** One of the identity tone names, or null to hash it from the code; the route checks the name. */
  readonly tone?: string | null;
}

export interface UpdateUnitInput {
  readonly title?: string;
  readonly parentId?: string | null;
  readonly headId?: string | null;
  readonly deputyIds?: readonly string[];
  readonly sortOrder?: number;
  readonly tone?: string | null;
}

/** What a write did: the users whose inherited access may have changed, already notified to refresh. */
export interface OrgWriteResult {
  readonly changedUsers: readonly string[];
  /**
   * When the write made a unit someone's primary unit: the primary unit it replaced, per person (null when they had
   * none), so the page can say which unit stopped being primary (UX review F22).
   */
  readonly replacedPrimary?: readonly {
    readonly userId: string;
    readonly unitId: string | null;
    readonly title: string | null;
  }[];
}

/** Where a moved unit goes, relative to `targetId`: as its last child, or just before or after it among its siblings. */
export type MovePosition = 'into' | 'before' | 'after';

/** One unit of a person, as `setUserUnits` replaces them. */
export interface UserUnitInput {
  readonly unitId: string;
  readonly primary?: boolean;
  readonly title?: string | null;
}

/** Why a unit cannot be deleted: it is or was in use (build-decisions.md, "Sửa sau rà soát UX", deletion policy). */
export type UnitUseReason =
  | 'HAS_CHILDREN'
  | 'HAS_PEOPLE'
  | 'HAD_PEOPLE'
  | 'HAS_ROLE_ASSIGNMENTS'
  | 'HAS_DOCUMENTS'
  | 'HAS_NUMBER_COUNTERS'
  | 'HAS_WORK'
  | 'UNIT_NOT_FOUND';

export interface UnitDeletion {
  readonly id: string;
  readonly title: string | null;
  readonly deletable: boolean;
  readonly reasons: readonly UnitUseReason[];
  /** For a unit that cannot be deleted: whether it can still be turned off instead. */
  readonly archivable: boolean;
}

interface PermissionNotifier {
  withTransaction(transaction: DatabaseConnection): {
    notifyAssignmentsChanged(subject: {
      type: string;
      id: string;
    }): Promise<void>;
    listAssignments(): Promise<
      readonly {
        permissionSet: string;
        subject: { type: string; id: string };
      }[]
    >;
    get(key: string): Promise<RoleGrants | undefined>;
    protection(key: string): { unrestricted?: boolean } | undefined;
  };
}

const truthy = (value: unknown) =>
  value === true || value === 1 || value === '1';

/** Whether a unit's own trail row shows it once had a member, a head or a deputy. */
function hadPeople(action: string, changes: unknown): boolean {
  let value = changes;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return false;
    }
  }
  const parsed = (value ?? {}) as {
    fields?: Record<string, { to?: unknown }>;
    rows?: Record<string, { added?: readonly unknown[] }>;
  };
  if (action === 'org.memberAdd')
    return Boolean(parsed.rows?.members?.added?.length);
  return (
    Boolean(parsed.fields?.headId?.to) ||
    Boolean(parsed.rows?.deputies?.added?.length)
  );
}

/** A unit as the database returns it; SQLite answers booleans as 0 and 1. */
interface UnitRecord {
  readonly id: string;
  readonly title: string;
  readonly parentId: string | null;
  readonly headId: string | null;
  readonly sortOrder: number | string | null;
  readonly active: boolean | number | string;
  readonly tone?: string | null;
  readonly intakeMode?: string | null;
  readonly intakeAssigneeId?: string | null;
  readonly intakeAutoMode?: string | null;
}

const unitRow = (row: UnitRecord): OrgUnit => ({
  id: row.id,
  title: row.title,
  parentId: row.parentId ?? null,
  headId: row.headId ?? null,
  sortOrder: Number(row.sortOrder ?? 0),
  active: truthy(row.active),
  tone: typeof row.tone === 'string' && row.tone ? row.tone : null,
  ...(row.intakeMode
    ? {
        intake: {
          mode: (INTAKE_MODES as readonly string[]).includes(row.intakeMode)
            ? (row.intakeMode as IntakeMode)
            : 'dispatch',
          assigneeId: row.intakeAssigneeId ?? null,
          autoMode: (AUTO_MODES as readonly string[]).includes(
            row.intakeAutoMode ?? '',
          )
            ? (row.intakeAutoMode as AutoMode)
            : null,
        },
      }
    : {}),
});

/** What `setIntake` takes: the whole intake of a unit (assignment.md, tab "Nhận việc"). */
export interface IntakeInput {
  readonly mode: IntakeMode;
  readonly assigneeId?: string | null;
  readonly autoMode?: AutoMode | null;
  /** Dispatchers besides the head and deputies. */
  readonly dispatcherIds?: readonly string[];
  /** Who Chia tự động deals to, in order; empty for every member. */
  readonly autoAssigneeIds?: readonly string[];
}

/**
 * The organisation (docs/design/organization.md). Reads come from one in-memory snapshot per version: a request reads
 * the version row once and reloads the tree only when another write raised it. Every write runs in one transaction that
 * raises the version, records the audit trail and asks the affected users' clients to refresh after the commit.
 */
export class OrganizationService {
  private cached?: OrgSnapshot;

  constructor(
    private readonly database: DatabaseManager,
    private readonly audit: () => AuditService | undefined,
    private readonly users: () => UserAdministrationService | undefined,
    private readonly permissions: () => PermissionNotifier | undefined,
  ) {}

  /** The current snapshot: at most one version read per request, and a reload only after a write. */
  snapshot(): Promise<OrgSnapshot> {
    return memoizePerRequest('erp2.org.snapshot', async () => {
      const connection = this.database.connection();
      const version = await this.versionOf(connection);
      if (this.cached?.version === version) return this.cached;
      const snapshot = await this.load(connection, version);
      // Another request may have loaded a newer one meanwhile; keep the newest.
      if (!this.cached || this.cached.version <= snapshot.version)
        this.cached = snapshot;
      return snapshot;
    });
  }

  /**
   * The snapshot last loaded, without a read: for code that may not query, such as the audit row written inside a
   * caller's transaction. Current after any `snapshot()` of the same request; undefined before the first load.
   */
  peek(): OrgSnapshot | undefined {
    return this.cached;
  }

  /**
   * A fresh snapshot read through `connection`, for a transaction that writes the organisation and must see its own
   * rows before the version is raised; never cached.
   */
  async snapshotIn(connection: DatabaseConnection): Promise<OrgSnapshot> {
    return this.load(connection, await this.versionOf(connection));
  }

  /**
   * The snapshot for a transaction that only reads the tree (perf-database.md, 3a): the version is read through `tx`,
   * and when it is the version of the snapshot this process holds, that snapshot is the tree `tx` sees, since every
   * write raises the version in its own transaction. Otherwise (the tree changed since, or `tx` itself raised the
   * version) it is loaded through `tx` like {@link snapshotIn} and not kept, as `tx` may not commit. One query instead of
   * six while the tree is unchanged.
   */
  async snapshotFor(tx: DatabaseConnection): Promise<OrgSnapshot> {
    const version = await this.versionOf(tx);
    const cached = this.cached;
    if (cached?.version === version) return cached;
    return this.load(tx, version);
  }

  private async versionOf(connection: DatabaseConnection): Promise<number> {
    const row = await connection.query
      .selectFrom(ORG_TABLES.state)
      .select('version')
      .where('id', '=', 1)
      .executeTakeFirst<{ version: unknown }>();
    return Number(row?.version ?? 0);
  }

  private async load(
    connection: DatabaseConnection,
    version: number,
  ): Promise<OrgSnapshot> {
    const [units, deputies, memberships, dispatchers, autoAssignees] =
      await Promise.all([
        connection.query
          .selectFrom(ORG_TABLES.units)
          .select([
            'id',
            'title',
            'parentId',
            'headId',
            'sortOrder',
            'active',
            'tone',
            'intakeMode',
            'intakeAssigneeId',
            'intakeAutoMode',
          ])
          .execute<UnitRecord>(),
        connection.query
          .selectFrom(ORG_TABLES.deputies)
          .select(['unitId', 'userId'])
          .execute<{ unitId: unknown; userId: unknown }>(),
        // A fixed order (when the person joined, then the codes): `membershipsOf` lists a person's units in it, so "the
        // earliest remaining unit" is well defined and a membership put back with its date takes its old place.
        connection.query
          .selectFrom(ORG_TABLES.memberships)
          .select(['unitId', 'userId', 'isPrimary', 'title'])
          .orderBy('createdAt')
          .orderBy('unitId')
          .orderBy('userId')
          .execute<{
            unitId: unknown;
            userId: unknown;
            isPrimary: unknown;
            title: unknown;
          }>(),
        connection.query
          .selectFrom(ORG_TABLES.dispatchers)
          .select(['unitId', 'userId'])
          .execute<{ unitId: unknown; userId: unknown }>(),
        connection.query
          .selectFrom(ORG_TABLES.autoAssignees)
          .select(['unitId', 'userId', 'sortOrder'])
          .execute<{ unitId: unknown; userId: unknown; sortOrder: unknown }>(),
      ]);
    return buildSnapshot({
      dispatchers: dispatchers.map((row) => ({
        unitId: String(row.unitId),
        userId: String(row.userId),
      })),
      autoAssignees: autoAssignees.map((row) => ({
        unitId: String(row.unitId),
        userId: String(row.userId),
        sortOrder: Number(row.sortOrder ?? 0),
      })),
      version,
      units: units.map(unitRow),
      deputies: deputies.map((row) => ({
        unitId: String(row.unitId),
        userId: String(row.userId),
      })),
      memberships: memberships.map((row): OrgMembership => ({
        unitId: String(row.unitId),
        userId: String(row.userId),
        isPrimary: truthy(row.isPrimary),
        title: typeof row.title === 'string' && row.title ? row.title : null,
      })),
    });
  }

  private async bumpVersion(transaction: DatabaseConnection): Promise<void> {
    const current = await this.versionOf(transaction);
    const updated = await transaction.query
      .updateTable(ORG_TABLES.state)
      .set({ version: current + 1 })
      .where('id', '=', 1)
      .execute();
    if (!updated.updatedCount)
      await transaction.query
        .insertInto(ORG_TABLES.state)
        .values({ id: 1, version: current + 1 })
        .execute();
    await this.assertNoGain(transaction);
  }

  /**
   * Every write of the organisation passes here before it commits: a role someone now receives through a unit or a
   * seat, and did not have when the request came in, is a role the caller gives them (permissions/escalation.ts).
   */
  private async assertNoGain(transaction: DatabaseConnection): Promise<void> {
    // Oneself: every right of the role. Someone else: only those of "Cài đặt hệ thống", and the trail says it.
    const grantor = grantorStore.getStore();
    const before = grantor?.orgBefore;
    const sets = this.permissions()?.withTransaction(transaction);
    if (!grantor || grantor.unrestricted || !before || !sets) return;
    const after = await this.snapshotIn(transaction);
    const subjectsOf = (snapshot: OrgSnapshot, userId: string) => [
      ...memberUnitsWithAncestors(snapshot, userId).map((id) => `${ORG_SUBJECTS.unit}:${id}`),
      ...(headedUnits(snapshot, userId).length
        ? [`${ORG_SUBJECTS.head}:*`]
        : []),
      ...(deputyUnits(snapshot, userId).length
        ? [`${ORG_SUBJECTS.deputy}:*`]
        : []),
    ];
    const gains: { userId: string; gained: Set<string>; had: Set<string> }[] =
      [];
    for (const userId of new Set([
      ...after.membershipsOf.keys(),
      ...after.headOf.keys(),
      ...after.deputyOf.keys(),
    ])) {
      const had = new Set(subjectsOf(before, userId));
      const gained = new Set(
        subjectsOf(after, userId).filter((subject) => !had.has(subject)),
      );
      // Heading a unit that carries a role is asking for that role too, though the seat itself does not give it.
      if (userId === grantor.userId) {
        const seatsOf = (snapshot: OrgSnapshot) => [
          ...headedUnits(snapshot, userId),
          ...deputyUnits(snapshot, userId),
        ];
        const seated = new Set(seatsOf(before));
        for (let id of seatsOf(after).filter((seat) => !seated.has(seat))) {
          for (; id; id = after.units.get(id)?.parentId ?? '') {
            const subject = `${ORG_SUBJECTS.unit}:${id}`;
            if (!had.has(subject)) gained.add(subject);
          }
        }
      }
      if (gained.size) gains.push({ userId, gained, had });
    }
    if (!gains.length) return;
    // Loaded here: the permission modules import this service on their way up.
    const { assertCanAdmit, assertCanGiveRole } =
      await import('../permissions/escalation.js');
    const rows = await sets.listAssignments();
    const admitted: { userId: string; role: string; unitId: string }[] = [];
    for (const { userId, gained, had } of gains) {
      had.add(`user:${userId}`);
      had.add('authenticated:*');
      const held = new Set(
        rows
          .filter((row) => had.has(`${row.subject.type}:${row.subject.id}`))
          .map((row) => row.permissionSet),
      );
      for (const row of rows) {
        const subject = `${row.subject.type}:${row.subject.id}`;
        if (!gained.has(subject) || held.has(row.permissionSet)) continue;
        const set = await sets.get(row.permissionSet);
        const unrestricted = Boolean(
          sets.protection(row.permissionSet)?.unrestricted,
        );
        if (userId === grantor.userId)
          await assertCanGiveRole(row.permissionSet, set, unrestricted);
        else if (
          await assertCanAdmit(row.permissionSet, set, unrestricted)
        ) {
          const seats =
            row.subject.type === ORG_SUBJECTS.head
              ? headedUnits(after, userId).filter(
                  (id) => !headedUnits(before, userId).includes(id),
                )
              : row.subject.type === ORG_SUBJECTS.deputy
                ? deputyUnits(after, userId).filter(
                    (id) => !deputyUnits(before, userId).includes(id),
                  )
                : [row.subject.id];
          if (seats[0])
            admitted.push({
              userId,
              role: row.permissionSet,
              unitId: seats[0],
            });
        }
      }
    }
    await this.recordAdmitted(transaction, after, grantor, admitted);
  }

  /** "Ai nhận thêm vai trò gì vì vào phòng nào", one row each. */
  private async recordAdmitted(
    transaction: DatabaseConnection,
    snapshot: OrgSnapshot,
    grantor: Grantor,
    admitted: readonly { userId: string; role: string; unitId: string }[],
  ): Promise<void> {
    const fresh = admitted.filter((row) => {
      const key = `${row.userId}:${row.role}:${row.unitId}`;
      if (grantor.logged.has(key)) return false;
      grantor.logged.add(key);
      return true;
    });
    if (!fresh.length) return;
    const names = await this.namesIn(
      transaction,
      fresh.map((row) => row.userId),
    );
    const sets = this.permissions()?.withTransaction(transaction);
    for (const { userId, role, unitId } of fresh) {
      const title = (await sets?.get(role))?.title;
      const roleTitle = typeof title === 'string' ? title : role;
      const unit = snapshot.units.get(unitId)?.title ?? unitId;
      await this.record(transaction, {
        category: 'admin',
        action: 'permission.orgChange',
        objectType: 'user',
        objectId: userId,
        objectLabel: names.get(userId) ?? userId,
        changes: {
          details: {
            change: 'roleGained',
            unitId,
            // The role page's words take the unit only, so the role is named beside it.
            unitTitle: `${unit}: ${roleTitle}`,
            role,
            roleTitle,
          },
        },
        links: [
          { type: 'orgUnit', id: unitId },
          { type: 'role', id: role },
        ],
      });
    }
  }

  /** Users that exist and are enabled, checked through the transaction; otherwise `USER_NOT_FOUND`. */
  private async assertUsers(
    transaction: DatabaseConnection,
    ids: readonly string[],
  ): Promise<void> {
    const service = this.users()?.withConnection(transaction);
    if (!service) return;
    for (const id of new Set(ids)) {
      const user = await service.get(id);
      if (!user || user.disabledAt)
        throw new OrgError('USER_NOT_FOUND', `User ${id} does not exist.`);
    }
  }

  private unitOf(snapshot: OrgSnapshot, id: string): OrgUnit {
    const unit = snapshot.units.get(id);
    if (!unit) throw new OrgError('UNIT_NOT_FOUND', `Unit ${id} not found.`);
    return unit;
  }

  /** People whose inherited access follows the units given: members, heads and deputies of each. */
  private peopleOf(snapshot: OrgSnapshot, unitIds: Iterable<string>): string[] {
    const people = new Set<string>();
    for (const id of unitIds) {
      for (const row of snapshot.members.get(id) ?? []) people.add(row.userId);
      for (const user of snapshot.deputies.get(id) ?? []) people.add(user);
      const head = snapshot.units.get(id)?.headId;
      if (head) people.add(head);
    }
    return [...people];
  }

  /** Raises the version and asks each user's clients to reload their permissions once the transaction commits. */
  /** A write of its own, or one step of a caller's transaction (the Tổ chức grid saves many cells at once). */
  private unitOfWork<T>(
    outer: DatabaseConnection | undefined,
    run: (transaction: DatabaseConnection) => Promise<T>,
  ): Promise<T> {
    return outer ? run(outer) : this.database.connection().transaction(run);
  }

  private async finish(
    transaction: DatabaseConnection,
    changedUsers: Iterable<string>,
  ): Promise<OrgWriteResult> {
    await this.bumpVersion(transaction);
    const users = [...new Set(changedUsers)];
    const notifier = this.permissions()?.withTransaction(transaction);
    if (notifier)
      for (const id of users)
        await notifier.notifyAssignmentsChanged({ type: 'user', id });
    return { changedUsers: users };
  }

  private async record(
    transaction: DatabaseConnection,
    input: Parameters<AuditService['record']>[1],
  ): Promise<void> {
    await this.audit()?.record(transaction, input);
  }

  /** Display names of people, read through the transaction in pages of 100; an unknown id is left out. */
  private async namesIn(
    transaction: DatabaseConnection,
    ids: Iterable<string>,
  ): Promise<Map<string, string>> {
    const wanted = [...new Set(ids)];
    const names = new Map<string, string>();
    const service = this.users()?.withConnection(transaction);
    if (!service) return names;
    for (let at = 0; at < wanted.length; at += 100) {
      const page = await service.list({
        userIds: wanted.slice(at, at + 100),
        kind: 'all',
        pageSize: 100,
      });
      for (const user of page.items) names.set(user.id, user.name);
    }
    return names;
  }

  /**
   * One trail row per person whose roles may change because of a unit's members, head or deputies. The row names the
   * person (`objectLabel`) and the unit, so the permission trail reads "An: became deputy of Phòng 2" (UX review F20).
   */
  private async recordAccessChange(
    transaction: DatabaseConnection,
    unit: OrgUnit,
    changes: readonly { userId: string; change: string }[],
  ): Promise<void> {
    if (!changes.length) return;
    const names = await this.namesIn(
      transaction,
      changes.map((item) => item.userId),
    );
    for (const { userId, change } of changes)
      await this.record(transaction, {
        category: 'admin',
        action: 'permission.orgChange',
        objectType: 'user',
        objectId: userId,
        ...(names.has(userId) ? { objectLabel: names.get(userId) } : {}),
        changes: {
          details: { unitId: unit.id, unitTitle: unit.title, change },
        },
        links: [{ type: 'orgUnit', id: unit.id }],
      });
  }

  private async writeDeputies(
    transaction: DatabaseConnection,
    unitId: string,
    added: readonly string[],
    removed: readonly string[],
  ): Promise<void> {
    for (const userId of removed)
      await transaction.query
        .deleteFrom(ORG_TABLES.deputies)
        .where('unitId', '=', unitId)
        .where('userId', '=', userId)
        .execute();
    for (const userId of added)
      await transaction.query
        .insertInto(ORG_TABLES.deputies)
        .values({ unitId, userId })
        .execute();
  }

  /** A person cannot head a unit and deputise in it at once (UX review F12). */
  private assertHeadNotDeputy(
    headId: string | null | undefined,
    deputyIds: readonly string[],
  ): void {
    if (headId && deputyIds.includes(headId))
      throw new OrgError(
        'HEAD_IS_DEPUTY',
        'The head of a unit cannot also be one of its deputies.',
        'deputyIds',
      );
  }

  /** No two units in use under one parent read the same. */
  private assertFreeUnitName(
    snapshot: OrgSnapshot,
    title: string,
    parentId: string | null,
    except?: string,
  ): void {
    const wanted = nameKey(title);
    for (const unit of snapshot.units.values())
      if (
        unit.id !== except &&
        unit.active &&
        (unit.parentId ?? null) === parentId &&
        nameKey(unit.title) === wanted
      )
        throw new OrgError(
          'UNIT_NAME_EXISTS',
          `A unit named ${title} already sits there.`,
          'title',
        );
  }

  async createUnit(input: CreateUnitInput): Promise<OrgWriteResult> {
    if (!CODE_PATTERN.test(input.id))
      throw new OrgError(
        'INVALID_UNIT_CODE',
        'The unit code is not valid.',
        'id',
      );
    this.assertHeadNotDeputy(input.headId, input.deputyIds ?? []);
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      // Codes are unique ignoring case: data scopes match `|code|` with LIKE, which ignores case on SQLite and MySQL
      // (server/documents/registry.ts, `INTERNAL_COLUMNS`), so `P1` and `p1` would share a scope there.
      const lower = input.id.toLowerCase();
      if ([...snapshot.units.keys()].some((id) => id.toLowerCase() === lower))
        throw new OrgError('UNIT_EXISTS', `Unit ${input.id} already exists.`);
      const parentId = input.parentId ?? null;
      if (parentId !== null && !snapshot.units.has(parentId))
        throw new OrgError('PARENT_NOT_FOUND', `Unit ${parentId} not found.`);
      this.assertFreeUnitName(snapshot, input.title, parentId);
      const deputies = [...new Set(input.deputyIds ?? [])];
      await this.assertUsers(transaction, [
        ...(input.headId ? [input.headId] : []),
        ...deputies,
      ]);
      const now = new Date();
      const unit: OrgUnit = {
        id: input.id,
        title: input.title,
        parentId,
        headId: input.headId ?? null,
        sortOrder: input.sortOrder ?? 0,
        active: true,
        tone: input.tone ?? null,
      };
      await transaction.query
        .insertInto(ORG_TABLES.units)
        .values({ ...unit, createdAt: now, updatedAt: now })
        .execute();
      await this.writeDeputies(transaction, unit.id, deputies, []);
      await this.record(transaction, {
        category: 'admin',
        action: 'org.unitCreate',
        objectType: 'orgUnit',
        objectId: unit.id,
        objectLabel: unit.title,
        changes: {
          fields: {
            title: { from: null, to: unit.title },
            parentId: { from: null, to: unit.parentId },
            headId: { from: null, to: unit.headId },
            ...(unit.tone ? { tone: { from: null, to: unit.tone } } : {}),
          },
          ...(deputies.length
            ? {
                rows: {
                  deputies: { added: deputies, removed: [], changed: [] },
                },
              }
            : {}),
        },
      });
      const people = [...(unit.headId ? [unit.headId] : []), ...deputies];
      await this.recordAccessChange(transaction, unit, [
        ...(unit.headId ? [{ userId: unit.headId, change: 'headAdded' }] : []),
        ...deputies.map((userId) => ({ userId, change: 'deputyAdded' })),
      ]);
      return this.finish(transaction, people);
    });
  }

  async updateUnit(
    id: string,
    input: UpdateUnitInput,
    outer?: DatabaseConnection,
  ): Promise<OrgWriteResult> {
    return this.unitOfWork(outer, async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const before = this.unitOf(snapshot, id);
      const parentId =
        input.parentId === undefined ? before.parentId : input.parentId;
      if (parentId !== before.parentId) {
        if (parentId !== null && !snapshot.units.has(parentId))
          throw new OrgError('PARENT_NOT_FOUND', `Unit ${parentId} not found.`);
        if (createsCycle(snapshot, id, parentId))
          throw new OrgError(
            'PARENT_CYCLE',
            'A unit cannot sit under itself or under a unit below it.',
          );
      }
      // Only a new name or a new place is checked: units already named alike keep their other fields editable.
      const title = input.title ?? before.title;
      if (
        nameKey(title) !== nameKey(before.title) ||
        parentId !== before.parentId
      )
        this.assertFreeUnitName(snapshot, title, parentId, id);
      const headId = input.headId === undefined ? before.headId : input.headId;
      const oldDeputies = snapshot.deputies.get(id) ?? [];
      const newDeputies =
        input.deputyIds === undefined
          ? oldDeputies
          : [...new Set(input.deputyIds)];
      // Checked on the result, so naming the deputy head without dropping them from the deputies is refused too. Only
      // when the head or the deputies change: a unit saved that way before the rule keeps its other fields editable.
      if (input.headId !== undefined || input.deputyIds !== undefined)
        this.assertHeadNotDeputy(headId, newDeputies);
      const addedDeputies = newDeputies.filter((u) => !oldDeputies.includes(u));
      const removedDeputies = oldDeputies.filter(
        (u) => !newDeputies.includes(u),
      );
      await this.assertUsers(transaction, [
        ...(headId && headId !== before.headId ? [headId] : []),
        ...addedDeputies,
      ]);
      const after: OrgUnit = {
        ...before,
        title: input.title ?? before.title,
        parentId,
        headId,
        sortOrder: input.sortOrder ?? before.sortOrder,
        tone: input.tone === undefined ? (before.tone ?? null) : input.tone,
      };
      const fields: Record<string, { from: unknown; to: unknown }> = {};
      for (const key of ['title', 'parentId', 'headId', 'sortOrder'] as const)
        if (before[key] !== after[key])
          fields[key] = { from: before[key], to: after[key] };
      if ((before.tone ?? null) !== after.tone)
        fields.tone = { from: before.tone ?? null, to: after.tone };
      if (
        !Object.keys(fields).length &&
        !addedDeputies.length &&
        !removedDeputies.length
      )
        return { changedUsers: [] };
      await transaction.query
        .updateTable(ORG_TABLES.units)
        .set({
          title: after.title,
          parentId: after.parentId,
          headId: after.headId,
          sortOrder: after.sortOrder,
          tone: after.tone ?? null,
          updatedAt: new Date(),
        })
        .where('id', '=', id)
        .execute();
      await this.writeDeputies(transaction, id, addedDeputies, removedDeputies);
      await this.record(transaction, {
        category: 'admin',
        action: fields.parentId ? 'org.unitMove' : 'org.unitUpdate',
        objectType: 'orgUnit',
        objectId: id,
        objectLabel: after.title,
        changes: {
          ...(Object.keys(fields).length ? { fields } : {}),
          ...(addedDeputies.length || removedDeputies.length
            ? {
                rows: {
                  deputies: {
                    added: addedDeputies,
                    removed: removedDeputies,
                    changed: [],
                  },
                },
              }
            : {}),
        },
      });
      const accessChanges = [
        ...(before.headId !== after.headId && before.headId
          ? [{ userId: before.headId, change: 'headRemoved' }]
          : []),
        ...(before.headId !== after.headId && after.headId
          ? [{ userId: after.headId, change: 'headAdded' }]
          : []),
        ...addedDeputies.map((userId) => ({ userId, change: 'deputyAdded' })),
        ...removedDeputies.map((userId) => ({
          userId,
          change: 'deputyRemoved',
        })),
      ];
      await this.recordAccessChange(transaction, after, accessChanges);
      const changed = new Set(accessChanges.map((item) => item.userId));
      // A move changes what every person of the subtree inherits, and the scope of the heads and deputies above.
      if (fields.parentId)
        for (const user of this.peopleOf(snapshot, [
          id,
          ...descendantsOf(snapshot, id),
          ...ancestorsOf(snapshot, id),
          ...(parentId ? [parentId, ...ancestorsOf(snapshot, parentId)] : []),
        ]))
          changed.add(user);
      return this.finish(transaction, changed);
    });
  }

  /** Turns a unit on or off. Its subtree follows without its rows changing (organization.md, "Không xoá, chỉ tắt"). */
  async setActive(id: string, active: boolean): Promise<OrgWriteResult> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const unit = this.unitOf(snapshot, id);
      if (unit.active === active) return { changedUsers: [] };
      await transaction.query
        .updateTable(ORG_TABLES.units)
        .set({ active, updatedAt: new Date() })
        .where('id', '=', id)
        .execute();
      await this.record(transaction, {
        category: 'admin',
        action: active ? 'org.unitActivate' : 'org.unitDeactivate',
        objectType: 'orgUnit',
        objectId: id,
        objectLabel: unit.title,
        changes: { fields: { active: { from: !active, to: active } } },
      });
      return this.finish(
        transaction,
        this.peopleOf(snapshot, [
          id,
          ...descendantsOf(snapshot, id),
          ...ancestorsOf(snapshot, id),
        ]),
      );
    });
  }

  /** The primary unit a person has now, as the replaced-primary entry of a write result. */
  private previousPrimary(
    snapshot: OrgSnapshot,
    userId: string,
    newPrimary: string,
  ): { userId: string; unitId: string | null; title: string | null } | null {
    const current = (snapshot.membershipsOf.get(userId) ?? []).find(
      (row) => row.isPrimary,
    );
    if (current?.unitId === newPrimary) return null;
    return {
      userId,
      unitId: current?.unitId ?? null,
      title: current
        ? (snapshot.units.get(current.unitId)?.title ?? current.unitId)
        : null,
    };
  }

  /**
   * Adds members. `primary` makes the unit their primary one, clearing any other; `title` sets their job title in the
   * unit (also for people already in it). The result names, per person, the primary unit this replaced (F22).
   */
  async addMembers(
    unitId: string,
    userIds: readonly string[],
    primary = false,
    title?: string | null,
    outer?: DatabaseConnection,
  ): Promise<OrgWriteResult> {
    return this.unitOfWork(outer, async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const unit = this.unitOf(snapshot, unitId);
      const current = new Map(
        (snapshot.members.get(unitId) ?? []).map((row) => [row.userId, row]),
      );
      const wanted = [...new Set(userIds)];
      const added = wanted.filter((id) => !current.has(id));
      await this.assertUsers(transaction, added);
      const now = new Date();
      const replacedPrimary: NonNullable<
        OrgWriteResult['replacedPrimary']
      >[number][] = [];
      for (const userId of added) {
        // The first unit of a person becomes their primary one.
        const first = !(snapshot.membershipsOf.get(userId) ?? []).length;
        const isPrimary = primary || first;
        if (isPrimary) {
          const replaced = this.previousPrimary(snapshot, userId, unitId);
          if (replaced?.unitId) replacedPrimary.push(replaced);
          await this.clearPrimary(transaction, userId);
        }
        await transaction.query
          .insertInto(ORG_TABLES.memberships)
          .values({
            unitId,
            userId,
            isPrimary,
            title: title ?? null,
            createdAt: now,
          })
          .execute();
      }
      const kept = wanted.filter((id) => current.has(id));
      const madePrimary = primary
        ? kept.filter((id) => !current.get(id)!.isPrimary)
        : [];
      for (const userId of madePrimary) {
        const replaced = this.previousPrimary(snapshot, userId, unitId);
        if (replaced?.unitId) replacedPrimary.push(replaced);
        await this.markPrimary(transaction, unitId, userId);
      }
      const retitled =
        title === undefined
          ? []
          : kept.filter((id) => (current.get(id)!.title ?? null) !== title);
      for (const userId of retitled)
        await transaction.query
          .updateTable(ORG_TABLES.memberships)
          .set({ title })
          .where('unitId', '=', unitId)
          .where('userId', '=', userId)
          .execute();
      if (!added.length && !madePrimary.length && !retitled.length)
        return { changedUsers: [], replacedPrimary: [] };
      await this.record(transaction, {
        category: 'admin',
        action: 'org.memberAdd',
        objectType: 'orgUnit',
        objectId: unitId,
        objectLabel: unit.title,
        changes: {
          rows: {
            members: {
              added,
              removed: [],
              changed: retitled.map((id) => ({
                id,
                fields: {
                  title: { from: current.get(id)!.title ?? null, to: title },
                },
              })),
            },
          },
          ...(primary || replacedPrimary.length
            ? { details: { primary, madePrimary, replacedPrimary } }
            : {}),
        },
      });
      await this.recordAccessChange(
        transaction,
        unit,
        added.map((userId) => ({ userId, change: 'memberAdded' })),
      );
      return {
        ...(await this.finish(transaction, added)),
        replacedPrimary,
      };
    });
  }

  /** Removes one member; see {@link removeMembers}. */
  async removeMember(unitId: string, userId: string): Promise<OrgWriteResult> {
    return this.removeMembers(unitId, [userId]);
  }

  /**
   * Removes people from a unit in one transaction. A person keeps a primary unit while they belong anywhere: when the
   * unit was their primary one, the earliest remaining unit takes over. Refused with `MEMBER_NOT_FOUND` when one of
   * them is not a member, so a stale page changes nothing.
   */
  async removeMembers(
    unitId: string,
    userIds: readonly string[],
    outer?: DatabaseConnection,
  ): Promise<OrgWriteResult> {
    return this.unitOfWork(outer, async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const unit = this.unitOf(snapshot, unitId);
      const members = new Map(
        (snapshot.members.get(unitId) ?? []).map((row) => [row.userId, row]),
      );
      const removed = [...new Set(userIds)];
      const missing = removed.find((id) => !members.has(id));
      if (missing !== undefined)
        throw new OrgError(
          'MEMBER_NOT_FOUND',
          `${missing} is not a member of this unit.`,
        );
      for (const userId of removed)
        await this.dropMembership(
          transaction,
          snapshot,
          unitId,
          userId,
          members.get(userId)!.isPrimary,
        );
      await this.dropAutoSeats(transaction, snapshot, unitId, removed);
      await this.record(transaction, {
        category: 'admin',
        action: 'org.memberRemove',
        objectType: 'orgUnit',
        objectId: unitId,
        objectLabel: unit.title,
        changes: {
          rows: { members: { added: [], removed, changed: [] } },
        },
      });
      await this.recordAccessChange(
        transaction,
        unit,
        removed.map((userId) => ({ userId, change: 'memberRemoved' })),
      );
      return this.finish(transaction, removed);
    });
  }

  /** Deletes one membership row; a primary one hands primary to the person's earliest remaining unit. */
  private async dropMembership(
    transaction: DatabaseConnection,
    snapshot: OrgSnapshot,
    unitId: string,
    userId: string,
    wasPrimary: boolean,
    alsoLeaving: ReadonlySet<string> = new Set(),
  ): Promise<void> {
    await transaction.query
      .deleteFrom(ORG_TABLES.memberships)
      .where('unitId', '=', unitId)
      .where('userId', '=', userId)
      .execute();
    if (!wasPrimary) return;
    const next = (snapshot.membershipsOf.get(userId) ?? []).find(
      (row) => row.unitId !== unitId && !alsoLeaving.has(row.unitId),
    );
    if (next) await this.markPrimary(transaction, next.unitId, userId);
  }

  /**
   * Takes people who leave `unitId` off its Chia tự động list, inside the transaction that takes them out: work is dealt
   * only to members, so a name left behind deals nothing and makes the next save of Nhận việc refuse (`INTAKE_INVALID`).
   * When that empties the list of a unit in `auto` mode, the unit goes to `dispatch`: an empty list means every member,
   * while the router already sent the unit's work to its dispatchers once nobody named was left. One `org.intake` row
   * on the unit when anything changed. Returns each person's place in the list and the intake replaced, for an undo.
   */
  private async dropAutoSeats(
    transaction: DatabaseConnection,
    snapshot: OrgSnapshot,
    unitId: string,
    userIds: readonly string[],
  ): Promise<AutoSeatDrop | null> {
    const listed = snapshot.autoAssignees.get(unitId) ?? [];
    const leaving = new Set(userIds.filter((id) => listed.includes(id)));
    if (!leaving.size) return null;
    const rows = await transaction.query
      .selectFrom(ORG_TABLES.autoAssignees)
      .select(['userId', 'sortOrder'])
      .where('unitId', '=', unitId)
      .where('userId', 'in', [...leaving])
      .execute<{ userId: string; sortOrder: unknown }>();
    await transaction.query
      .deleteFrom(ORG_TABLES.autoAssignees)
      .where('unitId', '=', unitId)
      .where('userId', 'in', [...leaving])
      .execute();
    const intake = intakeOf(snapshot, unitId);
    const replaced =
      intake.mode === 'auto' && listed.every((id) => leaving.has(id))
        ? { mode: 'auto' as const, autoMode: intake.autoMode }
        : null;
    if (replaced)
      await transaction.query
        .updateTable(ORG_TABLES.units)
        .set({
          intakeMode: 'dispatch',
          intakeAutoMode: null,
          updatedAt: new Date(),
        })
        .where('id', '=', unitId)
        .execute();
    const unit = snapshot.units.get(unitId)!;
    const removed = listed.filter((id) => leaving.has(id));
    await this.record(transaction, {
      category: 'admin',
      action: 'org.intake',
      objectType: 'orgUnit',
      objectId: unitId,
      objectLabel: unit.title,
      changes: {
        ...(replaced
          ? {
              fields: {
                mode: { from: 'auto', to: 'dispatch' },
                ...(replaced.autoMode
                  ? { autoMode: { from: replaced.autoMode, to: null } }
                  : {}),
              },
            }
          : {}),
        rows: { autoAssignees: { added: [], removed, changed: [] } },
        details: { membersLeft: removed },
      },
    });
    return {
      seats: new Map(
        rows.map((row) => [String(row.userId), Number(row.sortOrder)]),
      ),
      replaced,
    };
  }

  /** Puts back what {@link dropAutoSeats} took, for an undo: the people at their places, and `auto` when it was left. */
  private async restoreAutoSeats(
    transaction: DatabaseConnection,
    snapshot: OrgSnapshot,
    unitId: string,
    seats: ReadonlyMap<string, number>,
    replaced: AutoSeatDrop['replaced'],
  ): Promise<void> {
    const listed = snapshot.autoAssignees.get(unitId) ?? [];
    const back = [...seats].filter(([userId]) => !listed.includes(userId));
    // Back to `auto` only while nobody changed the intake since: still `dispatch`, nobody named.
    const intake = intakeOf(snapshot, unitId);
    const reopen = replaced && intake.mode === 'dispatch' && !listed.length;
    if (!back.length && !reopen) return;
    const now = new Date();
    for (const [userId, sortOrder] of back)
      await transaction.query
        .insertInto(ORG_TABLES.autoAssignees)
        .values({ unitId, userId, sortOrder, createdAt: now })
        .execute();
    if (reopen)
      await transaction.query
        .updateTable(ORG_TABLES.units)
        .set({
          intakeMode: 'auto',
          intakeAutoMode: replaced.autoMode,
          updatedAt: now,
        })
        .where('id', '=', unitId)
        .execute();
    const unit = snapshot.units.get(unitId)!;
    await this.record(transaction, {
      category: 'admin',
      action: 'org.intake',
      objectType: 'orgUnit',
      objectId: unitId,
      objectLabel: unit.title,
      changes: {
        ...(reopen
          ? {
              fields: {
                mode: { from: 'dispatch', to: 'auto' },
                ...(replaced.autoMode
                  ? { autoMode: { from: null, to: replaced.autoMode } }
                  : {}),
              },
            }
          : {}),
        rows: {
          autoAssignees: {
            added: back.map(([userId]) => userId),
            removed: [],
            changed: [],
          },
        },
      },
    });
  }

  /** Sets a member's job title in a unit; null clears it. Recorded as a change of the unit's members. */
  async setMemberTitle(
    unitId: string,
    userId: string,
    title: string | null,
    outer?: DatabaseConnection,
  ): Promise<OrgWriteResult> {
    return this.unitOfWork(outer, async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const unit = this.unitOf(snapshot, unitId);
      const membership = (snapshot.members.get(unitId) ?? []).find(
        (row) => row.userId === userId,
      );
      if (!membership)
        throw new OrgError('MEMBER_NOT_FOUND', 'Not a member of this unit.');
      if ((membership.title ?? null) === title) return { changedUsers: [] };
      await transaction.query
        .updateTable(ORG_TABLES.memberships)
        .set({ title })
        .where('unitId', '=', unitId)
        .where('userId', '=', userId)
        .execute();
      await this.record(transaction, {
        category: 'admin',
        action: 'org.unitUpdate',
        objectType: 'orgUnit',
        objectId: unitId,
        objectLabel: unit.title,
        changes: {
          rows: {
            members: {
              added: [],
              removed: [],
              changed: [
                {
                  id: userId,
                  fields: {
                    title: { from: membership.title ?? null, to: title },
                  },
                },
              ],
            },
          },
        },
      });
      // A title is for display: nobody's roles change.
      await this.bumpVersion(transaction);
      return { changedUsers: [] };
    });
  }

  /**
   * Replaces the units one person belongs to, from the Users page (UX review F2): units added, removed, retitled and
   * the primary one, in one transaction, each recorded as the Tổ chức page records it. With no unit marked primary the
   * current primary unit stays when it is kept, else the first unit listed becomes primary.
   */
  async setUserUnits(
    userId: string,
    units: readonly UserUnitInput[],
  ): Promise<OrgWriteResult> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const wanted = new Map<string, UserUnitInput>();
      for (const item of units) wanted.set(item.unitId, item);
      for (const id of wanted.keys()) this.unitOf(snapshot, id);
      const marked = [...wanted.values()].filter((item) => item.primary);
      if (marked.length > 1)
        throw new OrgError(
          'PRIMARY_NOT_UNIQUE',
          'A person has one primary unit.',
          'units',
        );
      const current = new Map(
        (snapshot.membershipsOf.get(userId) ?? []).map((row) => [
          row.unitId,
          row,
        ]),
      );
      const added = [...wanted.keys()].filter((id) => !current.has(id));
      const removed = [...current.keys()].filter((id) => !wanted.has(id));
      if (added.length) await this.assertUsers(transaction, [userId]);
      const keptPrimary = [...current.values()].find(
        (row) => row.isPrimary && wanted.has(row.unitId),
      )?.unitId;
      const primary = wanted.size
        ? (marked[0]?.unitId ?? keptPrimary ?? [...wanted.keys()][0])
        : null;
      const replaced =
        primary !== null
          ? this.previousPrimary(snapshot, userId, primary)
          : null;
      const now = new Date();
      const removedSet = new Set(removed);
      for (const unitId of removed) {
        await this.dropMembership(
          transaction,
          snapshot,
          unitId,
          userId,
          false,
          removedSet,
        );
        await this.dropAutoSeats(transaction, snapshot, unitId, [userId]);
      }
      for (const unitId of added)
        await transaction.query
          .insertInto(ORG_TABLES.memberships)
          .values({
            unitId,
            userId,
            isPrimary: false,
            title: wanted.get(unitId)!.title ?? null,
            createdAt: now,
          })
          .execute();
      const retitled = [...wanted.values()].filter(
        (item) =>
          current.has(item.unitId) &&
          item.title !== undefined &&
          (current.get(item.unitId)!.title ?? null) !== (item.title ?? null),
      );
      for (const item of retitled)
        await transaction.query
          .updateTable(ORG_TABLES.memberships)
          .set({ title: item.title ?? null })
          .where('unitId', '=', item.unitId)
          .where('userId', '=', userId)
          .execute();
      if (primary !== null)
        await this.markPrimary(transaction, primary, userId);

      for (const unitId of added) {
        const unit = snapshot.units.get(unitId)!;
        await this.record(transaction, {
          category: 'admin',
          action: 'org.memberAdd',
          objectType: 'orgUnit',
          objectId: unitId,
          objectLabel: unit.title,
          changes: {
            rows: { members: { added: [userId], removed: [], changed: [] } },
          },
        });
        await this.recordAccessChange(transaction, unit, [
          { userId, change: 'memberAdded' },
        ]);
      }
      for (const unitId of removed) {
        const unit = snapshot.units.get(unitId)!;
        await this.record(transaction, {
          category: 'admin',
          action: 'org.memberRemove',
          objectType: 'orgUnit',
          objectId: unitId,
          objectLabel: unit.title,
          changes: {
            rows: { members: { added: [], removed: [userId], changed: [] } },
          },
        });
        await this.recordAccessChange(transaction, unit, [
          { userId, change: 'memberRemoved' },
        ]);
      }
      for (const item of retitled) {
        const unit = snapshot.units.get(item.unitId)!;
        await this.record(transaction, {
          category: 'admin',
          action: 'org.unitUpdate',
          objectType: 'orgUnit',
          objectId: unit.id,
          objectLabel: unit.title,
          changes: {
            rows: {
              members: {
                added: [],
                removed: [],
                changed: [
                  {
                    id: userId,
                    fields: {
                      title: {
                        from: current.get(item.unitId)!.title ?? null,
                        to: item.title ?? null,
                      },
                    },
                  },
                ],
              },
            },
          },
        });
      }
      const before =
        [...current.values()].find((row) => row.isPrimary)?.unitId ?? null;
      if (primary !== null && primary !== before) {
        await this.record(transaction, {
          category: 'admin',
          action: 'org.primarySet',
          objectType: 'user',
          objectId: userId,
          objectLabel: primary
            ? (snapshot.units.get(primary)?.title ?? primary)
            : undefined,
          changes: { fields: { primaryUnitId: { from: before, to: primary } } },
        });
      }
      const changed = added.length || removed.length ? [userId] : [];
      return {
        ...(await this.finish(transaction, changed)),
        replacedPrimary: replaced?.unitId ? [replaced] : [],
      };
    });
  }

  /** Makes `unitId` the person's primary unit; the previous one stops being primary in the same transaction. */
  async setPrimary(unitId: string, userId: string): Promise<OrgWriteResult> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const unit = this.unitOf(snapshot, unitId);
      const memberships = snapshot.membershipsOf.get(userId) ?? [];
      const target = memberships.find((row) => row.unitId === unitId);
      if (!target)
        throw new OrgError('MEMBER_NOT_FOUND', 'Not a member of this unit.');
      if (target.isPrimary) return { changedUsers: [], replacedPrimary: [] };
      const replaced = this.previousPrimary(snapshot, userId, unitId);
      const previous = replaced?.unitId ?? null;
      await this.markPrimary(transaction, unitId, userId);
      await this.record(transaction, {
        category: 'admin',
        action: 'org.primarySet',
        objectType: 'user',
        objectId: userId,
        objectLabel: unit.title,
        changes: { fields: { primaryUnitId: { from: previous, to: unitId } } },
      });
      // The primary unit decides defaults, not access: nobody's roles change.
      await this.bumpVersion(transaction);
      return {
        changedUsers: [],
        replacedPrimary: replaced?.unitId ? [replaced] : [],
      };
    });
  }

  /**
   * Moves a unit (UX review F11): `into` makes it the last child of `targetId` (null: the last root); `before` and
   * `after` put it next to `targetId` among that unit's siblings. The siblings are renumbered 10, 20, 30… in their new
   * order, so the order is stored rather than left to names. A unit cannot go into itself or below itself.
   */
  async moveUnit(
    id: string,
    targetId: string | null,
    position: MovePosition,
  ): Promise<OrgWriteResult> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const before = this.unitOf(snapshot, id);
      if (targetId === id)
        throw new OrgError(
          'MOVE_TARGET_INVALID',
          'A unit cannot be moved next to or into itself.',
          'targetId',
        );
      if (targetId === null && position !== 'into')
        throw new OrgError(
          'MOVE_TARGET_INVALID',
          'Before and after need a unit to stand next to.',
          'targetId',
        );
      const target = targetId === null ? null : snapshot.units.get(targetId);
      if (targetId !== null && !target)
        throw new OrgError('PARENT_NOT_FOUND', `Unit ${targetId} not found.`);
      const parentId =
        position === 'into' ? targetId : (target!.parentId ?? null);
      if (parentId !== before.parentId)
        this.assertFreeUnitName(snapshot, before.title, parentId, id);
      if (parentId !== before.parentId && createsCycle(snapshot, id, parentId))
        throw new OrgError(
          'PARENT_CYCLE',
          'A unit cannot sit under itself or under a unit below it.',
        );
      const siblings = (snapshot.children.get(parentId ?? '') ?? []).filter(
        (child) => child !== id,
      );
      const at =
        position === 'into'
          ? siblings.length
          : siblings.indexOf(targetId!) + (position === 'after' ? 1 : 0);
      const ordered = [...siblings.slice(0, at), id, ...siblings.slice(at)];
      const now = new Date();
      const reordered: string[] = [];
      for (const [index, child] of ordered.entries()) {
        const sortOrder = (index + 1) * 10;
        const unit = snapshot.units.get(child)!;
        if (child === id) {
          if (unit.sortOrder === sortOrder && unit.parentId === parentId)
            continue;
          await transaction.query
            .updateTable(ORG_TABLES.units)
            .set({ parentId, sortOrder, updatedAt: now })
            .where('id', '=', id)
            .execute();
          continue;
        }
        if (unit.sortOrder === sortOrder) continue;
        reordered.push(child);
        await transaction.query
          .updateTable(ORG_TABLES.units)
          .set({ sortOrder, updatedAt: now })
          .where('id', '=', child)
          .execute();
      }
      const newOrder = (ordered.indexOf(id) + 1) * 10;
      const moved = parentId !== before.parentId;
      if (!moved && newOrder === before.sortOrder && !reordered.length)
        return { changedUsers: [] };
      await this.record(transaction, {
        category: 'admin',
        action: moved ? 'org.unitMove' : 'org.unitUpdate',
        objectType: 'orgUnit',
        objectId: id,
        objectLabel: before.title,
        changes: {
          fields: {
            ...(moved
              ? { parentId: { from: before.parentId, to: parentId } }
              : {}),
            ...(newOrder !== before.sortOrder
              ? { sortOrder: { from: before.sortOrder, to: newOrder } }
              : {}),
          },
          details: {
            position,
            targetId,
            ...(reordered.length ? { reordered } : {}),
          },
        },
      });
      if (!moved) {
        await this.bumpVersion(transaction);
        return { changedUsers: [] };
      }
      // As `updateUnit`: a move changes what the subtree inherits and the scope of the heads and deputies above.
      return this.finish(
        transaction,
        this.peopleOf(snapshot, [
          id,
          ...descendantsOf(snapshot, id),
          ...ancestorsOf(snapshot, id),
          ...(parentId ? [parentId, ...ancestorsOf(snapshot, parentId)] : []),
        ]),
      );
    });
  }

  /**
   * Whether each unit could be deleted, and why not (owner's policy, 2026-11-21: a record never used is deleted for
   * real; a used one is only turned off). A unit is used when it has sub-units (outside the same request), has or had
   * members, a head or deputies, holds a role, or is named by a document or a number counter. `connection` is the
   * transaction that deletes, so the answer cannot go stale between check and delete.
   */
  async unitDeletions(
    ids: readonly string[],
    transaction?: DatabaseConnection,
  ): Promise<UnitDeletion[]> {
    const connection = transaction ?? this.database.connection();
    const snapshot = transaction
      ? await this.snapshotIn(transaction)
      : await this.snapshot();
    const wanted = [...new Set(ids)];
    const known = wanted.filter((id) => snapshot.units.has(id));
    const reasons = new Map<string, Set<UnitUseReason>>(
      wanted.map((id) => [id, new Set<UnitUseReason>()]),
    );
    const add = (id: string, reason: UnitUseReason) =>
      reasons.get(id)?.add(reason);
    for (const id of wanted)
      if (!snapshot.units.has(id)) add(id, 'UNIT_NOT_FOUND');
    for (const id of known) {
      const unit = snapshot.units.get(id)!;
      if (
        (snapshot.members.get(id) ?? []).length ||
        (snapshot.deputies.get(id) ?? []).length ||
        unit.headId
      )
        add(id, 'HAS_PEOPLE');
    }
    if (known.length) {
      // Past members, heads and deputies: the unit's own trail rows, and the person rows that link it.
      const history = await connection.query
        .selectFrom('auditEvents')
        .select(['objectId', 'action', 'changes'])
        .where('objectType', '=', 'orgUnit')
        .where('objectId', 'in', known)
        .where('action', 'in', [
          'org.unitCreate',
          'org.unitUpdate',
          'org.memberAdd',
        ])
        .execute<{ objectId: string; action: string; changes: unknown }>();
      for (const row of history)
        if (hadPeople(row.action, row.changes)) add(row.objectId, 'HAD_PEOPLE');
      const linked = await connection.query
        .selectFrom('auditLinks')
        .select(['objectId'])
        .where('objectType', '=', 'orgUnit')
        .where('objectId', 'in', known)
        .execute<{ objectId: string }>();
      for (const row of linked) add(row.objectId, 'HAD_PEOPLE');
      const documents = await connection.query
        .selectFrom('docRegistry')
        .select(['unitId'])
        .where('unitId', 'in', known)
        .groupBy('unitId')
        .execute<{ unitId: string }>();
      for (const row of documents) add(row.unitId, 'HAS_DOCUMENTS');
      const counters = await connection.query
        .selectFrom('numberingCounters')
        .select(['unitKey'])
        .where('unitKey', 'in', known)
        .groupBy('unitKey')
        .execute<{ unitKey: string }>();
      for (const row of counters) add(row.unitKey, 'HAS_NUMBER_COUNTERS');
      // Work it holds or held (assignment.md): its trail names the unit.
      const work = await connection.query
        .selectFrom('workItems')
        .select(['holderUnitId'])
        .where('holderUnitId', 'in', known)
        .groupBy('holderUnitId')
        .execute<{ holderUnitId: string }>();
      for (const row of work) add(row.holderUnitId, 'HAS_WORK');
      const assignments = await this.permissions()
        ?.withTransaction(connection)
        .listAssignments();
      for (const row of assignments ?? [])
        if (row.subject.type === 'org.unit')
          add(row.subject.id, 'HAS_ROLE_ASSIGNMENTS');
      // A role held "tại đơn vị" names the unit too (access-redesign.md): it counts as used.
      for (const row of await readRoleUnitLimits(connection, {
        unitIds: known,
      }))
        add(row.unitId, 'HAS_ROLE_ASSIGNMENTS');
    }
    // A unit whose sub-units are all being deleted with it may go; one with a sub-unit staying may not.
    const deletable = new Set(known.filter((id) => !reasons.get(id)!.size));
    for (let changed = true; changed;) {
      changed = false;
      for (const id of [...deletable])
        if (
          (snapshot.children.get(id) ?? []).some(
            (child) => !deletable.has(child),
          )
        ) {
          deletable.delete(id);
          add(id, 'HAS_CHILDREN');
          changed = true;
        }
    }
    for (const id of known)
      if (!deletable.has(id) && (snapshot.children.get(id) ?? []).length)
        add(id, 'HAS_CHILDREN');
    return wanted.map((id) => {
      const unit = snapshot.units.get(id);
      return {
        id,
        title: unit?.title ?? null,
        deletable: deletable.has(id),
        reasons: [...(reasons.get(id) ?? [])],
        archivable: Boolean(unit) && !deletable.has(id),
      };
    });
  }

  /**
   * Deletes the units that were never used, all in one transaction, children before parents; the others are reported
   * with their reasons and left as they are. Each deleted unit leaves an `org.unitDelete` row with what it was.
   */
  async deleteUnits(
    ids: readonly string[],
  ): Promise<(UnitDeletion & { readonly deleted: boolean })[]> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const results = await this.unitDeletions(ids, transaction);
      const doomed = new Set(
        results.filter((item) => item.deletable).map((item) => item.id),
      );
      // Deepest first, so no unit is deleted while a child still points at it.
      const depth = (id: string) => ancestorsOf(snapshot, id).length;
      for (const id of [...doomed].sort((a, b) => depth(b) - depth(a))) {
        const unit = snapshot.units.get(id)!;
        for (const table of [ORG_TABLES.dispatchers, ORG_TABLES.autoAssignees])
          await transaction.query
            .deleteFrom(table)
            .where('unitId', '=', id)
            .execute();
        await transaction.query
          .deleteFrom(ORG_TABLES.units)
          .where('id', '=', id)
          .execute();
        await this.record(transaction, {
          category: 'admin',
          action: 'org.unitDelete',
          objectType: 'orgUnit',
          objectId: id,
          objectLabel: unit.title,
          changes: {
            snapshot: {
              id,
              title: unit.title,
              parentId: unit.parentId,
              sortOrder: unit.sortOrder,
              active: unit.active,
            },
          },
        });
      }
      if (doomed.size) await this.bumpVersion(transaction);
      return results.map((item) => ({ ...item, deleted: doomed.has(item.id) }));
    });
  }

  /**
   * Takes a person out of the organisation inside the caller's transaction, when their account is deleted: every
   * membership, deputy seat and head position goes, each recorded as the Tổ chức page records it. Returns the people
   * whose access may change; the caller notifies them after commit.
   */
  async detachPersonIn(
    transaction: DatabaseConnection,
    userId: string,
  ): Promise<readonly string[]> {
    const snapshot = await this.snapshotIn(transaction);
    const memberships = snapshot.membershipsOf.get(userId) ?? [];
    const headed = snapshot.headOf.get(userId) ?? [];
    const deputised = snapshot.deputyOf.get(userId) ?? [];
    // Named dispatcher or auto-assignee seats go with the account, without a trail row each: they are intake settings.
    for (const table of [ORG_TABLES.dispatchers, ORG_TABLES.autoAssignees])
      await transaction.query
        .deleteFrom(table)
        .where('userId', '=', userId)
        .execute();
    if (!memberships.length && !headed.length && !deputised.length) return [];
    for (const row of memberships) {
      await transaction.query
        .deleteFrom(ORG_TABLES.memberships)
        .where('unitId', '=', row.unitId)
        .where('userId', '=', userId)
        .execute();
      const unit = snapshot.units.get(row.unitId);
      if (!unit) continue;
      await this.record(transaction, {
        category: 'admin',
        action: 'org.memberRemove',
        objectType: 'orgUnit',
        objectId: unit.id,
        objectLabel: unit.title,
        changes: {
          rows: { members: { added: [], removed: [userId], changed: [] } },
        },
      });
      await this.recordAccessChange(transaction, unit, [
        { userId, change: 'memberRemoved' },
      ]);
    }
    for (const unitId of headed) {
      await transaction.query
        .updateTable(ORG_TABLES.units)
        .set({ headId: null, updatedAt: new Date() })
        .where('id', '=', unitId)
        .execute();
      const unit = snapshot.units.get(unitId)!;
      await this.record(transaction, {
        category: 'admin',
        action: 'org.unitUpdate',
        objectType: 'orgUnit',
        objectId: unitId,
        objectLabel: unit.title,
        changes: { fields: { headId: { from: userId, to: null } } },
      });
      await this.recordAccessChange(transaction, unit, [
        { userId, change: 'headRemoved' },
      ]);
    }
    for (const unitId of deputised) {
      await this.writeDeputies(transaction, unitId, [], [userId]);
      const unit = snapshot.units.get(unitId)!;
      await this.record(transaction, {
        category: 'admin',
        action: 'org.unitUpdate',
        objectType: 'orgUnit',
        objectId: unitId,
        objectLabel: unit.title,
        changes: {
          rows: { deputies: { added: [], removed: [userId], changed: [] } },
        },
      });
      await this.recordAccessChange(transaction, unit, [
        { userId, change: 'deputyRemoved' },
      ]);
    }
    await this.bumpVersion(transaction);
    return [userId];
  }

  /**
   * Sets how a unit takes work (assignment.md, tab "Nhận việc"): its mode, the person of Giao thẳng, the rule and the
   * people of Chia tự động, and the dispatchers besides the head and deputies. Applies to work arriving after it; an
   * item already in the queue stays. One transaction, the version raised and an `org.intake` row on the unit.
   */
  async setIntake(unitId: string, input: IntakeInput,
  ): Promise<OrgWriteResult> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const unit = this.unitOf(snapshot, unitId);
      const before = intakeSnapshot(snapshot, unitId);
      const dispatcherIds = [...new Set(input.dispatcherIds ?? [])];
      const autoAssigneeIds = [...new Set(input.autoAssigneeIds ?? [])];
      const assigneeId =
        input.mode === 'direct' ? (input.assigneeId ?? null) : null;
      if (input.mode === 'direct' && !assigneeId)
        throw new OrgError(
          'INTAKE_INVALID',
          'Giao thẳng needs the person every item goes to.',
          'assigneeId',
        );
      const autoMode =
        input.mode === 'auto' ? (input.autoMode ?? 'roundRobin') : null;
      await this.assertUsers(transaction, [
        ...(assigneeId && assigneeId !== before.assigneeId ? [assigneeId] : []),
        ...dispatcherIds.filter((id) => !before.dispatcherIds.includes(id)),
        ...autoAssigneeIds.filter((id) => !before.autoAssigneeIds.includes(id)),
      ]);
      // Chia tự động deals only to members: a person named who is not one would never be chosen.
      const members = new Set(
        (snapshot.members.get(unitId) ?? []).map((row) => row.userId),
      );
      const outsider = autoAssigneeIds.find((id) => !members.has(id));
      if (input.mode === 'auto' && outsider)
        throw new OrgError(
          'INTAKE_INVALID',
          `User ${outsider} is not a member of the unit.`,
          'autoAssigneeIds',
        );
      const after = {
        mode: input.mode,
        assigneeId,
        autoMode,
        dispatcherIds,
        autoAssigneeIds: input.mode === 'auto' ? autoAssigneeIds : [],
      };
      const fields: Record<string, { from: unknown; to: unknown }> = {};
      for (const key of ['mode', 'assigneeId', 'autoMode'] as const)
        if (before[key] !== after[key])
          fields[key] = { from: before[key], to: after[key] };
      const listChange = (from: readonly string[], to: readonly string[]) => ({
        added: to.filter((id) => !from.includes(id)),
        removed: from.filter((id) => !to.includes(id)),
        changed: [],
      });
      const dispatchers = listChange(before.dispatcherIds, after.dispatcherIds);
      const sameOrder =
        before.autoAssigneeIds.join('|') === after.autoAssigneeIds.join('|');
      const auto = listChange(before.autoAssigneeIds, after.autoAssigneeIds);
      if (
        !Object.keys(fields).length &&
        !dispatchers.added.length &&
        !dispatchers.removed.length &&
        sameOrder
      )
        return { changedUsers: [] };
      await transaction.query
        .updateTable(ORG_TABLES.units)
        .set({
          intakeMode: after.mode,
          intakeAssigneeId: after.assigneeId,
          intakeAutoMode: after.autoMode,
          updatedAt: new Date(),
        })
        .where('id', '=', unitId)
        .execute();
      const now = new Date();
      if (dispatchers.added.length || dispatchers.removed.length) {
        await transaction.query
          .deleteFrom(ORG_TABLES.dispatchers)
          .where('unitId', '=', unitId)
          .execute();
        for (const userId of after.dispatcherIds)
          await transaction.query
            .insertInto(ORG_TABLES.dispatchers)
            .values({ unitId, userId, createdAt: now })
            .execute();
      }
      if (!sameOrder) {
        await transaction.query
          .deleteFrom(ORG_TABLES.autoAssignees)
          .where('unitId', '=', unitId)
          .execute();
        let order = 0;
        for (const userId of after.autoAssigneeIds)
          await transaction.query
            .insertInto(ORG_TABLES.autoAssignees)
            .values({
              unitId,
              userId,
              sortOrder: (order += 10),
              createdAt: now,
            })
            .execute();
      }
      await this.record(transaction, {
        category: 'admin',
        action: 'org.intake',
        objectType: 'orgUnit',
        objectId: unitId,
        objectLabel: unit.title,
        changes: {
          ...(Object.keys(fields).length ? { fields } : {}),
          rows: {
            ...(dispatchers.added.length || dispatchers.removed.length
              ? { dispatchers }
              : {}),
            ...(!sameOrder ? { autoAssignees: auto } : {}),
          },
        },
      });
      // A dispatcher sees the source documents of the unit's unfinished work: their reads change.
      return this.finish(transaction, [
        ...dispatchers.added,
        ...dispatchers.removed,
      ]);
    });
  }

  /**
   * Round robin's next person (assignment.md, "Chia tự động"): the one after the unit's position among `candidates`,
   * in their order, written back as the new position under the unit row's lock, inside the caller's transaction, so
   * two items arriving together go to two people. Never raises the version: the position is not structure.
   */
  async nextInTurn(
    transaction: DatabaseConnection,
    unitId: string,
    candidates: readonly string[],
  ): Promise<string | undefined> {
    if (!candidates.length) return undefined;
    let row: { intakeCursor?: unknown } | undefined;
    if (transaction.dialect === 'sqlite')
      row = await transaction.query
        .selectFrom(ORG_TABLES.units)
        .select(['intakeCursor'])
        .where('id', '=', unitId)
        .executeTakeFirst<{ intakeCursor: unknown }>();
    else {
      const knex = await transaction.client<Knex>();
      row = (await knex(UNITS_TABLE)
        .select({ intakeCursor: 'intake_cursor' })
        .where('id', unitId)
        .forUpdate()
        .first()) as { intakeCursor?: unknown } | undefined;
    }
    const last = typeof row?.intakeCursor === 'string' ? row.intakeCursor : '';
    const at = candidates.indexOf(last);
    const next = candidates[(at + 1) % candidates.length];
    await transaction.query
      .updateTable(ORG_TABLES.units)
      .set({ intakeCursor: next })
      .where('id', '=', unitId)
      .execute();
    return next;
  }

  private async clearPrimary(
    transaction: DatabaseConnection,
    userId: string,
  ): Promise<void> {
    await transaction.query
      .updateTable(ORG_TABLES.memberships)
      .set({ isPrimary: false })
      .where('userId', '=', userId)
      .execute();
  }

  private async markPrimary(
    transaction: DatabaseConnection,
    unitId: string,
    userId: string,
  ): Promise<void> {
    await this.clearPrimary(transaction, userId);
    await transaction.query
      .updateTable(ORG_TABLES.memberships)
      .set({ isPrimary: true })
      .where('unitId', '=', unitId)
      .where('userId', '=', userId)
      .execute();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Writes of the reworked Tổ chức page (organization-ui.md, section 10, "Phiên T-S")
  // ---------------------------------------------------------------------------------------------------------------

  /**
   * "Chuyển sang đơn vị khác": moves people from one unit to another in one transaction. Each keeps their job title
   * (a title already set in the target stays), and takes the target as primary when the source was their primary unit.
   * Someone already moved (no longer in the source, already in the target) is skipped, so the same request sent twice
   * changes nothing the second time; someone in neither is refused with `MEMBER_NOT_FOUND`. The target must exist, be in
   * effect and differ from the source (`TRANSFER_TARGET_INVALID`, field `targetId`). One trail row per person
   * (`org.memberTransfer` on the person, linked to both units), plus the per-person access rows. The row keeps in
   * `details.before` the two memberships as they were (the source's join date included) and in `details.after` the
   * target's as left, which {@link undoTransfer} puts back.
   *
   * `options` (the "Xếp vào đơn vị" box): `title` replaces the job title in the target (null clears it; left out keeps the
   * title they have), `primary: true` makes the target their primary unit whatever the source was (the primary unit it
   * took the flag from is kept in `details.before.primaryCleared`), and `position` also seats them in the target:
   * `head` (one person only, replacing the head, who stays a member; a deputy there stops being one), `deputy` or
   * `dispatcher`. Refusals: `TRANSFER_SEAT_INVALID` (field `position`) for several heads, `HEAD_IS_DEPUTY` for naming
   * the head of the target deputy. What the seat changed is kept in `details.before.seat` for the undo.
   */
  async transferMembers(
    sourceId: string,
    userIds: readonly string[],
    targetId: string,
    options: TransferOptions = {},
  ): Promise<OrgWriteResult & { readonly moved: readonly string[] }> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const source = this.unitOf(snapshot, sourceId);
      const target = snapshot.units.get(targetId);
      if (!target || targetId === sourceId || !snapshot.effective.has(targetId))
        throw new OrgError(
          'TRANSFER_TARGET_INVALID',
          !target
            ? `Unit ${targetId} not found.`
            : targetId === sourceId
              ? 'People are moved to another unit.'
              : `Unit ${targetId} is turned off.`,
          'targetId',
        );
      const inSource = new Map(
        (snapshot.members.get(sourceId) ?? []).map((row) => [row.userId, row]),
      );
      const inTarget = new Map(
        (snapshot.members.get(targetId) ?? []).map((row) => [row.userId, row]),
      );
      const wanted = [...new Set(userIds)];
      const missing = wanted.find(
        (id) => !inSource.has(id) && !inTarget.has(id),
      );
      if (missing !== undefined)
        throw new OrgError(
          'MEMBER_NOT_FOUND',
          `${missing} is not a member of this unit.`,
        );
      const moving = wanted.filter((id) => inSource.has(id));
      if (!moving.length)
        return { changedUsers: [], replacedPrimary: [], moved: [] };
      const position = options.position ?? 'member';
      const newTitle =
        options.title === undefined ? undefined : options.title || null;
      const targetDeputies = snapshot.deputies.get(targetId) ?? [];
      const targetDispatchers = snapshot.dispatchers.get(targetId) ?? [];
      if (position === 'head' && moving.length > 1)
        throw new OrgError(
          'TRANSFER_SEAT_INVALID',
          'A unit has one head: move one person to take it.',
          'position',
        );
      if (position === 'deputy' && moving.includes(target.headId ?? ''))
        throw new OrgError(
          'HEAD_IS_DEPUTY',
          'The head of a unit cannot also be one of its deputies.',
          'position',
        );
      const seatAccess: { userId: string; change: string }[] = [];
      const seatPeople = new Set<string>();
      const joining = moving.filter((id) => !inTarget.has(id));
      await this.assertUsers(transaction, joining);
      const names = await this.namesIn(transaction, moving);
      const joined = new Map(
        (
          await transaction.query
            .selectFrom(ORG_TABLES.memberships)
            .select(['userId', 'createdAt'])
            .where('unitId', '=', sourceId)
            .where('userId', 'in', moving)
            .execute<{ userId: string; createdAt: unknown }>()
        ).map((row) => [String(row.userId), instantOf(row.createdAt)]),
      );
      const now = new Date();
      const autoDrop = await this.dropAutoSeats(
        transaction,
        snapshot,
        sourceId,
        moving,
      );
      for (const userId of moving) {
        const from = inSource.get(userId)!;
        const already = inTarget.get(userId);
        const takePrimary = options.primary === true;
        const after = already
          ? {
              isPrimary: already.isPrimary || from.isPrimary || takePrimary,
              title:
                newTitle !== undefined
                  ? newTitle
                  : (already.title ?? null) === null && from.title
                    ? from.title
                    : (already.title ?? null),
            }
          : {
              isPrimary: from.isPrimary || takePrimary,
              title: newTitle !== undefined ? newTitle : (from.title ?? null),
            };
        // The primary unit the target took the flag from, put back by the undo (the source's own flag goes with it).
        const primaryCleared =
          takePrimary && !from.isPrimary && !already?.isPrimary
            ? ((snapshot.membershipsOf.get(userId) ?? []).find(
                (row) => row.isPrimary && row.unitId !== targetId,
              )?.unitId ?? null)
            : null;
        await transaction.query
          .deleteFrom(ORG_TABLES.memberships)
          .where('unitId', '=', sourceId)
          .where('userId', '=', userId)
          .execute();
        if (already) {
          if ((already.title ?? null) !== after.title)
            await transaction.query
              .updateTable(ORG_TABLES.memberships)
              .set({ title: after.title })
              .where('unitId', '=', targetId)
              .where('userId', '=', userId)
              .execute();
          if (after.isPrimary && !already.isPrimary)
            await this.markPrimary(transaction, targetId, userId);
        } else {
          await transaction.query
            .insertInto(ORG_TABLES.memberships)
            .values({
              unitId: targetId,
              userId,
              isPrimary: from.isPrimary,
              title: after.title,
              createdAt: now,
            })
            .execute();
          if (after.isPrimary && !from.isPrimary)
            await this.markPrimary(transaction, targetId, userId);
        }
        const seat: TransferSeat = {};
        if (position === 'head' && target.headId !== userId) {
          const wasDeputy = targetDeputies.includes(userId);
          await transaction.query
            .updateTable(ORG_TABLES.units)
            .set({ headId: userId, updatedAt: now })
            .where('id', '=', targetId)
            .execute();
          if (wasDeputy)
            await this.writeDeputies(transaction, targetId, [], [userId]);
          seat.head = { previous: target.headId ?? null, wasDeputy };
          if (target.headId)
            seatAccess.push({ userId: target.headId, change: 'headRemoved' });
          seatAccess.push({ userId, change: 'headAdded' });
          if (wasDeputy) seatAccess.push({ userId, change: 'deputyRemoved' });
          if (target.headId) seatPeople.add(target.headId);
        }
        if (position === 'deputy' && !targetDeputies.includes(userId)) {
          await this.writeDeputies(transaction, targetId, [userId], []);
          seat.deputyAdded = true;
          seatAccess.push({ userId, change: 'deputyAdded' });
        }
        if (
          position === 'dispatcher' &&
          !targetDispatchers.includes(userId) &&
          !targetDeputies.includes(userId) &&
          target.headId !== userId
        ) {
          await transaction.query
            .insertInto(ORG_TABLES.dispatchers)
            .values({ unitId: targetId, userId, createdAt: now })
            .execute();
          seat.dispatcherAdded = true;
          seatPeople.add(userId);
        }
        const jobTitle = after.title;
        await this.record(transaction, {
          category: 'admin',
          action: 'org.memberTransfer',
          objectType: 'user',
          objectId: userId,
          ...(names.has(userId) ? { objectLabel: names.get(userId) } : {}),
          changes: {
            fields: { unitId: { from: sourceId, to: targetId } },
            details: {
              fromTitle: source.title,
              toTitle: target.title,
              jobTitle,
              primary: from.isPrimary,
              position,
              before: {
                ...(Object.keys(seat).length ? { seat } : {}),
                ...(primaryCleared ? { primaryCleared } : {}),
                source: {
                  isPrimary: from.isPrimary,
                  title: from.title ?? null,
                  createdAt: (joined.get(userId) ?? now).toISOString(),
                  autoSortOrder: autoDrop?.seats.get(userId) ?? null,
                },
                ...(autoDrop?.replaced
                  ? { sourceIntake: autoDrop.replaced }
                  : {}),
                target: already
                  ? {
                      isPrimary: already.isPrimary,
                      title: already.title ?? null,
                    }
                  : null,
              },
              after,
            },
          },
          links: [
            { type: 'orgUnit', id: sourceId },
            { type: 'orgUnit', id: targetId },
          ],
        });
      }
      await this.recordAccessChange(
        transaction,
        source,
        moving.map((userId) => ({ userId, change: 'memberRemoved' })),
      );
      await this.recordAccessChange(transaction, target, [
        ...joining.map((userId) => ({ userId, change: 'memberAdded' })),
        ...seatAccess,
      ]);
      return {
        ...(await this.finish(transaction, [...moving, ...seatPeople])),
        // The target takes the place of the source as primary: name it as replaced for each such person (F22).
        replacedPrimary: moving
          .filter((id) => inSource.get(id)!.isPrimary)
          .map((id) => ({ userId: id, unitId: sourceId, title: source.title })),
        moved: moving,
      };
    });
  }

  /**
   * Hoàn tác of {@link transferMembers}: puts back, for each person, exactly what the transfer from `sourceId` to
   * `targetId` changed, as its trail row recorded it: the source membership with its job title, primary flag and join
   * date (so it takes its old place in the person's units), and the target membership removed or returned to its title
   * and primary flag. Refused with `TRANSFER_UNDO_STALE` (field `userIds`) when a person's latest transfer is not that
   * one, or their memberships changed since; nothing is put back then. A person already put back is skipped, so a
   * retry changes nothing. Recorded as `org.memberTransferUndo` (from the target back to the source, as a move row
   * records it), with `details.undoOf` naming the row undone.
   */
  async undoTransfer(
    sourceId: string,
    userIds: readonly string[],
    targetId: string,
  ): Promise<OrgWriteResult & { readonly restored: readonly string[] }> {
    return this.database.connection().transaction(async (transaction) => {
      const snapshot = await this.snapshotIn(transaction);
      const source = this.unitOf(snapshot, sourceId);
      const target = this.unitOf(snapshot, targetId);
      const wanted = [...new Set(userIds)];
      // Each person's latest transfer row, through (objectType, objectId, occurredAt).
      const rows = await transaction.query
        .selectFrom('auditEvents')
        .select(['id', 'objectId', 'changes'])
        .where('objectType', '=', 'user')
        .where('objectId', 'in', wanted)
        .where('action', 'in', ['org.memberTransfer', 'org.memberTransferUndo'])
        .orderBy('occurredAt', 'desc')
        .orderBy('id', 'desc')
        .execute<{ id: string; objectId: string; changes: unknown }>();
      const latest = new Map<
        string,
        { id: string; changes: TransferChanges }
      >();
      for (const row of rows)
        if (!latest.has(String(row.objectId)))
          latest.set(String(row.objectId), {
            id: String(row.id),
            changes: parseChanges(row.changes),
          });
      const inSource = new Map(
        (snapshot.members.get(sourceId) ?? []).map((row) => [row.userId, row]),
      );
      const inTarget = new Map(
        (snapshot.members.get(targetId) ?? []).map((row) => [row.userId, row]),
      );
      const stale = (userId: string, why: string) =>
        new OrgError(
          'TRANSFER_UNDO_STALE',
          `${userId}: ${why}; nothing was put back.`,
          'userIds',
        );
      const plan: {
        userId: string;
        eventId: string;
        before: NonNullable<TransferChanges['details']>['before'] & object;
      }[] = [];
      for (const userId of wanted) {
        const row = latest.get(userId);
        const moved = row?.changes.fields?.unitId;
        const details = row?.changes.details;
        if (
          row &&
          details?.undoOf &&
          moved?.from === targetId &&
          moved.to === sourceId &&
          inSource.has(userId)
        )
          continue;
        if (
          !row ||
          moved?.from !== sourceId ||
          moved.to !== targetId ||
          !details?.before ||
          !details.after
        )
          throw stale(userId, 'their latest move is not this one');
        const now = inTarget.get(userId);
        if (
          inSource.has(userId) ||
          !now ||
          now.isPrimary !== details.after.isPrimary ||
          (now.title ?? null) !== details.after.title
        )
          throw stale(userId, 'their units changed after the move');
        const seat = details.before.seat ?? {};
        if (
          (seat.head && target.headId !== userId) ||
          (seat.deputyAdded &&
            !(snapshot.deputies.get(targetId) ?? []).includes(userId)) ||
          (seat.dispatcherAdded &&
            !(snapshot.dispatchers.get(targetId) ?? []).includes(userId))
        )
          throw stale(userId, 'their seat changed after the move');
        const cleared = details.before.primaryCleared;
        if (
          cleared &&
          !(snapshot.membershipsOf.get(userId) ?? []).some(
            (item) => item.unitId === cleared,
          )
        )
          throw stale(userId, 'their units changed after the move');
        plan.push({ userId, eventId: row.id, before: details.before });
      }
      if (!plan.length)
        return { changedUsers: [], replacedPrimary: [], restored: [] };
      const names = await this.namesIn(
        transaction,
        plan.map((item) => item.userId),
      );
      const seatAccess: { userId: string; change: string }[] = [];
      const seatPeople = new Set<string>();
      for (const { userId, eventId, before } of plan) {
        // The seat the move gave in the target goes first, exactly as it was.
        const seat = before.seat ?? {};
        if (seat.head) {
          await transaction.query
            .updateTable(ORG_TABLES.units)
            .set({ headId: seat.head.previous, updatedAt: new Date() })
            .where('id', '=', targetId)
            .execute();
          if (seat.head.wasDeputy)
            await this.writeDeputies(transaction, targetId, [userId], []);
          seatAccess.push({ userId, change: 'headRemoved' });
          if (seat.head.previous) {
            seatAccess.push({
              userId: seat.head.previous,
              change: 'headAdded',
            });
            seatPeople.add(seat.head.previous);
          }
          if (seat.head.wasDeputy)
            seatAccess.push({ userId, change: 'deputyAdded' });
        }
        if (seat.deputyAdded) {
          await this.writeDeputies(transaction, targetId, [], [userId]);
          seatAccess.push({ userId, change: 'deputyRemoved' });
        }
        if (seat.dispatcherAdded) {
          await transaction.query
            .deleteFrom(ORG_TABLES.dispatchers)
            .where('unitId', '=', targetId)
            .where('userId', '=', userId)
            .execute();
          seatPeople.add(userId);
        }
        if (before.target)
          await transaction.query
            .updateTable(ORG_TABLES.memberships)
            .set({
              isPrimary: before.target.isPrimary,
              title: before.target.title,
            })
            .where('unitId', '=', targetId)
            .where('userId', '=', userId)
            .execute();
        else
          await transaction.query
            .deleteFrom(ORG_TABLES.memberships)
            .where('unitId', '=', targetId)
            .where('userId', '=', userId)
            .execute();
        await transaction.query
          .insertInto(ORG_TABLES.memberships)
          .values({
            unitId: sourceId,
            userId,
            isPrimary: before.source.isPrimary,
            title: before.source.title,
            createdAt: new Date(before.source.createdAt),
          })
          .execute();
        // The target took their primary flag from another unit: it goes back there.
        if (before.primaryCleared)
          await this.markPrimary(transaction, before.primaryCleared, userId);
        await this.record(transaction, {
          category: 'admin',
          action: 'org.memberTransferUndo',
          objectType: 'user',
          objectId: userId,
          ...(names.has(userId) ? { objectLabel: names.get(userId) } : {}),
          changes: {
            fields: { unitId: { from: targetId, to: sourceId } },
            details: {
              fromTitle: target.title,
              toTitle: source.title,
              jobTitle: before.source.title,
              primary: before.source.isPrimary,
              undoOf: eventId,
            },
          },
          links: [
            { type: 'orgUnit', id: targetId },
            { type: 'orgUnit', id: sourceId },
          ],
        });
      }
      // The Chia tự động places the move took in the source, and anyone named in the target since, as the move left it.
      await this.dropAutoSeats(
        transaction,
        snapshot,
        targetId,
        plan.filter((item) => !item.before.target).map((item) => item.userId),
      );
      const seats = new Map<string, number>();
      for (const { userId, before } of plan)
        if (typeof before.source.autoSortOrder === 'number')
          seats.set(userId, before.source.autoSortOrder);
      await this.restoreAutoSeats(
        transaction,
        snapshot,
        sourceId,
        seats,
        plan.find((item) => item.before.sourceIntake)?.before.sourceIntake ??
          null,
      );
      await this.recordAccessChange(transaction, target, [
        ...plan
          .filter((item) => !item.before.target)
          .map(({ userId }) => ({ userId, change: 'memberRemoved' })),
        ...seatAccess,
      ]);
      await this.recordAccessChange(
        transaction,
        source,
        plan.map(({ userId }) => ({ userId, change: 'memberAdded' })),
      );
      const restored = plan.map((item) => item.userId);
      return {
        ...(await this.finish(transaction, [...restored, ...seatPeople])),
        replacedPrimary: [],
        restored,
      };
    });
  }

  /**
   * Roles held "tại đơn vị" naming any of these units (role-units.ts), for "Lưu trữ…": read in chunks of 500 units, so
   * a big branch stays within every database's parameter limit; the statements grow with the branch, not with rows.
   */
  async roleUnitLimitsIn(
    unitIds: readonly string[],
  ): Promise<Awaited<ReturnType<typeof readRoleUnitLimits>>> {
    const connection = this.database.connection();
    const rows: Awaited<ReturnType<typeof readRoleUnitLimits>> = [];
    for (let at = 0; at < unitIds.length; at += 500)
      rows.push(
        ...(await readRoleUnitLimits(connection, {
          unitIds: unitIds.slice(at, at + 500),
        })),
      );
    return rows;
  }
}

export const organizationServiceToken: ServiceToken<OrganizationService> =
  createServiceToken<OrganizationService>('erp2.organization');

/** What a transfer's trail row keeps (`transferMembers`), as {@link OrganizationService.undoTransfer} reads it. */
/** What {@link OrganizationService} `dropAutoSeats` took: each person's place, and the intake left for `dispatch`. */
interface AutoSeatDrop {
  readonly seats: ReadonlyMap<string, number>;
  readonly replaced: {
    readonly mode: 'auto';
    readonly autoMode: AutoMode | null;
  } | null;
}

/** What "Xếp vào đơn vị" asks besides the target (see {@link OrganizationService.transferMembers}). */
export interface TransferOptions {
  readonly position?: 'member' | 'head' | 'deputy' | 'dispatcher';
  /** The job title in the target; null clears it; left out keeps the title they have. */
  readonly title?: string | null;
  /** True makes the target their primary unit. */
  readonly primary?: boolean;
}

/** The seat a move gave in the target, as the trail row keeps it for the undo. */
interface TransferSeat {
  head?: { previous: string | null; wasDeputy: boolean };
  deputyAdded?: boolean;
  dispatcherAdded?: boolean;
}

interface TransferChanges {
  readonly fields?: {
    readonly unitId?: { readonly from?: unknown; readonly to?: unknown };
  };
  readonly details?: {
    readonly undoOf?: string;
    readonly before?: {
      readonly seat?: TransferSeat;
      /** The unit whose primary flag the target took, which the undo gives back. */
      readonly primaryCleared?: string;
      readonly source: {
        readonly isPrimary: boolean;
        readonly title: string | null;
        readonly createdAt: string;
        /** The person's place in the source's Chia tự động list, which the move took; null or absent when none. */
        readonly autoSortOrder?: number | null;
      };
      /** The source's intake when the move emptied its Chia tự động list and turned it to `dispatch`. */
      readonly sourceIntake?: AutoSeatDrop['replaced'];
      readonly target: {
        readonly isPrimary: boolean;
        readonly title: string | null;
      } | null;
    };
    readonly after?: {
      readonly isPrimary: boolean;
      readonly title: string | null;
    };
  };
}

/** A trail row's `changes` as the driver returns it: an object, or JSON text on SQLite. */
function parseChanges(value: unknown): TransferChanges {
  if (typeof value === 'string')
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed ?? {};
    } catch {
      return {};
    }
  return value ?? {};
}

/** A datetime column as the driver returns it (a Date, an ISO string or epoch milliseconds). */
function instantOf(value: unknown): Date {
  if (value instanceof Date) return value;
  return new Date(typeof value === 'number' ? value : String(value));
}

/** A unit's intake as `setIntake` compares it. */
function intakeSnapshot(snapshot: OrgSnapshot, unitId: string) {
  const intake = snapshot.units.get(unitId)?.intake;
  return {
    mode: intake?.mode ?? 'dispatch',
    assigneeId: intake?.assigneeId ?? null,
    autoMode: intake?.autoMode ?? null,
    dispatcherIds: [...(snapshot.dispatchers.get(unitId) ?? [])],
    autoAssigneeIds: [...(snapshot.autoAssignees.get(unitId) ?? [])],
  };
}
