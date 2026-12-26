/** What the net debt already counts, said small beside it: returns not paid back, money paid ahead. */
export function owedNote(
  t: (key: string, options: { amount: string }) => string,
  balance: { readonly returned?: number; readonly advanced?: number },
  figure: (value: number) => string,
): string {
  return [
    balance.returned && balance.returned > 0
      ? t('shortForms.view.netReturns', { amount: figure(balance.returned) })
      : '',
    balance.advanced && balance.advanced > 0
      ? t('shortForms.view.netAhead', { amount: figure(balance.advanced) })
      : '',
  ]
    .filter(Boolean)
    .join(', ');
}
