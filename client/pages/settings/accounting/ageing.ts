/** "30, 60, 90, 120": whole numbers of days; the order is the person's (ERPNext checks nothing, `accounts_receivable.py:65`). */
export function ageingRangeIsValid(text: string): boolean {
  const parts = text.split(',').map((part) => part.trim());
  return parts.length > 0 && parts.every((part) => /^\d{1,6}$/u.test(part));
}
