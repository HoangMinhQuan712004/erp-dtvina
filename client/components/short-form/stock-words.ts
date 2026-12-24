/** The same two figures as words, for the line under a name on a phone ("tồn 6.500, thiếu 3.500", red when short). */
export function stockWords(
  t: (key: string, options?: Record<string, unknown>) => string,
  language: string,
  stock: { readonly onHand: number; readonly qty: number; readonly short: number },
): { readonly text: string; readonly tone?: 'danger' } {
  const figure = (value: number): string =>
    new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(value);
  const low = (words: string): string =>
    words.charAt(0).toLocaleLowerCase(language) + words.slice(1);
  const held = low(t('shortForms.request.held', { qty: figure(stock.onHand) }));
  return stock.short > 0
    ? {
        text: `${held}, ${low(t('shortForms.request.lacks', { qty: figure(stock.short) }))}`,
        tone: 'danger',
      }
    : {
        text: `${held}, ${low(t('shortForms.request.stays', { qty: figure(Math.max(stock.onHand - stock.qty, 0)) }))}`,
      };
}
