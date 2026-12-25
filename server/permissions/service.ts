import { createHash } from 'node:crypto';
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
  type DocumentType,
} from '../documents/registry.js';
import { nameKey } from '../organization/same-name.js';
import {
  readRoleUnitLimits,
  lockRole,
  removeRoleUnitLimits,
  writeRoleUnitLimits,
  type RoleUnitLimits,
} from '../organization/role-units.js';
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
  unitsWithin,
  type OrgPosition,
  type OrgSnapshot,
} from '../organization/tree.js';
import { ORG_SUBJECTS } from '../providers/organization.js';
import type { UserAdminService } from '../users/admin.js';
import type { UserDirectory } from '../users/directory.js';
import {
  adminActionsOf,
  bindUnitScopes,
  diffMatrix,
  grantsOfMatrix,
  matrixFromGrants,
  MatrixError,
  plainActionsOf,
  replaceAdminGrant,
  replaceTypeGrant,
  scopeOptionsOf,
  widerScope,
  type DataScopeValue,
  type GroupLevel,
  type ModuleAccessView,
  type ModuleRef,
  type ModuleRoleAccess,
  type RoleMatrix,
  type StoredGrant,
  type TypeAccess,
  unitScopeRoleOf,
  unitScopesNameRole,
  usesUnitScope,
} from './matrix.js';
import {
  applyLevels,
  deriveLevels,
  homeOf,
  LevelError,
  SIDE_ACTION,
  type LevelChange,
  type LevelSubsystem,
  type RoleLevels,
} from './levels.js';
import {
  applyItems,
  deriveItems,
  type ClosedRights,
  type ItemKey,
  type ItemLevel,
  type ItemState,
} from './role-items.js';
import {
  addedRights,
  assertCanGiveRole,
  assertCanGrant,
} from './escalation.js';


/** What the subsystem levels give a type: a settings row at "Không" leaves it (role-items.ts). */
const floorOf = (levels: RoleLevels) => (type: { readonly key: string }) =>
  levels.types[type.key]?.expected ?? [];

/** Role descriptions live beside the plugin's Permission Sets (migration 202611211400). */
export const ROLE_PROFILES = 'erpRoleProfiles';
/**
 * The last time writing units named a role in its "Cùng đơn vị" (`bindRole`): the revision replaced and the one made
 * (migration 202611231600). One row per role.
 */
export const ROLE_REBINDS = 'erpRoleRebinds';
/**
 * The role the Users plugin gives every account (`roleScopes.app` defaults to it): "Thành viên". It never counts as
 * "another role" when telling who is left with nothing but the baseline.
 */
export const MEMBER_ROLE = 'member';
/** The permission trail is every audit row whose action starts with this (permissions.md, mục 7). */
export const PERMISSION_ACTION_PREFIX = 'permission.';

export type PermissionAdminErrorReason =
  | 'ROLE_NOT_FOUND'
  | 'ROLE_EXISTS'
  | 'ROLE_NAME_EXISTS'
  | 'ROLE_CONFLICT'
  | 'ROLE_IN_USE'
  | 'ROLE_PROTECTED'
  | 'MATRIX_INVALID'
  | 'USER_NOT_FOUND'
  | 'UNIT_NOT_FOUND'
  | 'DOC_NOT_FOUND'
  | 'UNITS_NOT_ALLOWED'
  | 'NOT_ASSIGNED'
  | 'ASSIGNMENTS_CHANGED'
  | 'PROTECTED_ACCOUNT';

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
  if (error instanceof LevelError)
    return new PermissionAdminError('MATRIX_INVALID', error.message);
  if (error instanceof MatrixError)
    return new PermissionAdminError(
      'MATRIX_INVALID',
      error.message,
      error.typeKey,
    );
  return error;
}

/**
 * The actions to store for one administration item from "Theo module": the chosen ones, plus every held action outside
 * `listed` (those the client does not show, another plugin's). Without `listed` the chosen actions replace all.
 */
function keepUnlisted(
  access: {
    readonly actions: readonly string[];
    readonly listed?: readonly string[];
  },
  held: readonly string[],
): string[] {
  if (!access.listed) return [...access.actions];
  const listed = new Set(access.listed);
  return [
    ...new Set([
      ...access.actions,
      ...held.filter((name) => !listed.has(name)),
    ]),
  ];
}

export interface PermissionActor {
  readonly userId: string;
  /**
   * Whether the actor holds unrestricted access (a system administrator). Only such an actor gives or takes a role that
   * skips authorization, and turns "Mọi người đã đăng nhập" on or off (access-redesign.md, Mô hình 2).
   */
  readonly unrestricted?: boolean;
}

/** A unit as the role pages name it; `active` is false for a unit turned off or under one turned off. */
export interface UnitRef {
  readonly id: string;
  readonly title: string;
  readonly active: boolean;
}

type Title = string | { key: string; ns?: string } | undefined;

export interface RoleSummary {
  readonly key: string;
  readonly title: Title;
  readonly description: string | null;
  /** The identity tone picked for the role (migration 202611212100), or null to hash it from the key. */
  readonly tone: string | null;
  readonly revision: string | null;
  /** Assignment rows ("lượt gán"): people, units, "every head", "every deputy", every signed-in person. */
  readonly assignments: number;
  /**
   * People who actually receive the role, each once whatever the number of ways ("Người nhận", access-redesign.md
   * principle 3): enabled accounts only, since a disabled one receives nothing.
   */
  readonly recipientCount: number;
  /** Whether the role uses "Cùng đơn vị" anywhere: only then does "tại đơn vị" change anything. */
  readonly unitScoped: boolean;
  /**
   * How many high-risk actions the role holds (the role list's ⚠): a document type's own flags, and an administration
   * item's `delete` or `export`-like actions by name. The matrix draws the exact figure; this one only says "any".
   */
  readonly riskyActions: number;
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

/** The last time the role was created or changed, from the permission trail (the head's "Sửa ngày … bởi …"). */
export interface RoleLastEdit {
  readonly at: string;
  readonly byId: string | null;
  readonly byName: string | null;
}

export interface RoleDetail extends RoleSummary {
  /** The level of each subsystem and the prices seen, read from the stored grants (levels.ts). */
  readonly levels: RoleLevels & {
    /** The rows of "Cài đặt hệ thống" (role-items.ts). */
    readonly items: Partial<Record<ItemKey, ItemState>>;
  };
  /** Null when the trail holds no row for the role (older than the trail, or no audit service). */
  readonly lastEdit: RoleLastEdit | null;
  readonly matrix: RoleMatrix;
}

/** What deleting a role does to its holders (`GET …/roles/:key/deleteImpact`). */
export interface RoleDeleteImpact {
  /** Enabled people who receive the role by any way, so lose what it grants. */
  readonly recipientCount: number;
  /** Of them, the people left with no other role (only what every signed-in person has). */
  readonly onlyMemberCount: number;
  /** By name, capped at 200; `onlyMember` marks the people left with no other role. */
  readonly people: readonly {
    userId: string;
    name: string;
    onlyMember: boolean;
  }[];
}

export interface CatalogType {
  /** The subsystem of the role levels the type is listed under; absent for a type no level gives. */
  readonly levelSubsystem?: LevelSubsystem;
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
  /** Given to the person; `units` when it is held "tại đơn vị" (as stored, units turned off included). */
  | { readonly kind: 'direct'; readonly units?: readonly UnitRef[] }
  | {
      readonly kind: 'unit';
      readonly unitId: string;
      readonly unitTitle: string;
    }
  /** Given to every head; `units` are the effective units the person heads. */
  | { readonly kind: 'head'; readonly units?: readonly UnitRef[] }
  | { readonly kind: 'deputy'; readonly units?: readonly UnitRef[] }
  | { readonly kind: 'everyone' };

/** One person receiving a role, with every way they receive it ("Ai thực sự nhận"). */
export interface RoleRecipient {
  readonly userId: string;
  readonly name: string;
  readonly via: readonly AssignmentVia[];
}

export interface RoleAssignments {
  /** People given the role directly, each with the units it is held at (empty: every unit). */
  readonly users: readonly {
    id: string;
    name: string;
    disabled: boolean;
    units: readonly UnitRef[];
  }[];
  readonly units: readonly { id: string; title: string; active: boolean }[];
  readonly heads: boolean;
  readonly deputies: boolean;
  /** Assigned to every signed-in user (only through the plugin's root administration). */
  readonly everyone: boolean;
  /** Who actually receives the role and how, by name; capped at 200, with the full count. Enabled accounts only. */
  readonly recipients: readonly RoleRecipient[];
  readonly recipientCount: number;
  /** Whether the role uses "Cùng đơn vị" anywhere: only then does "tại đơn vị" change anything. */
  readonly unitScoped: boolean;
  /** Whether it skips authorization: only a system administrator gives or takes it. */
  readonly unrestricted: boolean;
  /** The version of the holders `PUT …/assignments` writes; send it back as `expectedRevision`. */
  readonly revision: string;
}

/** "Mọi người đã đăng nhập" of one role (access-redesign.md, Mô hình 2). */
export interface EveryoneState {
  readonly enabled: boolean;
  /** Enabled accounts, who receive it while it is on. */
  readonly recipientCount: number;
  /** Whether the caller may turn it on or off: a system administrator, on a role that does not skip authorization. */
  readonly editable: boolean;
}

/** A person's direct assignment of one role and the units it is held at. */
export interface UserRoleUnits {
  readonly role: string;
  readonly userId: string;
  readonly assigned: boolean;
  readonly units: readonly UnitRef[];
}

/**
 * A replacement of some of a role's holders (`PUT …/assignments`): each field left out keeps what the role has now, so
 * a tab that changes "Mọi trưởng" never writes back a list of people it read earlier. `expectedRevision` (the
 * `revision` of `GET …/assignments`) refuses the write with `ASSIGNMENTS_CHANGED` when the holders changed since.
 */
export interface AssignmentInput {
  readonly users?: readonly string[];
  readonly units?: readonly string[];
  readonly heads?: boolean;
  readonly deputies?: boolean;
  readonly expectedRevision?: string;
}

/**
 * The version of a role's holders that `PUT …/assignments` writes (people, units, every head, every deputy): a digest of
 * the rows, so any assignment or revocation, from here or from the plugin's own routes, changes it.
 */
function assignmentsRevision(
  rows: readonly { subject: { type: string; id: string } }[],
): string {
  const managed = new Set<string>([
    'user',
    ORG_SUBJECTS.unit,
    ORG_SUBJECTS.head,
    ORG_SUBJECTS.deputy,
  ]);
  const lines = rows
    .filter((row) => managed.has(row.subject.type))
    .map((row) => `${row.subject.type}:${row.subject.id}`)
    .sort();
  return createHash('sha256')
    .update(lines.join('\n'))
    .digest('hex')
    .slice(0, 16);
}

export interface EffectiveRole {
  readonly key: string;
  readonly title: Title;
  readonly description: string | null;
  readonly tone: string | null;
  readonly unrestricted: boolean;
  readonly via: readonly AssignmentVia[];
  /**
   * The units "Cùng đơn vị" of this role is limited to for the person, or null when it is not limited: no "tại đơn vị",
   * or the role also comes from an unlimited source (then `via` still shows the direct assignment's units).
   */
  readonly unitLimit: readonly UnitRef[] | null;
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
      /** The roles of `roles` held "tại đơn vị", with their units ("Cùng đơn vị, tại Phòng A"). */
      readonly at: readonly { role: string; units: readonly UnitRef[] }[];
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

/** The levels, prices and rows of its own a save of the level screen changed, for the trail row. */
function levelsChange(
  before: RoleLevels,
  after: RoleLevels,
  input: LevelChange & { items?: Partial<Record<ItemKey, ItemLevel>> },
): Record<string, unknown> {
  const columns = (levels: RoleLevels) =>
    Object.fromEntries(
      Object.entries(levels.subsystems).flatMap(([key, state]) =>
        key === 'money'
          ? (['collect', 'pay'] as const).map((side) => [
              side,
              {
                level: state.sides?.includes(side)
                  ? (state.sideLevels?.[side] ?? state.level)
                  : 'none',
                scope: state.sides?.includes(side) ? state.scope : null,
              },
            ])
          : [[key, { level: state.level, scope: state.scope }]],
      ),
    ) as Record<string, { level: string; scope: string | null }>;
  const from = columns(before);
  const to = columns(after);
  return {
    levels: Object.keys(to)
      .filter(
        (key) =>
          from[key]?.level !== to[key].level ||
          from[key]?.scope !== to[key].scope,
      )
      .map((column) => ({ column, from: from[column], to: to[column] })),
    prices: (['sell', 'buy'] as const)
      .filter((side) => before.prices[side] !== after.prices[side])
      .map((side) => ({
        side,
        from: before.prices[side],
        to: after.prices[side],
      })),
    ownTypes: Object.keys(input.types ?? {}).map((key) => key.split(':')[0]),
    ownRows: Object.keys(input.items ?? {}).length > 0,
  };
}

/** "Loại" of a permission trail row, as the Roles page filters it (roles-page-ui.md mục 5). */
export type PermissionLogKind = 'recipients' | 'roleUpdate' | 'roleLifecycle';

/** The trail actions of each kind; `permission.orgChange` belongs to none and shows only unfiltered. */
export const PERMISSION_LOG_KINDS: Readonly<
  Record<PermissionLogKind, readonly string[]>
> = {
  // A person's roles changed from their profile or the Users list is also a change of who receives a role.
  recipients: [
    'permission.assign',
    'permission.unassign',
    'permission.userRoles',
  ],
  roleUpdate: ['permission.roleUpdate'],
  roleLifecycle: ['permission.roleCreate', 'permission.roleDelete'],
};

/** How a person receives a role, as the Recipients tab filters it: `position` is head or deputy. */
export type RecipientVia = 'direct' | 'unit' | 'position' | 'everyone';

const viaGroup = (kind: AssignmentVia['kind']): RecipientVia =>
  kind === 'head' || kind === 'deputy' ? 'position' : kind;

export interface PermissionLogQuery {
  readonly actorId?: string;
  readonly role?: string;
  readonly userId?: string;
  readonly kind?: PermissionLogKind;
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
    /** Roles held "tại đơn vị" (server/organization/role-units.ts); absent in tests that build the service alone. */
    private readonly limits: () => RoleUnitLimits | undefined = () => undefined,
    /** The account guards (`server/users/admin.ts`): only a system administrator changes an administrator's roles. */
    private readonly accounts: () => UserAdminService | undefined = () =>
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
        ...(homeOf(type.key) ? { levelSubsystem: homeOf(type.key) } : {}),
        // A payment's side actions are written by the role page's levels, never shown as rows.
        actions: plainActionsOf(type)
          .filter((name) => !SIDE_ACTION.test(name))
          .map((name) => {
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
    set: {
      key: string;
      title?: Title;
      revision?: string;
      grants?: readonly unknown[];
    },
    profile: RoleProfile | undefined,
    assignments: number,
    recipientCount: number,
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
      recipientCount,
      unitScoped: usesUnitScope((set.grants ?? []) as readonly StoredGrant[]),
      riskyActions: this.riskyActionsOf(
        (set.grants ?? []) as readonly StoredGrant[],
      ),
      unrestricted: Boolean(protection?.unrestricted),
      editable: !protection || Boolean(allow?.includes('update')),
      deletable: !protection || Boolean(allow?.includes('delete')),
    };
  }

