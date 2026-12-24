/**
 * The name of one record's type. A payment is called by its side, "Phiếu chi" or "Phiếu thu", never the type that holds
 * both: the side is read from the number the person sees (the numbering's PC and PT patterns). Another number, and an
 * internal transfer, keep the type's own name.
 */
export const PAYMENT_TITLE = 'accounting.paymentEntry.title';

const SIDES: Readonly<Record<string, string>> = {
  PC: 'accounting.paymentEntry.payTitle',
  PT: 'accounting.paymentEntry.receiveTitle',
};

export function titleKeyFor(
  titleKey: string,
  number: string | null | undefined,
): string {
  if (titleKey !== PAYMENT_TITLE) return titleKey;
  return SIDES[/^(PC|PT)-/u.exec(number ?? '')?.[1] ?? ''] ?? titleKey;
}
