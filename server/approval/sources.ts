import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';

import {
  deputiesAtLevel,
  deputyUnits,
  descendantsOf,
  headAtLevel,
  headChain,
  headedUnits,
  ofUnit,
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
  readonly submitterId: string;
  /** Memoised per plan: one read of a role's assignments however many groups name it. */
  readonly holders: (role: string) => Promise<ReadonlySet<string>>;
}

async function fromSource(
  source: ApproverSource,
  context: SourceContext,
): Promise<readonly string[]> {
  const { snapshot, record, submitterId } = context;
  const unitId = typeof record.unitId === 'string' ? record.unitId : undefined;
  switch (source.kind) {
    case 'user':
      return source.userIds;
    case 'role':
      return [...(await context.holders(source.role))].sort();
    case 'field': {
      const value = record[source.field];
      return typeof value === 'string' && value ? [value] : [];
    }
    case 'head':
      return unitId
        ? headAtLevel(snapshot, unitId, source.level, submitterId)
        : [];
    case 'deputy':
      return unitId
        ? deputiesAtLevel(snapshot, unitId, source.level, submitterId)
        : [];
    case 'headChain':
      return unitId
        ? headChain(snapshot, unitId, submitterId, {
            ...(source.levels !== undefined ? { levels: source.levels } : {}),
            ...(source.stopAt !== undefined ? { stopAt: source.stopAt } : {}),
          })
        : [];
    case 'unitHead':
      return ofUnit(snapshot, source.unitId, 'head', submitterId);
    case 'unitDeputies':
      return ofUnit(snapshot, source.unitId, 'deputies', submitterId);
  }
}

/**
 * The approvers of one group, in order: the union of its sources, each narrowed to the holders of `alsoRole` when it
 * names one ("Nhiều nguồn trong một nhóm thì cộng lại ... kèm điều kiện lọc 'đồng thời giữ vai trò'"). The submitter is
 * always left out ("Người gửi luôn bị loại"); `eligible` drops people who are turned off.
 */
export async function groupMembers(
  group: FlowGroup,
  context: SourceContext,
  eligible: (userId: string) => boolean,
): Promise<string[]> {
  const result: string[] = [];
  for (const source of group.sources) {
    let ids = await fromSource(source, context);
    if (source.alsoRole) {
      const holders = await context.holders(source.alsoRole);
      ids = ids.filter((id) => holders.has(id));
    }
    for (const id of ids)
      if (id !== context.submitterId && eligible(id) && !result.includes(id))
        result.push(id);
  }
  return result;
}

/** Every person a group's sources could name, before eligibility: what one directory read has to cover. */
export async function candidatesOf(
  group: FlowGroup,
  context: SourceContext,
): Promise<string[]> {
  const ids: string[] = [];
  for (const source of group.sources)
    ids.push(...(await fromSource(source, context)));
  return ids;
}
