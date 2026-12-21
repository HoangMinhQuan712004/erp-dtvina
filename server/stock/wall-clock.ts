/**
 * An instant as the `datetime` columns hold it: the host's wall clock, `YYYY-MM-DDTHH:mm:ss.SSS`, exactly as the
 * Repository writes a `Date` (`renderTemporal` in `@nocobase/db`). Raw inserts of the stock core used the UTC reading
 * instead, so on a host at +07 a new lot or serial said "7 giờ trước" in its list (qt-mold trial run, item 15).
 */
export function wallClock(date: Date = new Date()): string {
  const pad = (part: number, size = 2) => String(part).padStart(size, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
  );
}
