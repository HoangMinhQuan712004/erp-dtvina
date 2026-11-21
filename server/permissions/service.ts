import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import { createServiceToken } from '@nocobase/service-provider';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  both,
  collator,
  none,
  pageUserIds,
  rolePartitions,
  type Condition,
  type Partition,
} from '../users/sorted-list.js';

import type { AuditService } from '../audit/service.js';
import { DATA_SCOPES } from '../documents/access.js';
import type { DocumentChain } from '../documents/chain.js';
import {
  EDITABLE_STATUSES,
  fromTokens,
  HIGH_RISK_ACTIONS,
  parseDocKey,
  type DocumentRegistry,
} from '../documents/registry.js';
import type { OrganizationService } from '../organization/service.js';
import {
  dispatchedUnits,
  deputyUnits,
  descendantsOf,
  headedUnits,
  memberUnitsWithAncestors,
  positionOf,
  primaryUnitOf,
  scopeUnits,
  type OrgPosition,
  type OrgSnapshot,
} from '../organization/tree.js';
import { ORG_SUBJECTS } from '../providers/organization.js';
import type { UserDirectory } from '../users/directory.js';
import {
  diffMatrix,
  grantsOfMatrix,
  matrixFromGrants,
  MatrixError,
  plainActionsOf,
  scopeOptionsOf,
  widerScope,
  type DataScopeValue,
  type GroupLevel,
  type RoleMatrix,
  type StoredGrant,
} from './matrix.js';

/** Role descriptions live beside the plugin's Permission Sets (migration 202611211400). */
export const ROLE_PROFILES = 'erpRoleProfiles';
/** The permission trail is every audit row whose action starts with this (permissions.md, mục 7). */
export const PERMISSION_ACTION_PREFIX = 'permission.';

export type PermissionAdminErrorReason =
  | 'ROLE_NOT_FOUND'
  | 'ROLE_EXISTS'
  | 'ROLE_CONFLICT'
  | 'ROLE_IN_USE'
  | 'ROLE_PROTECTED'
  | 'MATRIX_INVALID'
  | 'USER_NOT_FOUND'
  | 'UNIT_NOT_FOUND'
  | 'DOC_NOT_FOUND';

export class PermissionAdminError extends Error {
  constructor(
    readonly reason: PermissionAdminErrorReason,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'PermissionAdminError';
  }
}

/** The plugin's errors, by name: the plugin may load its own copy of the library, so `instanceof` is unreliable. */
function fromPlugin(error: unknown, key: string): unknown {
  const name = (error as { name?: string } | undefined)?.name;
  if (name === 'PermissionSetConflictError')
    return new PermissionAdminError(
      'ROLE_CONFLICT',
      `Role ${key} was changed meanwhile. Reload it before saving.`,
    );
  if (name === 'PermissionSetNotFoundError')
    return new PermissionAdminError('ROLE_NOT_FOUND', `No role ${key}.`);
  if (
    name === 'PermissionSetProtectedError' ||
    name === 'PermissionSetSubjectNotAllowedError' ||
    name === 'PermissionSetLastAssignmentError'
  )
    return new PermissionAdminError('ROLE_PROTECTED', (error as Error).message);
  if (error instanceof MatrixError)
    return new PermissionAdminError(
      'MATRIX_INVALID',
      error.message,
      error.typeKey,
    );
  return error;
}

export interface PermissionActor {
  readonly userId: string;
}

type Title = string | { key: string; ns?: string } | undefined;

export interface RoleSummary {
  readonly key: string;
  readonly title: Title;
  readonly description: string | null;
  /** The identity tone picked for the role (migration 202611212100), or null to hash it from the key. */
  readonly tone: string | null;
  readonly revision: string | null;
  /** Assignment rows: people, units, "every head", "every deputy". */
  readonly assignments: number;
  /** Holding it skips authorization: shown, never edited here. */
  readonly unrestricted: boolean;
  readonly editable: boolean;
  readonly deletable: boolean;
}

/** A role as the Roles tab of a unit names it. */
export interface UnitRole {
  readonly key: string;
  readonly title: Title;
  readonly tone: string | null;
}

export interface UnitRoles {
  /** Held by the unit; `everyone` when it comes from every signed-in person, not from the unit. */
  readonly held: readonly (UnitRole & { readonly everyone: boolean })[];
  readonly assignable: readonly UnitRole[];
}

interface RoleProfile {
  readonly description: string | null;
  readonly tone: string | null;
}

export interface RoleDetail extends RoleSummary {
  readonly matrix: RoleMatrix;
}

export interface CatalogType {
  readonly key: string;
  readonly title: string;
  readonly kind: 'document' | 'catalog';
  readonly subsystem: string;
  readonly actions: readonly {
    readonly name: string;
    readonly title?: string;
    readonly standard: boolean;
    readonly highRisk: boolean;
  }[];
  readonly groups: readonly {
    readonly key: string;
    readonly title: string;
    readonly highRisk: boolean;
  }[];
  readonly scopes: readonly DataScopeValue[];
}

export type AssignmentVia =
  | { readonly kind: 'direct' }
  | {
      readonly kind: 'unit';
      readonly unitId: string;
      readonly unitTitle: string;
    }
  | { readonly kind: 'head' }
  | { readonly kind: 'deputy' }
  | { readonly kind: 'everyone' };

export interface RoleAssignments {
  readonly users: readonly { id: string; name: string }[];
  readonly units: readonly { id: string; title: string; active: boolean }[];
  readonly heads: boolean;
  readonly deputies: boolean;
  /** Assigned to every signed-in user (only through the plugin's root administration). */
  readonly everyone: boolean;
  /** Who actually receives the role and how; capped, with the full count. */
  readonly recipients: readonly {
    userId: string;
    name: string;
    via: readonly AssignmentVia[];
  }[];
  readonly recipientCount: number;
}

export interface AssignmentInput {
  readonly users: readonly string[];
  readonly units: readonly string[];
  readonly heads: boolean;
  readonly deputies: boolean;
}

export interface EffectiveRole {
  readonly key: string;
  readonly title: Title;
  readonly description: string | null;
  readonly tone: string | null;
  readonly unrestricted: boolean;
  readonly via: readonly AssignmentVia[];
}

export interface EffectiveType {
  readonly type: string;
  readonly actions: readonly {
    name: string;
    scope: DataScopeValue | null;
    roles: string[];
  }[];
  readonly groups: readonly {
    key: string;
    level: GroupLevel;
    roles: string[];
  }[];
}

export interface EffectiveAccess {
  readonly userId: string;
  readonly name: string;
  readonly position: OrgPosition | null;
  readonly primaryUnit: { id: string; title: string } | null;
  readonly unrestricted: boolean;
  readonly roles: readonly EffectiveRole[];
  readonly documents: readonly EffectiveType[];
  readonly admin: readonly {
    resource: { type: string; id: string };
    actions: { name: string; roles: string[] }[];
  }[];
}

