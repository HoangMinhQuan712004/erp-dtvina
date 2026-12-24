const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** What a record is called in a notice: its name, else its number or code. */
export const recordName = (record: Readonly<Record<string, unknown>>): string =>
  text(record.name) || text(record.number) || text(record.code);

/** The number a document carries or the code a catalog record carries. */
export const recordCode = (record: Readonly<Record<string, unknown>>): string =>
  text(record.number) || text(record.code);
