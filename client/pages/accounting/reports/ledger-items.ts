import {
  accountLabel,
  type DrCr,
  type GroupBy,
  type LedgerGroup,
  type LedgerPage,
  type LedgerRow,
} from './model.js';

/**
 * The lines a ledger screen draws, in order, made from the pages read so far. The table and the phone's cards both
 * draw from this one list, so they can never disagree about a total. A group's totals appear only once the group is
 * whole (the next group began, or there is no next page); the figures of the whole period are the first page's
 * `summary`, which the server computes without reading the rows.
 */
export type LedgerItem =
  | {
      readonly kind: 'group';
      readonly key: string;
      readonly label: string;
      readonly sub: string;
      /** The group's closing balance, for the header; null where a group has none (a voucher). */
      readonly closing: DrCr | null;
      readonly collapsed: boolean;
      readonly rows: number;
    }
  | { readonly kind: 'opening'; readonly key: string; readonly amount: DrCr }
  | { readonly kind: 'row'; readonly key: string; readonly row: LedgerRow }
  | { readonly kind: 'total'; readonly key: string; readonly amount: DrCr }
  | { readonly kind: 'closing'; readonly key: string; readonly amount: DrCr }
  /** The whole report's figures at the foot of a grouped report. */
  | {
      readonly kind: 'grand';
      readonly key: string;
      readonly amount: DrCr;
      readonly closing: DrCr;
    };

export interface LedgerView {
  readonly items: readonly LedgerItem[];
  readonly groupBy: GroupBy;
  readonly rows: number;
  readonly hasMore: boolean;
  readonly summary: LedgerPage['summary'] | undefined;
  readonly openingCounted: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** The counter accounts of a line, as the server writes them (`6321, 3331`), without an id the server could not name. */
export function againstOf(value: string | null): string {
  return (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !UUID.test(part))
    .join(', ');
}

function groupLabel(
  groupBy: GroupBy,
  group: LedgerGroup | undefined,
  first: LedgerRow,
): { label: string; sub: string } {
  if (groupBy === 'account')
    return {
      label: accountLabel(
        group?.accountNumber ?? first.accountNumber,
        group?.accountName ?? first.accountName,
      ),
      sub: '',
    };
  if (groupBy === 'party')
    return {
      label: group?.partyName ?? first.partyName ?? '',
      sub: group?.partyType ?? first.partyType ?? '',
    };
  return {
    label: first.voucherNumber ?? first.voucherNo,
    sub: first.voucherType,
  };
}

export function buildLedgerItems(
  pages: readonly LedgerPage[],
  collapsed: ReadonlySet<string>,
): LedgerView {
  const first = pages[0];
  if (!first)
    return {
      items: [],
      groupBy: 'none',
      rows: 0,
      hasMore: false,
      summary: undefined,
      openingCounted: false,
    };
  const hasMore = Boolean(pages.at(-1)?.nextCursor);
  const rows = pages.flatMap((page) => page.rows);
  const groups = new Map(
    pages.flatMap((page) => page.groups).map((group) => [group.key, group]),
  );
  const { groupBy } = first;
  const grouped = groupBy !== 'none' && rows.some((row) => row.group);
  const items: LedgerItem[] = [];

  if (!grouped) {
    if (first.openingCounted)
      items.push({ kind: 'opening', key: 'all', amount: first.summary.opening });
    for (const row of rows) items.push({ kind: 'row', key: row.id, row });
    if (!hasMore && rows.length) {
      items.push({ kind: 'total', key: 'all', amount: first.summary.total });
      if (first.openingCounted)
        items.push({
          kind: 'closing',
          key: 'all',
          amount: first.summary.closing,
        });
    }
    return {
      items,
      groupBy,
      rows: rows.length,
      hasMore,
      summary: first.summary,
      openingCounted: first.openingCounted,
    };
  }

  const balanced = groupBy === 'account' || groupBy === 'party';
  let current: string | null = null;
  const close = (key: string) => {
    if (collapsed.has(key)) return;
    const group = groups.get(key);
    if (!group) return;
    items.push({ kind: 'total', key, amount: group.total });
    if (balanced) items.push({ kind: 'closing', key, amount: group.closing });
  };
  const counts = new Map<string, number>();
  for (const row of rows)
    if (row.group) counts.set(row.group, (counts.get(row.group) ?? 0) + 1);
  for (const row of rows) {
    const key = row.group ?? '';
    if (key !== current) {
      if (current) close(current);
      current = key;
      const group = groups.get(key);
      const { label, sub } = groupLabel(groupBy, group, row);
      items.push({
        kind: 'group',
        key,
        label,
        sub,
        closing: balanced && group ? group.closing : null,
        collapsed: collapsed.has(key),
        rows: counts.get(key) ?? 0,
      });
      if (balanced && group && !collapsed.has(key))
        items.push({ kind: 'opening', key, amount: group.opening });
    }
    if (!collapsed.has(key)) items.push({ kind: 'row', key: row.id, row });
  }
  if (current && !hasMore) {
    close(current);
    items.push({
      kind: 'grand',
      key: 'all',
      amount: first.summary.total,
      closing: first.summary.closing,
    });
  }
  return {
    items,
    groupBy,
    rows: rows.length,
    hasMore,
    summary: first.summary,
    openingCounted: first.openingCounted,
  };
}