/** Why a person can (or cannot) do something to one document (permissions.md, "Kiểm tra một chứng từ"). */
export type CheckReason =
  | { readonly kind: 'unrestricted' }
  | {
      readonly kind: 'scope';
      readonly scope: 'erp.all';
      readonly roles: readonly string[];
    }
  | {
      readonly kind: 'scope';
      readonly scope: 'erp.unit';
      readonly roles: readonly string[];
      readonly unitId: string;
      readonly unitTitle: string;
    }
  | {
      readonly kind: 'scope';
      readonly scope: 'erp.personal';
      readonly roles: readonly string[];
      /** The document of the chain this person created or owns; itself when it is theirs. */
      readonly through: {
        type: string;
        id: string;
        number: string | null;
        relation: 'created' | 'owns';
      } | null;
    }
  | { readonly kind: 'approver' }
  | { readonly kind: 'viewer' }
  | {
      readonly kind: 'coordinator';
      readonly unitId: string;
      readonly unitTitle: string;
    };

export type CheckDenial = 'NO_ROLE' | 'OUT_OF_SCOPE' | 'STATUS' | 'NOT_VISIBLE';

export interface DocumentCheck {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly status: string | null;
  readonly view: {
    allowed: boolean;
    reasons: CheckReason[];
    denial?: CheckDenial;
  };
  readonly update: {
    allowed: boolean;
    reasons: CheckReason[];
    denial?: CheckDenial;
  };
}

export interface PermissionLogQuery {
  readonly actorId?: string;
  readonly role?: string;
  readonly userId?: string;
  readonly from?: Date;
  readonly to?: Date;
  readonly cursor?: string;
  readonly limit?: number;
}

const RECIPIENT_CAP = 200;
const titleText = (title: Title, key: string) =>
  title === undefined ? key : typeof title === 'string' ? title : title.key;

/**
 * Role administration for the Phân quyền page (build-plan.md, phase 6c). Every write goes through the plugin's
 * Permission Set API bound to one transaction that also writes the permission trail, so a change and its trail row
 * commit together; clients are told to reload their grants after commit.
 */
/** The account actions that change who can sign in, or as whom. */
const USER_HIGH_RISK: readonly string[] = [
  'delete',
  'disable',
  'reset-password',
  'assign-role',
  'revoke-sessions',
];

export interface UserAccountsSection {
  readonly resource: { readonly type: 'user'; readonly id: '*' };
  readonly actions: readonly {
    readonly name: string;
    readonly highRisk: boolean;
  }[];
}

export class PermissionAdminService {
  constructor(
    private readonly database: DatabaseManager,
    private readonly registry: DocumentRegistry,
    private readonly chain: DocumentChain,
    private readonly authz: () => AppAuthorization,
    private readonly organization: () => OrganizationService,
    private readonly audit: () => AuditService | undefined,
    private readonly users: () => UserAdministrationService | undefined,
    /** The accent-insensitive people index (F6); absent in tests that build the service alone. */
    private readonly directory: () => UserDirectory | undefined = () =>
      undefined,
  ) {}

  private get sets() {
    return this.authz().permissionSets;
  }

  /** Every registered type with what its row on the role page needs. */
  catalog(): {
    types: CatalogType[];
    highRiskActions: readonly string[];
    userAccounts: UserAccountsSection | null;
  } {
    return {
      userAccounts: this.userAccounts(),
      types: this.registry.list().map((type) => ({
        key: type.key,
        title: type.title,
        kind: type.kind,
        subsystem: type.subsystem,
        actions: plainActionsOf(type).map((name) => {
          const custom = type.actions.find((action) => action.name === name);
          return {
            name,
            ...(custom ? { title: custom.title } : {}),
            standard: !custom,
            highRisk: custom
              ? Boolean(custom.highRisk)
              : HIGH_RISK_ACTIONS.includes(name),
          };
        }),
        groups: type.fieldGroups.map((group) => ({
          key: group.key,
          title: group.title,
          highRisk: Boolean(group.highRisk),
        })),
        scopes: scopeOptionsOf(type),
      })),
      highRiskActions: HIGH_RISK_ACTIONS,
    };
  }

  /**
   * The "Người dùng" section of the matrix (UX review F18): the Users plugin's actions on every account, granted as
   * one administration item on `user:*`. The plugin's own options catalog lists only resource types with items, so
   * this one is offered here; the grant itself is an ordinary plain grant the matrix already stores. `read` is the
   * view a page needs; the rest change accounts, and those marked `highRisk` change who can sign in or as whom.
   */
  private userAccounts(): UserAccountsSection | null {
    const type = this.authz().resourceTypes.get('user');
    if (!type) return null;
    return {
      resource: { type: 'user', id: '*' },
      actions: type.actions.map((action) => ({
        name: action.name,
        highRisk: USER_HIGH_RISK.includes(action.name),
      })),
    };
  }

  /** Description and tone of each role, from `erpRoleProfiles`; a role without a row has neither. */
  private async profiles(
    keys?: readonly string[],
  ): Promise<Map<string, RoleProfile>> {
    let select = this.database
      .connection()
      .query.selectFrom(ROLE_PROFILES)
      .select(['key', 'description', 'tone']);
    if (keys) {
      if (!keys.length) return new Map();
      select = select.where('key', 'in', [...keys]);
    }
    const rows = await select.execute<{
      key: string;
      description: string | null;
      tone: string | null;
    }>();
    return new Map(
      rows.map((row) => [
        row.key,
        { description: row.description ?? null, tone: row.tone ?? null },
      ]),
    );
  }

  private summary(
    set: { key: string; title?: Title; revision?: string },
    profile: RoleProfile | undefined,
    assignments: number,
  ): RoleSummary {
    const protection = this.sets.protection(set.key);
    const allow = protection?.allow;
    return {
      key: set.key,
      title: set.title,
      description: profile?.description ?? null,
      tone: profile?.tone ?? null,
      revision: set.revision ?? null,
      assignments,
      unrestricted: Boolean(protection?.unrestricted),
      editable: !protection || Boolean(allow?.includes('update')),
      deletable: !protection || Boolean(allow?.includes('delete')),
    };
  }

  async listRoles(): Promise<RoleSummary[]> {
    const sets = (await this.sets.list()).filter(
      (set) => !this.sets.protection(set.key)?.hidden,
    );
    const assignments = await this.sets.listAssignments();
    const counts = new Map<string, number>();
    for (const row of assignments)
      counts.set(row.permissionSet, (counts.get(row.permissionSet) ?? 0) + 1);
    const profiles = await this.profiles();
    return sets
      .map((set) =>
        this.summary(
          set as never,
          profiles.get(set.key),
          counts.get(set.key) ?? 0,
        ),
      )
      .sort((a, b) =>
        titleText(a.title, a.key).localeCompare(
          titleText(b.title, b.key),
          'vi',
        ),
      );
  }

  private async setOf(key: string) {
    const set = await this.sets.get(key);
    if (!set || this.sets.protection(key)?.hidden)
      throw new PermissionAdminError('ROLE_NOT_FOUND', `No role ${key}.`);
    return set;
  }

