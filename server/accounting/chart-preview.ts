import {
  ACCOUNT_TYPE_NAMES,
  DEFAULT_ACCOUNT_BY_TYPE,
  MANDATORY_ACCOUNT_TYPES,
  REQUIRED_ROOT_TYPES,
  ROOT_TYPE_NAMES,
  fromErpnext,
  COMPANY_ACCOUNT_FIELDS,
} from './constants.js';
import {
  assertChartComplete,
  chartFromRows,
  flatten,
  IMPORT_COLUMNS,
  type ChartNode,
} from './chart.js';
import { AccountingError } from './errors.js';

/**
 * The preview of loading a chart of accounts (docs/design/accounting-ui.md, section 3, "Sơ đồ tài khoản"): the same reading
 * as the load (`chart.ts`), but nothing is written and every problem is collected instead of the first one stopping it,
 * each with the line of the file it is on. The tree it returns is the one the load would create, flat in depth-first order.
 *
 * ERPNext's importer (`validate_accounts`, `validate_root`, `build_forest`) stops at the first message it raises; the
 * preview lists them all so a file can be mended in one pass. A file with no problem listed is loaded by `chartFromRows`
 * unchanged: the preview ends by running that function and `assertChartComplete`, and reports whatever they still refuse,
 * so it can never say yes where the load says no.
 */

export type ChartRowProblem =
  | 'noName'
  | 'duplicate'
  | 'unknownAccountType'
  | 'unknownRootType'
  | 'noRootType'
  | 'parentMissing'
  | 'cycle';

export interface ChartPreviewProblem {
  /** The line of the file (the header is line 1); null for a shipped template. */
  readonly line: number | null;
  readonly code: ChartRowProblem;
  /** The account's label, "3388 Phải trả khác". */
  readonly account: string;
  /** The value the code is about: the unknown type, the missing parent. */
  readonly value?: string;
}

/** A thing that does not stop the load but changes what it makes. */
export interface ChartPreviewNote {
  readonly line: number | null;
  /** `parentBecomesGroup`: the file says the parent is not a group but names it as a parent (`validate_accounts`). */
  readonly code: 'parentBecomesGroup';
  readonly account: string;
}

export interface ChartPreviewAccount {
  /** The row's key in the file (`number - name`, or the name); unique. */
  readonly key: string;
  readonly parentKey: string | null;
  readonly line: number | null;
  readonly number: string | null;
  readonly name: string;
  readonly isGroup: boolean;
  readonly accountType: string | null;
  readonly rootType: string | null;
  /** The row has a problem in the list. */
  readonly problem: boolean;
}

export interface ChartPreviewDefault {
  readonly column: string;
  readonly number: string | null;
  readonly name: string;
}

export interface ChartPreview {
  readonly accounts: readonly ChartPreviewAccount[];
  readonly roots: number;
  readonly problems: readonly ChartPreviewProblem[];
  readonly notes: readonly ChartPreviewNote[];
  /** The file as a whole is wrong (not the template's columns, blank, not a workbook). */
  readonly file:
    'blank' | 'headerOnly' | 'columns' | 'notWorkbook' | 'type' | null;
  readonly missingRoots: readonly string[];
  readonly missingTypes: readonly string[];
  /** What the load still refuses after the lists above are empty; null when nothing. */
  readonly refusal: string | null;
  /** The default accounts the load would fill; for a file only the ones found by account type. */
  readonly defaults: readonly ChartPreviewDefault[];
  readonly defaultsMissing: readonly string[];
  /** No problem of any kind: the load would succeed on an empty ledger. */
  readonly ok: boolean;
}

const label = (number: string | null, name: string): string =>
  number ? `${number} ${name}` : name;

/** The rows of a chart that came from a shipped template: no line, no problem. */
function accountsOf(tree: readonly ChartNode[]): ChartPreviewAccount[] {
  const out: ChartPreviewAccount[] = [];
  let count = 0;
  const walk = (nodes: readonly ChartNode[], parent: string | null): void => {
    for (const node of nodes) {
      count += 1;
      const key = `n${count}`;
      out.push({
        key,
        parentKey: parent,
        line: null,
        number: node.accountNumber,
        name: node.name,
        isGroup: node.isGroup,
        accountType: node.accountType,
        rootType: node.rootType,
        problem: false,
      });
      walk(node.children, key);
    }
  };
  walk(tree, null);
  return out;
}

/** The default accounts the load fills (chart-load.ts: by account type, then by the defaults file's numbers). */
export function previewDefaults(
  tree: readonly ChartNode[],
  fileDefaults: Readonly<Record<string, string>>,
): {
  defaults: ChartPreviewDefault[];
  missing: string[];
} {
  const leaves = flatten(tree).filter((node) => !node.isGroup);
  const found = new Map<string, ChartNode>();
  for (const [column, type] of Object.entries(DEFAULT_ACCOUNT_BY_TYPE)) {
    const node = leaves.find((item) => item.accountType === type);
    if (node) found.set(column, node);
  }
  const missing: string[] = [];
  const byNumber = new Map(
    leaves
      .filter((node) => node.accountNumber)
      .map((node) => [node.accountNumber as string, node]),
  );
  for (const [column, number] of Object.entries(fileDefaults)) {
    const node = byNumber.get(number);
    if (node && COMPANY_ACCOUNT_FIELDS.includes(column))
      found.set(column, node);
    else missing.push(column);
  }
  return {
    defaults: [...found].map(([column, node]) => ({
      column,
      number: node.accountNumber,
      name: node.name,
    })),
    missing,
  };
}

