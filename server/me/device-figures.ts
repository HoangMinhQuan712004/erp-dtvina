import {
  isUniqueConstraintViolation,
  type DatabaseManager,
} from '@nocobase/db';

import { parseUserAgent } from '../audit/user-agent.js';

/**
 * The sign-in history of one person and the "Đây là bạn?" question about a browser and place seen for the first time
 * (M3, M4, M15 of ca-nhan-v4/ghi-chu.md). Every read takes the person's id from the session; none takes another's.
 *
 * A "device" is the pair browser + system + the /24 block of the address (the /64 of an IPv6 one). The whole address is
 * never stored in `userKnownDevices`, and nothing here sends it to another service: the place shown is the block, not a
 * province (looking an address up needs a table or service the application does not have; ghi-chu.md M15).
 */
const DAY_MS = 86_400_000;
export const SIGN_IN_DAYS = 30;
const SIGN_IN_LIMIT = 50;
/** How many attempts Bảo mật lists on the page. */
const RECENT = 5;

export interface SessionInput {
  readonly id: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
}

export interface SignInEntry {
  readonly at: string;
  readonly ip: string | null;
  readonly browser: string | null;
  readonly os: string | null;
  readonly deviceType: string | null;
  /** True for the session making the request. */
  readonly current: boolean;
}

export interface DeviceView {
  readonly key: string;
  readonly browser: string | null;
  readonly os: string | null;
  /** The block of the address, e.g. `113.22.4.0/24`; null when the session kept no address. */
  readonly place: string | null;
  /** Active sessions of this device. */
  readonly sessions: number;
  /** Their ids (never tokens), so the page can end the sessions of one device through `/me/sessions/:id/revoke`. */
  readonly sessionIds: readonly string[];
  readonly lastActiveAt: string;
  readonly firstSeenAt: string;
  readonly current: boolean;
  /** First seen after the person's list was built and not answered yet: the question is "Đây là bạn?". */
  readonly isNew: boolean;
  readonly answer: 'baseline' | 'mine' | 'notMine' | null;
  /** The address of the latest session, shown only for a new device. */
  readonly ip: string | null;
}

export type DeviceAnswer = 'mine' | 'notMine';

const lower = (value: string | null | undefined) =>
  (value ?? '').trim().toLowerCase();

/** `113.22.4.9` becomes `113.22.4.0/24`; an IPv6 address keeps its first four groups. */
export function placeOf(ip: string | null | undefined): string | null {
  const value = (ip ?? '').trim();
  if (!value) return null;
  const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/iu.exec(
    value,
  );
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (value.includes(':')) {
    const groups = value.split(':').slice(0, 4);
    return `${groups.join(':')}::/64`;
  }
  return null;
}

const nameOnly = (value: string | undefined): string | null => {
  if (!value) return null;
  const first = value.split(' ')[0];
  return first || null;
};

export function deviceKeyOf(session: {
  ipAddress: string | null;
  userAgent: string | null;
}): {
  key: string;
  browser: string | null;
  os: string | null;
  place: string | null;
} {
  const agent = parseUserAgent(session.userAgent ?? undefined);
  const browser = nameOnly(agent.browser);
  const os = agent.os ?? null;
  const place = placeOf(session.ipAddress);
  return {
    key: `${lower(browser)}|${lower(os)}|${lower(place)}`.slice(0, 200),
    browser,
    os,
    place,
  };
}

const iso = (value: unknown) =>
  (value instanceof Date ? value : new Date(String(value))).toISOString();

interface KnownRow {
  deviceKey: string;
  firstSeenAt: unknown;
  answer: string | null;
}

export class DeviceFigures {
  constructor(
    private readonly database: DatabaseManager,
    private readonly clock: () => number = Date.now,
  ) {}

  private get query() {
    return this.database.connection().query;
  }

