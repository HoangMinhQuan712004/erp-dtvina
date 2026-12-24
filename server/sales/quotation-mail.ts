import type { Translate } from '../excel/service.js';
import type { ScenarioSpec } from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

/**
 * The words of the letter that sends a quotation to a customer: System settings › Thông báo keeps them and their switch
 * (the same way as the request for quotation, `purchasing/rfq-mail.ts`).
 */

/** The kind of notice in System settings › Thông báo. */
export const QUOTATION_SCENARIO = 'erp2.sales.quotation';

const words = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key: `salesDocs.quotationMailTemplates.${key}`,
  defaultValue,
});

/** The variables of the letter, each already written the way the reader reads it; an absent one is empty. */
export interface QuotationLetterValues {
  readonly number: string;
  readonly company: string;
  readonly customer: string;
  readonly date: string;
  readonly total: string;
  /** Whether the total holds value added tax, said after it. */
  readonly taxed: boolean;
  readonly validTill: string;
  readonly sender: string;
}

/** A day of `yyyy-mm-dd` as the letter's language writes it. */
function dayWords(day: string | null, language: string): string {
  if (!day) return '';
  return new Intl.DateTimeFormat(language === 'en-US' ? 'en-GB' : language, {
    day: '2-digit',
    month: language === 'en-US' ? 'long' : '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

function moneyWords(value: unknown, currency: string, language: string): string {
  if (value === undefined || value === null || value === '') return '';
  const digits = currency === 'VND' ? 0 : 2;
  const amount = new Intl.NumberFormat(language, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(value));
  return `${amount} ${currency === 'VND' && language === 'vi-VN' ? 'đ' : currency}`;
}

export function quotationLetterValues(input: {
  readonly number: string;
  readonly company: string;
  readonly customer: string;
  readonly date: string | null;
  readonly validTill: string | null;
  readonly currency: string;
  readonly total: unknown;
  readonly tax: unknown;
  readonly sender: string;
  readonly language: string;
}): QuotationLetterValues {
  return {
    number: input.number,
    company: input.company,
    customer: input.customer,
    date: dayWords(input.date, input.language),
    total: moneyWords(input.total, input.currency, input.language),
    taxed: Number(input.tax ?? 0) !== 0,
    validTill: dayWords(input.validTill, input.language),
    sender: input.sender,
  };
}

/** Stands for a value the quotation does not have: the line that names it is left out of the letter. */
const ABSENT = '\u2063';

export function renderQuotationMail(
  values: QuotationLetterValues,
  t: Translate,
): { subject: string; body: string } {
  const { taxed, ...words } = values;
  const vars = {
    ...words,
    date: words.date || ABSENT,
    total: words.total || ABSENT,
    validTill: words.validTill || ABSENT,
    sender: words.sender || ABSENT,
    taxNote: taxed ? t('salesDocs.quotationMail.taxIncluded') : '',
  };
  const body = t('salesDocs.quotationMail.body', vars)
    .split('\n')
    .filter((line) => !line.includes(ABSENT))
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n');
  return {
    subject: t('salesDocs.quotationMail.subject', vars).replaceAll(ABSENT, ''),
    body,
  };
}

export function quotationScenarios(): ScenarioSpec[] {
  const sample = {
    number: 'BG-2026-00012',
    company: 'Công ty Mẫu',
    customer: 'Công ty TNHH Minh Long',
    date: '01/12/2026',
    total: '21.831.120 đ',
    taxNote: ', đã bao gồm thuế GTGT',
    validTill: '31/12/2026',
    sender: 'Nguyễn Văn An',
  };
  return [
    {
      id: QUOTATION_SCENARIO,
      group: 'record',
      category: words('category', 'Sales'),
      name: words('name', 'Quotation'),
      trigger: words('trigger', 'A person sends an open quotation to the customer'),
      recipients: words('recipients', 'The addresses chosen in the send box'),
      channels: ['email'],
      content: {
        titleKey: 'salesDocs.quotationMail.subject',
        bodyKey: 'salesDocs.quotationMail.body',
        variables: (
          Object.keys(sample) as (keyof typeof sample)[]
        ).map((name) => ({
          name,
          description: words(`variables.${name}`, name),
          sample: sample[name],
        })),
        appended: [],
        sample: (t) => {
          const { taxNote, ...own } = sample;
          const letter = renderQuotationMail({ ...own, taxed: taxNote !== '' }, t);
          return { title: letter.subject, body: letter.body };
        },
      },
    } satisfies ScenarioSpec,
  ];
}