/** The tree of a shipped template, which is checked the way the load checks it. */
export function previewTemplate(
  tree: readonly ChartNode[],
  fileDefaults: Readonly<Record<string, string>>,
): ChartPreview {
  let refusal: string | null = null;
  let missingRoots: readonly string[] = [];
  let missingTypes: readonly string[] = [];
  try {
    assertChartComplete(tree);
  } catch (error) {
    if (!(error instanceof AccountingError)) throw error;
    const missing = (error.metadata as { missing?: string[] } | undefined)
      ?.missing;
    if (error.reason === 'ACCOUNTING_CHART_MISSING_ROOT')
      missingRoots = missing ?? [];
    else if (error.reason === 'ACCOUNTING_CHART_MISSING_TYPES')
      missingTypes = missing ?? [];
    else refusal = error.message;
  }
  const { defaults, missing } = previewDefaults(tree, fileDefaults);
  return {
    accounts: accountsOf(tree),
    roots: tree.length,
    problems: [],
    notes: [],
    file: null,
    missingRoots,
    missingTypes,
    refusal,
    defaults,
    defaultsMissing: missing,
    ok: !refusal && !missingRoots.length && !missingTypes.length,
  };
}

interface Entry {
  readonly key: string;
  readonly name: string;
  readonly parentKey: string | null;
  /** The parent as the file writes it ("99 Không có"), for the sentence that says it is not in the file. */
  readonly parentLabel: string | null;
  readonly number: string | null;
  readonly isGroup: boolean;
  readonly accountType: string | null;
  readonly rootType: string | null;
  readonly line: number;
}

const cell = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim()
    : typeof value === 'number'
      ? String(value)
      : '';

/** A preview of a file that is wrong as a whole. */
export const fileProblem = (
  file: NonNullable<ChartPreview['file']>,
): ChartPreview => ({
  accounts: [],
  roots: 0,
  problems: [],
  notes: [],
  file,
  missingRoots: [],
  missingTypes: [],
  refusal: null,
  defaults: [],
  defaultsMissing: [],
  ok: false,
});

/**
 * The rows of an uploaded file (`chartFromRows`'s input) read for the preview. A file the load would refuse as a whole
 * (blank, header only, a row not eight cells wide) is reported as such and shows no tree.
 */
