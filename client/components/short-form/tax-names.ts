import {
  isBlankLine,
  type LineDraft,
} from '../../pages/catalogs/form-model.js';

/** "Thuế GTGT 8%" reads "8%" where the column or the total already says "Thuế" (mock hoa-don-ban). Other names stay. */
export function shortTaxName(name: string): string {
  // "10 %" stays on one line in a narrow column.
  return name
    .replace(/^Thuế GTGT (?:được khấu trừ )?(?=\d)/, '')
    .replace(/ %/g, '\u00a0%');
}
/**
 * What the VAT box of a totals strip says for the chosen template: a template named by its rate ("10%") must not stand
 * beside lines taxed at another one (a line's own item tax template wins over the document's). `details` are the worked
 * out rows, one per line and tax. Undefined: the template is not named by a rate, or nothing is worked out yet, so the
 * box keeps the template's name. Display only, no line's tax changes.
 */
export function appliedTaxName(
  name: string,
  details: readonly { readonly itemRow: unknown; readonly rate: unknown }[],
  words: { readonly rate: (rate: string) => string; readonly byLine: string },
): string | undefined {
  if (!/^\d+([.,]\d+)?\s?%$/u.test(shortTaxName(name))) return undefined;
  const lines = new Map<string, number>();
  for (const detail of details) {
    const line = String(detail.itemRow);
    lines.set(line, (lines.get(line) ?? 0) + Number(String(detail.rate)));
  }
  const rates = [...new Set([...lines.values()].map((rate) => +rate.toFixed(4)))];
  if (!rates.length || rates.some(Number.isNaN)) return undefined;
  return rates.length > 1
    ? words.byLine
    : words.rate(`${String(rates[0]).replace('.', ',')}%`);
}
/**
 * What the empty VAT box says when no template is chosen but the lines carry their own tax: one level on every line, or
 * "by line". Undefined while no line has any tax, so the box keeps "Chưa chọn thuế" (#190). Display only, nothing is
 * written to the document. `lineCount` is the lines the calculation was given: blank ones do not count.
 */
export function lineTaxName(
  details: readonly { readonly itemRow: unknown; readonly rate: unknown }[],
  lineCount: number,
  words: { readonly rate: (rate: string) => string; readonly byLine: string },
): string | undefined {
  const lines = new Map<string, number>();
  for (const detail of details) {
    const line = String(detail.itemRow);
    lines.set(line, (lines.get(line) ?? 0) + Number(String(detail.rate)));
  }
  if (!lines.size) return undefined;
  const rates = [...new Set([...lines.values()].map((rate) => +rate.toFixed(4)))];
  if (rates.some(Number.isNaN)) return undefined;
  return rates.length > 1 || lines.size < lineCount
    ? words.byLine
    : words.rate(`${String(rates[0]).replace('.', ',')}%`);
}
/** The rate a line is taxed at now (its own level or the document's template), "" while none is worked out. */
export function lineRateText(
  items: readonly LineDraft[],
  details: readonly { readonly itemRow: unknown; readonly rate: unknown }[],
  key: string,
): string {
  const given = items.filter((row) => !isBlankLine(row));
  const at = String(given.findIndex((row) => row.key === key) + 1);
  const rates = details.filter((detail) => String(detail.itemRow) === at);
  if (!rates.length) return '';
  const sum = rates.reduce((total, detail) => total + Number(detail.rate), 0);
  return Number.isNaN(sum) ? '' : `${String(+sum.toFixed(4)).replace('.', ',')}%`;
}

/** In a narrow cell the words every supplier starts with are dropped; the whole name stays on hover. */
export function shortCompanyName(name: string): string {
  return name.replace(/^(?:Công ty|Cty)\s+(?:TNHH(?:\s+(?:MTV|một thành viên))?|CP|Cổ phần)\s+/iu, '');
}
