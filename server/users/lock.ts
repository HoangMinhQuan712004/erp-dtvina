import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import { approvalServiceToken } from '../approval/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { lockPlan } from '../settings-figures/figures.js';
import { userDirectoryToken } from './directory.js';

/** What locking an account did to the approvals waiting for it (the answer of `POST /erp/users/:userId/lock`). */
export interface LockTransfer {
  /** Tasks that went to somebody else, by where, most first. */
  readonly moved: {
    readonly total: number;
    readonly destinations: readonly {
      readonly kind: 'delegate' | 'head';
      readonly user: { readonly id: string; readonly name: string };
      readonly count: number;
    }[];
  };
  /** Tasks still with the locked account: nobody takes them, or the one who would is the document's submitter. */
  readonly kept: number;
}

/**
 * The move of an approver's pending tasks when their account is locked (brief "Đã chốt sau đợt 1"): the destination of
 * each task comes from `lockPlan`, the same function the dialog's preview (`GET /erp/settingsFigures/lockPreview`)
 * reads, so the two cannot disagree; `ApprovalService.transferForLock` then moves them and leaves one trail row on each
 * document. Call it after the account is disabled or just before; the plan never reads the locked account's own state.
 */
export async function transferApprovalsOnLock(
  app: Application,
  person: { readonly id: string; readonly name: string },
  actorId: string,
  /** Named in "Cho nghỉ" to take the waiting approvals over, ahead of the delegate and the head. */
  chosen?: string,
): Promise<LockTransfer> {
  const people = (await app.container.resolve(userDirectoryToken).people()).map(
    (entry) => ({
      id: entry.id,
      name: entry.name,
      disabled: entry.disabled,
    }),
  );
  const plan = await lockPlan({
    connection: app.container.resolve(databaseManagerToken).connection(),
    snapshot: await app.container.resolve(organizationServiceToken).snapshot(),
    person: { id: person.id, name: person.name, disabled: true },
    people,
    now: new Date(),
  });
  if (!plan.total) return { moved: { total: 0, destinations: [] }, kept: 0 };
  const takes =
    chosen &&
    chosen !== person.id &&
    people.some((entry) => entry.id === chosen && !entry.disabled)
      ? chosen
      : undefined;
  const result = await app.container
    .resolve(approvalServiceToken)
    .transferForLock({
      userId: person.id,
      actorId,
      destinationOf: takes
        ? () => ({ kind: 'delegate' as const, userId: takes })
        : plan.destinationOf,
    });
  const names = new Map(people.map((entry) => [entry.id, entry.name]));
  return {
    moved: {
      total: result.moved,
      destinations: [...result.byDestination]
        .sort((a, b) => b.count - a.count)
        .map((row) => ({
          kind: row.kind,
          user: { id: row.userId, name: names.get(row.userId) ?? row.userId },
          count: row.count,
        })),
    },
    kept: result.kept,
  };
}
