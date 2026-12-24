import type { AgingFilters } from '../aging.js';
import type {
  LedgerFilters,
  LedgerResult,
  LedgerRow,
} from '../general-ledger.js';
import type { LedgerCheckFilters } from '../ledger-check.js';
import type {
  AccountingReportService,
  PartyLedgerFilters,
} from '../service.js';
import type { TaxStatementFilters } from '../tax-statement.js';
import { RATE_GROUPS } from '../tax-statement.js';
import type { TrialBalanceInput } from '../trial-balance.js';
import {
  dayText,
  type OutColumn,
  type OutRow,
  type OutSource,
} from './model.js';

/**
 * The sources of the books and of the party reports: the general and party ledgers, the trial balance, the aging, the tax
 * statement and the ledger check. Each reads through the same service call as its screen and gives every row (the screen
 * pages; a file does not).
 */
export type Translate = (
  key: string,
  variables?: Record<string, string>,
) => string;

export interface BookDeps {
  readonly service: AccountingReportService;
  readonly t: Translate;
  /** The screen's words sent with the export (`voucherType:<key>`); a key the screen does not name falls to the server's words. */
  readonly labels?: Readonly<Record<string, string>> | undefined;
}

/**
 * The name of a voucher type in a file: the screen's word, then the server's word (`accountingReports.voucherTypes.*`, three
 * languages), else "Other voucher". Never the key (`asset`, `accountingReports.voucherTypes.asset`).
 */
export const voucherTypeName = (
  deps: {
    readonly t: Translate;
    readonly labels?: Readonly<Record<string, string>> | undefined;
  },
  type: string | null | undefined,
): string => {
  if (!type) return '';
  const own = deps.labels?.[`voucherType:${type}`];
  if (own) return own;
  const key = `accountingReports.voucherTypes.${type}`;
  const word = deps.t(key);
  return word === key ? deps.t('accountingReports.rows.otherVoucher') : word;
};

const PAGE = 1000;
const dash = (value: string | null | undefined): string => value ?? '';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
/** The counter accounts of a line as the screen shows them: the ones the server could name, never an id. */
const againstOf = (value: string | null): string =>
  (value ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !UUID.test(part))
    .join(', ');

export const column = (
  t: Translate,
  key: string,
  type: OutColumn['type'] = 'text',
  extra: Partial<OutColumn> = {},
): OutColumn => ({
  key,
  label: t(`accountingReports.columns.${key}`),
  type,
  ...extra,
});

const money = (t: Translate, key: string, width?: number): OutColumn =>
  column(t, key, 'money', width ? { width } : {});

const names = (
  parts: readonly (string | null | undefined)[],
  glue = ' ',
): string => parts.filter(Boolean).join(glue);

// ---------------------------------------------------------------------------------------------- ledgers

