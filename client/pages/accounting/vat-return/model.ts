import { companyDate } from '#lib/company-day';
/**
 * The 01/GTGT screen's model (docs/design/accounting-fields/gd2-bao-cao.md, 7): the shapes `POST /api/accounting/reports/vatReturn`
 * answers with, the form's rows (the order and pairing of the indicators on the form), the period on the URL and the body of a request.
 */

export type PeriodKind = 'month' | 'quarter';
export type Section = 'A' | 'B' | 'C' | 'D' | 'E';
export type Source = 'computed' | 'manual' | 'previous' | 'derived';

export interface VatIndicator {
  readonly key: string;
  readonly code: string;
  readonly section: Section;
  readonly label: string;
  readonly computed: number | null;
  readonly adjustment: number;
  readonly reason: string | null;
  readonly value: number;
  readonly source: Source;
}

export interface VatReconciliation {
  readonly key: 'outputTax' | 'inputTax' | 'revenue';
  readonly report: number;
  readonly ledger: number;
  readonly difference: number;
  readonly accounts: readonly string[];
  readonly accountIds: readonly string[];
}

export interface VatWarning {
  readonly code: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface VatReturnResult {
  readonly kind: 'vatReturn';
  readonly periodKind: PeriodKind;
  readonly year: number;
  readonly period: number;
  readonly amendment: number;
  readonly from: string;
  readonly to: string;
  readonly indicators: readonly VatIndicator[];
  readonly reconciliation: readonly VatReconciliation[];
  readonly blockers: readonly VatWarning[];
  readonly warnings: readonly VatWarning[];
  readonly review: {
    readonly note: string;
    readonly items: readonly { key: string; why: string }[];
  };
  readonly finalized: {
    readonly id: string;
    readonly at: string;
    readonly by: string | null;
  } | null;
  readonly base: {
    readonly id: string;
    readonly amendment: number;
    readonly indicators: Readonly<Record<string, number>>;
    readonly delta43: number;
  } | null;
  /** The group figures the "not deducted" line and the 8 % reminder read. */
  readonly sales: { readonly groups: Readonly<Record<string, { readonly invoices: number }>> };
}

export interface VatManual {
  readonly entries: Readonly<Record<string, number>>;
  readonly adjustments: Readonly<
    Record<string, { readonly amount: number; readonly reason: string }>
  >;
}

export const NO_MANUAL: VatManual = { entries: {}, adjustments: {} };

/** The indicators the person types by hand, with no source behind them (22 only when there is no return before). */
export const ENTRY_KEYS: ReadonlySet<string> = new Set([
  '22',
  '32b',
  '37',
  '38',
  '39a',
  '40b',
  '42',
]);

/** The indicators that come from the invoices and may be adjusted, with a reason. */
export const ADJUSTABLE_KEYS: ReadonlySet<string> = new Set([
  '23',
  '24',
  '23a',
  '24a',
  '25',
  '26',
  '29',
  '30',
  '31',
  '32',
  '32a',
  '33',
  '34a',
]);

/** A row of the form: one indicator, or a pair (a value and its tax) the form puts side by side. */
export interface FormRow {
  readonly section: Section;
  /** The key of the indicator that holds the row's value column. */
  readonly value: string | null;
  /** The key of the indicator that holds the row's tax column. */
  readonly tax: string | null;
  /** Rows that sum others are drawn bold on a tint. */
  readonly total?: boolean;
  /** Under another row: "trong đó". */
  readonly nested?: boolean;
  /** The rate groups the row opens in the invoice list by VAT rate. */
  readonly drill?: {
    readonly kind: 'sales' | 'purchase';
    readonly groups: readonly string[];
    /** Only the lines whose tax may be deducted ([25]). */
    readonly deductibleOnly?: boolean;
  };
}

const PURCHASE_TAXED = ['rate0', 'rate5', 'rate8', 'rate10', 'other'];

/** The form's rows in the order of the 01/GTGT, the sections A to E. */
export const FORM_ROWS: readonly FormRow[] = [
  { section: 'A', value: '21', tax: null },
  { section: 'B', value: '22', tax: null },
  {
    section: 'C',
    value: '23',
    tax: '24',
    drill: { kind: 'purchase', groups: PURCHASE_TAXED },
  },
  { section: 'C', value: '23a', tax: '24a', nested: true },
  {
    section: 'C',
    value: null,
    tax: '25',
    total: true,
    drill: { kind: 'purchase', groups: PURCHASE_TAXED, deductibleOnly: true },
  },
  {
    section: 'D',
    value: '26',
    tax: null,
    drill: { kind: 'sales', groups: ['exempt'] },
  },
  { section: 'D', value: '27', tax: '28', total: true },
  {
    section: 'D',
    value: '29',
    tax: null,
    nested: true,
    drill: { kind: 'sales', groups: ['rate0'] },
  },
  {
    section: 'D',
    value: '30',
    tax: '31',
    nested: true,
    drill: { kind: 'sales', groups: ['rate5'] },
  },
  {
    section: 'D',
    value: '32',
    tax: '33',
    nested: true,
    drill: { kind: 'sales', groups: ['rate10', 'rate8'] },
  },
  {
    section: 'D',
    value: '32a',
    tax: null,
    nested: true,
    drill: { kind: 'sales', groups: ['notDeclared'] },
  },
  { section: 'D', value: '32b', tax: null, nested: true },
  {
    section: 'D',
    value: '34a',
    tax: null,
    drill: { kind: 'sales', groups: ['outOfScope'] },
  },
  { section: 'D', value: '34', tax: '35', total: true },
  { section: 'E', value: null, tax: '36', total: true },
  { section: 'E', value: null, tax: '37' },
  { section: 'E', value: null, tax: '38' },
  { section: 'E', value: null, tax: '39a' },
  { section: 'E', value: null, tax: '40a' },
  { section: 'E', value: null, tax: '40b' },
  { section: 'E', value: null, tax: '40', total: true },
  { section: 'E', value: null, tax: '41' },
  { section: 'E', value: null, tax: '42' },
  { section: 'E', value: null, tax: '43', total: true },
];

/** The indicators of the figures strip: [34], [35], [25], [36], then [40] to pay or [41] left to deduct. */
export function stripKeys(byKey: ReadonlyMap<string, VatIndicator>): string[] {
  const toPay = (byKey.get('40')?.value ?? 0) > 0;
  const left = (byKey.get('41')?.value ?? 0) > 0;
  return ['34', '35', '25', '36', left && !toPay ? '41' : '40'];
}

// ---- The period on the URL --------------------------------------------------------------------------------------------

export interface Period {
  readonly kind: PeriodKind;
  readonly year: number;
  /** 1 to 12 for a month, 1 to 4 for a quarter. */
  readonly period: number;
}

/** `2026-11` for a month and `2026-Q4` for a quarter; this is what the URL and the period select carry. */
export function periodKey(period: Period): string {
  return period.kind === 'month'
    ? `${period.year}-${String(period.period).padStart(2, '0')}`
    : `${period.year}-Q${period.period}`;
}

export function readPeriod(
  params: URLSearchParams,
  now: Date = companyDate(),
): Period {
  const kind: PeriodKind = params.get('periodKind') === 'quarter' ? 'quarter' : 'month';
  const raw = params.get('period') ?? '';
  const match =
    kind === 'month' ? /^(\d{4})-(\d{2})$/u.exec(raw) : /^(\d{4})-Q([1-4])$/u.exec(raw);
  if (match) {
    const period = Number(match[2]);
    if (period >= 1 && period <= (kind === 'month' ? 12 : 4))
      return { kind, year: Number(match[1]), period };
  }
  // The default is the period before the one of today: the one that is due.
  if (kind === 'month') {
    const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { kind, year: last.getFullYear(), period: last.getMonth() + 1 };
  }
  const index = Math.floor(now.getMonth() / 3) - 1;
  return index < 0
    ? { kind, year: now.getFullYear() - 1, period: 4 }
    : { kind, year: now.getFullYear(), period: index + 1 };
}

/** The periods the select offers, the newest first: three years back from the year of today. */
export function periodChoices(kind: PeriodKind, now: Date = companyDate()): readonly Period[] {
  const out: Period[] = [];
  for (let year = now.getFullYear(); year >= now.getFullYear() - 3; year -= 1)
    for (let period = kind === 'month' ? 12 : 4; period >= 1; period -= 1)
      out.push({ kind, year, period });
  return out;
}

export function amendmentOf(params: URLSearchParams): number {
  const value = Number(params.get('amendment'));
  return Number.isInteger(value) && value >= 0 && value <= 20 ? value : 0;
}

export function vatBody(input: {
  readonly period: Period;
  readonly amendment: number;
  readonly costCenters: readonly string[];
  readonly manual: VatManual;
}): Record<string, unknown> {
  const { entries, adjustments } = input.manual;
  return {
    periodKind: input.period.kind,
    year: input.period.year,
    period: input.period.period,
    amendment: input.amendment,
    ...(input.costCenters.length ? { costCenters: input.costCenters } : {}),
    ...(Object.keys(entries).length || Object.keys(adjustments).length
      ? { manual: { entries, adjustments } }
      : {}),
  };
}

/** Whether a warning of the server is the 8 % reminder or the other kinds the screen words one by one. */
export const WARNING_KEYS: Readonly<Record<string, string>> = {
  ACCOUNTING_VAT_RETURN_NO_PREVIOUS: 'noPrevious',
  ACCOUNTING_VAT_RETURN_RATE_8: 'rate8',
  ACCOUNTING_VAT_RETURN_LEDGER_DIFFERENCE: 'ledgerDifference',
};

/** The ledger check a key stands for: the accounts, the side and the figure of the form. */
export const RECONCILIATION_FIGURE: Readonly<Record<VatReconciliation['key'], string>> = {
  outputTax: '35',
  inputTax: '25',
  revenue: '34',
};

/** What the person typed that the form's rule refuses, to say it at the cell before the server does. */
export function entryProblem(
  key: string,
  amount: number,
  byKey: ReadonlyMap<string, VatIndicator>,
): 'negative' | 'above40a' | 'above41' | null {
  if (!(amount >= 0)) return 'negative';
  if (key === '40b' && amount > (byKey.get('40a')?.value ?? 0)) return 'above40a';
  if (key === '42' && amount > (byKey.get('41')?.value ?? 0)) return 'above41';
  return null;
}
