/** Bảo lãnh ngân hàng (bank_guarantee.json, B17): a book of the letters a bank gave for a customer or took for a supplier. Posts nothing. */
export const GUARANTEE_KEY = 'bankGuarantee';
export const GUARANTEE_PATH = '/bank-guarantees';

/**
 * The cells the server takes. `endDate` is the server's (start date + validity - 1; the form shows what it will be), the bank account's
 * own details and the bank's SWIFT code are fetched into the form as ERPNext's `add_fetch` does and then saved with it.
 */
export const GUARANTEE_WRITTEN = [
  'bgType',
  'customer',
  'supplier',
  'project',
  'amount',
  'startDate',
  'validity',
  'bank',
  'bankAccount',
  'account',
  'bankAccountNo',
  'iban',
  'branchCode',
  'swiftNumber',
  'moreInformation',
  'bankGuaranteeNumber',
  'nameOfBeneficiary',
  'marginMoney',
  'charges',
  'fixedDepositNumber',
] as const;

/** The day the letter ends: `start_date + validity - 1` as the server works it out (an empty text when either is missing). */
export function endDateOf(
  start: string | undefined,
  validity: string | undefined,
): string {
  const days = Number(validity ?? '');
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(start ?? '');
  if (!match || !Number.isFinite(days) || days <= 0) return '';
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + days - 1);
  return date.toISOString().slice(0, 10);
}
