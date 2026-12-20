import { DocumentError, type DocumentSaveCheck } from '../documents/service.js';

/**
 * The electronic invoice a sales invoice records by hand (docs/design/ban-hang-fields/dot-0-nen.md 4): nothing is connected to a
 * provider yet, so the seller types what the provider or the tax authority gave. Each rule below was read from the text of the law
 * (storage/legal-sources/mua-hang/) and names where:
 *
 * - NĐ254/2026 Điều 10 khoản 1 (nd254-2026.txt:214-222): the invoice carries its name, series and template code (a), its number (b),
 *   the time it is issued (g), the time it is signed (h) and the code of the tax authority (i).
 * - Template code (ký hiệu mẫu số): one digit from 1 to 9, `1` a VAT invoice and `2` a sales invoice (TT91/2026 Điều 4 khoản 1,
 *   tt91-2026.txt:42; Phụ lục I, tt91-2026.txt:310-318).
 * - Series (ký hiệu hóa đơn): six characters: `C` (with the tax authority's code) or `K`, the two last digits of the year, one of
 *   `T D L M N B G H X F` for the kind, then two letters the seller chooses (`YY` when it has no need) (tt91-2026.txt:43;
 *   Phụ lục I, tt91-2026.txt:320-334; examples `1C26TAA`, `2C26TBB` at :337-338).
 * - Number (số hóa đơn): Arabic digits, at most eight, from 1 (nd254-2026.txt:577), one run for each series and template code.
 * - Kind: original, or the one that adjusts or replaces a wrong one (TT91/2026 Điều 10 khoản 1 điểm b, tt91-2026.txt:150-157).
 *
 * Not found in the text and so not checked: the length and the shape of the tax authority's code. NĐ254/2026 says only that it
 * is made of a transaction number the tax system makes and a string it encodes (nd254-2026.txt:46); the figure 34 characters of
 * the earlier rules is not in the sources, so the box takes any text up to 64 characters ("cần xác minh").
 */
export const EINVOICE_STATUSES = [
  'none',
  'draft',
  'issued',
  'cancelled',
  'adjusted',
  'replaced',
] as const;
export const EINVOICE_KINDS = ['original', 'adjustment', 'replacement'] as const;
/** `vat`: the invoice shows the VAT; `plain`: it does not (a company that pays VAT directly). */
export const TAX_MODES = ['vat', 'plain'] as const;
export type TaxMode = (typeof TAX_MODES)[number];

const TEMPLATE_CODE = /^[1-9]$/u;
const SERIES = /^[CK]\d{2}[TDLMNBGHXF][A-Z]{2}$/u;
const NUMBER = /^\d{1,8}$/u;

export interface EinvoiceProblem {
  readonly field: string;
  readonly message: string;
}

const present = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

/** What is wrong with the electronic invoice boxes of a record, or nothing. */
export function einvoiceProblem(
  record: Readonly<Record<string, unknown>>,
): EinvoiceProblem | null {
  const template = record.einvoiceTemplateCode;
  const series = record.einvoiceSeries;
  const number = record.einvoiceNumber;
  if (present(template) && !TEMPLATE_CODE.test(template.trim()))
    return {
      field: 'einvoiceTemplateCode',
      message: 'The template code is one digit from 1 to 9.',
    };
  if (present(series) && !SERIES.test(series.trim()))
    return {
      field: 'einvoiceSeries',
      message:
        'The series is six characters: C or K, two digits of the year, one of T D L M N B G H X F, two letters.',
    };
  if (present(number) && (!NUMBER.test(number.trim()) || Number(number) < 1))
    return {
      field: 'einvoiceNumber',
      message: 'The number is made of at most eight digits and starts from 1.',
    };
  // One run of numbers belongs to one series of one template (nd254-2026.txt:577): a number alone could repeat.
  if (present(number) && !present(template))
    return {
      field: 'einvoiceTemplateCode',
      message: 'A number needs its template code.',
    };
  if (present(number) && !present(series))
    return {
      field: 'einvoiceSeries',
      message: 'A number needs its series.',
    };
  return null;
}

/** Runs on every save of a sales invoice; the other types pass. */
export const einvoiceSaveCheck: DocumentSaveCheck = {
  run: async ({ type, record }) => {
    if (type.key !== 'salesInvoice') return;
    const problem = einvoiceProblem(record);
    if (problem)
      throw new DocumentError('INVALID_VALUE', problem.message, problem.field);
  },
};
