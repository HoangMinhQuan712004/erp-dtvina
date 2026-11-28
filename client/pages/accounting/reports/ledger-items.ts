import {
  accountLabel,
  type DrCr,
  type GroupBy,
  type LedgerGroup,
  type LedgerPage,
  type LedgerRow,
} from './model.js';

/**
 * The lines a ledger screen draws, in order, made from the one page read (docs/design/accounting-ui.md, "Khung báo cáo"). The
 * table and the phone's cards both draw from this one list, so they can never disagree. The figures of the period are the
 * strip above the table (the server's `summary`, the same on every page), so the table repeats none of them: an ungrouped
 * ledger has only the opening balance, on page 1; a group's head carries its debit, credit and closing balance, and has its
 * opening line only where the group begins, never where the page picks it up again ("tiếp").
 */
export type LedgerItem =
  | {
      readonly kind: 'group';
      readonly key: string;
      readonly label: string;
      readonly sub: string;
      /** The group's closing balance, for the header; null where a group has none (a voucher). */
      readonly closing: DrCr | null;
      /** The group's debit and credit for the period, for the header. */
      readonly total: DrCr | null;
      /** The page opens in the middle of this group. */
      readonly continued: boolean;
      readonly collapsed: boolean;
      readonly rows: number;
    }
  | { readonly kind: 'opening'; readonly key: string; readonly amount: DrCr }
  | { readonly kind: 'row'; readonly key: string; readonly row: LedgerRow };

export interface LedgerView {
  readonly items: readonly LedgerItem[];
  /** Every row of the page, including those of a folded group (the table needs them to keep the group's heading). */
  readonly allRows: readonly LedgerRow[];
  readonly groupBy: GroupBy;
  readonly rows: number;
  /** The page, and how many rows the report has (up to the cap), for the foot. */
  readonly page: number;
  readonly total: number;
  readonly totalCapped: boolean;
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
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
      allRows: [],
      groupBy: 'none',
      rows: 0,
      page: 1,
      total: 0,
      totalCapped: false,
      hasPrevious: false,
      hasNext: false,
      summary: undefined,
      openingCounted: false,
    };
  const rows = first.rows;
  const groups = new Map(first.groups.map((group) => [group.key, group]));
  const { groupBy } = first;
  const grouped = groupBy !== 'none' && rows.some((row) => row.group);
  const items: LedgerItem[] = [];
  const base = {
    allRows: rows,
    groupBy,
    rows: rows.length,
    page: first.page,
    total: first.total,
    totalCapped: first.totalCapped,
    hasPrevious: first.page > 1,
    hasNext: Boolean(first.nextCursor),
    summary: first.summary,
    openingCounted: first.openingCounted,
  };

  if (!grouped) {
    if (first.openingCounted && first.page === 1)
      items.push({
        kind: 'opening',
        key: 'all',
        amount: first.summary.opening,
      });
    for (const row of rows) items.push({ kind: 'row', key: row.id, row });
    return { items, ...base };
  }

  const balanced = groupBy === 'account' || groupBy === 'party';
  let current: string | null = null;
  const counts = new Map<string, number>();
  for (const row of rows)
    if (row.group) counts.set(row.group, (counts.get(row.group) ?? 0) + 1);
  for (const row of rows) {
    const key = row.group ?? '';
    if (key !== current) {
      current = key;
      const group = groups.get(key);
      const { label, sub } = groupLabel(groupBy, group, row);
      const continued = Boolean(group?.continued);
      items.push({
        kind: 'group',
        key,
        label,
        sub,
        closing: balanced && group ? group.closing : null,
        total: balanced && group ? group.total : null,
        continued,
        collapsed: collapsed.has(key),
        rows: counts.get(key) ?? 0,
      });
      if (balanced && group && !continued && !collapsed.has(key))
        items.push({ kind: 'opening', key, amount: group.opening });
    }
    if (!collapsed.has(key)) items.push({ kind: 'row', key: row.id, row });
  }
  return { items, ...base };
}

/** What the table draws around the rows, taken from `items`: one group's lines, and the line at the head. */
export interface LedgerGroupLines {
  readonly group: Extract<LedgerItem, { kind: 'group' }>;
  readonly opening: DrCr | null;
}
export interface LedgerParts {
  readonly groups: ReadonlyMap<string, LedgerGroupLines>;
  /** The opening balance above an ungrouped ledger (page 1 only). */
  readonly opening: DrCr | null;
}

export function ledgerParts(view: LedgerView): LedgerParts {
  const groups = new Map<string, LedgerGroupLines>();
  let opening: DrCr | null = null;
  const grouped = view.items.some((item) => item.kind === 'group');
  for (const item of view.items) {
    if (item.kind === 'group')
      groups.set(item.key, { group: item, opening: null });
    else if (item.kind === 'row') continue;
    else if (grouped) {
      const own = groups.get(item.key);
      if (own) groups.set(item.key, { ...own, opening: item.amount });
    } else opening = item.amount;
  }
  return { groups, opening };
}
