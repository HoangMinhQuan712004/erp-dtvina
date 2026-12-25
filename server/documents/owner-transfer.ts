import type { OrgSnapshot } from '../organization/tree.js';
import { normalizeSearch, searchWords } from './search.js';

/**
 * "Chuyển người phụ trách" of many records (owner, 2026-12-24): what follows a record when its owner changes, the move
 * a person can take back, and the order of the people who may receive. Pure: the service reads and writes.
 */

/** A document type that follows the owner of the record it names: its `field` holds the record's id. */
export interface LinkedType {
  readonly type: string;
  readonly field: string;
  /** Flags that end the document without a status (a lost or expired quotation): open only while all are false. */
  readonly endedBy?: readonly string[];
}

/**
 * The documents that go with a record, by its type: a customer's open quotations and sales orders. The status that
 * ends a document is read from the type itself (`FINISHED_STATUSES`), the flags here are the quotation's own
 * (`isLost`, `isExpired`, `isSuperseded`, server/sales/commands.ts).
 */
export const LINKED_TYPES: Readonly<Record<string, readonly LinkedType[]>> = {
  customer: [
    {
      type: 'quotation',
      field: 'customer',
      endedBy: ['isLost', 'isExpired', 'isSuperseded'],
    },
    { type: 'salesOrder', field: 'customer' },
  ],
};

/** One record that changed owner: what an undo hands back. */
export interface OwnerMove {
  readonly type: string;
  readonly id: string;
  /** The owner before; null when the record had none (not restorable). */
  readonly from: string | null;
  readonly to: string;
}

/** What one linked type did inside a transfer. */
export interface LinkedOutcome {
  readonly type: string;
  readonly changed: number;
  readonly unchanged: number;
  readonly rejected: readonly { readonly id: string; readonly reason: string }[];
  /** The whole type was left out: the caller may not change its owner, or the new owner could not open it. */
  readonly skipped?: 'ACTION_DENIED' | 'OWNER_CANNOT_VIEW';
}

/** The most linked documents one transfer takes along; more stops the call instead of cutting the list quietly. */
export const MAX_LINKED_DOCUMENTS = 5000;

/** The people the new-owner list offers, one row each. */
export interface OwnerCandidate {
  readonly id: string;
  readonly name: string;
  /** The department: the top unit above the person's primary unit (the unit itself when it is a top one). */
  readonly unitId: string | null;
  readonly unitTitle: string | null;
  /** The team or workshop when the primary unit sits under the department ("Bán sơn"); null for a top unit. */
  readonly teamTitle: string | null;
  /** The job title in the primary unit, when one was typed. */
  readonly jobTitle: string | null;
  readonly position: 'head' | 'deputy' | null;
  /** Records of the type the person holds, in the caller's view. */
  readonly count: number;
}

interface Person {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}

/** The top unit above a unit (the unit itself when it has no parent); a loop in the tree stops at the unit it began with. */
function departmentOf(snapshot: OrgSnapshot, unitId: string) {
  let unit = snapshot.units.get(unitId);
  for (let step = 0; unit?.parentId && step < 32; step += 1) {
    const parent = snapshot.units.get(unit.parentId);
    if (!parent) break;
    unit = parent;
  }
  return unit;
}

/**
 * Orders every enabled person for the new-owner list: departments by the records their people hold (most first, then by
 * title), inside a department by name, and people with no unit last. A search keeps the same order over the matches.
 */
export function orderCandidates(
  people: readonly Person[],
  snapshot: OrgSnapshot,
  counts: ReadonlyMap<string, number>,
  search: string,
): OwnerCandidate[] {
  const words = searchWords(search);
  const rows: OwnerCandidate[] = [];
  for (const person of people) {
    if (words.length) {
      const name = normalizeSearch(person.name);
      const text = `${name} ${person.text}`;
      if (!words.every((word) => text.includes(word))) continue;
    }
    const membership = (snapshot.membershipsOf.get(person.id) ?? []).find(
      (row) => row.isPrimary && snapshot.effective.has(row.unitId),
    );
    const unit = membership ? snapshot.units.get(membership.unitId) : undefined;
    const department = unit ? departmentOf(snapshot, unit.id) : undefined;
    const heads = unit ? (snapshot.headOf.get(person.id) ?? []) : [];
    const deputies = unit ? (snapshot.deputyOf.get(person.id) ?? []) : [];
    rows.push({
      id: person.id,
      name: person.name,
      unitId: department?.id ?? null,
      unitTitle: department?.title ?? null,
      teamTitle: unit && department && unit.id !== department.id ? unit.title : null,
      jobTitle: membership?.title?.trim() || null,
      position:
        unit && heads.includes(unit.id)
          ? 'head'
          : unit && deputies.includes(unit.id)
            ? 'deputy'
            : null,
      count: counts.get(person.id) ?? 0,
    });
  }
  const held = new Map<string, number>();
  for (const row of rows)
    if (row.unitId)
      held.set(row.unitId, (held.get(row.unitId) ?? 0) + row.count);
  return rows.sort((a, b) => {
    if ((a.unitId === null) !== (b.unitId === null)) return a.unitId ? -1 : 1;
    if (a.unitId !== b.unitId) {
      const byHeld = (held.get(b.unitId ?? '') ?? 0) - (held.get(a.unitId ?? '') ?? 0);
      return (
        byHeld ||
        (a.unitTitle ?? '').localeCompare(b.unitTitle ?? '', 'vi') ||
        (a.unitId ?? '').localeCompare(b.unitId ?? '')
      );
    }
    return a.name.localeCompare(b.name, 'vi') || a.id.localeCompare(b.id);
  });
}