  /**
   * Sign-ins of the last 30 days (newest first, at most 50) from the audit trail, and the wrong passwords typed for
   * this account in that time: a row of the trail names the account by what was typed, so it is matched on the
   * account's own username and address.
   */
  async signIns(userId: string, currentSessionId: string | undefined) {
    const since = new Date(this.clock() - SIGN_IN_DAYS * DAY_MS);
    const rows = await this.query
      .selectFrom('auditEvents')
      .select(['occurredAt', 'ip', 'browser', 'os', 'deviceType', 'sessionId'])
      .where('actorId', '=', userId)
      .where('action', '=', 'auth.signIn')
      .where('result', '=', 'success')
      .where('occurredAt', '>=', since)
      .orderBy('occurredAt', 'desc')
      .limit(SIGN_IN_LIMIT)
      .execute<{
        occurredAt: unknown;
        ip: string | null;
        browser: string | null;
        os: string | null;
        deviceType: string | null;
        sessionId: string | null;
      }>();
    const user = await this.query
      .selectFrom('user')
      .select(['username', 'email'])
      .where('id', '=', userId)
      .executeTakeFirst<{ username: string | null; email: string | null }>();
    // The trail keeps what was typed; people type the account in lower case, which is how both are stored.
    const names = [lower(user?.username), lower(user?.email)].filter(Boolean);
    let failed = { count: 0, lastAt: null as string | null };
    let wrong: {
      occurredAt: unknown;
      browser: string | null;
      os: string | null;
    }[] = [];
    if (names.length) {
      wrong = await this.query
        .selectFrom('auditEvents')
        .select(['occurredAt', 'browser', 'os'])
        .where('action', '=', 'auth.signIn')
        .where('result', '=', 'denied')
        .where('occurredAt', '>=', since)
        .where('objectLabel', 'in', names)
        .orderBy('occurredAt', 'desc')
        .limit(RECENT)
        .execute<{
          occurredAt: unknown;
          browser: string | null;
          os: string | null;
        }>();
      const denied = await this.query
        .selectFrom('auditEvents')
        .select((eb) => [
          eb.fn.countAll().as('count'),
          eb.fn.max('occurredAt').as('lastAt'),
        ])
        .where('action', '=', 'auth.signIn')
        .where('result', '=', 'denied')
        .where('occurredAt', '>=', since)
        .where('objectLabel', 'in', names)
        .executeTakeFirst<{ count: number | string; lastAt: unknown }>();
      if (denied)
        failed = {
          count: Number(denied.count),
          lastAt: denied.lastAt ? iso(denied.lastAt) : null,
        };
    }
    return {
      signIns: rows.map((row): SignInEntry => ({
        at: iso(row.occurredAt),
        ip: row.ip ?? null,
        browser: row.browser ?? null,
        os: row.os ?? null,
        deviceType: row.deviceType ?? null,
        current: !!currentSessionId && row.sessionId === currentSessionId,
      })),
      failed,
      /** The last attempts on the account, wrong passwords among them, newest first. */
      recent: [
        ...rows.slice(0, RECENT).map((row) => ({ ...row, ok: true })),
        ...wrong.map((row) => ({ ...row, ok: false })),
      ]
        .map((row) => ({
          at: iso(row.occurredAt),
          browser: row.browser ?? null,
          os: row.os ?? null,
          ok: row.ok,
        }))
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, RECENT),
    };
  }

  /** The password an administrator set that its owner has not changed yet (M4), or null. */
  async initialPassword(userId: string) {
    const row = await this.query
      .selectFrom('userLoginStates')
      .select(['initialPasswordSetAt', 'initialPasswordSetBy'])
      .where('userId', '=', userId)
      .executeTakeFirst<{
        initialPasswordSetAt: unknown;
        initialPasswordSetBy: string | null;
      }>();
    if (!row?.initialPasswordSetAt) return null;
    let setBy: string | null = null;
    if (row.initialPasswordSetBy) {
      const admin = await this.query
        .selectFrom('user')
        .select(['name'])
        .where('id', '=', row.initialPasswordSetBy)
        .executeTakeFirst<{ name: string }>();
      setBy = admin?.name ?? null;
    }
    return { setAt: iso(row.initialPasswordSetAt), setByName: setBy };
  }

  /**
   * The person's devices from their active sessions. The first time the list is built every device is `baseline`, so
   * nobody is asked about what they already use; a device that appears afterwards is new until answered. The device of
   * the session making the request is never asked about.
   */
  async devices(
    userId: string,
    sessions: readonly SessionInput[],
    currentSessionId: string | undefined,
  ): Promise<DeviceView[]> {
    const grouped = new Map<
      string,
      ReturnType<typeof deviceKeyOf> & {
        sessions: SessionInput[];
      }
    >();
    for (const session of sessions) {
      const info = deviceKeyOf(session);
      const found = grouped.get(info.key);
      if (found) found.sessions.push(session);
      else grouped.set(info.key, { ...info, sessions: [session] });
    }
    const known = await this.query
      .selectFrom('userKnownDevices')
      .select(['deviceKey', 'firstSeenAt', 'answer'])
      .where('userId', '=', userId)
      .execute<KnownRow>();
    const byKey = new Map(known.map((row) => [row.deviceKey, row]));
    const baseline = known.length === 0;
    for (const [key, group] of grouped) {
      if (byKey.has(key)) continue;
      const firstSeenAt = new Date(
        Math.min(...group.sessions.map((row) => row.createdAt.getTime())),
      );
      const answer =
        baseline || group.sessions.some((row) => row.id === currentSessionId)
          ? 'baseline'
          : null;
      try {
        await this.query
          .insertInto('userKnownDevices')
          .values({
            userId,
            deviceKey: key,
            browser: group.browser,
            os: group.os,
            place: group.place,
            firstSeenAt,
            answer,
            answeredAt: answer ? new Date(this.clock()) : null,
          })
          .execute();
        byKey.set(key, { deviceKey: key, firstSeenAt, answer });
      } catch (error) {
        if (!isUniqueConstraintViolation(error)) throw error;
        const row = await this.query
          .selectFrom('userKnownDevices')
          .select(['deviceKey', 'firstSeenAt', 'answer'])
          .where('userId', '=', userId)
          .where('deviceKey', '=', key)
          .executeTakeFirst<KnownRow>();
        if (row) byKey.set(key, row);
      }
    }
    return [...grouped.entries()]
      .map(([key, group]): DeviceView => {
        const row = byKey.get(key);
        const latest = [...group.sessions].sort(
          (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime(),
        )[0];
        const current = group.sessions.some((s) => s.id === currentSessionId);
        const answer = (row?.answer ?? null) as DeviceView['answer'];
        return {
          key,
          browser: group.browser,
          os: group.os,
          place: group.place,
          sessions: group.sessions.length,
          sessionIds: group.sessions.map((row) => row.id),
          lastActiveAt: iso(latest.updatedAt),
          firstSeenAt: iso(row?.firstSeenAt ?? latest.createdAt),
          current,
          isNew: answer === null && !current,
          answer,
          ip: answer === null && !current ? (latest.ipAddress ?? null) : null,
        };
      })
      .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
  }

  /** Saves the reply to "Đây là bạn?"; false when the person has no such device. */
  async answer(
    userId: string,
    deviceKey: string,
    answer: DeviceAnswer,
  ): Promise<boolean> {
    const result = await this.query
      .updateTable('userKnownDevices')
      .set({ answer, answeredAt: new Date(this.clock()) })
      .where('userId', '=', userId)
      .where('deviceKey', '=', deviceKey)
      .execute();
    return Number(result.updatedCount ?? 0) > 0;
  }
}
