import {
  isUniqueConstraintViolation,
  type DatabaseManager,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * What a person received and opened in the last 30 days, by kind and channel, and how many notices a day each way of
 * receiving would send (M1, M2 of ca-nhan-v4/ghi-chu.md).
 *
 * Nothing is counted at send time: the Inbox is read from `notificationInAppItems` (sent = rows, opened = `readAt`),
 * push and email from the plugin's delivery log, where a push delivery is filed under the device's id and an email under
 * the address. Only the opening of a push notice has no table of its own, so the browser reports it
 * (`notificationPushOpens`). An email cannot be told to be opened, so its `opened` is null.
 */
export const WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

export type FigureChannel = 'inbox' | 'push' | 'email';
export interface ChannelFigure {
  readonly sent: number;
  /** Null when the channel cannot tell (email). */
  readonly opened: number | null;
}
export interface KindFigure {
  readonly kind: string;
  readonly inbox: ChannelFigure;
  readonly push: ChannelFigure;
  readonly email: ChannelFigure;
}

/** The ways of receiving a person can pick between; `custom` is whatever their switches are now. */
export const MODES = ['everything', 'mine', 'minimal'] as const;
export type Mode = (typeof MODES)[number];
/** Kinds of these groups are "my work": things sent to me to act on. */
export const WORK_GROUPS: readonly string[] = ['approval', 'assignment'];

export interface KindInfo {
  readonly id: string;
  readonly group: string;
  /** Channels the person receives on that the kind requires (cannot be turned off). */
  readonly required: readonly FigureChannel[];
}

export interface Forecast {
  /** Notices a day to the phone (push) and email, by mode. */
  readonly perDay: Readonly<Record<Mode, number>>;
  /** `own`: from the person's last 30 days; `peers`: no history, so the average of people with the same role. */
  readonly basis: 'own' | 'peers' | 'none';
}

const CHANNEL_TYPES: Readonly<Record<'push' | 'email', readonly string[]>> = {
  push: ['web-push'],
  email: ['email', 'smtp', 'resend'],
};

export const dayOf = (at: number): string =>
  new Date(at).toISOString().slice(0, 10);

const round1 = (value: number) => Math.round(value * 10) / 10;

const empty = (): ChannelFigure => ({ sent: 0, opened: 0 });

export class NotificationFigures {
  constructor(
    private readonly database: DatabaseManager,
    private readonly clock: () => number = Date.now,
  ) {}

  private get query() {
    return this.database.connection().query;
  }

  /** Counts, per kind, what reached this person by Inbox, push and email in the window. */
  async kinds(userId: string): Promise<KindFigure[]> {
    const since = new Date(this.clock() - WINDOW_DAYS * DAY_MS);
    const map = new Map<
      string,
      { inbox: ChannelFigure; push: ChannelFigure; email: ChannelFigure }
    >();
    const slot = (kind: string) => {
      let value = map.get(kind);
      if (!value) {
        value = {
          inbox: empty(),
          push: empty(),
          email: { sent: 0, opened: null },
        };
        map.set(kind, value);
      }
      return value;
    };

    const inbox = await this.query
      .selectFrom('notificationInAppItems')
      .select((eb) => [
        'kind',
        eb.fn.countAll().as('sent'),
        eb.fn.count('readAt').as('opened'),
      ])
      .where('userId', '=', userId)
      .where('createdAt', '>=', since)
      .where('kind', 'is not', null)
      .groupBy('kind')
      .execute<{
        kind: string;
        sent: number | string;
        opened: number | string;
      }>();
    for (const row of inbox)
      slot(row.kind).inbox = {
        sent: Number(row.sent),
        opened: Number(row.opened),
      };

    for (const channel of ['push', 'email'] as const) {
      const keys = await this.recipientKeys(userId, channel);
      if (!keys.length) continue;
      const rows = await this.query
        .selectFrom('notificationDeliveries as d')
        .innerJoin('notificationDispatches as p', 'p.id', 'd.notificationId')
        .select((eb) => ['p.kind as kind', eb.fn.countAll().as('sent')])
        .where('d.recipientKey', 'in', keys)
        .where('d.channelType', 'in', CHANNEL_TYPES[channel])
        .where('d.status', '=', 'accepted')
        .where('d.createdAt', '>=', since)
        .where('p.kind', 'is not', null)
        .groupBy('p.kind')
        .execute<{ kind: string; sent: number | string }>();
      for (const row of rows)
        slot(row.kind)[channel] = {
          sent: Number(row.sent),
          opened: channel === 'push' ? 0 : null,
        };
    }

    const opens = await this.query
      .selectFrom('notificationPushOpens')
      .select(['kind', 'opened'])
      .where('userId', '=', userId)
      .where('day', '>=', dayOf(since.getTime()))
      .execute<{ kind: string; opened: number | string }>();
    for (const row of opens) {
      const value = slot(row.kind);
      value.push = {
        sent: value.push.sent,
        opened: (value.push.opened ?? 0) + Number(row.opened),
      };
    }

    return [...map.entries()]
      .map(([kind, value]) => ({ kind, ...value }))
      .sort((a, b) => a.kind.localeCompare(b.kind));
  }

  /** The device ids (push) or addresses (email) the delivery log files this person's notices under. */
  private async recipientKeys(
    userId: string,
    channel: 'push' | 'email',
  ): Promise<string[]> {
    if (channel === 'push') {
      const rows = await this.query
        .selectFrom('webPushSubscriptions')
        .select(['id'])
        .where('userId', '=', userId)
        .execute<{ id: string }>();
      return rows.map((row) => row.id);
    }
    const user = await this.query
      .selectFrom('user')
      .select(['id', 'email'])
      .where('id', '=', userId)
      .executeTakeFirst<{ id: string; email: string | null }>();
    return user ? [user.id, ...(user.email ? [user.email] : [])] : [];
  }

  /**
   * Notices a day to the phone and email for each way of receiving. `everything` is every kind, `mine` the kinds of
   * work sent to the person plus what cannot be turned off, `minimal` only what cannot be turned off. The Inbox always
   * keeps everything, so it is not in the forecast.
   */
  forecast(
    figures: readonly KindFigure[],
    kinds: readonly KindInfo[],
  ): Pick<Forecast, 'perDay'> {
    const info = new Map(kinds.map((kind) => [kind.id, kind]));
    const total: Record<Mode, number> = { everything: 0, mine: 0, minimal: 0 };
    for (const figure of figures) {
      const known = info.get(figure.kind);
      if (!known) continue;
      for (const channel of ['push', 'email'] as const) {
        const sent = figure[channel].sent;
        if (!sent) continue;
        const required = known.required.includes(channel);
        total.everything += sent;
        if (required || WORK_GROUPS.includes(known.group)) total.mine += sent;
        if (required) total.minimal += sent;
      }
    }
    return {
      perDay: {
        everything: round1(total.everything / WINDOW_DAYS),
        mine: round1(total.mine / WINDOW_DAYS),
        minimal: round1(total.minimal / WINDOW_DAYS),
      },
    };
  }

  /**
   * The same forecast for a person with no history, from the notices to the people who share their role: each kind's
   * push and email, summed over the peers and divided by the number of peers.
   */
  async peerForecast(
    peerIds: readonly string[],
    kinds: readonly KindInfo[],
  ): Promise<Pick<Forecast, 'perDay'> | undefined> {
    if (!peerIds.length) return undefined;
    const figures = new Map<string, KindFigure>();
    const add = (kind: string, channel: 'push' | 'email', sent: number) => {
      const current =
        figures.get(kind) ??
        ({
          kind,
          inbox: empty(),
          push: empty(),
          email: { sent: 0, opened: null },
        } satisfies KindFigure);
      const next = {
        ...current,
        [channel]: { ...current[channel], sent: current[channel].sent + sent },
      } as KindFigure;
      figures.set(kind, next);
    };
    const since = new Date(this.clock() - WINDOW_DAYS * DAY_MS);
    const subscriptions = await this.query
      .selectFrom('webPushSubscriptions')
      .select(['id'])
      .where('userId', 'in', peerIds)
      .execute<{ id: string }>();
    const users = await this.query
      .selectFrom('user')
      .select(['id', 'email'])
      .where('id', 'in', peerIds)
      .execute<{ id: string; email: string | null }>();
    const keys: Record<'push' | 'email', string[]> = {
      push: subscriptions.map((row) => row.id),
      email: users.flatMap((row) => [
        row.id,
        ...(row.email ? [row.email] : []),
      ]),
    };
    for (const channel of ['push', 'email'] as const) {
      if (!keys[channel].length) continue;
      const rows = await this.query
        .selectFrom('notificationDeliveries as d')
        .innerJoin('notificationDispatches as p', 'p.id', 'd.notificationId')
        .select((eb) => ['p.kind as kind', eb.fn.countAll().as('sent')])
        .where('d.recipientKey', 'in', keys[channel])
        .where('d.channelType', 'in', CHANNEL_TYPES[channel])
        .where('d.status', '=', 'accepted')
        .where('d.createdAt', '>=', since)
        .where('p.kind', 'is not', null)
        .groupBy('p.kind')
        .execute<{ kind: string; sent: number | string }>();
      for (const row of rows) add(row.kind, channel, Number(row.sent));
    }
    const sum = this.forecast([...figures.values()], kinds).perDay;
    return {
      perDay: {
        everything: round1(sum.everything / peerIds.length),
        mine: round1(sum.mine / peerIds.length),
        minimal: round1(sum.minimal / peerIds.length),
      },
    };
  }

  /** The browser tells the server once that a push notice of `kind` was tapped. */
  async recordPushOpen(userId: string, kind: string): Promise<void> {
    const day = dayOf(this.clock());
    try {
      await this.query
        .insertInto('notificationPushOpens')
        .values({ userId, kind, day, opened: 0 })
        .execute();
    } catch (error) {
      if (!isUniqueConstraintViolation(error)) throw error;
    }
    // One atomic statement, so two taps at once lose none. The query builder cannot say "opened + 1", so this goes
    // through knex, as the sign-in counter does (`server/users/login-lock.ts`).
    const knex = await this.database.connection().client<Knex>();
    await knex('notification_push_opens')
      .where({ user_id: userId, kind, day })
      .update({ opened: knex.raw('opened + 1') });
  }
}
