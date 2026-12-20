const DAY = 86_400_000;

/** Whole days between two `YYYY-MM-DD` dates (never below zero). */
export function daysSince(date: string, today: string): number {
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY,
  );
  return Number.isFinite(days) ? Math.max(days, 0) : 0;
}
