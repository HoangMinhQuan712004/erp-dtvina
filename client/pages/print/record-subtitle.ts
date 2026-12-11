export interface Row {
  readonly id: string;
  readonly number?: string | null;
  readonly name?: string | null;
  readonly [field: string]: unknown;
}

/** The date a document is about, as `dd/MM/yyyy`; the first of these fields that holds one. */
const DATE_FIELDS = [
  'postingDate',
  'transactionDate',
  'date',
  'invoiceDate',
  'createdAt',
] as const;
/** The name of the other side of the document: the customer, the supplier, the party. */
const PARTY_FIELDS = [
  'customerName',
  'supplierName',
  'partyName',
  'employeeName',
  'companyName',
  'name',
  'title',
] as const;

/** "04/12/2026, Khách hàng": the line under a document's number, so a person can tell the documents apart. */
export function recordSubtitle(row: Row): string {
  const text = (value: unknown): string =>
    typeof value === 'string' ? value.trim() : '';
  const raw = DATE_FIELDS.map((field) => text(row[field])).find(Boolean) ?? '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})/u.exec(raw);
  const date = iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : '';
  const party =
    PARTY_FIELDS.map((field) => text(row[field])).find(Boolean) ??
    Object.keys(row)
      .filter((key) => key.endsWith('Name') && !key.endsWith('ByName'))
      .map((key) => text(row[key]))
      .find(Boolean) ??
    '';
  return [date, party].filter(Boolean).join(', ');
}
