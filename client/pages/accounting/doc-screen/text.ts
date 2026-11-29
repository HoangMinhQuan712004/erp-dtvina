/** A server value as text: a string or a number is itself, anything else is the fallback. */
export const textOf = (value: unknown, fallback = ''): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : fallback;