  private riskyActionsOf(grants: readonly StoredGrant[]): number {
    if (!grants.length) return 0;
    const matrix = matrixFromGrants(this.registry.list(), grants);
    let risky = 0;
    for (const type of this.registry.list()) {
      const held = matrix.documents[type.key]?.actions ?? [];
      const flagged = new Map(
        plainActionsOf(type).map((name) => {
          const custom = type.actions.find((action) => action.name === name);
          return [
            name,
            custom
              ? Boolean(custom.highRisk)
              : HIGH_RISK_ACTIONS.includes(name),
          ] as const;
        }),
      );
      risky += held.filter((name) => flagged.get(name)).length;
    }
    for (const item of matrix.admin)
      risky += item.actions.filter((name) =>
        HIGH_RISK_ACTIONS.includes(name),
      ).length;
    return risky;
  }

  /** Enabled people by id with their names, from the directory; undefined without one (a service built alone). */
  private async enabledPeople(): Promise<Map<string, string> | undefined> {
    const directory = this.directory();
    if (!directory) return undefined;
    return new Map(
      (await directory.people())
        .filter((person) => !person.disabled)
        .map((person) => [person.id, person.name]),
    );
  }

  private unitRef(snapshot: OrgSnapshot, id: string): UnitRef {
    return {
      id,
      title: snapshot.units.get(id)?.title ?? id,
      active: snapshot.effective.has(id),
    };
  }

  /**
   * Who receives one role from its assignment rows, each with every way they do ("Ai thực sự nhận"). With `people`
   * (enabled accounts) only they count, and "every signed-in person" reaches each of them; without it (a service built
   * without the directory) nobody is filtered and "everyone" adds nobody. `limits` gives a direct assignment its units.
   */
  private receivers(
    rows: readonly { subject: { type: string; id: string } }[],
    snapshot: OrgSnapshot,
    people: ReadonlyMap<string, string> | undefined,
    limits?: ReadonlyMap<string, readonly string[]>,
  ): Map<string, AssignmentVia[]> {
    const via = new Map<string, AssignmentVia[]>();
    const add = (userId: string, item: AssignmentVia) => {
      if (people && !people.has(userId)) return;
      const list = via.get(userId);
      if (list) list.push(item);
      else via.set(userId, [item]);
    };
    for (const { subject } of rows) {
      if (subject.type === 'user') {
        const units = limits?.get(subject.id);
        add(subject.id, {
          kind: 'direct',
          ...(units?.length
            ? { units: units.map((id) => this.unitRef(snapshot, id)) }
            : {}),
        });
      } else if (subject.type === ORG_SUBJECTS.unit) {
        const unit = snapshot.units.get(subject.id);
        if (!unit || !snapshot.effective.has(subject.id)) continue;
        for (const userId of this.recipientsOfUnit(snapshot, subject.id))
          add(userId, {
            kind: 'unit',
            unitId: subject.id,
            unitTitle: unit.title,
          });
      } else if (
        subject.type === ORG_SUBJECTS.head ||
        subject.type === ORG_SUBJECTS.deputy
      ) {
        const head = subject.type === ORG_SUBJECTS.head;
        for (const [userId] of head ? snapshot.headOf : snapshot.deputyOf) {
          const units = head
            ? headedUnits(snapshot, userId)
            : deputyUnits(snapshot, userId);
          if (units.length)
            add(userId, {
              kind: head ? 'head' : 'deputy',
              units: units.map((id) => this.unitRef(snapshot, id)),
            });
        }
      } else if (subject.type === 'authenticated' && people)
        for (const userId of people.keys()) add(userId, { kind: 'everyone' });
    }
    // A fixed order of ways, whatever order the plugin lists its rows in: direct, unit, head, deputy, everyone.
    const order = ['direct', 'unit', 'head', 'deputy', 'everyone'];
    for (const list of via.values())
      list.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    return via;
  }

  /** Key and title of every role, for a field that names one; who holds them and what they grant stays with `listRoles`. */
  async roleNames(): Promise<Pick<RoleSummary, 'key' | 'title'>[]> {
    return (await this.sets.list())
      .filter((set) => !this.sets.protection(set.key)?.hidden)
      .map((set) => ({ key: set.key, title: set.title }))
      .sort((a, b) =>
        titleText(a.title, a.key).localeCompare(
          titleText(b.title, b.key),
          'vi',
        ),
      );
  }

