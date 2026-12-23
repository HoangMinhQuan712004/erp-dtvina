/**
 * What the front page of System settings (the house picture) asks in one read: each part is read only when the viewer may
 * open the module it belongs to, and a part that fails says so without taking the others down
 * (storage/ui-workflow/qt-bo-o/de-bai-trang-dau-cai-dat.md).
 */
import type { DatabaseConnection } from '@nocobase/db';

import type { OrgSnapshot } from '../organization/tree.js';

export type Part<T> = T | { readonly failed: true };

/** Runs one read; a refused part is left out (`undefined`), a failed one is marked. */
export async function part<T>(
  allowed: boolean,
  read: () => Promise<T>,
  onError: (error: unknown) => void,
): Promise<Part<T> | undefined> {
  if (!allowed) return undefined;
  try {
    return await read();
  } catch (error) {
    onError(error);
    return { failed: true };
  }
}

/** The units in use: how many, how many without a head, and whether nobody is in any of them. */
export function unitFigures(snapshot: OrgSnapshot): {
  readonly units: number;
  readonly withoutHead: number;
  readonly withPeople: number;
} {
  let units = 0;
  let withoutHead = 0;
  let withPeople = 0;
  for (const id of snapshot.effective) {
    const unit = snapshot.units.get(id);
    if (!unit) continue;
    units += 1;
    if (!unit.headId) withoutHead += 1;
    if (unit.headId || (snapshot.members.get(id)?.length ?? 0) > 0)
      withPeople += 1;
  }
  return { units, withoutHead, withPeople };
}

/** Invitations of the Users plugin whose time has run out. Read only, as `users/invitations.ts` reads the same table. */
export async function expiredInvitations(
  connection: DatabaseConnection,
  now: Date,
): Promise<number> {
  const rows = await connection.query
    .selectFrom('userInvitations')
    .select(['status', 'expiresAt'])
    .where('status', 'in', ['pending', 'expired'])
    .limit(2000)
    .execute<{ status: string; expiresAt: unknown }>();
  return rows.filter(
    (row) =>
      row.status === 'expired' ||
      new Date(row.expiresAt as string).getTime() < now.getTime(),
  ).length;
}

/** The jobs a person put off; kept with their table settings, under an id no table uses. */
export const POSTPONED_TABLE_ID = 'page.settingsHome';
export const JOB_KEYS = [
  'disk',
  'stuck',
  'server',
  'addPeople',
  'noUnits',
  'heads',
  'noUnit',
  'noRoles',
  'letterHead',
  'invitations',
  'push',
] as const;
export type JobKey = (typeof JOB_KEYS)[number];

const TABLE = 'userTableSettings';

export async function readPostponed(
  connection: DatabaseConnection,
  userId: string,
): Promise<JobKey[]> {
  const row = await connection.query
    .selectFrom(TABLE)
    .select('config')
    .where('userId', '=', userId)
    .where('tableId', '=', POSTPONED_TABLE_ID)
    .executeTakeFirst<{ config: unknown }>();
  if (!row) return [];
  const config = (
    typeof row.config === 'string' ? JSON.parse(row.config) : row.config
  ) as { postponed?: unknown };
  return Array.isArray(config.postponed)
    ? JOB_KEYS.filter((key) => (config.postponed as unknown[]).includes(key))
    : [];
}

/** Sets or clears the postponed jobs named; the rest stay. */
export async function writePostponed(
  connection: DatabaseConnection,
  userId: string,
  keys: readonly JobKey[],
  postponed: boolean,
): Promise<JobKey[]> {
  return connection.transaction(async (tx) => {
    const current = new Set(await readPostponed(tx, userId));
    for (const key of keys)
      if (postponed) current.add(key);
      else current.delete(key);
    const next = JOB_KEYS.filter((key) => current.has(key));
    const config = JSON.stringify({ postponed: next });
    const updated = await tx.query
      .updateTable(TABLE)
      .set({ config, updatedAt: new Date() })
      .where('userId', '=', userId)
      .where('tableId', '=', POSTPONED_TABLE_ID)
      .execute();
    if (!updated.updatedCount)
      await tx.query
        .insertInto(TABLE)
        .values({
          userId,
          tableId: POSTPONED_TABLE_ID,
          config,
          updatedAt: new Date(),
        })
        .execute();
    return next;
  });
}