  async getRole(key: string): Promise<RoleDetail> {
    const set = await this.setOf(key);
    const assignments = await this.sets.listAssignments(key);
    const profiles = await this.profiles([key]);
    return {
      ...this.summary(set, profiles.get(key), assignments.length),
      matrix: matrixFromGrants(this.registry.list(), set.grants),
    };
  }

  /** Writes the given profile fields of a role; a field left undefined keeps its stored value. */
  private async writeProfile(
    tx: DatabaseConnection,
    key: string,
    patch: { description?: string | null; tone?: string | null },
  ): Promise<void> {
    const now = new Date();
    const fields = {
      ...(patch.description !== undefined
        ? { description: patch.description }
        : {}),
      ...(patch.tone !== undefined ? { tone: patch.tone } : {}),
    };
    const updated = await tx.query
      .updateTable(ROLE_PROFILES)
      .set({ ...fields, updatedAt: now })
      .where('key', '=', key)
      .execute();
    if (!updated.updatedCount)
      await tx.query
        .insertInto(ROLE_PROFILES)
        .values({
          key,
          description: patch.description ?? null,
          tone: patch.tone ?? null,
          updatedAt: now,
        })
        .execute();
  }

  private async notify(key: string): Promise<void> {
    const subjects = new Map<string, { type: string; id: string }>();
    for (const row of await this.sets.listAssignments(key))
      subjects.set(`${row.subject.type}:${row.subject.id}`, row.subject);
    for (const subject of subjects.values())
      await this.sets.notifyAssignmentsChanged(subject).catch(() => undefined);
  }

