/**
 * "Chuyển người phụ trách" (owner, 2026-12-24; mock `storage/ui-workflow/qt-bo-o/mau-chuyen-nguoi/`): the shapes the
 * server's `ownerCandidates`, `ownerImpact`, `ownerRecords` and `PUT …/owner` answer with, and the words built from them.
 */

/** One person who may receive records, as `GET /documents/:type/ownerCandidates` lists them. */
export interface OwnerCandidate {
  readonly id: string;
  readonly name: string;
  readonly unitId: string | null;
  readonly unitTitle: string | null;
  readonly teamTitle: string | null;
  readonly jobTitle: string | null;
  readonly position: 'head' | 'deputy' | null;
  readonly count: number;
}

/** A record being handed over: what the screen calls it, who holds it now. */
export interface TransferRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly ownerId: string | null;
}

export interface OwnerMove {
  readonly type: string;
  readonly id: string;
  readonly from: string | null;
  readonly to: string;
}

interface Refused {
  readonly id: string;
  readonly reason: string;
}

export interface TransferResult {
  /** Names the notice sent to the new owner, for the undo to take back. */
  readonly notice?: string;
  readonly changed: number;
  readonly unchanged: number;
  readonly rejected: readonly Refused[];
  readonly linked: readonly {
    readonly type: string;
    readonly changed: number;
    readonly unchanged: number;
    readonly rejected: readonly Refused[];
    readonly skipped?: 'ACTION_DENIED' | 'OWNER_CANNOT_VIEW';
  }[];
  readonly moves: readonly OwnerMove[];
}

/** The open documents that follow the records, per record and in all, by type (`POST …/ownerImpact`). */
export interface OwnerImpact {
  readonly perRecord: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly totals: Readonly<Record<string, number>>;
}

/** The linked types in the order a sentence names them. */
export const LINKED_ORDER: readonly string[] = ['quotation', 'salesOrder'];

/** "2 báo giá và 1 đơn bán": the counts by type as a list, in the order of {@link LINKED_ORDER}; empty for none. */
export function documentParts(
  counts: Readonly<Record<string, number>>,
): { readonly type: string; readonly count: number }[] {
  return LINKED_ORDER.filter((type) => (counts[type] ?? 0) > 0).map((type) => ({
    type,
    count: counts[type] ?? 0,
  }));
}

/** The group headings of a page of people: runs of one unit; a run split by a page break joins the next page's. */
export function groupPeople(
  people: readonly OwnerCandidate[],
): { readonly key: string; readonly title: string | null; readonly people: OwnerCandidate[] }[] {
  const groups: {
    key: string;
    title: string | null;
    people: OwnerCandidate[];
  }[] = [];
  for (const person of people) {
    const key = person.unitId ?? '';
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.people.push(person);
    else groups.push({ key, title: person.unitTitle, people: [person] });
  }
  return groups;
}
