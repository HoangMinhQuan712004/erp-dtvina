/** "30, 60, 90, 120": whole numbers above zero, each larger than the one before. */
export function ageingRangeIsValid(text: string): boolean {
  const parts = text.split(',').map((part) => part.trim());
  if (!parts.length || parts.some((part) => !/^[1-9]\d{0,5}$/u.test(part)))
    return false;
  const numbers = parts.map(Number);
  return numbers.every((n, index) => index === 0 || n > numbers[index - 1]);
}
