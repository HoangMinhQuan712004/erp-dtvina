/**
 * The conditions of the reconciliation tool beyond the party and its account (`payment_reconciliation.json`, "Filter on
 * Invoice" and "Filter on Payment"): the days, the amounts, the cost centre, the money account, the two numbers and the two
 * limits. They live on the URL (so a reload, a link and the saved filters keep them), as text, and make the query of
 * `GET /accounting/reconciliation/entries`.
 */
export interface ReconFilters {
  /** One range of posting days for both sides. */
  readonly from: string;
  readonly to: string;
  /** A range of its own for the invoices and for the payments; it wins over the shared one on its side. */
  readonly invoiceFrom: string;
  readonly invoiceTo: string;
  readonly paymentFrom: string;
  readonly paymentTo: string;
  readonly invoiceAbove: string;
  readonly invoiceBelow: string;
  readonly paymentAbove: string;
  readonly paymentBelow: string;
  readonly costCenter: string;
  readonly bankCash: string;
  readonly invoiceName: string;
  readonly paymentName: string;
  readonly invoiceLimit: string;
  readonly paymentLimit: string;
}

export const NO_FILTERS: ReconFilters = {
  from: '',
  to: '',
  invoiceFrom: '',
  invoiceTo: '',
  paymentFrom: '',
  paymentTo: '',
  invoiceAbove: '',
  invoiceBelow: '',
  paymentAbove: '',
  paymentBelow: '',
  costCenter: '',
  bankCash: '',
  invoiceName: '',
  paymentName: '',
  invoiceLimit: '',
  paymentLimit: '',
};

export const FILTER_KEYS = Object.keys(NO_FILTERS) as (keyof ReconFilters)[];

/** The filters as the URL holds them: a key per filter that is on. */
export function readFilters(params: URLSearchParams): ReconFilters {
  const next: Record<string, string> = {};
  for (const key of FILTER_KEYS) next[key] = params.get(key) ?? '';
  return next as unknown as ReconFilters;
}

const numberOf = (value: string): string | undefined =>
  value !== '' && Number.isFinite(Number(value)) ? value : undefined;
const limitOf = (value: string): string | undefined => {
  const parsed = Math.trunc(Number(value));
  return value !== '' && Number.isFinite(parsed) && parsed >= 1
    ? String(Math.min(parsed, 500))
    : undefined;
};

/** The query of `GET /accounting/reconciliation/entries` that these filters make. */
export function filtersQuery(filters: ReconFilters): Record<string, string> {
  const query: Record<string, string | undefined> = {
    fromInvoiceDate: filters.invoiceFrom || filters.from || undefined,
    toInvoiceDate: filters.invoiceTo || filters.to || undefined,
    fromPaymentDate: filters.paymentFrom || filters.from || undefined,
    toPaymentDate: filters.paymentTo || filters.to || undefined,
    costCenter: filters.costCenter || undefined,
    bankCashAccount: filters.bankCash || undefined,
    invoiceName: filters.invoiceName || undefined,
    paymentName: filters.paymentName || undefined,
    minimumInvoiceAmount: numberOf(filters.invoiceAbove),
    maximumInvoiceAmount: numberOf(filters.invoiceBelow),
    minimumPaymentAmount: numberOf(filters.paymentAbove),
    maximumPaymentAmount: numberOf(filters.paymentBelow),
    invoiceLimit: limitOf(filters.invoiceLimit),
    paymentLimit: limitOf(filters.paymentLimit),
  };
  return Object.fromEntries(
    Object.entries(query).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}

/** Whether any filter departs from what the tool opens with. */
export const isFiltered = (filters: ReconFilters): boolean =>
  FILTER_KEYS.some((key) => filters[key] !== '');
