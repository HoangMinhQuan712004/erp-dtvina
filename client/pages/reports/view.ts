/** From the facts to what is drawn: filtered, grouped, added up and sorted. Pure, so print and Excel read the same. */
import { fold, matches, num, type Column, type ColumnFilter, type Fact, type GroupBy, type Line, type ReportData } from './model.js';
import type { TabSpec } from './specs.js';

export interface ViewState {
  readonly group: string;
  readonly search: string;
  readonly filters: Readonly<Record<string, string>>;
  readonly columnFilters: Readonly<Record<string, ColumnFilter>>;
  readonly sort: { id: string; desc: boolean } | undefined;
}

export interface Group {
  readonly key: string;
  readonly title: string;
  readonly toneKey: string;
  readonly line: Line;
  readonly rows: readonly Line[];
  /** How many things it holds, in the words of the tab. */
  readonly count: number;
}

export interface View {
  readonly groupBy: GroupBy;
  /** The rows in the order drawn. */
  readonly rows: readonly Line[];
  readonly groups: readonly Group[];
  /** Which group a row stands in. */
  readonly groupOf: ReadonlyMap<string, string>;
  readonly total: Line;
  /** Distinct things the rows name (items, customers). */
  readonly count: number;
}

const THING: Readonly<Record<string, string>> = { items: 'item', customers: 'customer', orders: 'doc' };
/** Rows count as they are, unless the noun names something several rows may be about. */
const distinct = (noun: string, lines: readonly Line[]): number =>
  new Set(lines.map((line) => (THING[noun] ? String(line.first[THING[noun]]) : line.key))).size;

export const groupOfSpec = (spec: TabSpec, id: string): GroupBy => spec.groups.find((g) => g.id === id) ?? spec.groups[0];

export function buildView(spec: TabSpec, data: ReportData, columns: readonly Column[], state: ViewState): View {
  const groupBy = groupOfSpec(spec, state.group);
  const needle = fold(state.search.trim());
  const words = ['name', 'number', 'customerName', 'supplierName', 'batch', 'party', 'item', 'code', 'serial'];
  const facts = data.rows.filter((fact) => {
    for (const filter of spec.filters ?? []) {
      if (filter.server) continue;
      const wanted = state.filters[filter.id];
      if (wanted && filter.value(fact) !== wanted) return false;
    }
    return true;
  });
  const shares = (line: Line, whole: number | null): Line =>
    columns.some((c) => c.id === 'share')
      ? { ...line, v: { ...line.v, share: whole && typeof line.v.amount === 'number' ? line.v.amount / whole : null } }
      : line;
  const make = (key: string, list: readonly Fact[]): Line => ({ key, facts: list, first: list[0], v: spec.figures(list) });

  // Rows: the facts of one leaf inside one group.
  const buckets = new Map<string, { group: string; facts: Fact[] }>();
  facts.forEach((fact, at) => {
    if (spec.only && !spec.only(fact)) return;
    const group = groupBy.key(fact);
    const leaf = spec.leaf ? spec.leaf(fact, groupBy.id) : String(at);
    const key = `${group}\u0001${leaf}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.facts.push(fact);
    else buckets.set(key, { group, facts: [fact] });
  });
  let rows = [...buckets].map(([key, bucket]) => ({ group: bucket.group, line: make(key, bucket.facts) }));
  // A row that is nothing in every figure (a fact that only backs a drawer) is not a row.
  if (needle)
    rows = rows.filter(({ line }) =>
      words.some((field) => fold(String(line.v[field] ?? (field === 'item' ? line.first.name : (line.first[field] ?? '')) ?? '')).includes(needle)),
    );
  const wholeOf = (list: readonly Line[]) =>
    list.length ? (spec.figures(list.flatMap((line) => line.facts)).amount as number | null) : null;
  let whole = wholeOf(rows.map((r) => r.line));
  rows = rows.map((r) => ({ ...r, line: shares(r.line, whole) }));
  const active = Object.entries(state.columnFilters);
  if (active.length) {
    rows = rows.filter(({ line }) => active.every(([id, filter]) => matches(filter, line.v[id] ?? null)));
    whole = wholeOf(rows.map((r) => r.line));
    rows = rows.map((r) => ({ ...r, line: shares(r.line, whole) }));
  }

  const sort = state.sort ?? spec.sort;
  const compare = (a: Line, b: Line): number => {
    if (!sort) return 0;
    const x = a.v[sort.id];
    const y = b.v[sort.id];
    // Nothing goes last whichever way.
    if (x === null || x === undefined || x === '') return y === null || y === undefined || y === '' ? 0 : 1;
    if (y === null || y === undefined || y === '') return -1;
    const found = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'vi', { numeric: true });
    return sort.desc ? -found : found;
  };

  const grouped = new Map<string, Line[]>();
  for (const row of rows) {
    const list = grouped.get(row.group);
    if (list) list.push(row.line);
    else grouped.set(row.group, [row.line]);
  }
  let groups: Group[] = [...grouped].map(([key, list]) => {
    const all = list.flatMap((line) => line.facts);
    const first = list[0].first;
    return {
      key: key || '—',
      title: groupBy.title(first) || '—',
      toneKey: key,
      line: shares(make(`g\u0001${key}`, all), whole),
      rows: [...list].sort(compare),
      count: distinct(spec.groupCount ?? spec.count, list),
    };
  });
  groups.sort((a, b) => (sort ? compare(a.line, b.line) : 0) || a.title.localeCompare(b.title, 'vi', { numeric: true }));
  const flat = groupBy.id === 'none';
  const ordered = flat ? [...rows.map((r) => r.line)].sort(compare) : groups.flatMap((g) => g.rows);
  if (flat) groups = [];
  const groupOf = new Map<string, string>();
  for (const group of groups) for (const line of group.rows) groupOf.set(line.key, group.key);
  const everything = ordered.flatMap((line) => line.facts);
  const total = everything.length ? shares(make('total', everything), whole) : { key: 'total', facts: [], first: {}, v: {} };
  return { groupBy, rows: ordered, groups, groupOf, total, count: distinct(spec.count, ordered) };
}

/** The largest figure among the rows of each bar column. */
export function barMax(view: View, columns: readonly Column[]): Record<string, number> {
  return Object.fromEntries(
    columns.filter((c) => c.bar).map((c) => [c.id, view.rows.reduce((max, line) => Math.max(max, Math.abs(num(line.v[c.id]))), 0)]),
  );
}
