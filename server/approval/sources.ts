import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';

import {
  companyTopUnit,
  deputyUnits,
  descendantsOf,
  headedUnits,
  ofUnit,
  primaryUnitOf,
  unitAtLevel,
  upwards,
  type OrgSnapshot,
} from '../organization/tree.js';
import type { ApproverSource, FlowGroup } from './flow.js';

/** The subjects a role can be assigned to besides a person (server/providers/organization.ts, ORG_SUBJECTS). */
const UNIT_SUBJECT = 'org.unit';
const HEAD_SUBJECT = 'org.head';
const DEPUTY_SUBJECT = 'org.deputy';

/**
 * Who holds a role now: people assigned directly, members of an assigned unit or any unit below it, and every head or
 * deputy when the role is given to them (the same reading as the Phân quyền page, `PermissionAdminService.assignments`).
 * An assignment to every signed-in person ("authenticated") names nobody in particular and is left out: an approver is
 * chosen, never "everyone".
 */
export async function roleHolders(
  authz: AppAuthorization,
  snapshot: OrgSnapshot,
  role: string,
): Promise<ReadonlySet<string>> {
  const holders = new Set<string>();
  for (const row of await authz.permissionSets.listAssignments(role)) {
    const { type, id } = row.subject;
    if (type === 'user') holders.add(id);
    else if (type === UNIT_SUBJECT && snapshot.effective.has(id)) {
      for (const unit of [id, ...descendantsOf(snapshot, id)])
        if (snapshot.effective.has(unit))
          for (const member of snapshot.members.get(unit) ?? [])
            holders.add(member.userId);
    } else if (type === HEAD_SUBJECT) {
      for (const [userId] of snapshot.headOf)
        if (headedUnits(snapshot, userId).length) holders.add(userId);
    } else if (type === DEPUTY_SUBJECT) {
      for (const [userId] of snapshot.deputyOf)
        if (deputyUnits(snapshot, userId).length) holders.add(userId);
    }
  }
  return holders;
}

export interface SourceContext {
  readonly snapshot: OrgSnapshot;
  /** The document as submitted: `unitId` is where "Trưởng bậc N" counts from (organization.md, "Cấp trên"). */
  readonly record: Readonly<Record<string, unknown>>;
  /** Who made the document: approvers are found as theirs, whoever sends it. */
  readonly submitterId: string;
  /** Who sends it now, when not its maker: they do not approve it either. */
  readonly senderId?: string;
  /** Memoised per plan: one read of a role's assignments however many groups name it. */
  readonly holders: (role: string) => Promise<ReadonlySet<string>>;
}

/** Whom a source names, the maker and the sender of the document included. */
async function fromSource(
  source: ApproverSource,
  context: SourceContext,
): Promise<readonly string[]> {
  const { snapshot, record, submitterId } = context;
  // A document the system made itself (the nightly reorder) comes from no department: the company is its department,
  // so "Trưởng bộ phận" is the head of the company.
  const unitId =
    typeof record.unitId === 'string'
      ? record.unitId
      : submitterId === 'system'
        ? companyTopUnit(snapshot)
        : undefined;
  const at = (level: number) =>
    unitId ? unitAtLevel(snapshot, unitId, level, submitterId) : undefined;
  const headOf = (id: string) => snapshot.units.get(id)?.headId;
  switch (source.kind) {
    case 'user':
      return source.userIds;
    case 'role':
      return [...(await context.holders(source.role))].sort();
    case 'field': {
      const value = record[source.field];
      return typeof value === 'string' && value ? [value] : [];
    }
    case 'head': {
      const unit = at(source.level);
      const found = unit ? upwards(snapshot, unit).find(headOf) : undefined;
      return found ? [headOf(found)!] : [];
    }
    case 'deputy': {
      const unit = at(source.level);
      return unit ? (snapshot.deputies.get(unit) ?? []) : [];
    }
    case 'headChain': {
      const first = at(1);
      if (first === undefined) return [];
      const result: string[] = [];
      for (const [index, id] of upwards(snapshot, first).entries()) {
        if (source.levels !== undefined && index >= source.levels) break;
        const head = headOf(id);
        if (head && result.at(-1) !== head) result.push(head);
        if (id === source.stopAt) break;
      }
      return result;
    }
    case 'unitHead':
      return ofUnit(snapshot, source.unitId, 'head', '');
    case 'unitDeputies':
      return ofUnit(snapshot, source.unitId, 'deputies', '');
  }
}

/** The first head above a person who is not barred: who decides in their place. */
function above(
  context: SourceContext,
  userId: string,
  barred: (id: string) => boolean,
): string | undefined {
  const { snapshot, record } = context;
  const base =
    userId === context.submitterId && typeof record.unitId === 'string'
      ? record.unitId
      : primaryUnitOf(snapshot, userId);
  if (!base) return undefined;
  for (const id of upwards(snapshot, base)) {
    const head = snapshot.units.get(id)?.headId;
    if (head && !barred(head)) return head;
  }
  return undefined;
}

/**
 * The approvers of one group, in order: the union of its sources, each narrowed to the holders of `alsoRole` when it
 * names one ("Nhiều nguồn trong một nhóm thì cộng lại ... kèm điều kiện lọc 'đồng thời giữ vai trò'"). The maker and the
 * sender of the document are always left out; a group that names nobody else goes to the head above them instead.
 * `eligible` drops people who are turned off.
 */
export async function groupMembers(
  group: FlowGroup,
  context: SourceContext,
  eligible: (userId: string) => boolean,
): Promise<string[]> {
  const own = (id: string) =>
    id === context.submitterId || id === context.senderId;
  const result: string[] = [];
  let self: string | undefined;
  for (const source of group.sources) {
    let ids = await fromSource(source, context);
    if (source.alsoRole) {
      const holders = await context.holders(source.alsoRole);
      ids = ids.filter((id) => holders.has(id));
    }
    for (const id of ids)
      if (own(id)) self ??= id;
      else if (eligible(id) && !result.includes(id)) result.push(id);
  }
  if (!result.length && self) {
    const next = above(context, self, (id) => own(id) || !eligible(id));
    if (next) result.push(next);
  }
  return result;
}

/** Whether a source of the group names the maker or the sender of the document. */
export async function namesSelf(
  group: FlowGroup,
  context: SourceContext,
): Promise<boolean> {
  for (const source of group.sources)
    for (const id of await fromSource(source, context))
      if (id === context.submitterId || id === context.senderId) return true;
  return false;
}

/** Every person a group could end with, before eligibility: what one directory read has to cover. */
export async function candidatesOf(
  group: FlowGroup,
  context: SourceContext,
): Promise<string[]> {
  // The heads of units too: one of them may decide in place of the maker or the sender.
  const ids: string[] = [...context.snapshot.headOf.keys()];
  for (const source of group.sources)
    ids.push(...(await fromSource(source, context)));
  return ids;
}
