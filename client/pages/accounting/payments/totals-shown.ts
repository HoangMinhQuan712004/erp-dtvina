/**
 * Which lines of a payment's totals card say something the head figure does not (docs/design/accounting-ui.md: a secondary
 * line shows only when it differs from the total). "Tổng đã phân bổ" equal to the amount paid and "Chênh lệch 0" repeat the
 * card's head, so they are left out; a transfer has neither.
 */
export function totalsShown({
  transfer,
  paid,
  allocated,
  difference,
}: {
  readonly transfer: boolean;
  readonly paid: number;
  readonly allocated: number;
  readonly difference: number;
}): { readonly allocated: boolean; readonly difference: boolean } {
  return {
    allocated: !transfer && allocated !== paid,
    difference: difference !== 0,
  };
}