  async listRoles(): Promise<RoleSummary[]> {
    const sets = (await this.sets.list()).filter(
      (set) => !this.sets.protection(set.key)?.hidden,
    );
    const assignments = await this.sets.listAssignments();
    const byRole = new Map<string, (typeof assignments)[number][]>();
    for (const row of assignments)
      byRole.set(row.permissionSet, [
        ...(byRole.get(row.permissionSet) ?? []),
        row,
      ]);
    const profiles = await this.profiles();
    const snapshot = await this.organization().snapshot();
    const people = await this.enabledPeople();
    return sets
      .map((set) => {
        const rows = byRole.get(set.key) ?? [];
        return this.summary(
          set,
          profiles.get(set.key),
          rows.length,
          this.receivers(rows, snapshot, people).size,
        );
      })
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

  /** The subsystem levels and settings rows of these roles, without the counts and trail `getRole` reads besides. */
  async levelsOfRoles(
    keys: readonly string[],
    closed: ReadonlySet<string> = new Set(),
    closedPermissions: ReadonlySet<string> = new Set(),
  ): Promise<ReadonlyMap<string, RoleDetail['levels']>> {
    const found = new Map<string, RoleDetail['levels']>();
    for (const key of keys) {
      const set = await this.setOf(key);
      found.set(
        key,
        this.levelsOf(set.grants, {
          types: closed,
          permissions: closedPermissions,
        }),
      );
    }
    return found;
  }

  async getRole(
    key: string,
    /** Types of switched-off parts: no level reads them. */
    closed: ReadonlySet<string> = new Set(),
    /** Permission items of switched-off parts. */
    closedPermissions: ReadonlySet<string> = new Set(),
  ): Promise<RoleDetail> {
    const set = await this.setOf(key);
    const assignments = await this.sets.listAssignments(key);
    const profiles = await this.profiles([key]);
    const recipients = this.receivers(
      assignments,
      await this.organization().snapshot(),
      await this.enabledPeople(),
    );
    return {
      ...this.summary(
        set,
        profiles.get(key),
        assignments.length,
        recipients.size,
      ),
      lastEdit: await this.lastEdit(key),
      matrix: matrixFromGrants(this.registry.list(), set.grants),
      levels: this.levelsOf(set.grants, {
        types: closed,
        permissions: closedPermissions,
      }),
    };
  }

  private levelsOf(
    grants: readonly StoredGrant[],
    closed: ClosedRights,
  ): RoleDetail['levels'] {
    const all = this.registry.list();
    const levels = deriveLevels(
      all.filter((type) => !closed.types.has(type.key)),
      grants,
    );
    return {
      ...levels,
      items: deriveItems(all, grants, floorOf(levels), closed),
    };
  }

  /** The newest "role created" or "role changed" row of the permission trail for this role. */
  private async lastEdit(key: string): Promise<RoleLastEdit | null> {
    const audit = this.audit();
    if (!audit) return null;
    const page = await audit.list(
      {
        actions: ['permission.roleUpdate', 'permission.roleCreate'],
        objectType: 'role',
        objectId: key,
        limit: 1,
      },
      async () => true,
    );
    const row = page.data[0];
    return row
      ? { at: row.occurredAt, byId: row.actorId, byName: row.actorName }
      : null;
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

  /** No two roles read the same: whoever gives one to a person could not tell them apart. */
  private async assertFreeName(title: string, except?: string): Promise<void> {
    const wanted = nameKey(title);
    const taken = (await this.sets.list()).some(
      (set) =>
        set.key !== except && nameKey(titleText(set.title, set.key)) === wanted,
    );
    if (taken)
      throw new PermissionAdminError(
        'ROLE_NAME_EXISTS',
        `A role named ${title} already exists.`,
        'title',
      );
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
    await this.assertFreeName(input.title);
    const source = input.copyFrom
      ? await this.setOf(input.copyFrom)
      : undefined;
    if (source && this.sets.protection(source.key)?.unrestricted)
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        'An unrestricted role cannot be copied.',
      );
    // A copy's "Cùng đơn vị" names the copy, so the source's "tại đơn vị" limits never apply to it.
    const grants = bindUnitScopes(source?.grants ?? [], input.key).grants;
    await assertCanGrant(addedRights([], grants));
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
    return this.writeRole(actor, key, input, (types, current) =>
      grantsOfMatrix(types, input.matrix, current, key),
    );
  }

  /**
   * "Áp mức": writes the levels of some subsystems, the prices seen, the types set by themselves and the settings rows,
   * over what the role has (levels.ts, role-items.ts).
   */
  async applyRoleLevels(
    actor: PermissionActor,
    key: string,
    input: { expectedRevision: string } & LevelChange & {
        items?: Partial<Record<ItemKey, ItemLevel>>;
      },
    closed: ClosedRights = { types: new Set(), permissions: new Set() },
    options: {
      /** Saved in the same transaction, after the grants ("Nhận việc"); what it answers goes in the trail row. */
      readonly also?: (tx: DatabaseConnection) => Promise<unknown>;
    } = {},
  ): Promise<RoleDetail> {
    if (key === MEMBER_ROLE)
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        'The member role takes no level.',
      );
    await this.writeRole(
      actor,
      key,
      input,
      (types, current) => {
        const open = types.filter((type) => !closed.types.has(type.key));
        const next = applyLevels(open, current, input, key);
        if (!input.items) return next;
        return applyItems(
          types,
          next,
          input.items,
          floorOf(deriveLevels(open, next)),
          key,
          closed,
        );
      },
      {
        also: options.also,
        // What the screen showed, so the role's Nhật ký can say "Sản xuất: Không thành Xem".
        described: (current, next) => {
          const open = this.registry
            .list()
            .filter((type) => !closed.types.has(type.key));
          return levelsChange(
            deriveLevels(open, current),
            deriveLevels(open, next),
            input,
          );
        },
      },
    );
    return this.getRole(key, closed.types, closed.permissions);
  }

