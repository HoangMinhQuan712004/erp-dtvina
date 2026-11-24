import type { AuditEventRow } from '../audit/service.js';
import type { PeopleIndex } from './queries.js';

/**
 * "Thay đổi gần đây" on a unit's Tổng quan (components.md, owner's review rules 2 and 3): the trail rows shaped into
 * short lines. A line names the people it is about (`people`, the first `RECENT_PEOPLE` of `peopleCount`) and what
 * part of the unit changed (`fields`), and consecutive rows by one actor doing the same thing to the same unit within
 * `RECENT_GROUP_GAP_MS` (or in one request) are one line with `count`.
 */
export const RECENT_PEOPLE = 3;
/** The people a line of a unit's Nhật ký names, so a long list opens in place (`peopleLimit` of `recentLines`). */
export const LOG_PEOPLE = 50;
export const RECENT_GROUP_GAP_MS = 60_000;

export interface RecentMove {
  readonly from: { readonly id: string; readonly title: string | null };
  readonly to: { readonly id: string; readonly title: string | null };
}

export interface RecentChange {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly action: string;
  readonly objectType: string | null;
  readonly objectId: string | null;
  readonly objectLabel: string | null;
  readonly move: RecentMove | null;
  readonly people: readonly { readonly id: string; readonly name: string }[];
  readonly peopleCount: number;
  readonly fields: readonly string[];
  readonly count: number;
  /** The unit the line is on (its trail object), for the Đơn vị column of a branch's log; null for a move of people. */
  readonly unit: { readonly id: string; readonly title: string | null } | null;
}

/**
 * The kinds of change the unit's Nhật ký filters by (components.md, "A record's change log is its own Nhật ký tab"),
 * each a list of trail actions.
 */
export const LOG_KINDS = {
  members: ['org.memberAdd', 'org.memberRemove', 'org.primarySet'],
  transfers: ['org.memberTransfer', 'org.memberTransferUndo'],
  units: [
    'org.unitCreate',
    'org.unitUpdate',
    'org.unitMove',
    'org.unitActivate',
    'org.unitDeactivate',
    'org.unitDelete',
  ],
  intake: ['org.intake'],
} as const;
export type LogKind = keyof typeof LOG_KINDS;

type Rows = Record<
  string,
  { added?: unknown; removed?: unknown; changed?: unknown } | undefined
>;

interface Changes {
  readonly fields?: Record<string, unknown>;
  readonly rows?: Rows;
  readonly details?: {
    readonly fromTitle?: unknown;
    readonly toTitle?: unknown;
  };
}

const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((item) =>
        typeof item === 'string'
          ? [item]
          : item &&
              typeof item === 'object' &&
              typeof (item as { id?: unknown }).id === 'string'
            ? [(item as { id: string }).id]
            : [],
      )
    : [];

function moveOf(
  row: AuditEventRow,
  changes: Changes | null,
): RecentMove | null {
  if (
    row.action !== 'org.memberTransfer' &&
    row.action !== 'org.memberTransferUndo'
  )
    return null;
  const unit = changes?.fields?.unitId as
    { from?: unknown; to?: unknown } | undefined;
  if (typeof unit?.from !== 'string' || typeof unit.to !== 'string')
    return null;
  const title = (value: unknown) => (typeof value === 'string' ? value : null);
  return {
    from: { id: unit.from, title: title(changes?.details?.fromTitle) },
    to: { id: unit.to, title: title(changes?.details?.toTitle) },
  };
}

/** The people a row is about: added or removed members, members whose job title here changed. */
function peopleOf(row: AuditEventRow, changes: Changes | null): string[] {
  const members = changes?.rows?.members;
  if (!members) return [];
  if (row.action === 'org.memberAdd')
    return [...ids(members.added), ...ids(members.changed)];
  if (row.action === 'org.memberRemove') return ids(members.removed);
  if (row.action === 'org.unitUpdate') return ids(members.changed);
  return [];
}

/** What part of the unit a row changed: its field names, then `deputies`, `memberTitle`, `autoAssignees`. */
function fieldsOf(changes: Changes | null): string[] {
  const fields = Object.keys(changes?.fields ?? {});
  const rows = changes?.rows ?? {};
  const touched = (key: string) => {
    const part = rows[key];
    return (
      !!part &&
      (ids(part.added).length > 0 ||
        ids(part.removed).length > 0 ||
        ids(part.changed).length > 0)
    );
  };
  if (touched('deputies')) fields.push('deputies');
  if (ids(rows.members?.changed).length) fields.push('memberTitle');
  if (touched('autoAssignees')) fields.push('autoAssignees');
  return fields;
}

const groups = (row: AuditEventRow) =>
  row.action !== 'org.memberTransfer' &&
  row.action !== 'org.memberTransferUndo';

/**
 * Shapes trail rows, newest first, into at most `limit` lines, each naming at most `peopleLimit` people. Names come
 * from `people`; a person no longer listed there is left out of `people` but still counted in `peopleCount`.
 */
export function recentLines(
  rows: readonly AuditEventRow[],
  people: PeopleIndex,
  limit: number,
  peopleLimit: number = RECENT_PEOPLE,
): RecentChange[] {
  const lines: {
    line: RecentChange;
    last: AuditEventRow;
    personIds: string[];
  }[] = [];
  for (const row of rows) {
    const changes = row.changes as Changes | null;
    const personIds = peopleOf(row, changes);
    const fields = fieldsOf(changes);
    const previous = lines.at(-1);
    if (
      previous &&
      groups(row) &&
      previous.last.action === row.action &&
      previous.last.objectId === row.objectId &&
      previous.last.actorId === row.actorId &&
      ((!!row.requestId && row.requestId === previous.last.requestId) ||
        Math.abs(
          Date.parse(previous.last.occurredAt) - Date.parse(row.occurredAt),
        ) <= RECENT_GROUP_GAP_MS)
    ) {
      const merged = [...new Set([...previous.personIds, ...personIds])];
      previous.personIds = merged;
      previous.last = row;
      previous.line = {
        ...previous.line,
        fields: [...new Set([...previous.line.fields, ...fields])],
        count: previous.line.count + 1,
      };
      continue;
    }
    if (lines.length === limit) break;
    lines.push({
      last: row,
      personIds,
      line: {
        id: row.id,
        occurredAt: row.occurredAt,
        actorId: row.actorId,
        actorName: row.actorName,
        action: row.action,
        objectType: row.objectType,
        objectId: row.objectId,
        objectLabel: row.objectLabel,
        move: moveOf(row, changes),
        people: [],
        peopleCount: 0,
        fields,
        count: 1,
        unit:
          row.objectType === 'orgUnit' && row.objectId
            ? { id: row.objectId, title: row.objectLabel }
            : null,
      },
    });
  }
  return lines.map(({ line, personIds }) => ({
    ...line,
    people: personIds
      .flatMap((id) => {
        const person = people.get(id);
        return person ? [{ id, name: person.name }] : [];
      })
      .slice(0, peopleLimit),
    peopleCount: personIds.length,
  }));
}
