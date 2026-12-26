/**
 * A stored day (`yyyy-mm-dd`, with or without a time after it) as the app writes every day, `dd/mm/yyyy`, at every width. A
 * view never shows the stored form (components.md, "Một ngày chỉ có một cách viết"); anything that is not a day comes back as
 * it is.
 */
export function dayText(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/u.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** A stored day and time (`yyyy-mm-ddThh:mm...`) as `dd/mm/yyyy hh:mm`; a value with no time is just the day. */
export function dayTimeText(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/u.exec(value);
  return match
    ? `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`
    : dayText(value);
}

/** The day of a moment on the reader's clock, `dd/mm/yyyy`. */
export function momentDay(value: string | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const two = (part: number) => String(part).padStart(2, '0');
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** A moment (a timestamp) on the reader's clock, `dd/mm/yyyy hh:mm`: the same one way every day is written. */
export function momentText(value: string | Date, seconds = false): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const two = (part: number) => String(part).padStart(2, '0');
  return `${momentDay(date)} ${two(date.getHours())}:${two(date.getMinutes())}${seconds ? `:${two(date.getSeconds())}` : ''}`;
}

/**
 * A word of time that stands inside a sentence ("Đổi hôm qua"): the browser's Vietnamese writes "Hôm qua" with a capital,
 * which is right only where it stands alone.
 */
export function midSentence(text: string): string {
  return text.charAt(0).toLocaleLowerCase() + text.slice(1);
}

/**
 * A day and month without the year, formatted by the browser: Vietnamese writes it "26-12" on its own, the app writes
 * "26/12" like every other day.
 */
export function slashed(formatted: string): string {
  return formatted.replace(/(?<![\d/-])(\d{2})-(\d{2})(?![\d-])/u, '$1/$2');
}