  private async writeRole(
    actor: PermissionActor,
    key: string,
    input: {
      expectedRevision: string;
      title?: string;
      description?: string | null;
      tone?: string | null;
    },
    grantsFor: (
      types: ReturnType<DocumentRegistry['list']>,
      current: readonly StoredGrant[],
    ) => StoredGrant[],
    options: {
      readonly also?: (tx: DatabaseConnection) => Promise<unknown>;
      readonly described?: (
        current: readonly StoredGrant[],
        next: readonly StoredGrant[],
      ) => Record<string, unknown>;
    } = {},
  ): Promise<RoleDetail> {
    const set = await this.setOf(key);
    const protection = this.sets.protection(key);
    if (protection && !protection.allow.includes('update'))
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Role ${key} is managed by ${protection.owner}.`,
      );
    // Only a name that changes is checked: two roles already named alike can still be opened and saved.
    if (
      input.title !== undefined &&
      nameKey(input.title) !== nameKey(titleText(set.title, key))
    )
      await this.assertFreeName(input.title, key);
    const types = this.registry.list();
    const current = set.grants as readonly StoredGrant[];
    try {
      // Grants this page keeps as they were (types left out) name the role too.
      const grants = bindUnitScopes(grantsFor(types, current), key).grants;
      const diff = diffMatrix(
        matrixFromGrants(types, current),
        matrixFromGrants(types, grants),
      );
      const profile = (await this.profiles([key])).get(key);
      const before = profile?.description ?? null;
      await assertCanGrant(addedRights(current, grants));
      const toneBefore = profile?.tone ?? null;
      await this.database.connection().transaction(async (tx) => {
        await this.sets.withTransaction(tx).update(
          key,
          {
            key,
            title: input.title ?? set.title,
            grants: grants as never,
          },
          await this.revisionToCheck(tx, key, input.expectedRevision, set),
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
        const extra = await options.also?.(tx);
        const receivers = Array.isArray(extra) ? extra : [];
        if (
          diff.documents.length ||
          diff.admin.length ||
          titleChanged ||
          descriptionChanged ||
          toneChanged ||
          receivers.length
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
                ...options.described?.(current, grants),
                ...(receivers.length ? { receivers } : {}),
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
        await removeRoleUnitLimits(tx, { role: key });
        await tx.query
          .deleteFrom(ROLE_REBINDS)
          .where('permissionSet', '=', key)
          .execute();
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

  /** The units of each direct assignment of one role (valid rows only), by person. */
  private async limitsOfRole(
    key: string,
    userIds?: readonly string[],
    connection: DatabaseConnection = this.database.connection(),
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    for (const row of await readRoleUnitLimits(connection, {
      roles: [key],
      ...(userIds ? { userIds } : {}),
    }))
      result.set(row.userId, [...(result.get(row.userId) ?? []), row.unitId]);
    return result;
  }

  /** People by name, then id. */
  private byName<T extends { name: string; id?: string; userId?: string }>(
    list: T[],
  ): T[] {
    return list.sort(
      (a, b) =>
        collator.compare(a.name, b.name) ||
        String(a.id ?? a.userId).localeCompare(String(b.id ?? b.userId)),
    );
  }

  /** Names of people, from the directory when there is one (no query), else through the Users plugin. */
  private async namesOf(
    ids: readonly string[],
  ): Promise<Map<string, { name: string; disabled: boolean }>> {
    const directory = this.directory();
    const result = new Map<string, { name: string; disabled: boolean }>();
    if (directory) {
      const wanted = new Set(ids);
      for (const person of await directory.people())
        if (wanted.has(person.id))
          result.set(person.id, {
            name: person.name,
            disabled: person.disabled,
          });
      return result;
    }
    for (const [id, name] of await this.names(ids))
      result.set(id, { name, disabled: false });
    return result;
  }

  async assignments(key: string): Promise<RoleAssignments> {
    const set = await this.setOf(key);
    const rows = await this.sets.listAssignments(key);
    const snapshot = await this.organization().snapshot();
    const limits = await this.limitsOfRole(key);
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
    const people = await this.enabledPeople();
    const via = this.receivers(rows, snapshot, people, limits);
    const names = await this.namesOf([
      ...new Set([...userIds, ...(people ? [] : [...via.keys()])]),
    ]);
    const recipients = this.byName(
      [...via.entries()].map(([userId, list]) => ({
        userId,
        name: people?.get(userId) ?? names.get(userId)?.name ?? userId,
        via: list,
      })),
    );
    return {
      users: this.byName(
        userIds.map((id) => ({
          id,
          name: names.get(id)?.name ?? id,
          disabled: names.get(id)?.disabled ?? false,
          units: (limits.get(id) ?? []).map((unit) =>
            this.unitRef(snapshot, unit),
          ),
        })),
      ),
      units: unitIds.map((id) => ({
        id,
        title: snapshot.units.get(id)?.title ?? id,
        active: snapshot.effective.has(id),
      })),
      heads,
      deputies,
      everyone,
      recipients: recipients.slice(0, RECIPIENT_CAP),
      recipientCount: recipients.length,
      unitScoped: usesUnitScope(set.grants),
      unrestricted: Boolean(this.sets.protection(key)?.unrestricted),
      revision: assignmentsRevision(rows),
    };
  }

  /**
   * Before a role is deleted (04-xoa): who receives it and so loses what it grants, and which of them is left with no
   * other role ("chỉ còn Thành viên"), since a role given to every signed-in person is the baseline everyone has.
   * Enabled accounts only; the lists are capped at `RECIPIENT_CAP`, the counts are not.
   */
  async deleteImpact(key: string): Promise<RoleDeleteImpact> {
    await this.setOf(key);
    const sets = (await this.sets.list()).filter(
      (set) => !this.sets.protection(set.key)?.hidden,
    );
    const rows = await this.sets.listAssignments();
    const snapshot = await this.organization().snapshot();
    const people = await this.enabledPeople();
    const byRole = new Map<string, (typeof rows)[number][]>();
    for (const row of rows)
      byRole.set(row.permissionSet, [
        ...(byRole.get(row.permissionSet) ?? []),
        row,
      ]);
    const mine = this.receivers(byRole.get(key) ?? [], snapshot, people);
    // People who keep another role (not Thành viên, which everyone has) by a way other than "everyone".
    const keepers = new Set<string>();
    for (const set of sets) {
      if (set.key === key || set.key === MEMBER_ROLE) continue;
      for (const [userId, via] of this.receivers(
        byRole.get(set.key) ?? [],
        snapshot,
        people,
      ))
        if (via.some((item) => item.kind !== 'everyone')) keepers.add(userId);
    }
    const names = people ?? (await this.names([...mine.keys()]));
    const list = this.byName(
      [...mine.keys()].map((userId) => ({
        userId,
        name: names.get(userId) ?? userId,
        onlyMember: !keepers.has(userId),
      })),
    );
    return {
      recipientCount: list.length,
      onlyMemberCount: list.filter((person) => person.onlyMember).length,
      people: list.slice(0, RECIPIENT_CAP),
    };
  }

  /**
   * "Ai thực sự nhận", one page: each person receiving the role once, with every way they receive it, by name.
   * `search` ignores accents and case, on the name, and on username and address too for a caller who may read
   * accounts. Enabled accounts only.
   */
  async recipients(
    key: string,
    input: {
      search?: string;
      via?: RecipientVia;
      page?: number;
      pageSize?: number;
    },
    /** Whether the caller may read accounts (`user:*` read): only then are addresses shown and searched. */
    withEmail = false,
  ): Promise<{
    items: (RoleRecipient & {
      email?: string | null;
      unit: string | null;
      position: 'head' | 'deputy' | 'staff' | null;
      otherRoles: { key: string; title: Title }[];
      since: string | null;
    })[];
    total: number;
    page: number;
    pageSize: number;
    /** After `search`, before `via`: everyone, and each way (a person counts once in every way they receive it). */
    counts: Record<'all' | RecipientVia, number>;
  }> {
    await this.setOf(key);
    const page = input.page ?? 1;
    const pageSize = Math.min(input.pageSize ?? 50, 200);
    const rows = await this.sets.listAssignments(key);
    const snapshot = await this.organization().snapshot();
    const people = await this.enabledPeople();
    const via = this.receivers(
      rows,
      snapshot,
      people,
      await this.limitsOfRole(key),
    );
    const directory = this.directory();
    const matched = directory
      ? await directory.match(input.search, {
          within: [...via.keys()],
          nameOnly: !withEmail,
        })
      : undefined;
    const emails = new Map(
      directory && withEmail
        ? (await directory.people()).map((person) => [person.id, person.email])
        : [],
    );
    const names = people ?? (await this.names([...via.keys()]));
    const searched = matched
      ? matched.map((person) => person.id)
      : this.byName(
          [...via.keys()].map((userId) => ({
            userId,
            name: names.get(userId) ?? userId,
          })),
        ).map((item) => item.userId);
    const counts = { all: 0, direct: 0, unit: 0, position: 0, everyone: 0 };
    const groupsOf = new Map<string, ReadonlySet<RecipientVia>>();
    for (const userId of searched) {
      const groups = new Set(
        via.get(userId)!.map((item) => viaGroup(item.kind)),
      );
      groupsOf.set(userId, groups);
      counts.all += 1;
      for (const group of groups) counts[group] += 1;
    }
    const wanted = input.via;
    const ordered = wanted
      ? searched.filter((userId) => groupsOf.get(userId)!.has(wanted))
      : searched;
    const shown = ordered.slice((page - 1) * pageSize, page * pageSize);
    const detail = await this.holderDetail(key, shown, snapshot, people);
    return {
      counts,
      items: shown.map((userId) => ({
        userId,
        name: names.get(userId) ?? userId,
        ...(withEmail ? { email: emails.get(userId) ?? null } : {}),
        via: via.get(userId)!,
        ...detail(userId),
      })),
      total: ordered.length,
      page,
      pageSize,
    };
  }

  /**
   * What the Người tab shows beside each holder (mo-vt-9-nguoi): the department, the position, the other roles the
   * person holds by name (one that everyone has says nothing) and the day this role first reached them.
   */
  private async holderDetail(
    key: string,
    userIds: readonly string[],
    snapshot: OrgSnapshot,
    people: ReadonlyMap<string, string> | undefined,
  ) {
    const wanted = new Set(userIds);
    const sets = new Map(
      (await this.sets.list())
        .filter((set) => !this.sets.protection(set.key)?.hidden)
        .map((set) => [set.key, set]),
    );
    const bySet = new Map<
      string,
      { subject: { type: string; id: string } }[]
    >();
    for (const row of await this.sets.listAssignments())
      bySet.set(row.permissionSet, [
        ...(bySet.get(row.permissionSet) ?? []),
        row,
      ]);
    const others = new Map<string, { key: string; title: Title }[]>();
    for (const [other, rows] of bySet) {
      const set = sets.get(other);
      // The base role every account has says nothing about a person.
      if (other === key || other === MEMBER_ROLE || !set) continue;
      for (const [userId, ways] of this.receivers(rows, snapshot, people))
        if (wanted.has(userId) && ways.some((way) => way.kind !== 'everyone'))
          others.set(userId, [
            ...(others.get(userId) ?? []),
            { key: other, title: set.title },
          ]);
    }
    const since = new Map<string, number>();
    const stored = await this.database
      .connection()
      .query.selectFrom('authorizationPermissionSetAssignments')
      .select(['subjectType', 'subjectId', 'createdAt'])
      .where('permissionSetKey', '=', key)
      .execute<{
        subjectType: string;
        subjectId: string;
        createdAt: Date | string | number;
      }>();
    for (const row of stored) {
      const at = new Date(row.createdAt).getTime();
      const subject = { type: row.subjectType, id: row.subjectId };
      for (const userId of this.receivers(
        [{ subject }],
        snapshot,
        people,
      ).keys())
        if (wanted.has(userId) && at < (since.get(userId) ?? Infinity))
          since.set(userId, at);
    }
    return (userId: string) => {
      const unit = primaryUnitOf(snapshot, userId);
      const at = since.get(userId);
      return {
        unit: unit ? (snapshot.units.get(unit)?.title ?? unit) : null,
        position: positionOf(snapshot, userId) ?? null,
        otherRoles: others.get(userId) ?? [],
        since: at === undefined ? null : new Date(at).toISOString(),
      };
    };
  }

  /** Refuses a change of who holds a role that skips authorization unless a system administrator makes it. */
  private assertMayChangeHolders(actor: PermissionActor, key: string): void {
    if (this.sets.protection(key)?.unrestricted && !actor.unrestricted)
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Only a system administrator gives or takes ${key}, which skips every permission check.`,
      );
  }

  /**
   * The account guard of "Gán vai trò" (`server/users/account-guard.ts`), on every route that changes a person's
   * direct assignment or its units: a system administrator's roles are changed only by a system administrator.
   */
  private async assertMayChangePeople(
    actor: PermissionActor,
    userIds: readonly string[],
    connection: DatabaseConnection,
  ): Promise<void> {
    const accounts = this.accounts();
    if (!accounts || actor.unrestricted || !userIds.length) return;
    const blocked = await accounts.protectedAmong(
      userIds,
      { id: actor.userId, unrestricted: false },
      connection,
    );
    if (blocked.length)
      throw new PermissionAdminError(
        'PROTECTED_ACCOUNT',
        `Only a system administrator changes the roles of ${blocked[0]}.`,
        'users',
      );
  }

