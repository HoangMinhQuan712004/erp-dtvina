/** 0 to 4 from length and variety: a hint about the new password, never a rule that blocks it. */
export function passwordStrength(value: string): number {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[a-z]/u.test(value) && /[A-Z]/u.test(value)) score += 1;
  if (/\d/u.test(value) && /[^A-Za-z0-9]/u.test(value)) score += 1;
  return Math.min(4, score);
}
