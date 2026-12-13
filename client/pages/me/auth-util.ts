/** The error of a Better Auth call, or its data. Shared by the personal pages that change the account. */
export async function unwrap<T>(
  request: Promise<{ data: T | null; error: unknown }>,
): Promise<T> {
  const result = await request;
  if (result.error) throw new Error('Authentication request failed.');
  return result.data as T;
}

export const isoOf = (value: string | Date): string =>
  value instanceof Date ? value.toISOString() : value;

/** One row of `GET /api/me/sessions`: the caller's own sessions, never the token (`server/routes/me-sessions.ts`). */
export interface SessionItem {
  readonly id: string;
  readonly current: boolean;
  readonly userAgent?: string | null;
  readonly ipAddress?: string | null;
  readonly createdAt: string | Date;
  readonly updatedAt: string | Date;
  readonly expiresAt: string;
}

export interface AccountItem {
  readonly id: string;
  readonly providerId: string;
  readonly accountId: string;
  readonly updatedAt: string | Date;
}

export interface Provider {
  readonly id: string;
  readonly name?: string;
  readonly title?: string;
}

/** `GET /api/me/devices` (M15): one entry per browser, system and address block, with the ids of its sessions. */
export interface MyDevice {
  readonly key: string;
  readonly browser: string | null;
  readonly os: string | null;
  readonly place: string | null;
  readonly sessions: number;
  readonly sessionIds: readonly string[];
  readonly lastActiveAt: string;
  readonly firstSeenAt: string;
  readonly current: boolean;
  readonly isNew: boolean;
  readonly answer: 'baseline' | 'mine' | 'notMine' | null;
  readonly ip: string | null;
}
