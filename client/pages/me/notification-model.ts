/**
 * What the Thông báo page works out from the kinds a person may receive (`GET /api/notificationSettings/mine`) and the
 * figures of 30 days (`GET /api/me/notificationStats`, M1 and M2). Pure functions, so the rules are tested without a page.
 * The Inbox always keeps every kind: a mode only decides which notices are also pushed to the phone and sent by email.
 */

export type ChannelKey = 'inbox' | 'push' | 'email';
export const CHANNELS: readonly ChannelKey[] = ['inbox', 'push', 'email'];
/** The channels a mode decides; the Inbox is not one of them. */
export const OUTWARD: readonly ChannelKey[] = ['push', 'email'];

export type Text =
  | string
  | {
      readonly ns: string;
      readonly key: string;
      readonly defaultValue?: string;
    };

export interface ChannelState {
  readonly required: boolean;
  readonly enabled: boolean;
}

export interface Kind {
  readonly id: string;
  readonly group?: string;
  readonly category: Text;
  readonly name: Text;
  readonly trigger: Text;
  readonly channels: Partial<Record<ChannelKey, ChannelState>>;
}

export interface ChannelFigure {
  readonly sent: number;
  readonly opened: number | null;
}
export interface KindFigure {
  readonly kind: string;
  readonly inbox: ChannelFigure;
  readonly push: ChannelFigure;
  readonly email: ChannelFigure;
}

export type Mode = 'everything' | 'mine' | 'minimal' | 'custom';
export const MODES: readonly Mode[] = [
  'everything',
  'mine',
  'minimal',
  'custom',
];
/** Kinds of these groups are the person's work: things sent to them to act on (the server's `WORK_GROUPS`). */
export const WORK_GROUPS: readonly string[] = ['approval', 'assignment'];
export const WINDOW_DAYS = 30;

/** A kind is "little opened" when it sent enough to judge and fewer than this share was opened. */
export const NOISY_MIN_SENT = 30;
export const NOISY_MAX_OPEN_RATE = 0.15;

/** Whether `mode` wants `channel` of `kind` on. A channel that cannot be turned off stays as it is. */
export function wants(
  mode: Exclude<Mode, 'custom'>,
  kind: Kind,
  channel: ChannelKey,
): boolean {
  const state = kind.channels[channel];
  if (!state) return false;
  if (state.required) return true;
  if (mode === 'everything') return true;
  if (mode === 'mine') return WORK_GROUPS.includes(kind.group ?? '');
  return false;
}

/** The switches to flip so every kind matches `mode`: only outward channels the person may change. */
export function changesFor(
  mode: Exclude<Mode, 'custom'>,
  kinds: readonly Kind[],
): { kind: string; channel: ChannelKey; enabled: boolean }[] {
  const changes: { kind: string; channel: ChannelKey; enabled: boolean }[] = [];
  for (const kind of kinds)
    for (const channel of OUTWARD) {
      const state = kind.channels[channel];
      if (!state || state.required) continue;
      const enabled = wants(mode, kind, channel);
      if (enabled !== state.enabled)
        changes.push({ kind: kind.id, channel, enabled });
    }
  return changes;
}

/** The mode the person's switches amount to now; `custom` when they match none. */
export function currentMode(kinds: readonly Kind[]): Mode {
  for (const mode of ['everything', 'mine', 'minimal'] as const)
    if (changesFor(mode, kinds).length === 0) return mode;
  return 'custom';
}

const figureOf = (
  figures: readonly KindFigure[],
  id: string,
): KindFigure | undefined => figures.find((item) => item.kind === id);

/** Notices a day to phone and email with the switches as they are now, from the last 30 days. */
export function perDayNow(
  kinds: readonly Kind[],
  figures: readonly KindFigure[],
): number {
  let total = 0;
  for (const kind of kinds) {
    const figure = figureOf(figures, kind.id);
    if (!figure) continue;
    for (const channel of OUTWARD)
      if (kind.channels[channel]?.enabled) total += figure[channel].sent;
  }
  return total / WINDOW_DAYS;
}

/** The share of a kind's notices that were opened, on the channel that interrupts the person (push, else Inbox). */
export function openStats(figure: KindFigure | undefined): {
  readonly sent: number;
  readonly rate: number | null;
  readonly low: boolean;
} {
  if (!figure) return { sent: 0, rate: null, low: false };
  const channel = figure.push.sent > 0 ? figure.push : figure.inbox;
  const rate =
    channel.sent > 0 && channel.opened !== null
      ? channel.opened / channel.sent
      : null;
  return {
    sent: channel.sent,
    rate,
    low:
      figure.push.sent >= NOISY_MIN_SENT &&
      rate !== null &&
      rate < NOISY_MAX_OPEN_RATE,
  };
}

export interface Noisy {
  readonly kind: Kind;
  readonly sent: number;
  readonly opened: number;
  /** Notices a day to phone and email after the kind goes to the Inbox only. */
  readonly after: number;
  readonly changes: { kind: string; channel: ChannelKey; enabled: boolean }[];
}

/** The one kind worth quieting: many pushed, few opened, and the person may turn it off. */
export function noisiest(
  kinds: readonly Kind[],
  figures: readonly KindFigure[],
): Noisy | null {
  let best: Noisy | undefined;
  for (const kind of kinds) {
    const push = kind.channels.push;
    const figure = figureOf(figures, kind.id);
    if (!push || push.required || !push.enabled || !figure) continue;
    const stats = openStats(figure);
    if (!stats.low) continue;
    if (best && figure.push.sent <= best.sent) continue;
    const changes = OUTWARD.flatMap((channel) => {
      const state = kind.channels[channel];
      return state && !state.required && state.enabled
        ? [{ kind: kind.id, channel, enabled: false }]
        : [];
    });
    const removed = changes.reduce(
      (sum, change) =>
        sum + figure[change.channel as 'push' | 'email'].sent / WINDOW_DAYS,
      0,
    );
    best = {
      kind,
      sent: figure.push.sent,
      opened: figure.push.opened ?? 0,
      after: Math.max(0, perDayNow(kinds, figures) - removed),
      changes,
    };
  }
  return best ?? null;
}

/** How one channel of a group reads on its row: all kinds on, some, or none (or the company sends none). */
export function channelSummary(
  kinds: readonly Kind[],
  channel: ChannelKey,
): { readonly on: number; readonly total: number } {
  const offered = kinds.filter((kind) => kind.channels[channel]);
  return {
    total: offered.length,
    on: offered.filter((kind) => kind.channels[channel]?.enabled).length,
  };
}

/** `1.4` becomes 1, `0.2` becomes 1 while anything is sent, `0` stays 0. */
export function approx(value: number): number {
  if (value <= 0) return 0;
  return Math.max(1, Math.round(value));
}