  /** "Vai trò mới" and "Nhân bản vai trò": a copy takes the grants of `copyFrom`. */
  async createRole(
    actor: PermissionActor,
    input: {
      key: string;
      title: string;
      description?: string | null;
      tone?: string | null;
      copyFrom?: string;
    },
  ): Promise<RoleDetail> {
    if (await this.sets.get(input.key))
      throw new PermissionAdminError(
        'ROLE_EXISTS',
        `Role ${input.key} already exists.`,
        'key',
      );
    const source = input.copyFrom
      ? await this.setOf(input.copyFrom)
      : undefined;
    if (source && this.sets.protection(source.key)?.unrestricted)
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        'An unrestricted role cannot be copied.',
      );
    const grants = (source?.grants ?? []) as readonly StoredGrant[];
    try {
      await this.database.connection().transaction(async (tx) => {
        await this.sets.withTransaction(tx).create({
          key: input.key,
          title: input.title,
          grants: grants as never,
        });
        await this.writeProfile(tx, input.key, {
          description: input.description ?? null,
          tone: input.tone ?? null,
        });
        await this.audit()?.record(tx, {
          category: 'admin',
          action: 'permission.roleCreate',
          actor: { type: 'user', id: actor.userId },
          objectType: 'role',
          objectId: input.key,
          objectLabel: input.title,
          changes: {
            details: {
              ...(input.copyFrom ? { copyFrom: input.copyFrom } : {}),
              documents: diffMatrix(
                { documents: {}, admin: [] },
                matrixFromGrants(this.registry.list(), grants),
              ).documents,
            },
          },
        });
      });
    } catch (error) {
      throw fromPlugin(error, input.key);
    }
    return this.getRole(input.key);
  }

  /** Saves the whole matrix of a role; a revision other than the stored one answers ROLE_CONFLICT. */
  async saveRole(
    actor: PermissionActor,
    key: string,
    input: {
      expectedRevision: string;
      title?: string;
      description?: string | null;
      tone?: string | null;
      matrix: RoleMatrix;
    },
  ): Promise<RoleDetail> {
    const set = await this.setOf(key);
    const protection = this.sets.protection(key);
    if (protection && !protection.allow.includes('update'))
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Role ${key} is managed by ${protection.owner}.`,
      );
    const types = this.registry.list();
    const current = set.grants as readonly StoredGrant[];
    try {
      const grants = grantsOfMatrix(types, input.matrix, current);
      const diff = diffMatrix(
        matrixFromGrants(types, current),
        matrixFromGrants(types, grants),
      );
      const profile = (await this.profiles([key])).get(key);
      const before = profile?.description ?? null;
      const toneBefore = profile?.tone ?? null;
      await this.database.connection().transaction(async (tx) => {
        await this.sets.withTransaction(tx).update(
          key,
          {
            key,
            title: input.title ?? set.title,
            grants: grants as never,
          },
          input.expectedRevision,
        );
        if (input.description !== undefined || input.tone !== undefined)
          await this.writeProfile(tx, key, {
            description: input.description,
            tone: input.tone,
          });
        const titleChanged =
          input.title !== undefined &&
          input.title !== titleText(set.title, key);
        const descriptionChanged =
          input.description !== undefined && input.description !== before;
        const toneChanged =
          input.tone !== undefined && input.tone !== toneBefore;
        if (
          diff.documents.length ||
          diff.admin.length ||
          titleChanged ||
          descriptionChanged ||
          toneChanged
        )
          await this.audit()?.record(tx, {
            category: 'admin',
            action: 'permission.roleUpdate',
            actor: { type: 'user', id: actor.userId },
            objectType: 'role',
            objectId: key,
            objectLabel: input.title ?? titleText(set.title, key),
            changes: {
              details: {
                ...(diff.documents.length ? { documents: diff.documents } : {}),
                ...(diff.admin.length ? { admin: diff.admin } : {}),
                ...(titleChanged
                  ? {
                      title: {
                        from: titleText(set.title, key),
                        to: input.title,
                      },
                    }
                  : {}),
                ...(descriptionChanged
                  ? { description: { from: before, to: input.description } }
                  : {}),
                ...(toneChanged
                  ? { tone: { from: toneBefore, to: input.tone } }
                  : {}),
              },
            },
          });
      });
    } catch (error) {
      throw fromPlugin(error, key);
    }
    await this.notify(key);
    return this.getRole(key);
  }

  /**
   * Deletes a role. Refused while anyone, any unit or "every head/deputy" still holds it, unless
   * `removeAssignments` (UX review F21): then every assignment is revoked first, each with its trail row, and the role
   * deleted, all in one transaction. Returns how many assignments were removed.
   */
  async deleteRole(
    actor: PermissionActor,
    key: string,
    options: { readonly removeAssignments?: boolean } = {},
  ): Promise<{ removedAssignments: number }> {
    const set = await this.setOf(key);
    const protection = this.sets.protection(key);
    if (protection && !protection.allow.includes('delete'))
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Role ${key} is managed by ${protection.owner}.`,
      );
    const held = await this.sets.listAssignments(key);
    if (held.length && !options.removeAssignments)
      throw new PermissionAdminError(
        'ROLE_IN_USE',
        `Role ${key} is still assigned.`,
      );
    if (held.length && protection && !protection.allow.includes('revoke'))
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Role ${key} cannot be revoked here.`,
      );
    const label = titleText(set.title, key);
    const snapshot = await this.organization().snapshot();
    const people = await this.names(
      held
        .filter((row) => row.subject.type === 'user')
        .map((row) => row.subject.id),
    );
    const revoked: { type: string; id: string }[] = [];
    try {
      await this.database.connection().transaction(async (tx) => {
        const bound = this.sets.withTransaction(tx);
        // Read again inside the transaction: what is revoked is what is held at commit.
        for (const row of await bound.listAssignments(key)) {
          await bound.revoke(row.id);
          revoked.push(row.subject);
          const subject = row.subject;
          await this.audit()?.record(tx, {
            category: 'admin',
            action: 'permission.unassign',
            actor: { type: 'user', id: actor.userId },
            ...(subject.type === 'user'
              ? {
                  objectType: 'user',
                  objectId: subject.id,
                  objectLabel: people.get(subject.id) ?? subject.id,
                  links: [{ type: 'role', id: key }],
                }
              : {
                  objectType: 'role',
                  objectId: key,
                  objectLabel: label,
                  ...(subject.type === ORG_SUBJECTS.unit
                    ? { links: [{ type: 'orgUnit', id: subject.id }] }
                    : {}),
                }),
            changes: {
              details: {
                role: key,
                roleTitle: label,
                subject,
                reason: 'roleDeleted',
                ...(subject.type === ORG_SUBJECTS.unit
                  ? {
                      unitTitle:
                        snapshot.units.get(subject.id)?.title ?? subject.id,
                    }
                  : {}),
              },
            },
          });
        }
        await bound.delete(key);
        await tx.query
          .deleteFrom(ROLE_PROFILES)
          .where('key', '=', key)
          .execute();
        await this.audit()?.record(tx, {
          category: 'admin',
          action: 'permission.roleDelete',
          actor: { type: 'user', id: actor.userId },
          objectType: 'role',
          objectId: key,
          objectLabel: label,
          changes: {
            details: {
              removedAssignments: revoked.length,
              documents: diffMatrix(
                matrixFromGrants(this.registry.list(), set.grants),
                { documents: {}, admin: [] },
              ).documents,
            },
          },
        });
      });
    } catch (error) {
      throw fromPlugin(error, key);
    }
    for (const subject of revoked)
      await this.sets.notifyAssignmentsChanged(subject).catch(() => undefined);
    return { removedAssignments: revoked.length };
  }

  private async names(ids: readonly string[]): Promise<Map<string, string>> {
    const users = this.users();
    const result = new Map<string, string>();
    if (!users || !ids.length) return result;
    // The plugin's pages hold at most 100 people.
    for (let at = 0; at < ids.length; at += 100) {
      const page = await users.list({
        userIds: ids.slice(at, at + 100),
        pageSize: 100,
        kind: 'all',
      });
      for (const user of page.items) result.set(user.id, user.name);
    }
    return result;
  }

  /** Members of a unit and of every effective unit below it. */
  private recipientsOfUnit(snapshot: OrgSnapshot, unitId: string): string[] {
    const units = [unitId, ...descendantsOf(snapshot, unitId)].filter((id) =>
      snapshot.effective.has(id),
    );
    return [
      ...new Set(
        units.flatMap((id) =>
          (snapshot.members.get(id) ?? []).map((m) => m.userId),
        ),
      ),
    ];
  }

  async assignments(key: string): Promise<RoleAssignments> {
    await this.setOf(key);
    const rows = await this.sets.listAssignments(key);
    const snapshot = await this.organization().snapshot();
    const userIds = rows
      .filter((row) => row.subject.type === 'user')
      .map((row) => row.subject.id);
    const unitIds = rows
      .filter((row) => row.subject.type === ORG_SUBJECTS.unit)
      .map((row) => row.subject.id);
    const heads = rows.some((row) => row.subject.type === ORG_SUBJECTS.head);
    const deputies = rows.some(
      (row) => row.subject.type === ORG_SUBJECTS.deputy,
    );
    const everyone = rows.some((row) => row.subject.type === 'authenticated');

    const via = new Map<string, AssignmentVia[]>();
    const add = (userId: string, item: AssignmentVia) => {
      const list = via.get(userId);
      if (list) list.push(item);
      else via.set(userId, [item]);
    };
    for (const id of userIds) add(id, { kind: 'direct' });
    for (const unitId of unitIds) {
      const unit = snapshot.units.get(unitId);
      if (!unit || !snapshot.effective.has(unitId)) continue;
      for (const userId of this.recipientsOfUnit(snapshot, unitId))
        add(userId, { kind: 'unit', unitId, unitTitle: unit.title });
    }
    if (heads)
      for (const [userId] of snapshot.headOf)
        if (headedUnits(snapshot, userId).length) add(userId, { kind: 'head' });
    if (deputies)
      for (const [userId] of snapshot.deputyOf)
        if (deputyUnits(snapshot, userId).length)
          add(userId, { kind: 'deputy' });

    const recipientIds = [...via.keys()];
    const names = await this.names([
      ...new Set([...userIds, ...recipientIds.slice(0, RECIPIENT_CAP)]),
    ]);
    return {
      users: userIds
        .map((id) => ({ id, name: names.get(id) ?? id }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
      units: unitIds.map((id) => ({
        id,
        title: snapshot.units.get(id)?.title ?? id,
        active: snapshot.effective.has(id),
      })),
      heads,
      deputies,
      everyone,
      recipients: recipientIds
        .slice(0, RECIPIENT_CAP)
        .map((userId) => ({
          userId,
          name: names.get(userId) ?? userId,
          via: via.get(userId)!,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
      recipientCount: recipientIds.length,
    };
  }

  /**
   * Replaces the people, units and "every head/deputy" holding a role. Each change is one trail row: on the person for
   * a person (their "Lịch sử quyền"), on the role otherwise. `everyone` assignments are left to the root administration.
   */
  async setAssignments(
    actor: PermissionActor,
    key: string,
    input: AssignmentInput,
  ): Promise<RoleAssignments> {
    const set = await this.setOf(key);
    const protection = this.sets.protection(key);
    const snapshot = await this.organization().snapshot();
    for (const unitId of input.units)
      if (!snapshot.units.has(unitId))
        throw new PermissionAdminError(
          'UNIT_NOT_FOUND',
          `No unit ${unitId}.`,
          'units',
        );
    const wantedUsers = [...new Set(input.users)];
    if (wantedUsers.length) {
      const names = await this.names(wantedUsers);
      const missing = wantedUsers.filter((id) => !names.has(id));
      if (missing.length)
        throw new PermissionAdminError(
          'USER_NOT_FOUND',
          `No user ${missing[0]}.`,
          'users',
        );
    }
    const wanted = [
      ...wantedUsers.map((id) => ({ type: 'user', id })),
      ...[...new Set(input.units)].map((id) => ({
        type: ORG_SUBJECTS.unit,
        id,
      })),
      ...(input.heads ? [{ type: ORG_SUBJECTS.head, id: '*' }] : []),
      ...(input.deputies ? [{ type: ORG_SUBJECTS.deputy, id: '*' }] : []),
    ];
    const managed = new Set<string>([
      'user',
      ORG_SUBJECTS.unit,
      ORG_SUBJECTS.head,
      ORG_SUBJECTS.deputy,
    ]);
    const idOf = (subject: { type: string; id: string }) =>
      `${subject.type}:${subject.id}`;
    const current = (await this.sets.listAssignments(key)).filter((row) =>
      managed.has(row.subject.type),
    );
    const currentIds = new Set(current.map((row) => idOf(row.subject)));
    const wantedIds = new Set(wanted.map(idOf));
    const added = wanted.filter((subject) => !currentIds.has(idOf(subject)));
    const removed = current.filter((row) => !wantedIds.has(idOf(row.subject)));
    if (protection) {
      if (added.length && !protection.allow.includes('assign'))
        throw new PermissionAdminError(
          'ROLE_PROTECTED',
          `Role ${key} cannot be assigned here.`,
        );
      if (removed.length && !protection.allow.includes('revoke'))
        throw new PermissionAdminError(
          'ROLE_PROTECTED',
          `Role ${key} cannot be revoked here.`,
        );
    }
    const label = titleText(set.title, key);
    const people = await this.names([
      ...new Set(
        [...added, ...removed.map((row) => row.subject)]
          .filter((subject) => subject.type === 'user')
          .map((subject) => subject.id),
      ),
    ]);
    // A person's row stays on the person (their history) and names them; the link puts it in the role's history too.
    const trail = (
      tx: DatabaseConnection,
      action: 'permission.assign' | 'permission.unassign',
      subject: { type: string; id: string },
    ) =>
      this.audit()?.record(tx, {
        category: 'admin',
        action,
        actor: { type: 'user', id: actor.userId },
        ...(subject.type === 'user'
          ? {
              objectType: 'user',
              objectId: subject.id,
              objectLabel: people.get(subject.id) ?? subject.id,
              links: [{ type: 'role', id: key }],
            }
          : {
              objectType: 'role',
              objectId: key,
              objectLabel: label,
              ...(subject.type === ORG_SUBJECTS.unit
                ? { links: [{ type: 'orgUnit', id: subject.id }] }
                : {}),
            }),
        changes: {
          details: {
            role: key,
            roleTitle: label,
            subject,
            ...(subject.type === ORG_SUBJECTS.unit
              ? {
                  unitTitle:
                    snapshot.units.get(subject.id)?.title ?? subject.id,
                }
              : {}),
          },
        },
      });
    try {
      await this.database.connection().transaction(async (tx) => {
        const bound = this.sets.withTransaction(tx);
        for (const row of removed) {
          await bound.revoke(row.id);
          await trail(tx, 'permission.unassign', row.subject);
        }
        for (const subject of added) {
          await bound.assign({ permissionSet: key, subject });
          await trail(tx, 'permission.assign', subject);
        }
      });
    } catch (error) {
      throw fromPlugin(error, key);
    }
    for (const subject of [...added, ...removed.map((row) => row.subject)])
      await this.sets.notifyAssignmentsChanged(subject).catch(() => undefined);
    return this.assignments(key);
  }

  /**
   * Gives a role to many people or takes it from them at once (UX review F2), leaving its units and positions as they
   * are: the same transaction and trail rows as replacing the role's assignments.
   */
  async changeUserRoles(
    actor: PermissionActor,
    key: string,
    change: {
      readonly add?: readonly string[];
      readonly remove?: readonly string[];
    },
  ): Promise<RoleAssignments> {
    await this.setOf(key);
    const current = await this.sets.listAssignments(key);
    const users = new Set(
      current
        .filter((row) => row.subject.type === 'user')
        .map((row) => row.subject.id),
    );
    for (const id of change.add ?? []) users.add(id);
    for (const id of change.remove ?? []) users.delete(id);
    return this.setAssignments(actor, key, {
      users: [...users],
      units: current
        .filter((row) => row.subject.type === ORG_SUBJECTS.unit)
        .map((row) => row.subject.id),
      heads: current.some((row) => row.subject.type === ORG_SUBJECTS.head),
      deputies: current.some((row) => row.subject.type === ORG_SUBJECTS.deputy),
    });
  }

  /**
   * The roles a unit holds (its members and the members of every unit below receive them) and the roles that may be
   * given to it, for the Roles tab of the Organisation page (organization.md: "Người dùng: gán vai trò"). A role
   * every signed-in person holds is listed as `everyone`, without a way to take it from the unit. Roles that skip
   * authorization are never offered to a unit.
   */
  async unitRoles(unitId: string): Promise<UnitRoles> {
    const snapshot = await this.organization().snapshot();
    if (!snapshot.units.has(unitId))
      throw new PermissionAdminError(
        'UNIT_NOT_FOUND',
        `No unit ${unitId}.`,
        'unitId',
      );
    const roles = await this.listRoles();
    const rows = await this.sets.listAssignments();
    const own = new Set(
      rows
        .filter(
          (row) =>
            row.subject.type === ORG_SUBJECTS.unit && row.subject.id === unitId,
        )
        .map((row) => row.permissionSet),
    );
    const everyone = new Set(
      rows
        .filter((row) => row.subject.type === 'authenticated')
        .map((row) => row.permissionSet),
    );
    const brief = (role: RoleSummary) => ({
      key: role.key,
      title: role.title,
      tone: role.tone,
    });
    return {
      held: roles
        .filter((role) => own.has(role.key) || everyone.has(role.key))
        .map((role) => ({ ...brief(role), everyone: !own.has(role.key) })),
      assignable: roles
        .filter(
          (role) =>
            !role.unrestricted && !own.has(role.key) && !everyone.has(role.key),
        )
        .map(brief),
    };
  }

  /**
   * Gives a role to a unit or takes it from it, leaving the role's other holders as they are: the same transaction and
   * trail rows as replacing the role's assignments.
   */
  async changeUnitRole(
    actor: PermissionActor,
    unitId: string,
    key: string,
    held: boolean,
  ): Promise<UnitRoles> {
    await this.setOf(key);
    if (held && this.sets.protection(key)?.unrestricted)
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Role ${key} cannot be given to a unit.`,
      );
    const current = await this.sets.listAssignments(key);
    const units = new Set(
      current
        .filter((row) => row.subject.type === ORG_SUBJECTS.unit)
        .map((row) => row.subject.id),
    );
    if (held) units.add(unitId);
    else units.delete(unitId);
    await this.setAssignments(actor, key, {
      users: current
        .filter((row) => row.subject.type === 'user')
        .map((row) => row.subject.id),
      units: [...units],
      heads: current.some((row) => row.subject.type === ORG_SUBJECTS.head),
      deputies: current.some((row) => row.subject.type === ORG_SUBJECTS.deputy),
    });
    return this.unitRoles(unitId);
  }

  /** Every role's matrix at once, for "So sánh vai trò": one read of the sets, no request per role. */
  async compare(keys?: readonly string[]): Promise<
    {
      key: string;
      title: Title;
      unrestricted: boolean;
      matrix: RoleMatrix;
    }[]
  > {
    const types = this.registry.list();
    return (await this.sets.list())
      .filter(
        (set) =>
          !this.sets.protection(set.key)?.hidden &&
          (!keys || keys.includes(set.key)),
      )
      .map((set) => ({
        key: set.key,
        title: set.title,
        unrestricted: Boolean(this.sets.protection(set.key)?.unrestricted),
        matrix: matrixFromGrants(types, set.grants as readonly StoredGrant[]),
      }))
      .sort((a, b) =>
        titleText(a.title, a.key).localeCompare(
          titleText(b.title, b.key),
          'vi',
        ),
      );
  }

  /** Effective units with their path ("Phòng 1 / Phòng 2"), to assign a role to; no Organisation permission needed. */
  async units(): Promise<{ id: string; title: string; path: string }[]> {
    const snapshot = await this.organization().snapshot();
    const pathOf = (id: string): string[] => {
      const unit = snapshot.units.get(id);
      if (!unit) return [];
      return unit.parentId
        ? [...pathOf(unit.parentId), unit.title]
        : [unit.title];
    };
    return [...snapshot.units.keys()]
      .filter((id) => snapshot.effective.has(id))
      .map((id) => ({
        id,
        title: snapshot.units.get(id)!.title,
        path: pathOf(id).join(' / '),
      }))
      .sort((a, b) => a.path.localeCompare(b.path, 'vi'));
  }

  /** The subjects a person holds right now, the way the request middleware adds them. */
  private async subjectsOf(userId: string) {
    return [
      { type: 'authenticated', id: '*' },
      ...(await this.authz().subjects.resolveFor({ type: 'user', id: userId })),
    ];
  }

  private async userOf(userId: string): Promise<{ id: string; name: string }> {
    const user = await this.users()
      ?.get(userId)
      .catch(() => undefined);
    if (!user)
      throw new PermissionAdminError('USER_NOT_FOUND', `No user ${userId}.`);
    return { id: user.id, name: user.name };
  }

  /** "Quyền thực tế": every role with how it is held, and per type what the roles add up to, each with its roles. */
  async effective(userId: string): Promise<EffectiveAccess> {
    const user = await this.userOf(userId);
    const snapshot = await this.organization().snapshot();
    const subjects = await this.subjectsOf(userId);
    const sets = await this.sets.getEffective({
      principal: { type: 'user', id: userId },
      subjects,
    });
    const visibleSets = sets.filter(
      (set) => !this.sets.protection(set.key)?.hidden,
    );
    const assignments = await this.sets.listAssignments();
    const held = new Set(subjects.map((s) => `${s.type}:${s.id}`));
    held.add(`user:${userId}`);
    const memberUnits = new Set(memberUnitsWithAncestors(snapshot, userId));
    const profiles = await this.profiles(visibleSets.map((s) => s.key));

    const roles: EffectiveRole[] = visibleSets.map((set) => {
      const via: AssignmentVia[] = [];
      for (const row of assignments) {
        if (row.permissionSet !== set.key) continue;
        const { type, id } = row.subject;
        if (!held.has(`${type}:${id}`)) continue;
        if (type === 'user') via.push({ kind: 'direct' });
        else if (type === ORG_SUBJECTS.unit && memberUnits.has(id))
          via.push({
            kind: 'unit',
            unitId: id,
            unitTitle: snapshot.units.get(id)?.title ?? id,
          });
        else if (type === ORG_SUBJECTS.head) via.push({ kind: 'head' });
        else if (type === ORG_SUBJECTS.deputy) via.push({ kind: 'deputy' });
        else if (type === 'authenticated') via.push({ kind: 'everyone' });
      }
      return {
        key: set.key,
        title: set.title,
        description: profiles.get(set.key)?.description ?? null,
        tone: profiles.get(set.key)?.tone ?? null,
        unrestricted: Boolean(this.sets.protection(set.key)?.unrestricted),
        via,
      };
    });

    const types = this.registry.list();
    const documents: EffectiveType[] = [];
    const adminMap = new Map<
      string,
      { resource: { type: string; id: string }; actions: Map<string, string[]> }
    >();
    const matrices = visibleSets.map((set) => ({
      key: set.key,
      matrix: matrixFromGrants(types, set.grants as readonly StoredGrant[]),
    }));
    for (const type of types) {
      const actions = new Map<
        string,
        { scope: DataScopeValue | null; roles: string[] }
      >();
      const groups = new Map<string, { level: GroupLevel; roles: string[] }>();
      for (const { key, matrix } of matrices) {
        const access = matrix.documents[type.key];
        if (!access) continue;
        for (const name of access.actions) {
          const entry = actions.get(name) ?? { scope: null, roles: [] };
          entry.roles.push(key);
          if (name !== 'create')
            entry.scope = widerScope(entry.scope, access.scope);
          actions.set(name, entry);
        }
        for (const [group, level] of Object.entries(access.groups)) {
          const entry = groups.get(group) ?? { level, roles: [] };
          entry.roles.push(key);
          if (level === 'edit') entry.level = 'edit';
          groups.set(group, entry);
        }
      }
      if (!actions.size) continue;
      const order = plainActionsOf(type);
      documents.push({
        type: type.key,
        actions: [...actions.entries()]
          .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
          .map(([name, entry]) => ({ name, ...entry })),
        groups: [...groups.entries()].map(([key, entry]) => ({
          key,
          ...entry,
        })),
      });
    }
    for (const { key, matrix } of matrices)
      for (const item of matrix.admin) {
        const id = `${item.resource.type}:${item.resource.id}`;
        const entry = adminMap.get(id) ?? {
          resource: item.resource,
          actions: new Map<string, string[]>(),
        };
        for (const action of item.actions)
          entry.actions.set(action, [
            ...(entry.actions.get(action) ?? []),
            key,
          ]);
        adminMap.set(id, entry);
      }
    const primary = primaryUnitOf(snapshot, userId);
    return {
      userId,
      name: user.name,
      position: positionOf(snapshot, userId) ?? null,
      primaryUnit: primary
        ? { id: primary, title: snapshot.units.get(primary)?.title ?? primary }
        : null,
      unrestricted: roles.some((role) => role.unrestricted),
      roles,
      documents,
      admin: [...adminMap.values()].map((entry) => ({
        resource: entry.resource,
        actions: [...entry.actions.entries()].map(([name, roles]) => ({
          name,
          roles,
        })),
      })),
    };
  }

  /**
   * "Kiểm tra một chứng từ": whether a person can view and edit the document with this number, and why. It evaluates
   * the same rules as the document service (role scope OR automatic sources for viewing; the role's update scope and
   * the status for editing) against the record's stored lists, so it explains instead of merely answering.
   */
  async check(
    userId: string,
    number: string,
    typeKey?: string,
  ): Promise<DocumentCheck> {
    await this.userOf(userId);
    const connection = this.database.connection();
    const rows = await connection.query
      .selectFrom('docRegistry')
      .select(['key'])
      .where('number', '=', number)
      .limit(20)
      .execute<{ key: string }>();
    const keys = rows
      .map((row) => row.key)
      .filter((key) => !typeKey || parseDocKey(key).type === typeKey);
    const key = keys[0];
    const entries = key
      ? await this.chain.entries(connection, [key])
      : undefined;
    const entry = key ? entries?.get(key) : undefined;
    const type = entry ? this.registry.get(entry.type) : undefined;
    if (!entry || !type || type.kind !== 'document')
      throw new PermissionAdminError(
        'DOC_NOT_FOUND',
        `No document ${number}.`,
        'number',
      );
    const record = (await connection.query
      .selectFrom(type.collection)
      .select([
        'id',
        'status',
        'scopeUsers',
        'scopeUnits',
        'viewerUsers',
        'approverUsers',
        'workUnits',
      ])
      .where('id', '=', entry.recordId)
      .executeTakeFirst<Record<string, string | null>>())!;
    const access = await this.effective(userId);
    const snapshot = await this.organization().snapshot();
    const typed = access.documents.find((item) => item.type === type.key);

    const scopeReason = async (
      action: string,
    ): Promise<{ reasons: CheckReason[]; denial?: CheckDenial }> => {
      if (access.unrestricted) return { reasons: [{ kind: 'unrestricted' }] };
      const granted = typed?.actions.find((item) => item.name === action);
      if (!granted) return { reasons: [], denial: 'NO_ROLE' };
      const roles = granted.roles;
      const scope = granted.scope ?? DATA_SCOPES.personal;
      // Each wider scope contains the narrower ones; report the narrowest that matches, the most telling one.
      const users = fromTokens(record.scopeUsers);
      if (users.includes(userId)) {
        return {
          reasons: [
            {
              kind: 'scope',
              scope: DATA_SCOPES.personal,
              roles,
              through: await this.throughOf(connection, entry.key, userId),
            },
          ],
        };
      }
      if (scope === DATA_SCOPES.personal)
        return { reasons: [], denial: 'OUT_OF_SCOPE' };
      const mine = new Set(scopeUnits(snapshot, userId));
      const unit = fromTokens(record.scopeUnits).find((id) => mine.has(id));
      if (unit)
        return {
          reasons: [
            {
              kind: 'scope',
              scope: DATA_SCOPES.unit,
              roles,
              unitId: unit,
              unitTitle: snapshot.units.get(unit)?.title ?? unit,
            },
          ],
        };
      if (scope === DATA_SCOPES.unit)
        return { reasons: [], denial: 'OUT_OF_SCOPE' };
      return { reasons: [{ kind: 'scope', scope: DATA_SCOPES.all, roles }] };
    };

    const view = await scopeReason('view');
    const automatic: CheckReason[] = [];
    if (fromTokens(record.approverUsers).includes(userId))
      automatic.push({ kind: 'approver' });
    if (fromTokens(record.viewerUsers).includes(userId))
      automatic.push({ kind: 'viewer' });
    const led = new Set(dispatchedUnits(snapshot, userId));
    for (const unitId of fromTokens(record.workUnits))
      if (led.has(unitId))
        automatic.push({
          kind: 'coordinator',
          unitId,
          unitTitle: snapshot.units.get(unitId)?.title ?? unitId,
        });
    const viewReasons = [...view.reasons, ...automatic];
    const canView = viewReasons.length > 0;

    const update = await scopeReason('update');
    const editable = (EDITABLE_STATUSES as readonly string[]).includes(
      String(record.status),
    );
    let updateResult: DocumentCheck['update'];
    if (!canView)
      updateResult = { allowed: false, reasons: [], denial: 'NOT_VISIBLE' };
    else if (update.denial)
      updateResult = { allowed: false, reasons: [], denial: update.denial };
    else if (!editable)
      updateResult = {
        allowed: false,
        reasons: update.reasons,
        denial: 'STATUS',
      };
    else updateResult = { allowed: true, reasons: update.reasons };

    return {
      type: type.key,
      id: entry.recordId,
      number: entry.number,
      status: record.status ?? null,
      view: canView
        ? { allowed: true, reasons: viewReasons }
        : {
            allowed: false,
            reasons: [],
            denial: view.denial ?? 'OUT_OF_SCOPE',
          },
      update: updateResult,
    };
  }

  /** The document of the chain that puts this person in it: the record itself first, then the closest by depth. */
  private async throughOf(
    connection: DatabaseConnection,
    key: string,
    userId: string,
  ): Promise<{
    type: string;
    id: string;
    number: string | null;
    relation: 'created' | 'owns';
  } | null> {
    const chain = await this.chain.chainOf(connection, key);
    const entries = await this.chain.entries(connection, [key, ...chain]);
    for (const candidate of [key, ...chain]) {
      const row = entries.get(candidate);
      if (!row) continue;
      if (row.createdById === userId)
        return {
          type: row.type,
          id: row.recordId,
          number: row.number,
          relation: 'created',
        };
      if (row.ownerId === userId)
        return {
          type: row.type,
          id: row.recordId,
          number: row.number,
          relation: 'owns',
        };
    }
    return null;
  }

  /** The permission trail, newest first; a role's history or a person's (permissions.md, mục 7). */
  async log(query: PermissionLogQuery) {
    const audit = this.audit();
    if (!audit) return { data: [], nextCursor: null };
    return audit.list(
      {
        actionPrefix: PERMISSION_ACTION_PREFIX,
        ...(query.actorId ? { actorId: query.actorId } : {}),
        // A role's history also holds the people given or refused it, whose rows stay on the person (auditLinks).
        ...(query.role
          ? { objectType: 'role', objectId: query.role, includeLinked: true }
          : {}),
        ...(query.userId ? { objectType: 'user', objectId: query.userId } : {}),
        ...(query.from ? { from: query.from } : {}),
        ...(query.to ? { to: query.to } : {}),
        ...(query.cursor ? { cursor: query.cursor } : {}),
        limit: query.limit ?? 50,
      },
      // The trail names roles, actions and units, never field values: nothing to hide.
      async () => true,
    );
  }

  /**
   * People for the Người dùng tab: one page with primary unit, position and role keys with how each is held. Every
   * column sorts (owner's request, 2026-11-21): by name the Users plugin pages the list itself; by another column the
   * list is gathered through the plugin and ordered here (`server/users/sorted-list.ts`).
   */
  async listUsers(input: {
    search?: string;
    sort?: 'name' | 'email' | 'primaryUnit' | 'position' | 'roles';
    order?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }) {
    const users = this.users();
    if (!users) return { items: [], total: 0, page: 1, pageSize: 20 };
    const pageNumber = input.page ?? 1;
    const pageSize = Math.min(input.pageSize ?? 20, 100);
    const order = input.order ?? 'asc';
    const byName = !input.sort || input.sort === 'name';
    const snapshot = await this.organization().snapshot();
    // A search ignores accents and case (F6): the application's index finds the people, the plugin reads them.
    const matched = (await this.directory()?.match(input.search))?.map(
      (person) => person.id,
    );
    const fetched =
      byName && !matched
        ? await users.list({
            search: input.search,
            page: pageNumber,
            pageSize,
            sort: 'name',
            order,
          })
        : undefined;
    const ordered =
      matched && order === 'desc' ? [...matched].reverse() : matched;
    // Another column: the database sorts and pages the ids, then the plugin reads that page's people.
    const sortedPage = fetched
      ? undefined
      : byName && ordered
        ? {
            ids: ordered.slice(
              (pageNumber - 1) * pageSize,
              pageNumber * pageSize,
            ),
            total: ordered.length,
          }
        : await pageUserIds(
            this.database.connection(),
            matched ? { userIds: matched } : { search: input.search },
            await this.userPartitions(
              input.sort as 'email' | 'primaryUnit' | 'position' | 'roles',
              order,
              snapshot,
            ),
            pageNumber,
            pageSize,
          );
    const people = fetched
      ? fetched.items
      : await (async () => {
          const ids = sortedPage!.ids;
          if (!ids.length) return [];
          const found = await users.list({
            userIds: ids,
            pageSize: ids.length,
            kind: 'all',
          });
          const byId = new Map(found.items.map((user) => [user.id, user]));
          return ids.flatMap((id) => byId.get(id) ?? []);
        })();
    const assignments = await this.sets.listAssignments();
    const sets = new Map(
      (await this.sets.list())
        .filter((set) => !this.sets.protection(set.key)?.hidden)
        .map((set) => [set.key, set]),
    );
    const rows = people.map((user) => {
      const units = new Set(memberUnitsWithAncestors(snapshot, user.id));
      const head = headedUnits(snapshot, user.id).length > 0;
      const deputy = deputyUnits(snapshot, user.id).length > 0;
      const roles = new Map<string, AssignmentVia[]>();
      for (const row of assignments) {
        if (!sets.has(row.permissionSet)) continue;
        const { type, id } = row.subject;
        let via: AssignmentVia | undefined;
        if (type === 'user' && id === user.id) via = { kind: 'direct' };
        else if (type === ORG_SUBJECTS.unit && units.has(id))
          via = {
            kind: 'unit',
            unitId: id,
            unitTitle: snapshot.units.get(id)?.title ?? id,
          };
        else if (type === ORG_SUBJECTS.head && head) via = { kind: 'head' };
        else if (type === ORG_SUBJECTS.deputy && deputy)
          via = { kind: 'deputy' };
        else if (type === 'authenticated') via = { kind: 'everyone' };
        if (via)
          roles.set(row.permissionSet, [
            ...(roles.get(row.permissionSet) ?? []),
            via,
          ]);
      }
      const primary = primaryUnitOf(snapshot, user.id);
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        disabled: Boolean(user.disabledAt),
        position: positionOf(snapshot, user.id) ?? null,
        primaryUnit: primary
          ? {
              id: primary,
              title: snapshot.units.get(primary)?.title ?? primary,
            }
          : null,
        roles: [...roles.entries()].map(([key, via]) => ({
          key,
          title: sets.get(key)?.title,
          via,
        })),
      };
    });
    if (fetched)
      return {
        items: rows,
        total: fetched.total,
        page: fetched.page,
        pageSize: fetched.pageSize,
      };
    return {
      items: rows,
      total: sortedPage!.total,
      page: pageNumber,
      pageSize,
    };
  }

  /**
   * The partitions `pageUserIds` walks for the Người dùng tab. Organisation columns count effective units only, as the
   * tab shows them; roles count direct assignments, ranked by role name.
   */
  private async userPartitions(
    sort: 'email' | 'primaryUnit' | 'position' | 'roles',
    order: 'asc' | 'desc',
    snapshot: OrgSnapshot,
  ): Promise<Partition[]> {
    const effective = [...snapshot.effective];
    const nobody: Condition = (eb) => eb('user.id', 'is', null);
    const within = (column: string): Condition =>
      effective.length ? (eb) => eb(column, 'in', effective) : nobody;
    if (sort === 'email')
      return [
        {
          where: (eb) => eb('user.id', 'is not', null),
          orderBy: [['user.email', order]],
        },
      ];
    if (sort === 'primaryUnit') {
      const primary: Condition = (eb) =>
        eb.exists(
          eb
            .selectFrom('orgMemberships')
            .select('orgMemberships.userId')
            .whereRef('orgMemberships.userId', '=', 'user.id')
            .where('orgMemberships.isPrimary', '=', true)
            .where(within('orgMemberships.unitId')),
        );
      return [
        {
          where: primary,
          join: (select) =>
            select
              .innerJoin('orgMemberships', (join) =>
                join
                  .onRef('orgMemberships.userId', '=', 'user.id')
                  .on('orgMemberships.isPrimary', '=', true),
              )
              .innerJoin('orgUnits', 'orgUnits.id', 'orgMemberships.unitId')
              .where(within('orgUnits.id')),
          orderBy: [['orgUnits.title', order]],
        },
        { where: none([primary]) },
      ];
    }
    if (sort === 'position') {
      const head: Condition = (eb) =>
        eb.exists(
          eb
            .selectFrom('orgUnits')
            .select('orgUnits.id')
            .whereRef('orgUnits.headId', '=', 'user.id')
            .where(within('orgUnits.id')),
        );
      const deputy: Condition = (eb) =>
        eb.exists(
          eb
            .selectFrom('orgUnitDeputies')
            .select('orgUnitDeputies.userId')
            .whereRef('orgUnitDeputies.userId', '=', 'user.id')
            .where(within('orgUnitDeputies.unitId')),
        );
      const staff: Condition = (eb) =>
        eb.exists(
          eb
            .selectFrom('orgMemberships')
            .select('orgMemberships.userId')
            .whereRef('orgMemberships.userId', '=', 'user.id')
            .where(within('orgMemberships.unitId')),
        );
      // By rank, not by name: Trưởng, Phó, Nhân viên; no position last in both directions.
      const ranks: Partition[] = [
        { where: head },
        { where: both(deputy, none([head])) },
        { where: both(staff, none([head, deputy])) },
      ];
      return [
        ...(order === 'asc' ? ranks : ranks.reverse()),
        { where: none([head, deputy, staff]) },
      ];
    }
    const titleOf = (title: unknown, key: string) =>
      typeof title === 'string'
        ? title
        : title && typeof title === 'object' && 'key' in title
          ? String(title.key)
          : key;
    const ranked = (await this.sets.list())
      .filter((set) => !this.sets.protection(set.key)?.hidden)
      .map((set) => ({ key: set.key, title: titleOf(set.title, set.key) }))
      .sort(
        (a, b) =>
          collator.compare(a.title, b.title) || a.key.localeCompare(b.key),
      )
      .map((set) => set.key);
    return rolePartitions(ranked, order);
  }
}

export const permissionAdminServiceToken =
  createServiceToken<PermissionAdminService>('erp2.permissionAdmin');