export function previewRows(
  allRows: readonly (readonly unknown[])[],
): ChartPreview {
  // The same row selection as `chartFromRows`: blank rows go, but the line number is the line of the file as it was sent.
  const numbered = allRows
    .map((row, index) => ({ cells: row.map(cell), line: index + 1 }))
    .filter((row) => row.cells.some((value) => value !== ''));
  if (!numbered.length) return fileProblem('blank');
  if (numbered.some((row) => row.cells.length !== IMPORT_COLUMNS.length))
    return fileProblem('columns');
  const data = numbered.slice(1);
  if (!data.length) return fileProblem('headerOnly');

  const problems: ChartPreviewProblem[] = [];
  const notes: ChartPreviewNote[] = [];
  const entries: Entry[] = [];
  const byKey = new Map<string, Entry>();
  const bad = new Set<string>();
  const add = (
    line: number,
    code: ChartRowProblem,
    account: string,
    key: string,
    value?: string,
  ) => {
    problems.push({ line, code, account, ...(value ? { value } : {}) });
    bad.add(key);
  };
  for (const { cells, line } of data) {
    const [name, parent, number, parentNumber, group, type, root] = cells as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const key = number ? `${number} - ${name}` : name || `line ${line}`;
    const shown = label(number || null, name);
    if (!name) add(line, 'noName', shown || `#${line}`, key);
    if (name && byKey.has(key)) add(line, 'duplicate', shown, key);
    const accountType = type
      ? fromErpnext(type, ACCOUNT_TYPE_NAMES)
      : undefined;
    if (type && !accountType) add(line, 'unknownAccountType', shown, key, type);
    const rootType = root ? fromErpnext(root, ROOT_TYPE_NAMES) : undefined;
    if (root && !rootType) add(line, 'unknownRootType', shown, key, root);
    const parentKey = parent
      ? parentNumber
        ? `${parentNumber} - ${parent}`
        : parent
      : null;
    const entry: Entry = {
      key,
      name,
      parentKey,
      parentLabel: parent ? label(parentNumber || null, parent) : null,
      number: number || null,
      isGroup: Number.parseInt(group, 10) === 1,
      accountType: accountType ?? null,
      rootType: rootType ?? null,
      line,
    };
    entries.push(entry);
    if (!byKey.has(key)) byKey.set(key, entry);
  }

  // A root (no parent) needs a root type of the five (`validate_root`).
  for (const entry of entries)
    if (!entry.parentKey && !entry.rootType && !bad.has(entry.key))
      add(entry.line, 'noRootType', label(entry.number, entry.name), entry.key);
  // Every parent is in the file and none loops (`return_parent`).
  const reportedParents = new Set<string>();
  for (const entry of entries) {
    const seen = new Set<string>([entry.key]);
    let at = entry;
    while (at.parentKey) {
      const parent = byKey.get(at.parentKey);
      if (!parent) {
        // The row whose own parent is missing is the one to fix; its descendants are not listed again.
        if (!reportedParents.has(at.key)) {
          reportedParents.add(at.key);
          add(
            at.line,
            'parentMissing',
            label(at.number, at.name),
            at.key,
            at.parentLabel ?? at.parentKey,
          );
        }
        break;
      }
      if (seen.has(parent.key)) {
        add(entry.line, 'cycle', label(entry.number, entry.name), entry.key);
        break;
      }
      seen.add(parent.key);
      at = parent;
    }
  }
  // A parent that the file does not mark as a group becomes one (`validate_accounts`): not a refusal, but worth saying.
  const parents = new Set(entries.map((entry) => entry.parentKey));
  for (const entry of entries)
    if (parents.has(entry.key) && !entry.isGroup && entry.parentKey)
      notes.push({
        line: entry.line,
        code: 'parentBecomesGroup',
        account: label(entry.number, entry.name),
      });

  // The tree, depth first, in file order. A row whose parent is missing or that loops is drawn as a root with its
  // problem, so it can still be found by its line.
  const children = new Map<string | null, Entry[]>();
  for (const entry of entries) {
    const parent =
      entry.parentKey && byKey.has(entry.parentKey) ? entry.parentKey : null;
    const list = children.get(parent) ?? [];
    list.push(entry);
    children.set(parent, list);
  }
  const accounts: ChartPreviewAccount[] = [];
  const placed = new Set<Entry>();
  const walk = (
    parentKey: string | null,
    rootType: string | null,
    isRoot: boolean,
  ): void => {
    for (const entry of children.get(parentKey) ?? []) {
      if (placed.has(entry)) continue;
      placed.add(entry);
      const kind = isRoot ? entry.rootType : rootType;
      accounts.push({
        key: `${entry.line}`,
        parentKey: isRoot
          ? null
          : parentKey && byKey.get(parentKey)
            ? `${byKey.get(parentKey)!.line}`
            : null,
        line: entry.line,
        number: entry.number,
        name: entry.name,
        isGroup:
          isRoot || entry.isGroup || (children.get(entry.key)?.length ?? 0) > 0,
        accountType: entry.accountType,
        rootType: kind,
        problem: bad.has(entry.key),
      });
      walk(entry.key, kind, false);
    }
  };
  walk(null, null, true);
  // What a loop left out of the walk.
  for (const entry of entries)
    if (!placed.has(entry)) {
      placed.add(entry);
      accounts.push({
        key: `${entry.line}`,
        parentKey: null,
        line: entry.line,
        number: entry.number,
        name: entry.name,
        isGroup: entry.isGroup,
        accountType: entry.accountType,
        rootType: entry.rootType,
        problem: true,
      });
    }
  problems.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));

  const roots = entries.filter((entry) => !entry.parentKey);
  const haveRoots = new Set(roots.map((root) => root.rootType));
  const missingRoots = REQUIRED_ROOT_TYPES.filter(
    (type) => !haveRoots.has(type),
  );
  const haveTypes = new Set(entries.map((entry) => entry.accountType));
  const missingTypes = MANDATORY_ACCOUNT_TYPES.filter(
    (item) => !haveTypes.has(item.accountType),
  ).map((item) => item.accountType);

  let refusal: string | null = null;
  let tree: readonly ChartNode[] = [];
  if (!problems.length) {
    try {
      tree = chartFromRows(allRows);
      assertChartComplete(tree);
    } catch (error) {
      // The two lists above already say missing roots and types; only something else is news.
      if (
        !(error instanceof AccountingError) ||
        (error.reason !== 'ACCOUNTING_CHART_MISSING_ROOT' &&
          error.reason !== 'ACCOUNTING_CHART_MISSING_TYPES')
      )
        refusal = error instanceof Error ? error.message : String(error);
    }
  }
  const { defaults, missing } = tree.length
    ? previewDefaults(tree, {})
    : { defaults: [], missing: [] };
  return {
    accounts,
    roots: roots.length,
    problems,
    notes,
    file: null,
    missingRoots,
    missingTypes,
    refusal,
    defaults,
    defaultsMissing: missing,
    ok:
      !problems.length &&
      !missingRoots.length &&
      !missingTypes.length &&
      !refusal,
  };
}