export async function ledgerSource(
  deps: BookDeps,
  report: 'generalLedger' | 'partyLedger',
  filters: LedgerFilters | PartyLedgerFilters,
): Promise<OutSource> {
  const { service, t } = deps;
  const party = report === 'partyLedger';
  const page = (cursor?: string): Promise<LedgerResult> =>
    party
      ? service.partyLedger(filters as PartyLedgerFilters, {
          cursor,
          limit: PAGE,
          skipCount: true,
        })
      : service.generalLedger({
          filters: filters,
          cursor,
          limit: PAGE,
          skipCount: true,
        });
  const first = await page();
  const words = (kind: string, value: string | null): string =>
    value ? t(`accountingReports.${kind}.${value}`) : '';
  const columns: OutColumn[] = [
    column(t, 'postingDate', 'date', { width: 11 }),
    column(t, 'voucherNumber', 'text', { width: 14 }),
    column(t, 'voucherType', 'text', { width: 17 }),
    column(t, 'account', 'text', { width: 28 }),
    money(t, 'debit', 14),
    money(t, 'credit', 14),
    money(t, 'balance', 14),
    column(t, 'against', 'text', { width: 12 }),
    column(t, 'partyType', 'text', { width: 11, printHidden: true }),
    column(t, 'party', 'text', { width: 18 }),
    column(t, 'costCenter', 'text', { width: 14, printHidden: true }),
    column(t, 'dueDate', 'date', { width: 11, printHidden: true }),
    column(t, 'remarks', 'text', { width: 20 }),
    column(t, 'againstVoucher', 'text', { width: 14, printHidden: true }),
    column(t, 'billNo', 'text', { width: 12, printHidden: true }),
  ];
  const side = (
    label: string,
    value: { debit: number; credit: number },
    balance?: number,
  ): OutRow => ({
    kind: 'total',
    cells: {
      account: label,
      debit: value.debit,
      credit: value.credit,
      balance: balance ?? value.debit - value.credit,
    },
  });
  const rowOf = (row: LedgerRow): OutRow => ({
    cells: {
      postingDate: row.postingDate,
      voucherNumber: dash(row.voucherNumber ?? row.voucherNo),
      voucherType: voucherTypeName(deps, row.voucherType),
      account: names([row.accountNumber, row.accountName]),
      debit: row.debit,
      credit: row.credit,
      balance: row.balance,
      against: againstOf(row.against),
      partyType: words('partyTypes', row.partyType),
      party: dash(row.partyName ?? row.party),
      costCenter: dash(row.costCenterName),
      dueDate: row.dueDate,
      remarks: dash(row.remarks),
      againstVoucher: dash(row.againstVoucherNumber ?? row.againstVoucher),
      billNo: dash(row.billNo),
    },
  });
  async function* lines(): AsyncIterable<OutRow> {
    const groups = new Map<string, LedgerResult['groups'][number]>();
    let current: string | null = null;
    const close = function* (key: string | null): Iterable<OutRow> {
      const group = key ? groups.get(key) : undefined;
      if (!group) return;
      yield side(t('accountingReports.rows.total'), group.total);
      yield side(t('accountingReports.rows.closing'), group.closing);
    };
    if (first.groupBy === 'none' || first.groupBy === 'voucher')
      yield side(t('accountingReports.rows.opening'), first.summary!.opening);
    let result = first;
    for (;;) {
      for (const group of result.groups) groups.set(group.key, group);
      for (const row of result.rows) {
        if (row.group !== current) {
          yield* close(current);
          current = row.group;
          const group = row.group ? groups.get(row.group) : undefined;
          if (group) {
            yield {
              kind: 'group',
              cells: {
                account: party
                  ? dash(group.partyName ?? group.party)
                  : names([group.accountNumber, group.accountName]),
              },
            };
            yield side(t('accountingReports.rows.opening'), group.opening);
          }
        }
        yield rowOf(row);
      }
      if (!result.nextCursor) break;
      result = await page(result.nextCursor);
    }
    yield* close(current);
    const summary = first.summary!;
    yield side(t('accountingReports.rows.total'), summary.total);
    yield side(t('accountingReports.rows.closing'), summary.closing);
  }
  return {
    title: t(`accountingReports.reports.${report}`),
    tree: false,
    period: `${dayText(first.from)} - ${dayText(first.to)}`,
    columns,
    rows: lines,
  };
}

// ---------------------------------------------------------------------------------------------- trial balance

export async function trialSource(
  deps: BookDeps,
  filters: TrialBalanceInput,
): Promise<OutSource> {
  const { service, t } = deps;
  const result = await service.trialBalance(filters);
  const columns: OutColumn[] = [
    column(t, 'accountNumber'),
    column(t, 'accountName', 'text', { width: 44, tree: true }),
    money(t, 'openingDebit'),
    money(t, 'openingCredit'),
    money(t, 'periodDebit'),
    money(t, 'periodCredit'),
    money(t, 'closingDebit'),
    money(t, 'closingCredit'),
  ];
  async function* lines(): AsyncIterable<OutRow> {
    for (const row of result.rows)
      yield {
        indent: row.indent,
        kind: row.isGroup ? 'group' : 'row',
        cells: {
          accountNumber: dash(row.number),
          accountName: row.name,
          openingDebit: row.openingDebit,
          openingCredit: row.openingCredit,
          periodDebit: row.debit,
          periodCredit: row.credit,
          closingDebit: row.closingDebit,
          closingCredit: row.closingCredit,
        },
      };
    const total = result.total;
    yield {
      kind: 'total',
      cells: {
        accountName: t('accountingReports.rows.total'),
        openingDebit: total.openingDebit,
        openingCredit: total.openingCredit,
        periodDebit: total.debit,
        periodCredit: total.credit,
        closingDebit: total.closingDebit,
        closingCredit: total.closingCredit,
      },
    };
  }
  return {
    title: t('accountingReports.reports.trialBalance'),
    tree: true,
    period: `${dayText(result.from)} - ${dayText(result.to)}`,
    columns,
    rows: lines,
  };
}

// ---------------------------------------------------------------------------------------------- aging

