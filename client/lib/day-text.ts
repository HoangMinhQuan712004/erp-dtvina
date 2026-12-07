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
