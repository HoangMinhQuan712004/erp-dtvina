import { relativeTime } from '#extensions/nocobase-inbox/model';

/** "10:03 11/12", the hour first, in the viewer's own time zone (never UTC without saying so). */
export function clockText(
  iso: string | undefined | null,
  locale: string,
): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}`;
}

/** "2 giờ trước" for a past time. */
export function agoText(
  iso: string | undefined | null,
  locale: string,
  now: number = Date.now(),
): string {
  return iso ? relativeTime(iso, locale, now) : '';
}

/** Whole days from now to `iso` (negative once past); undefined for no date. */
export function daysUntil(
  iso: string | undefined | null,
  now: number = Date.now(),
): number | undefined {
  if (!iso) return undefined;
  const at = new Date(iso).getTime();
  return Number.isNaN(at) ? undefined : Math.ceil((at - now) / 86_400_000);
}

/** A byte count the way a person reads it: "9,7 GB". */
export function bytesText(bytes: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index++;
  }
  const digits = index === 0 || value >= 100 ? 0 : 1;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value)} ${units[index]}`;
}
