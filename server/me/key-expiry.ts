import type { DatabaseManager } from '@nocobase/db';

import { EXPIRY_NOTICE_DAYS, KEYS_PATH, type MeNotice } from './notices.js';

const DAY_MS = 86_400_000;

/**
 * The notices of keys that expire within `EXPIRY_NOTICE_DAYS`: one per enabled key of an enabled person (a system key
 * has no person behind it, so it has no row here). The idempotency key names the key and its expiry, so the same key is
 * never noticed twice for the same date, however often the schedule runs or however many processes run it.
 */
export async function expiringKeyNotices(
  database: DatabaseManager,
  now = new Date(),
): Promise<MeNotice[]> {
  const until = new Date(now.getTime() + EXPIRY_NOTICE_DAYS * DAY_MS);
  const rows = await database
    .connection()
    .query.selectFrom('apikey as k')
    .innerJoin('user as u', 'u.id', 'k.referenceId')
    .select([
      'k.id as id',
      'k.name as name',
      'k.expiresAt as expiresAt',
      'u.id as userId',
    ])
    .where('k.enabled', '=', true)
    .where('k.expiresAt', '>', now)
    .where('k.expiresAt', '<=', until)
    .where('u.disabledAt', 'is', null)
    .limit(1000)
    .execute<{
      id: string;
      name: string | null;
      expiresAt: unknown;
      userId: string;
    }>();
  return rows.map((row) => {
    const expiresAt =
      row.expiresAt instanceof Date
        ? row.expiresAt
        : new Date(String(row.expiresAt));
    return {
      key: `apikey-expiring:${row.id}:${expiresAt.toISOString()}`,
      userId: row.userId,
      event: 'apiKeyExpiring',
      variables: {
        name: row.name ?? row.id.slice(0, 8),
        days: String(
          Math.max(
            1,
            Math.ceil((expiresAt.getTime() - now.getTime()) / DAY_MS),
          ),
        ),
      },
      path: KEYS_PATH,
      reference: row.id,
    } satisfies MeNotice;
  });
}