  /** The audit trail row of one assignment change; a person's row stays on the person and links the role. */
  private trailOf(
    actor: PermissionActor,
    key: string,
    label: string,
    snapshot: OrgSnapshot,
    people: ReadonlyMap<string, string>,
  ) {
    return (
      tx: DatabaseConnection,
      action: 'permission.assign' | 'permission.unassign',
      subject: { type: string; id: string },
      extra: Record<string, unknown> = {},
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
            ...extra,
          },
        },
      });
  }

  /** Units as the trail keeps them: id and title at the time of the change. */
  private trailUnits(snapshot: OrgSnapshot, ids: readonly string[]) {
    return ids.map((id) => ({
      id,
      title: snapshot.units.get(id)?.title ?? id,
    }));
  }

  /**
   * Replaces the people, units and "every head/deputy" holding a role. Each change is one trail row: on the person for
   * a person (their "Lịch sử quyền"), on the role otherwise. A person removed loses their "tại đơn vị" too; a person
   * kept keeps it. `everyone` assignments are changed only through `setEveryone`.
   */
  /**
   * A role and everyone who holds it in effect: given directly, through a unit (and the units under it), or as every
   * head or deputy. What all signed-in people hold is nobody in particular. Undefined for a role that is gone.
   * Reads through `tx` when given (SQLite has one connection).
   */
  async roleHolders(
    key: string,
    snapshot: OrgSnapshot,
    tx?: DatabaseConnection,
  ): Promise<{ title: string; holders: string[] } | undefined> {
    const sets = tx ? this.sets.withTransaction(tx) : this.sets;
    const set = await sets.get(key);
    if (!set) return undefined;
    const holders = new Set<string>();
    for (const { subject } of await sets.listAssignments(key))
      if (subject.type === 'user') holders.add(subject.id);
      else if (subject.type === ORG_SUBJECTS.unit)
        for (const id of [subject.id, ...descendantsOf(snapshot, subject.id)])
          for (const member of snapshot.effective.has(id)
            ? (snapshot.members.get(id) ?? [])
            : [])
            holders.add(member.userId);
      else if (subject.type === ORG_SUBJECTS.head)
        for (const [id, units] of snapshot.headOf)
          if (units.some((unit) => snapshot.effective.has(unit)))
            holders.add(id);
          else continue;
      else if (subject.type === ORG_SUBJECTS.deputy)
        for (const [id, units] of snapshot.deputyOf)
          if (units.some((unit) => snapshot.effective.has(unit)))
            holders.add(id);
    return { title: titleText(set.title, key), holders: [...holders] };
  }

  /** The people whose role skips every check: they share out work no head can. */
  async administrators(
    _snapshot: OrgSnapshot,
    tx?: DatabaseConnection,
  ): Promise<string[]> {
    const sets = tx ? this.sets.withTransaction(tx) : this.sets;
    // From the assignments: the root role is declared in code, so `sets.list()` need not hold it.
    const people = new Set<string>();
    for (const { permissionSet, subject } of await sets.listAssignments())
      if (
        subject.type === 'user' &&
        this.sets.protection(permissionSet)?.unrestricted
      )
        people.add(subject.id);
    return [...people];
  }

  /** Whether a role may create records of a document type: the level "Làm" or above in its module. */
  async roleMayCreate(
    key: string,
    type: string,
    tx?: DatabaseConnection,
  ): Promise<boolean> {
    if (this.sets.protection(key)?.unrestricted) return true;
    const set = await (tx ? this.sets.withTransaction(tx) : this.sets).get(key);
    if (!set) return false;
    const matrix = matrixFromGrants(this.registry.list(), set.grants);
    return (matrix.documents[type]?.actions ?? []).includes('create');
  }

  /** Every role and which units hold it, in one read (the Tổ chức grid); `everyone` are those all people hold. */
  async unitRoleMap(): Promise<{
    roles: {
      key: string;
      title: RoleSummary['title'];
      tone: string | null;
      assignable: boolean;
    }[];
    byUnit: ReadonlyMap<string, readonly string[]>;
    byUser: ReadonlyMap<string, readonly string[]>;
    everyone: readonly string[];
  }> {
    const [roles, rows] = await Promise.all([
      this.listRoles(),
      this.sets.listAssignments(),
    ]);
    const known = new Set(roles.map((role) => role.key));
    const byUnit = new Map<string, string[]>();
    const byUser = new Map<string, string[]>();
    const everyone: string[] = [];
    for (const row of rows) {
      if (!known.has(row.permissionSet)) continue;
      if (row.subject.type === 'user')
        byUser.set(row.subject.id, [
          ...(byUser.get(row.subject.id) ?? []),
          row.permissionSet,
        ]);
      if (row.subject.type === 'authenticated')
        everyone.push(row.permissionSet);
      if (row.subject.type !== ORG_SUBJECTS.unit) continue;
      const held = byUnit.get(row.subject.id);
      if (held) held.push(row.permissionSet);
      else byUnit.set(row.subject.id, [row.permissionSet]);
    }
    return {
      roles: roles.map((role) => ({
        key: role.key,
        title: role.title,
        tone: role.tone ?? null,
        assignable: !role.unrestricted,
      })),
      byUnit,
      byUser,
      everyone,
    };
  }

  /**
   * Gives a unit roles and takes roles from it (the Tổ chức grid). What has to be read outside a transaction is read
   * here; `apply` then writes inside the caller's one, and `notify` runs after it commits. Deltas, so a save made
   * meanwhile is never written over.
   */
  async prepareUnitRoles(
    actor: PermissionActor,
    unitId: string,
    add: readonly string[],
    remove: readonly string[],
  ) {
    return this.prepareSubjectRoles(
      actor,
      { type: ORG_SUBJECTS.unit, id: unitId },
      add,
      remove,
    );
  }

  /** The same for one person's own roles (the panel of a person on Tổ chức). */
  async prepareUserRoles(
    actor: PermissionActor,
    userId: string,
    add: readonly string[],
    remove: readonly string[],
  ) {
    return this.prepareSubjectRoles(
      actor,
      { type: 'user', id: userId },
      add,
      remove,
    );
  }

  private async prepareSubjectRoles(
    actor: PermissionActor,
    subject: { type: string; id: string },
    add: readonly string[],
    remove: readonly string[],
  ): Promise<{
    apply(tx: DatabaseConnection): Promise<void>;
    notify(): Promise<void>;
  }> {
    const snapshot = await this.organization().snapshot();
    if (subject.type === ORG_SUBJECTS.unit && !snapshot.units.has(subject.id))
      throw new PermissionAdminError(
        'UNIT_NOT_FOUND',
        `No unit ${subject.id}.`,
        'units',
      );
    const changes: {
      key: string;
      on: boolean;
      label: string;
    }[] = [];
    for (const [keys, on] of [
      [add, true],
      [remove, false],
    ] as const)
      for (const key of keys) {
        const set = await this.setOf(key);
        this.assertMayChangeHolders(actor, key);
        const protection = this.sets.protection(key);
        if (protection && !protection.allow.includes(on ? 'assign' : 'revoke'))
          throw new PermissionAdminError(
            'ROLE_PROTECTED',
            `Role ${key} cannot be ${on ? 'assigned' : 'revoked'} here.`,
          );
        if (
          on &&
          !(await this.sets.listAssignments(key)).some(
            (row) =>
              row.subject.type === subject.type &&
              row.subject.id === subject.id,
          )
        )
          await assertCanGiveRole(key, set, Boolean(protection?.unrestricted));
        changes.push({ key, on, label: titleText(set.title, key) });
      }
    let changed = false;
    return {
      apply: async (tx) => {
        for (const { key, on, label } of changes) {
          await lockRole(tx, key);
          const bound = this.sets.withTransaction(tx);
          const held = (await bound.listAssignments(key)).find(
            (row) =>
              row.subject.type === subject.type &&
              row.subject.id === subject.id,
          );
          if (Boolean(held) === on) continue;
          if (held) await bound.revoke(held.id);
          else await bound.assign({ permissionSet: key, subject });
          await this.trailOf(
            actor,
            key,
            label,
            snapshot,
            new Map(),
          )(tx, on ? 'permission.assign' : 'permission.unassign', subject);
          changed = true;
        }
      },
      notify: async () => {
        if (changed)
          await this.sets
            .notifyAssignmentsChanged(subject)
            .catch(() => undefined);
      },
    };
  }

  async setAssignments(
    actor: PermissionActor,
    key: string,
    input: AssignmentInput,
  ): Promise<RoleAssignments> {
    const set = await this.setOf(key);
    const protection = this.sets.protection(key);
    const snapshot = await this.organization().snapshot();
    for (const unitId of input.units ?? [])
      if (!snapshot.units.has(unitId))
        throw new PermissionAdminError(
          'UNIT_NOT_FOUND',
          `No unit ${unitId}.`,
          'units',
        );
    const wantedUsers = input.users ? [...new Set(input.users)] : undefined;
    if (wantedUsers?.length) {
      const names = await this.names(wantedUsers);
      const missing = wantedUsers.filter((id) => !names.has(id));
      if (missing.length)
        throw new PermissionAdminError(
          'USER_NOT_FOUND',
          `No user ${missing[0]}.`,
          'users',
        );
    }
    const managed = new Set<string>([
      'user',
      ORG_SUBJECTS.unit,
      ORG_SUBJECTS.head,
      ORG_SUBJECTS.deputy,
    ]);
    const idOf = (subject: { type: string; id: string }) =>
      `${subject.type}:${subject.id}`;
    const label = titleText(set.title, key);
    // Names for the trail, read before the transaction (SQLite has one connection): everyone who may be added or
    // removed; someone given the role in between is named by id.
    const people = await this.names([
      ...new Set([
        ...(wantedUsers ?? []),
        ...(await this.sets.listAssignments(key))
          .filter((row) => row.subject.type === 'user')
          .map((row) => row.subject.id),
      ]),
    ]);
    const changed: { type: string; id: string }[] = [];
    // Asked before the transaction (SQLite has one connection) of a save that adds a holder.
    const heldNow = new Set(
      (await this.sets.listAssignments(key)).map((row) => idOf(row.subject)),
    );
    if (
      [
        ...(wantedUsers ?? []).map((id) => ({ type: 'user', id })),
        ...(input.units ?? []).map((id) => ({ type: ORG_SUBJECTS.unit, id })),
        ...(input.heads ? [{ type: ORG_SUBJECTS.head, id: '*' }] : []),
        ...(input.deputies ? [{ type: ORG_SUBJECTS.deputy, id: '*' }] : []),
      ].some((subject) => !heldNow.has(idOf(subject)))
    )
      await assertCanGiveRole(key, set, Boolean(protection?.unrestricted));
    try {
      await this.database.connection().transaction(async (tx) => {
        // Read what is replaced after any other change of this role committed (server/organization/role-units.ts).
        await lockRole(tx, key);
        const bound = this.sets.withTransaction(tx);
        const all = await bound.listAssignments(key);
        if (
          input.expectedRevision !== undefined &&
          input.expectedRevision !== assignmentsRevision(all)
        )
          throw new PermissionAdminError(
            'ASSIGNMENTS_CHANGED',
            `The holders of ${key} changed since they were read.`,
          );
        const current = all.filter((row) => managed.has(row.subject.type));
        const kept = (type: string) =>
          current
            .filter((row) => row.subject.type === type)
            .map((row) => row.subject);
        // A field left out keeps what the role has: never written back from an older read.
        const wanted = [
          ...(wantedUsers
            ? wantedUsers.map((id) => ({ type: 'user', id }))
            : kept('user')),
          ...(input.units
            ? [...new Set(input.units)].map((id) => ({
                type: ORG_SUBJECTS.unit,
                id,
              }))
            : kept(ORG_SUBJECTS.unit)),
          ...((input.heads ?? kept(ORG_SUBJECTS.head).length > 0)
            ? [{ type: ORG_SUBJECTS.head, id: '*' }]
            : []),
          ...((input.deputies ?? kept(ORG_SUBJECTS.deputy).length > 0)
            ? [{ type: ORG_SUBJECTS.deputy, id: '*' }]
            : []),
        ];
        const currentIds = new Set(current.map((row) => idOf(row.subject)));
        const wantedIds = new Set(wanted.map(idOf));
        const added = wanted.filter(
          (subject) => !currentIds.has(idOf(subject)),
        );
        const removed = current.filter(
          (row) => !wantedIds.has(idOf(row.subject)),
        );
        if (!added.length && !removed.length) return;
        this.assertMayChangeHolders(actor, key);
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
        const personIds = [
          ...new Set(
            [...added, ...removed.map((row) => row.subject)]
              .filter((subject) => subject.type === 'user')
              .map((subject) => subject.id),
          ),
        ];
        await this.assertMayChangePeople(actor, personIds, tx);
        const removedUsers = removed
          .filter((row) => row.subject.type === 'user')
          .map((row) => row.subject.id);
        const limits = await this.limitsOfRole(key, removedUsers, tx);
        const trail = this.trailOf(actor, key, label, snapshot, people);
        for (const row of removed) {
          await bound.revoke(row.id);
          const person = row.subject.type === 'user';
          const units = person ? (limits.get(row.subject.id) ?? []) : [];
          if (person) await writeRoleUnitLimits(tx, key, row.subject.id, []);
          await trail(
            tx,
            'permission.unassign',
            row.subject,
            units.length ? { units: this.trailUnits(snapshot, units) } : {},
          );
        }
        // Someone added here starts at every unit: their earlier units went with the assignment that was taken.
        for (const subject of added) {
          await bound.assign({ permissionSet: key, subject });
          await trail(tx, 'permission.assign', subject);
        }
        changed.push(...added, ...removed.map((row) => row.subject));
      });
    } catch (error) {
      throw fromPlugin(error, key);
    }
    for (const subject of changed)
      await this.sets.notifyAssignmentsChanged(subject).catch(() => undefined);
    return this.assignments(key);
  }

  /**
   * Gives a role to people or takes it from them, leaving its units and positions as they are, all in one transaction
   * (UX review F2; access-redesign.md, "Gán vai trò tại đơn vị"). An item of `add` gives a newcomer the role at its
   * `units` (empty or left out: every unit). A person who already holds the role is left exactly as they are and
   * named in `alreadyHeld`: what the caller read may be older than a save made meanwhile, and "every unit" from a
   * stale list must never widen a holding someone limited to a unit (review 2026-11-24). Changing the units of a
   * holder is `setUserRoleUnits` (`PUT …/users/:userId`), the one caller that passes `setHolderUnits`. Each person
   * added, removed or whose units change leaves one trail row on the person, linked to the role: `permission.assign`
   * (with `units` when held at units), `permission.unassign` (with the units it had), or `permission.assign` with
   * `units: {from, to}` for a change of units alone.
   */
  async changeUserRoles(
    actor: PermissionActor,
    key: string,
    change: {
      readonly add?: readonly (
        string | { readonly userId: string; readonly units?: readonly string[] }
      )[];
      readonly remove?: readonly string[];
    },
    options: { readonly setHolderUnits?: boolean } = {},
  ): Promise<RoleAssignments & { readonly alreadyHeld: readonly string[] }> {
    const set = await this.setOf(key);
    const protection = this.sets.protection(key);
    const snapshot = await this.organization().snapshot();
    const wanted = new Map<string, readonly string[] | undefined>();
    for (const item of change.add ?? []) {
      const userId = typeof item === 'string' ? item : item.userId;
      const units =
        typeof item === 'string' || item.units === undefined
          ? undefined
          : [...new Set(item.units)];
      wanted.set(userId, units ?? wanted.get(userId));
    }
    const removing = new Set(change.remove ?? []);
    for (const id of removing) wanted.delete(id);
    const unrestricted = Boolean(protection?.unrestricted);
    for (const units of wanted.values()) {
      for (const unitId of units ?? [])
        if (!snapshot.units.has(unitId))
          throw new PermissionAdminError(
            'UNIT_NOT_FOUND',
            `No unit ${unitId}.`,
            'units',
          );
      if (unrestricted && units?.length)
        throw new PermissionAdminError(
          'UNITS_NOT_ALLOWED',
          `Role ${key} skips every permission check; it cannot be held at units.`,
          'units',
        );
    }
    const newcomers = [...wanted.keys()];
    if (newcomers.length) {
      const known = await this.names(newcomers);
      const missing = newcomers.find((id) => !known.has(id));
      if (missing)
        throw new PermissionAdminError(
          'USER_NOT_FOUND',
          `No user ${missing}.`,
          'users',
        );
    }
    const label = titleText(set.title, key);
    // Read before the transaction (SQLite has one connection): everyone the change may concern.
    const people = await this.names([
      ...new Set([...wanted.keys(), ...removing]),
    ]);
    const touched = new Set<string>();
    let alreadyHeld: string[] = [];
    if (wanted.size) {
      const holders = new Set(
        (await this.sets.listAssignments(key))
          .filter((row) => row.subject.type === 'user')
          .map((row) => row.subject.id),
      );
      // A newcomer, or other units for a holder: both hand the role's rights out.
      if (
        [...wanted].some(
          ([id, units]) =>
            !holders.has(id) || (options.setHolderUnits && units !== undefined),
        )
      )
        await assertCanGiveRole(key, set, unrestricted);
    }
    try {
      await this.database.connection().transaction(async (tx) => {
        // What is changed is read after any other change of this role committed: two saves of one person's units
        // write one after the other instead of colliding on the same rows (server/organization/role-units.ts).
        await lockRole(tx, key);
        const bound = this.sets.withTransaction(tx);
        const current = new Map(
          (await bound.listAssignments(key))
            .filter((row) => row.subject.type === 'user')
            .map((row) => [row.subject.id, row]),
        );
        const limits = await this.limitsOfRole(
          key,
          [...new Set([...wanted.keys(), ...removing])],
          tx,
        );
        const added = [...wanted.keys()].filter((id) => !current.has(id));
        const removed = [...removing].filter((id) => current.has(id));
        if (!options.setHolderUnits)
          alreadyHeld = [...wanted.keys()].filter((id) => current.has(id));
        const sameUnits = (a: readonly string[], b: readonly string[]) =>
          a.length === b.length && a.every((id) => b.includes(id));
        const changedUnits = options.setHolderUnits
          ? [...wanted.entries()].filter(
              ([id, units]) =>
                current.has(id) &&
                units !== undefined &&
                !sameUnits(units, limits.get(id) ?? []),
            )
          : [];
        if (!added.length && !removed.length && !changedUnits.length) return;
        if (added.length || removed.length)
          this.assertMayChangeHolders(actor, key);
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
        const personIds = [
          ...new Set([...added, ...removed, ...changedUnits.map(([id]) => id)]),
        ];
        await this.assertMayChangePeople(actor, personIds, tx);
        const trail = this.trailOf(actor, key, label, snapshot, people);
        const limited = [
          ...added.map((id) => wanted.get(id) ?? []),
          ...changedUnits.map(([, units]) => units ?? []),
        ].some((units) => units.length > 0);
        // "tại đơn vị" works through "Cùng đơn vị" naming this role: grants saved before roles were named get it now.
        if (limited) await this.bindRole(tx, key);
        for (const id of removed) {
          await bound.revoke(current.get(id)!.id);
          await writeRoleUnitLimits(tx, key, id, []);
          const units = limits.get(id) ?? [];
          await trail(
            tx,
            'permission.unassign',
            { type: 'user', id },
            units.length ? { units: this.trailUnits(snapshot, units) } : {},
          );
        }
        for (const id of added) {
          await bound.assign({
            permissionSet: key,
            subject: { type: 'user', id },
          });
          const units = wanted.get(id) ?? [];
          await writeRoleUnitLimits(tx, key, id, units);
          await trail(
            tx,
            'permission.assign',
            { type: 'user', id },
            units.length ? { units: this.trailUnits(snapshot, units) } : {},
          );
        }
        for (const [id, units] of changedUnits) {
          await writeRoleUnitLimits(tx, key, id, units ?? []);
          await trail(
            tx,
            'permission.assign',
            { type: 'user', id },
            {
              units: {
                from: this.trailUnits(snapshot, limits.get(id) ?? []),
                to: this.trailUnits(snapshot, units ?? []),
              },
            },
          );
        }
        for (const id of personIds) touched.add(id);
      });
    } catch (error) {
      throw fromPlugin(error, key);
    }
    for (const id of touched)
      await this.sets
        .notifyAssignmentsChanged({ type: 'user', id })
        .catch(() => undefined);
    return { ...(await this.assignments(key)), alreadyHeld };
  }

  /**
   * The revision a save is checked against: the one the editor read, or the current one when the only change since
   * was `bindRole` naming the role (the matrix is the same, so the editor's draft does not conflict with anything).
   */
  private async revisionToCheck(
    tx: DatabaseConnection,
    key: string,
    expected: string,
    set: { revision?: string | null },
  ): Promise<string> {
    if (!set.revision || expected === set.revision) return expected;
    const rebind = await tx.query
      .selectFrom(ROLE_REBINDS)
      .select(['fromRevision', 'toRevision'])
      .where('permissionSet', '=', key)
      .executeTakeFirst<{ fromRevision: string; toRevision: string }>();
    return rebind?.fromRevision === expected &&
      rebind.toRevision === set.revision
      ? set.revision
      : expected;
  }

  /**
   * Names the role in each of its "Cùng đơn vị" (grants saved before roles were named, or through the plugin's own
   * routes) inside `tx`, and remembers the revision it replaced: a matrix draft opened before this was read from that
   * revision, and `saveRole` still accepts it, since naming the role changes nothing anyone edits.
   */
  private async bindRole(tx: DatabaseConnection, key: string): Promise<void> {
    const bound = this.sets.withTransaction(tx);
    const fresh = await bound.get(key);
    if (!fresh) return;
    const bind = bindUnitScopes(fresh.grants ?? [], key);
    if (!bind.changed) return;
    const saved = await bound.update(
      key,
      { key, title: fresh.title, grants: bind.grants as never },
      fresh.revision,
    );
    await tx.query
      .deleteFrom(ROLE_REBINDS)
      .where('permissionSet', '=', key)
      .execute();
    await tx.query
      .insertInto(ROLE_REBINDS)
      .values({
        permissionSet: key,
        fromRevision: fresh.revision,
        toRevision: saved.revision,
        createdAt: new Date(),
      })
      .execute();
  }

  /** A person's direct assignment of one role and its units: the shared "tại đơn vị" picker of both sides. */
  async userRoleUnits(key: string, userId: string): Promise<UserRoleUnits> {
    await this.setOf(key);
    await this.userOf(userId);
    const held = (await this.sets.listAssignments(key)).some(
      (row) => row.subject.type === 'user' && row.subject.id === userId,
    );
    const snapshot = await this.organization().snapshot();
    const units = held
      ? ((await this.limitsOfRole(key, [userId])).get(userId) ?? [])
      : [];
    return {
      role: key,
      userId,
      assigned: held,
      units: units.map((id) => this.unitRef(snapshot, id)),
    };
  }

  /** Gives a role to one person at these units (empty: every unit), or changes the units of one they hold. */
  async setUserRoleUnits(
    actor: PermissionActor,
    key: string,
    userId: string,
    units: readonly string[],
  ): Promise<UserRoleUnits> {
    await this.changeUserRoles(
      actor,
      key,
      { add: [{ userId, units }] },
      { setHolderUnits: true },
    );
    return this.userRoleUnits(key, userId);
  }

  /** Takes a role given directly to one person; the units go with it. Idempotent. */
  async removeUserRole(
    actor: PermissionActor,
    key: string,
    userId: string,
  ): Promise<UserRoleUnits> {
    await this.changeUserRoles(actor, key, { remove: [userId] });
    return this.userRoleUnits(key, userId);
  }

  /** "Mọi người đã đăng nhập" of a role: on or off, how many receive it, and whether the caller may change it. */
  async everyone(actor: PermissionActor, key: string): Promise<EveryoneState> {
    await this.setOf(key);
    const enabled = (await this.sets.listAssignments(key)).some(
      (row) => row.subject.type === 'authenticated',
    );
    const people = await this.enabledPeople();
    const protection = this.sets.protection(key);
    return {
      enabled,
      recipientCount: people?.size ?? 0,
      editable:
        Boolean(actor.unrestricted) &&
        !protection?.unrestricted &&
        (!protection ||
          protection.allow.includes(enabled ? 'revoke' : 'assign')) &&
        (!protection?.assignableTo ||
          protection.assignableTo.includes('authenticated')),
    };
  }

  /**
   * Turns "Mọi người đã đăng nhập" on or off (access-redesign.md, Mô hình 2): only a system administrator, never on a
   * role that skips authorization. The application never turns it on by itself (AGENTS.md, "Visible and manageable role
   * assignments"); this is the administration control that shows it and takes it back. One trail row on the role.
   */
  async setEveryone(
    actor: PermissionActor,
    key: string,
    enabled: boolean,
  ): Promise<EveryoneState> {
    const set = await this.setOf(key);
    const protection = this.sets.protection(key);
    if (!actor.unrestricted)
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        'Only a system administrator turns "every signed-in person" on or off.',
      );
    if (protection?.unrestricted)
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Role ${key} skips every permission check; it is never given to every signed-in person.`,
      );
    const subject = { type: 'authenticated', id: '*' };
    const current = (await this.sets.listAssignments(key)).find(
      (row) => row.subject.type === 'authenticated',
    );
    if (Boolean(current) === enabled) return this.everyone(actor, key);
    if (protection && !protection.allow.includes(enabled ? 'assign' : 'revoke'))
      throw new PermissionAdminError(
        'ROLE_PROTECTED',
        `Role ${key} cannot be ${enabled ? 'assigned' : 'revoked'} here.`,
      );
    const snapshot = await this.organization().snapshot();
    const trail = this.trailOf(
      actor,
      key,
      titleText(set.title, key),
      snapshot,
      new Map(),
    );
    try {
      await this.database.connection().transaction(async (tx) => {
        const bound = this.sets.withTransaction(tx);
        if (current) await bound.revoke(current.id);
        else await bound.assign({ permissionSet: key, subject });
        await trail(
          tx,
          enabled ? 'permission.assign' : 'permission.unassign',
          subject,
        );
      });
    } catch (error) {
      throw fromPlugin(error, key);
    }
    await this.sets.notifyAssignmentsChanged(subject).catch(() => undefined);
    return this.everyone(actor, key);
  }

  /**
   * The roles a unit holds (its members and the members of every unit below receive them) and, with `canAssign` (the
   * caller holds "Người dùng: gán vai trò"), the roles that may be given to it, for a unit's Tổng quan. A role
   * every signed-in person holds is listed as `everyone`, without a way to take it from the unit. Roles that skip
   * authorization are never offered to a unit.
   */
  async unitRoles(unitId: string, canAssign: boolean): Promise<UnitRoles> {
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
      // Reading needs only the Organisation view (access-redesign.md); what may be given stays with those who give.
      assignable: canAssign
        ? roles
            .filter(
              (role) =>
                !role.unrestricted &&
                !own.has(role.key) &&
                !everyone.has(role.key),
            )
            .map(brief)
        : [],
    };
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
    return (await this.effectiveParts(userId)).access;
  }

  /** `effective` with what `check` needs besides: each role's matrix and the roles limited "tại đơn vị" in effect. */
  private async effectiveParts(userId: string): Promise<{
    access: EffectiveAccess;
    matrices: {
      key: string;
      grants: readonly StoredGrant[];
      matrix: RoleMatrix;
    }[];
    limits: ReadonlyMap<string, readonly string[]>;
  }> {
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
    const reader = this.limits();
    const none: ReadonlyMap<string, readonly string[]> = new Map();
    const stored = (await reader?.limitsOf(userId)) ?? none;
    const limits = (await reader?.effectiveLimits(userId)) ?? none;
    const refs = (ids: readonly string[]) =>
      ids.map((id) => this.unitRef(snapshot, id));

    const roles: EffectiveRole[] = visibleSets.map((set) => {
      const via: AssignmentVia[] = [];
      for (const row of assignments) {
        if (row.permissionSet !== set.key) continue;
        const { type, id } = row.subject;
        if (!held.has(`${type}:${id}`)) continue;
        if (type === 'user') {
          const units = stored.get(set.key);
          via.push({
            kind: 'direct',
            ...(units?.length ? { units: refs(units) } : {}),
          });
        } else if (type === ORG_SUBJECTS.unit && memberUnits.has(id))
          via.push({
            kind: 'unit',
            unitId: id,
            unitTitle: snapshot.units.get(id)?.title ?? id,
          });
        else if (type === ORG_SUBJECTS.head)
          via.push({
            kind: 'head',
            units: refs(headedUnits(snapshot, userId)),
          });
        else if (type === ORG_SUBJECTS.deputy)
          via.push({
            kind: 'deputy',
            units: refs(deputyUnits(snapshot, userId)),
          });
        else if (type === 'authenticated') via.push({ kind: 'everyone' });
      }
      // As the resolver: the limits count only where "Cùng đơn vị" names this role (always, unless the grants were
      // saved through the plugin's own routes; then `check` tells action by action).
      const limit = unitScopesNameRole(set.grants, set.key)
        ? limits.get(set.key)
        : undefined;
      return {
        key: set.key,
        title: set.title,
        description: profiles.get(set.key)?.description ?? null,
        tone: profiles.get(set.key)?.tone ?? null,
        unrestricted: Boolean(this.sets.protection(set.key)?.unrestricted),
        via,
        unitLimit: limit ? refs(limit) : null,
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
      grants: set.grants,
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
    const access: EffectiveAccess = {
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
    return { access, matrices, limits };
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
    const { access, matrices, limits } = await this.effectiveParts(userId);
    const snapshot = await this.organization().snapshot();
    const typed = access.documents.find((item) => item.type === type.key);
    const fullUnits = scopeUnits(snapshot, userId);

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
      // Each role on its own: "Cùng đơn vị" of a role held "tại đơn vị" covers only its units (and those below).
      const wide = matrices
        .map(({ key, grants, matrix }) => ({
          key,
          grants,
          access: matrix.documents[type.key],
        }))
        .filter(
          (item) =>
            item.access?.actions.includes(action) &&
            (item.access.scope === DATA_SCOPES.unit ||
              item.access.scope === DATA_SCOPES.all),
        )
        .map((item) => {
          // The same rule as the resolver (server/documents/access.ts): the limits of the role this action's
          // "Cùng đơn vị" names, none when it names no role.
          const named =
            item.access.scope === DATA_SCOPES.unit
              ? unitScopeRoleOf(item.grants, type.compositeId, action)
              : undefined;
          const limit = named ? limits.get(named) : undefined;
          return {
            role: item.key,
            all: item.access.scope === DATA_SCOPES.all,
            limit,
            units: new Set(limit ? unitsWithin(snapshot, limit) : fullUnits),
          };
        });
      for (const unit of fromTokens(record.scopeUnits)) {
        const matching = wide.filter((item) => item.units.has(unit));
        if (!matching.length) continue;
        return {
          reasons: [
            {
              kind: 'scope',
              scope: DATA_SCOPES.unit,
              roles: matching.map((item) => item.role),
              unitId: unit,
              unitTitle: snapshot.units.get(unit)?.title ?? unit,
              at: matching
                .filter((item) => item.limit)
                .map((item) => ({
                  role: item.role,
                  units: item.limit!.map((id) => this.unitRef(snapshot, id)),
                })),
            },
          ],
        };
      }
      const everywhere = wide.filter((item) => item.all);
      if (!everywhere.length) return { reasons: [], denial: 'OUT_OF_SCOPE' };
      return {
        reasons: [
          {
            kind: 'scope',
            scope: DATA_SCOPES.all,
            roles: everywhere.map((item) => item.role),
          },
        ],
      };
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
        ...(query.kind ? { actions: PERMISSION_LOG_KINDS[query.kind] } : {}),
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
    // "tại đơn vị" of the page's people, in one statement.
    const held = new Map<string, string[]>();
    for (const row of await readRoleUnitLimits(this.database.connection(), {
      userIds: people.map((user) => user.id),
    }))
      held.set(`${row.userId}:${row.role}`, [
        ...(held.get(`${row.userId}:${row.role}`) ?? []),
        row.unitId,
      ]);
    const rows = people.map((user) => {
      const units = new Set(memberUnitsWithAncestors(snapshot, user.id));
      const head = headedUnits(snapshot, user.id).length > 0;
      const deputy = deputyUnits(snapshot, user.id).length > 0;
      const roles = new Map<string, AssignmentVia[]>();
      for (const row of assignments) {
        if (!sets.has(row.permissionSet)) continue;
        const { type, id } = row.subject;
        let via: AssignmentVia | undefined;
        if (type === 'user' && id === user.id) {
          const at = held.get(`${user.id}:${row.permissionSet}`);
          via = {
            kind: 'direct',
            ...(at?.length
              ? { units: at.map((unit) => this.unitRef(snapshot, unit)) }
              : {}),
          };
        } else if (type === ORG_SUBJECTS.unit && units.has(id))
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

  // ---------------------------------------------------------------------------------------------------------------
  // Theo module (docs/design/roles-page-ui.md, mục 7): one module on every role. Kept as one block at the end of the
  // class so the matrix session's additions stay apart from the page shell's.

  /** Every visible role with its access to one document type or catalog, or one administration resource. */
  async moduleAccess(module: ModuleRef): Promise<ModuleAccessView> {
    const type = this.moduleType(module);
    const sets = (await this.sets.list()).filter(
      (set) => !this.sets.protection(set.key)?.hidden,
    );
    const assignments = await this.sets.listAssignments();
    const byRole = new Map<string, (typeof assignments)[number][]>();
    for (const row of assignments)
      byRole.set(row.permissionSet, [
        ...(byRole.get(row.permissionSet) ?? []),
        row,
      ]);
    const profiles = await this.profiles();
    const snapshot = await this.organization().snapshot();
    const people = await this.enabledPeople();
    const roles = sets
      .map((set): ModuleRoleAccess => {
        const rows = byRole.get(set.key) ?? [];
        const summary = this.summary(
          set,
          profiles.get(set.key),
          rows.length,
          this.receivers(rows, snapshot, people).size,
        );
        const grants = (set.grants ?? []) as readonly StoredGrant[];
        return {
          key: summary.key,
          title: summary.title,
          tone: summary.tone,
          revision: summary.revision,
          recipientCount: summary.recipientCount,
          unrestricted: summary.unrestricted,
          editable: summary.editable && !summary.unrestricted,
          access: type
            ? matrixFromGrants([type], grants).documents[type.key]
            : {
                actions: adminActionsOf(
                  grants,
                  (module as { resource: { type: string; id: string } })
                    .resource,
                ),
              },
        };
      })
      .sort((a, b) =>
        titleText(a.title, a.key).localeCompare(
          titleText(b.title, b.key),
          'vi',
        ),
      );
    return { module: this.moduleOf(module), roles };
  }

  /**
   * For the module list of "Theo module" (04-theo-module): which roles hold any action on each module, and how many
   * enabled people receive any of them. Keys are the matrix's: `doc:<type key>` and `admin:<resource type>:<id>`.
   * Roles that skip every check are left out, as the module table does. Modules nobody holds are absent.
   */
  async moduleHolders(): Promise<
    Record<string, { roles: string[]; people: number }>
  > {
    const sets = (await this.sets.list()).filter(
      (set) =>
        !this.sets.protection(set.key)?.hidden &&
        !this.sets.protection(set.key)?.unrestricted,
    );
    const assignments = await this.sets.listAssignments();
    const byRole = new Map<string, (typeof assignments)[number][]>();
    for (const row of assignments)
      byRole.set(row.permissionSet, [
        ...(byRole.get(row.permissionSet) ?? []),
        row,
      ]);
    const snapshot = await this.organization().snapshot();
    const people = await this.enabledPeople();
    const types = this.registry.list();
    const holders = new Map<string, { roles: string[]; people: Set<string> }>();
    for (const set of sets) {
      const receivers = new Set(
        this.receivers(byRole.get(set.key) ?? [], snapshot, people).keys(),
      );
      const matrix = matrixFromGrants(types, set.grants ?? []);
      const held = [
        ...types
          .filter((type) => matrix.documents[type.key]?.actions.length)
          .map((type) => `doc:${type.key}`),
        ...matrix.admin
          .filter((item) => item.actions.length)
          .map((item) => `admin:${item.resource.type}:${item.resource.id}`),
      ];
      for (const key of held) {
        const entry = holders.get(key) ?? { roles: [], people: new Set() };
        entry.roles.push(set.key);
        for (const userId of receivers) entry.people.add(userId);
        holders.set(key, entry);
      }
    }
    return Object.fromEntries(
      [...holders].map(([key, entry]) => [
        key,
        { roles: entry.roles, people: entry.people.size },
      ]),
    );
  }

  /**
   * Saves one module on several roles in one transaction ("Theo module", Lưu). Each role is checked for protection and
   * for its revision: a role saved meanwhile answers ROLE_CONFLICT naming every such role, and nothing is written.
   * Only that module's grants change; each changed role gets its `permission.roleUpdate` trail row and its holders are
   * told to reload.
   */
  async saveModuleAccess(
    actor: PermissionActor,
    module: ModuleRef,
    changes: readonly {
      readonly role: string;
      readonly expectedRevision: string;
      readonly access:
        | TypeAccess
        | {
            readonly actions: readonly string[];
            readonly listed?: readonly string[];
          };
    }[],
  ): Promise<ModuleAccessView> {
    const type = this.moduleType(module);
    const types = this.registry.list();
    const written: string[] = [];
    try {
      await this.database.connection().transaction(async (tx) => {
        const bound = this.sets.withTransaction(tx);
        const plans: {
          key: string;
          set: NonNullable<Awaited<ReturnType<typeof bound.get>>>;
          revision: string;
          grants: StoredGrant[];
          diff: ReturnType<typeof diffMatrix>;
        }[] = [];
        const conflicts: string[] = [];
        for (const change of changes) {
          const set = await bound.get(change.role);
          const protection = this.sets.protection(change.role);
          if (!set || protection?.hidden)
            throw new PermissionAdminError(
              'ROLE_NOT_FOUND',
              `No role ${change.role}.`,
            );
          if (
            protection &&
            (protection.unrestricted || !protection.allow.includes('update'))
          )
            throw new PermissionAdminError(
              'ROLE_PROTECTED',
              `Role ${change.role} is managed by ${protection.owner}.`,
            );
          const revision = await this.revisionToCheck(
            tx,
            change.role,
            change.expectedRevision,
            set,
          );
          if (set.revision && revision !== set.revision) {
            conflicts.push(change.role);
            continue;
          }
          const current = (set.grants ?? []) as readonly StoredGrant[];
          let next: StoredGrant[];
          try {
            next = type
              ? replaceTypeGrant(
                  type,
                  change.access as TypeAccess,
                  current,
                  change.role,
                )
              : replaceAdminGrant(
                  (module as { resource: { type: string; id: string } })
                    .resource,
                  keepUnlisted(
                    change.access,
                    adminActionsOf(
                      current,
                      (module as { resource: { type: string; id: string } })
                        .resource,
                    ),
                  ),
                  current,
                );
          } catch (error) {
            if (error instanceof MatrixError)
              throw new PermissionAdminError(
                'MATRIX_INVALID',
                `${change.role}: ${error.message}`,
                'changes',
              );
            throw error;
          }
          const grants = bindUnitScopes(next, change.role).grants;
          await assertCanGrant(addedRights(current, grants));
          const diff = diffMatrix(
            matrixFromGrants(types, current),
            matrixFromGrants(types, grants),
          );
          if (diff.documents.length || diff.admin.length)
            plans.push({
              key: change.role,
              set,
              revision,
              grants,
              diff,
            });
        }
        if (conflicts.length)
          throw Object.assign(
            new PermissionAdminError(
              'ROLE_CONFLICT',
              `Roles ${conflicts.join(', ')} were changed meanwhile. Reload them before saving.`,
            ),
            { roles: conflicts },
          );
        for (const plan of plans) {
          try {
            await bound.update(
              plan.key,
              {
                key: plan.key,
                title: plan.set.title,
                grants: plan.grants as never,
              },
              plan.revision,
            );
          } catch (error) {
            // Saved by someone else between the check above and this write: still name the role (metadata.roles).
            const mapped = fromPlugin(error, plan.key);
            if (
              mapped instanceof PermissionAdminError &&
              mapped.reason === 'ROLE_CONFLICT'
            )
              throw Object.assign(mapped, { roles: [plan.key] });
            throw mapped;
          }
          await this.audit()?.record(tx, {
            category: 'admin',
            action: 'permission.roleUpdate',
            actor: { type: 'user', id: actor.userId },
            objectType: 'role',
            objectId: plan.key,
            objectLabel: titleText(plan.set.title, plan.key),
            changes: {
              details: {
                ...(plan.diff.documents.length
                  ? { documents: plan.diff.documents }
                  : {}),
                ...(plan.diff.admin.length ? { admin: plan.diff.admin } : {}),
              },
            },
          });
          written.push(plan.key);
        }
      });
    } catch (error) {
      if (error instanceof PermissionAdminError) throw error;
      throw fromPlugin(error, changes.map((change) => change.role).join(', '));
    }
    for (const key of written) await this.notify(key);
    return this.moduleAccess(module);
  }

  /** The document type a module names, undefined for an administration resource; an unknown type answers 400. */
  private moduleType(module: ModuleRef): DocumentType | undefined {
    if (!('type' in module)) return undefined;
    const type = this.registry.get(module.type);
    if (!type)
      throw new PermissionAdminError(
        'MATRIX_INVALID',
        `No document type ${module.type}.`,
        'type',
      );
    return type;
  }

  private moduleOf(module: ModuleRef): ModuleRef {
    return 'type' in module
      ? { type: module.type }
      : { resource: { type: module.resource.type, id: module.resource.id } };
  }
}

export const permissionAdminServiceToken =
  createServiceToken<PermissionAdminService>('erp2.permissionAdmin');
