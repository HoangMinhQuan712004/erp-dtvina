import { dayText } from '#lib/day-text';

import { tt99Body, type EngineColumn, type FinancialFilters } from './model.js';

/** The interim statements of Thông tư 99 (`server/accounting/financial/interim.ts`): full and condensed. */
export function interimFormOf(
  framework: 'tt99' | 'tt133',
  form: string,
): string | undefined {
  // Circular 133 also has a B01a and a B01b; they are annual forms.
  return framework === 'tt99' && /^b0[123][ab]$/u.test(form) ? form : undefined;
}

export const quarterOfToday = (): number =>
  Math.floor(new Date().getMonth() / 3) + 1;

/** The filters of a request: the choice of the quarter, and the screen's filters that are not about the period. */
export function interimBody(
  filters: FinancialFilters,
  choice: {
    readonly form: string;
    readonly quarter: number;
    readonly fiscalYear: string;
  },
): Record<string, unknown> {
  const { asAt: _asAt, ...rest } = tt99Body(filters, 'b01');
  return { ...rest, interim: choice };
}

/**
 * The heading of a column: the form's own name for it. B01 has the day under it; the others have four or two columns, so their head
 * is one short line ("Quý II năm nay", "Luỹ kế năm trước") and the days are only in the exported file.
 */
export function interimHeading(
  t: (key: string, values?: Record<string, unknown>) => string,
  interim: { readonly form: string; readonly quarter: number },
  column: EngineColumn,
): { readonly title: string; readonly sub: string; readonly text: string } {
  const main = column.role === 'main';
  if (interim.form.startsWith('b01')) {
    const title = t(`financial.interim.${main ? 'closing' : 'opening'}`);
    const sub = dayText(column.to);
    return { title, sub, text: `${title} ${sub}` };
  }
  // B03a has the year to date only; the other forms have the quarter first, then the year to date (`ytd…`).
  const cumulative = interim.form === 'b03a' || column.key.startsWith('ytd');
  const title = t(
    `financial.interim.${cumulative ? 'cumulative' : 'quarter'}${main ? 'This' : 'Last'}`,
    { quarter: ['I', 'II', 'III', 'IV'][interim.quarter - 1] },
  );
  return {
    title,
    sub: '',
    text: `${title} (${dayText(column.from)} – ${dayText(column.to)})`,
  };
}
