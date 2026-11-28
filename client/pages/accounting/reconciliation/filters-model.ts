/**
 * The filters of the reconciliation tool beyond the party and its account (`payment_reconciliation.json`, "Filter on
 * Invoice" and "Filter on Payment"), and the query they make.
 */
export interface ExtraFilters {
  readonly costCenter: string;
  readonly bankCash: string;
  readonly invoiceName: string;
  readonly paymentName: string;
  readonly invoiceAbove: string;
  readonly invoiceBelow: string;
  readonly paymentAbove: string;
  readonly paymentBelow: string;
  readonly invoiceLimit: string;
  readonly paymentLimit: string;
}

export const NO_EXTRA: ExtraFilters = {
  costCenter: '',
  bankCash: '',
  invoiceName: '',
  paymentName: '',
  invoiceAbove: '',
  invoiceBelow: '',
  paymentAbove: '',
  paymentBelow: '',
  invoiceLimit: '',
  paymentLimit: '',
};

const numberOf = (value: string): string | undefined =>
  value !== '' && Number.isFinite(Number(value)) ? value : undefined;
const limitOf = (value: string): string | undefined => {
  const parsed = Math.trunc(Number(value));
  return value !== '' && Number.isFinite(parsed) && parsed >= 1
    ? String(Math.min(parsed, 500))
    : undefined;
};

/** The query of `GET /accounting/reconciliation/entries` that these filters make. */
export function extraQuery(extra: ExtraFilters): Record<string, string> {
  const query: Record<string, string | undefined> = {
    costCenter: extra.costCenter || undefined,
    bankCashAccount: extra.bankCash || undefined,
    invoiceName: extra.invoiceName || undefined,
    paymentName: extra.paymentName || undefined,
    minimumInvoiceAmount: numberOf(extra.invoiceAbove),
    maximumInvoiceAmount: numberOf(extra.invoiceBelow),
    minimumPaymentAmount: numberOf(extra.paymentAbove),
    maximumPaymentAmount: numberOf(extra.paymentBelow),
    invoiceLimit: limitOf(extra.invoiceLimit),
    paymentLimit: limitOf(extra.paymentLimit),
  };
  return Object.fromEntries(
    Object.entries(query).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
}
