import { isUniqueConstraintViolation } from '@nocobase/db';

/**
 * What a unique violation of a document save is about, read from the error and not from its message text alone:
 * - `number`: the unique `(type, number)` of the registry (`uq_doc_registry_number`), a catalog's `code` (`uq_<table>_code`), or the
 *   one amendment of a document (`uq_doc_registry_amended_from`, two people amending the same document together);
 * - `name`: the unique `name` of a named catalog (`uq_<table>_name`);
 * - `einvoice`: the unique (template, series, number) of the electronic invoice of a sales invoice (`uq_sales_invoices_einvoice_number`);
 * - `other`: any other unique key, such as the id of an audit row or of a line. That is a fault of the server, not a number taken.
 */
export type UniqueTarget = 'number' | 'name' | 'einvoice' | 'other';

/** Everything the driver says about the key: PostgreSQL's `constraint`, SQLite's `UNIQUE constraint failed: table.column, …`. */
function evidenceOf(error: unknown): string[] {
  const found: string[] = [];
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const record = current as Record<string, unknown>;
    if (typeof record.constraint === 'string') found.push(record.constraint);
    if (typeof record.message === 'string') {
      const failed = /UNIQUE constraint failed: ([^\n]*)/u.exec(record.message);
      if (failed?.[1])
        found.push(...failed[1].split(',').map((part) => part.trim()));
    }
    current = record.cause ?? record.originalError;
  }
  return found;
}

export function uniqueTargetOf(error: unknown): UniqueTarget | undefined {
  if (!isUniqueConstraintViolation(error)) return undefined;
  const evidence = evidenceOf(error);
  const is = (constraint: RegExp, column: RegExp): boolean =>
    evidence.some((item) => constraint.test(item) || column.test(item));
  if (is(/^uq_sales_invoices_einvoice_number$/u, /^[\w]+\.einvoice_number$/u))
    return 'einvoice';
  if (is(/^uq_.*_name$/u, /^[\w]+\.name$/u)) return 'name';
  if (
    is(
      /^uq_doc_registry_(number|amended_from)$|^uq_.*_code$/u,
      /^doc_registry\.(type|number|amended_from)$|^[\w]+\.code$/u,
    )
  )
    return 'number';
  return 'other';
}
