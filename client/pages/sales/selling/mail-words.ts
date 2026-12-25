import { momentDay } from '#lib/day-text';

/** A letter of a quotation as the record page's bundle lists it (`server/sales/quotation-mails.ts`). */
export interface QuotationMail {
  readonly id: string;
  readonly direction: 'out' | 'in';
  readonly status: 'sending' | 'sent' | 'failed' | 'received' | 'auto';
  readonly error: string | null;
  readonly at: string;
  readonly address: string;
  readonly name: string | null;
  readonly senderName: string | null;
  readonly replyTo: string | null;
  readonly unread: boolean;
  readonly preview: string | null;
}

const two = (value: number): string => String(value).padStart(2, '0');

export const mailClock = (at: string): string => {
  const date = new Date(at);
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
};

export const mailDay = (at: string): string => momentDay(at);

/** "25/12": the day and month alone, as the tabs and the list write it. */
export const mailShortDay = (at: string): string =>
  mailDay(at).replace(/[./-]\d{4}$/u, '');

export const mailsOf = (
  extras: Readonly<Record<string, unknown>> | undefined,
): readonly QuotationMail[] =>
  (extras?.mails as readonly QuotationMail[] | undefined) ?? [];
