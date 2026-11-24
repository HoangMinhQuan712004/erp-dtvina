import type { TrailRow } from './model.js';

/**
 * Gộp dòng của Lịch sử quyền (fixes 11-24): one bulk change of recipients (a seed or an administrator giving a role to
 * 42 people one request at a time) reads as one line, "Thêm 42 người", that opens to the names. Only changes of who
 * holds a role group; a role edit, a role created or deleted and an organisation change always keep their own line,
 * since each says something different. Grouping runs over every row loaded so far, so a run that spans two pages
 * still reads as one line.
 */

/** A trail row with the id of the request that wrote it, which the log returns beside the fields of `TrailRow`. */
export type LogRow = TrailRow & { readonly requestId?: string | null };

/** Rows of one run further apart than this start a new line, unless they share a request. */
export const GROUP_GAP_MS = 60_000;

/** Which way a change of recipients went: people added, removed, or (a person's roles edited) both. */
export type Direction = 'add' | 'remove' | 'change';

export interface MemberChange {
  readonly direction: Direction;
  /** The person, by name while the log knows it. */
  readonly person: string;
  /** Role keys added and removed (a person's roles), or the one role given or taken (an assignment). */
  readonly added: readonly string[];
  readonly removed: readonly string[];
  /** Why the server made the change itself: `userDeleted`, `roleDeleted`. */
  readonly reason?: string;
  /** Rows with the same key, the same actor and next to each other group. */
  readonly key: string;
}

export type TrailItem =
  | { readonly kind: 'row'; readonly row: LogRow }
  | {
      readonly kind: 'group';
      /** The id of its newest row, stable while more pages load. */
      readonly id: string;
      readonly rows: readonly LogRow[];
      readonly change: MemberChange;
    };

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

const keys = (value: unknown): string[] =>
  (Array.isArray(value) ? value : value === undefined ? [] : [value])
    .map(text)
    .filter(Boolean);

/**
 * The change of recipients a row makes, or undefined for any other row. Inside one role's history (`role`) only
 * whether that role was given or taken matters, so a person's other roles in the same edit do not split a run.
 */
export function memberChangeOf(
  row: LogRow,
  role?: string,
): MemberChange | undefined {
  const details = row.changes?.details ?? {};
  const reason = text(details.reason) || undefined;
  const person = text(row.objectLabel ?? row.objectId ?? '');
  if (row.action === 'permission.userRoles') {
    const added = keys(details.added).sort();
    const removed = keys(details.removed).sort();
    if (role !== undefined) {
      const direction = added.includes(role)
        ? 'add'
        : removed.includes(role)
          ? 'remove'
          : undefined;
      if (!direction) return undefined;
      return {
        direction,
        person,
        added: direction === 'add' ? [role] : [],
        removed: direction === 'remove' ? [role] : [],
        reason,
        key: `roles|${direction}|${reason ?? ''}`,
      };
    }
    if (!added.length && !removed.length) return undefined;
    const direction: Direction = !removed.length
      ? 'add'
      : !added.length
        ? 'remove'
        : 'change';
    return {
      direction,
      person,
      added,
      removed,
      reason,
      key: `roles|${added.join(',')}|${removed.join(',')}|${reason ?? ''}`,
    };
  }
  if (
    row.action === 'permission.assign' ||
    row.action === 'permission.unassign'
  ) {
    const subject = details.subject as { type?: unknown } | undefined;
    if (subject?.type !== 'user') return undefined;
    const roleKey = text(details.role) || role || '';
    const direction = row.action === 'permission.assign' ? 'add' : 'remove';
    return {
      direction,
      person,
      added: direction === 'add' && roleKey ? [roleKey] : [],
      removed: direction === 'remove' && roleKey ? [roleKey] : [],
      reason,
      key: `assign|${direction}|${roleKey}|${reason ?? ''}`,
    };
  }
  return undefined;
}

/**
 * The lines of the trail: consecutive changes of recipients by the same actor with the same key, written by one
 * request or each within `GROUP_GAP_MS` of the one before, make one group; a group of one is a plain row.
 */
export function groupTrail(
  rows: readonly LogRow[],
  options: { readonly role?: string; readonly group?: boolean } = {},
): TrailItem[] {
  const items: TrailItem[] = [];
  let run: { rows: LogRow[]; change: MemberChange } | undefined;
  const flush = () => {
    if (!run) return;
    items.push(
      run.rows.length > 1
        ? {
            kind: 'group',
            id: run.rows[0].id,
            rows: run.rows,
            change: run.change,
          }
        : { kind: 'row', row: run.rows[0] },
    );
    run = undefined;
  };
  for (const row of rows) {
    const change =
      options.group === false ? undefined : memberChangeOf(row, options.role);
    if (!change) {
      flush();
      items.push({ kind: 'row', row });
      continue;
    }
    const last = run?.rows[run.rows.length - 1];
    const joins =
      run !== undefined &&
      last !== undefined &&
      run.change.key === change.key &&
      (last.actorId ?? '') === (row.actorId ?? '') &&
      ((!!row.requestId && row.requestId === last.requestId) ||
        Math.abs(Date.parse(last.occurredAt) - Date.parse(row.occurredAt)) <=
          GROUP_GAP_MS);
    if (joins) run!.rows.push(row);
    else {
      flush();
      run = { rows: [row], change };
    }
  }
  flush();
  return items;
}

/**
 * The history state of an address a trail line opened: a view that shows the details in place (the profile's Nhật ký)
 * steps back with the browser's history when it is there, so Back and the browser's back agree.
 */
export const TRAIL_RETURN = { trailReturn: true } as const;
