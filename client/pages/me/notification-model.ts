/**
 * What the Thông báo page works out from the kinds a person may receive (`GET /api/notificationSettings/mine`). Pure
 * functions. The Inbox always keeps every kind: a switch only decides what is also pushed to a device (and sent by
 * email where the company sends email).
 */

export type ChannelKey = 'inbox' | 'push' | 'email';
/** The channels a person decides; the Inbox is not one of them. */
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

export type Mode = 'everything' | 'mine' | 'minimal' | 'custom';
/** Kinds of these groups are the person's work: things sent to them to act on (the server's `WORK_GROUPS`). */
export const WORK_GROUPS: readonly string[] = ['approval', 'assignment'];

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

export interface Change {
  readonly kind: string;
  readonly channel: ChannelKey;
  readonly enabled: boolean;
}

/** The switches to flip so every kind matches `mode`: only outward channels the person may change. */
export function changesFor(
  mode: Exclude<Mode, 'custom'>,
  kinds: readonly Kind[],
): Change[] {
  const changes: Change[] = [];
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

/** The eight groups a person thinks in, in the order of the page. */
export const GROUPS = [
  'approval',
  'work',
  'comments',
  'stock',
  'production',
  'excel',
  'account',
  'system',
] as const;
export type GroupKey = (typeof GROUPS)[number];

export function groupOf(id: string): GroupKey {
  const name = id.replace(/^erp2\./u, '');
  if (name.startsWith('approval.')) return 'approval';
  if (name.startsWith('manufacturing.') || name === 'assignment.supplied')
    return 'production';
  if (name.startsWith('assignment.') || name.startsWith('todo.')) return 'work';
  if (name.startsWith('recordComment.')) return 'comments';
  if (name.startsWith('purchasing.') || name.startsWith('stock.'))
    return 'stock';
  if (name.startsWith('excel.')) return 'excel';
  if (name.startsWith('account.') || name.startsWith('apiKey.'))
    return 'account';
  return 'system';
}

/** Not the person's news: the letter to a customer, and the reminder to turn push on (which this page is). */
export const isHidden = (id: string): boolean =>
  /quotation|push\.reminder/iu.test(id);

export type SwitchState = 'on' | 'off' | 'mixed';

/** How a group's switch of one channel reads; `locked` when the person may change none of its kinds. */
export function switchOf(
  kinds: readonly Kind[],
  channel: ChannelKey,
): { readonly state: SwitchState; readonly locked: boolean } | null {
  const states = kinds.flatMap((kind) => kind.channels[channel] ?? []);
  if (!states.length) return null;
  const free = states.filter((state) => !state.required);
  const counted = free.length ? free : states;
  const on = counted.filter((state) => state.enabled).length;
  return {
    state: on === 0 ? 'off' : on === counted.length ? 'on' : 'mixed',
    locked: free.length === 0,
  };
}