const bucketColumns = (
  t: Translate,
  ranges: readonly number[],
): OutColumn[] => [
  money(t, 'notDue'),
  ...ranges.map((upper, index) => ({
    key: `bucket${index}`,
    label: `${index === 0 ? 0 : ranges[index - 1] + 1} - ${upper}`,
    type: 'money' as const,
  })),
  {
    key: `bucket${ranges.length}`,
    label: `${ranges[ranges.length - 1] + 1}+`,
    type: 'money' as const,
  },
];

const bucketCells = (
  notDue: number,
  buckets: readonly number[],
): Record<string, number> => {
  const cells: Record<string, number> = { notDue };
  buckets.forEach((value, index) => {
    cells[`bucket${index}`] = value;
  });
  return cells;
};

/** `in_party_currency` without exactly one party: the amounts are in several currencies (accounts_receivable.py:105). */
const mixedCurrencies = (filters: AgingFilters): boolean =>
  filters.inPartyCurrency === true && filters.parties?.length !== 1;

export async function agingSource(
  deps: BookDeps,
  report: 'agingDetail' | 'agingSummary',
  filters: AgingFilters,
): Promise<OutSource> {
  const { service, t } = deps;
  const title = t(`accountingReports.reports.${report}`);
  const slice = { unlimited: true, slice: filters.slice } as const;
  if (report === 'agingDetail') {
    const result = await service.agingDetail(filters, slice);
    return {
      title,
      tree: false,
      period: dayText(result.reportDate),
      columns: [
        column(t, 'postingDate', 'date'),
        column(t, 'party'),
        column(t, 'voucherType'),
        column(t, 'voucherNumber'),
        column(t, 'dueDate', 'date'),
        money(t, 'invoiced'),
        money(t, 'paid'),
        money(t, 'creditNote'),
        money(t, 'outstanding'),
        column(t, 'age', 'number'),
        ...bucketColumns(t, result.ranges),
        ...(filters.inPartyCurrency || filters.partyAccount
          ? [column(t, 'currency')]
          : []),
        column(t, 'costCenter'),
        ...(filters.showFuturePayments
          ? [
              column(t, 'futureRef'),
              money(t, 'futureAmount'),
              money(t, 'remainingBalance'),
            ]
          : []),
      ],
      async *rows() {
        for (const row of result.rows)
          yield {
            cells: {
              postingDate: row.postingDate,
              party: dash(row.partyName ?? row.party),
              voucherType: voucherTypeName(deps, row.voucherType),
              voucherNumber: dash(row.voucherNumber ?? row.voucherNo),
              dueDate: row.dueDate,
              invoiced: row.invoiced,
              paid: row.paid,
              creditNote: row.creditNote,
              outstanding: row.outstanding,
              age: row.age,
              ...bucketCells(row.notDue, row.buckets),
              currency: row.currency,
              costCenter: dash(row.costCenter),
              ...(filters.showFuturePayments
                ? {
                    futureRef: dash(row.futureRef),
                    futureAmount: row.futureAmount,
                    remainingBalance: row.remainingBalance,
                  }
                : {}),
            },
          };
        const totals = result.shownTotals;
        // accounts_receivable.py:105: amounts of several currencies are not added up, so no total row unless one party is picked.
        if (!mixedCurrencies(filters)) {
          yield {
            kind: 'total',
            cells: {
              party: t('accountingReports.rows.total'),
              invoiced: totals.invoiced,
              paid: totals.paid,
              creditNote: totals.creditNote,
              outstanding: totals.outstanding,
              ...bucketCells(totals.notDue, totals.buckets),
            },
          };
        }
      },
    };
  }
  const result = await service.agingSummary(filters, slice);
  return {
    title,
    tree: false,
    period: dayText(result.reportDate),
    columns: [
      column(t, 'party', 'text', { width: 32 }),
      money(t, 'advance'),
      money(t, 'invoiced'),
      money(t, 'paid'),
      money(t, 'creditNote'),
      money(t, 'outstanding'),
      ...bucketColumns(t, result.ranges),
      ...(filters.inPartyCurrency || filters.partyAccount
        ? [column(t, 'currency')]
        : []),
      money(t, 'creditLimit'),
      column(t, 'group'),
      column(t, 'territory'),
      money(t, 'glBalance'),
      money(t, 'difference'),
      ...(filters.showFuturePayments
        ? [money(t, 'futureAmount'), money(t, 'remainingBalance')]
        : []),
    ],
    async *rows() {
      for (const row of result.rows)
        yield {
          cells: {
            party: dash(row.partyName ?? row.party),
            advance: row.advance,
            invoiced: row.invoiced,
            paid: row.paid,
            creditNote: row.creditNote,
            outstanding: row.outstanding,
            ...bucketCells(row.notDue, row.buckets),
            currency: row.currency,
            creditLimit: row.creditLimit,
            group: dash(row.groupName),
            territory: dash(row.territoryName),
            glBalance: row.glBalance,
            difference: row.difference,
            ...(filters.showFuturePayments
              ? {
                  futureAmount: row.futureAmount,
                  remainingBalance: row.remainingBalance,
                }
              : {}),
          },
        };
      const totals = result.shownTotals;
      if (!mixedCurrencies(filters)) {
        yield {
          kind: 'total',
          cells: {
            party: t('accountingReports.rows.total'),
            invoiced: totals.invoiced,
            paid: totals.paid,
            creditNote: totals.creditNote,
            outstanding: totals.outstanding,
            ...bucketCells(totals.notDue, totals.buckets),
          },
        };
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------- tax statement

export async function taxSource(
  deps: BookDeps,
  filters: TaxStatementFilters,
): Promise<OutSource> {
  const { service, t } = deps;
  const result = await service.taxStatement(filters, { unlimited: true });
  return {
    title: `${t('accountingReports.reports.taxStatement')} - ${t(`accountingReports.kinds.${result.kind}`)}`,
    tree: false,
    period: `${dayText(result.from)} - ${dayText(result.to)}`,
    columns: [
      column(t, 'seq', 'number'),
      column(t, 'invoiceNumber'),
      column(t, 'invoiceDate', 'date'),
      column(t, 'partyName', 'text', { width: 32 }),
      column(t, 'taxId'),
      money(t, 'taxable'),
      money(t, 'tax'),
      column(t, 'note'),
    ],
    async *rows() {
      for (const group of RATE_GROUPS) {
        const rows = result.rows.filter((row) => row.group === group);
        const total = result.groups.find((item) => item.group === group)!;
        if (!rows.length) continue;
        yield {
          kind: 'group',
          cells: { invoiceNumber: t(`accountingReports.rateGroups.${group}`) },
        };
        for (const row of rows)
          yield {
            cells: {
              seq: row.seq,
              invoiceNumber: dash(row.invoiceNumber ?? row.invoiceId),
              invoiceDate: row.invoiceDate,
              partyName: dash(row.partyName),
              taxId: dash(row.taxId),
              taxable: row.taxable,
              tax: row.tax,
              note: dash(row.note),
            },
          };
        yield {
          kind: 'total',
          cells: {
            invoiceNumber: t('accountingReports.rows.subtotal'),
            taxable: total.taxable,
            tax: total.tax,
          },
        };
      }
      yield {
        kind: 'total',
        cells: {
          invoiceNumber: t('accountingReports.rows.total'),
          taxable: result.total.taxable,
          tax: result.total.tax,
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------------------------- ledger check

export async function checkSource(
  deps: BookDeps,
  filters: LedgerCheckFilters,
): Promise<OutSource> {
  const { service, t } = deps;
  const result = await service.ledgerCheck(filters, { unlimited: true });
  return {
    title: t('accountingReports.reports.ledgerCheck'),
    tree: false,
    columns: [
      column(t, 'account'),
      column(t, 'party', 'text', { width: 32 }),
      column(t, 'voucherType'),
      column(t, 'voucherNo'),
      column(t, 'againstVoucher'),
      money(t, 'glBalance'),
      money(t, 'paymentLedgerBalance'),
      money(t, 'difference'),
    ],
    async *rows() {
      for (const row of result.parties)
        yield {
          cells: {
            account: dash(row.accountNumber),
            party: dash(row.partyName ?? row.party),
            glBalance: row.glBalance,
            paymentLedgerBalance: row.paymentLedgerBalance,
            difference: row.difference,
          },
        };
      for (const row of result.vouchers)
        yield {
          cells: {
            account: dash(row.accountNumber),
            party: dash(row.partyName ?? row.party),
            voucherType: voucherTypeName(deps, row.voucherType),
            voucherNo: row.voucherNo,
            againstVoucher: row.againstVoucherNo,
            glBalance: row.glBalance,
            paymentLedgerBalance: row.paymentLedgerBalance,
          },
        };
    },
  };
}
