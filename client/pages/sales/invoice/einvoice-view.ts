const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * A moment of the e-invoice group as "dd/MM/yyyy HH:mm" in the machine's own time (owner mock: "05/12/2026 14:02"). The server
 * keeps ISO text; a date alone ("2026-12-05") shows without the clock, and text that is no date is returned as it is.
 */
export function formatEinvoiceMoment(value: string): string {
  const text = value.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(text);
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/u.test(text)) return value;
  const moment = new Date(text.replace(' ', 'T'));
  if (Number.isNaN(moment.getTime())) return value;
  return `${pad(moment.getDate())}/${pad(moment.getMonth() + 1)}/${moment.getFullYear()} ${pad(moment.getHours())}:${pad(moment.getMinutes())}`;
}

/** The keys of the e-invoice group that hold a moment. */
export const EINVOICE_MOMENTS: ReadonlySet<string> = new Set([
  'einvoiceIssuedAt',
  'einvoiceSignedAt',
]);
