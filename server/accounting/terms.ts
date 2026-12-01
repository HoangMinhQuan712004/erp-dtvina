import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from './errors.js';
import { flag, text } from './records.js';

/**
 * Terms and Conditions (setup/doctype/terms_and_conditions). The text is a Jinja template in ERPNext, rendered with the document
 * (`get_terms_and_conditions`, terms_and_conditions.py:42). The app has no Jinja engine, so a template holds `{{ name }}` places and
 * nothing else: the document's field names as ERPNext writes them (`customer_name`, `posting_date`), each replaced by the value, and a
 * name the document has not left as it is (Jinja's `DebugUndefined`). A `{% … %}` statement or a comment is refused when the template is
 * saved, so no template says what the app cannot do.
 */

/** The reason a template cannot be kept, or undefined. */
export function termsTemplateProblem(template: string | null | undefined): string | undefined {
  if (!template) return undefined;
  // terms_and_conditions.py:49 "Illegal template": an attribute that begins with two underscores reaches into the engine.
  if (template.includes('.__')) return 'Illegal template';
  if (/\{%|%\}|\{#|#\}/u.test(template))
    return 'Only {{ field }} places are supported: statements such as {% if %} are not.';
  const opens = (template.match(/\{\{/gu) ?? []).length;
  const closes = (template.match(/\}\}/gu) ?? []).length;
  if (opens !== closes) return 'A {{ is not closed.';
  for (const match of template.matchAll(/\{\{([^{}]*)\}\}/gu))
    if (!/^\s*[A-Za-z_][A-Za-z0-9_]*\s*$/u.test(match[1] ?? ''))
      return `{{${match[1]}}} is not a field name.`;
  return undefined;
}

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** The template with its places filled from the document's header (camelCase keys, read as the snake_case ERPNext names). */
export function renderTerms(
  template: string,
  document: Readonly<Record<string, unknown>>,
): string {
  const values = new Map<string, string>();
  for (const [key, value] of Object.entries(document)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
      values.set(snake(key), String(value));
  }
  return template.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/gu, (whole, name: string) =>
    values.get(name) ?? whole,
  );
}

export type TermsModule = 'selling' | 'buying';

export interface TermsRow {
  readonly id: string;
  readonly name: string;
  readonly terms: string | null;
  readonly active: boolean;
  readonly selling: boolean;
  readonly buying: boolean;
  readonly copyAttachmentsToTransaction: boolean;
}

export async function readTerms(
  tx: DatabaseConnection,
  id: string,
): Promise<TermsRow | undefined> {
  const row = await tx.query
    .selectFrom('termsAndConditions')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  if (!row) return undefined;
  return {
    id,
    name: String(row.name),
    terms: text(row.terms),
    active: flag(row.active),
    selling: flag(row.selling),
    buying: flag(row.buying),
    copyAttachmentsToTransaction: flag(row.copyAttachmentsToTransaction),
  };
}

/** Whether the template can be used in a transaction of the module (`validate_terms_and_conditions`, terms_and_conditions.py:152). */
export const termsApplicable = (row: TermsRow, module: TermsModule): boolean =>
  row.active && row[module];

/**
 * `validate_terms_and_conditions` of the selling and buying controllers: a template that is turned off, or that does not apply to the
 * module, is refused. A template that does not exist is the link's own error.
 */
export async function checkTermsFor(
  tx: DatabaseConnection,
  id: string,
  module: TermsModule,
): Promise<TermsRow> {
  const row = await readTerms(tx, id);
  if (!row)
    throw new AccountingError(
      'ACCOUNTING_TERMS_NOT_APPLICABLE',
      'The terms and conditions do not exist.',
      'tcName',
    );
  if (!row.active)
    throw new AccountingError(
      'ACCOUNTING_TERMS_DISABLED',
      `Terms and Conditions ${row.name} is disabled`,
      'tcName',
      { name: row.name },
    );
  if (!row[module])
    throw new AccountingError(
      'ACCOUNTING_TERMS_NOT_APPLICABLE',
      `Terms and Conditions ${row.name} is not applicable to ${module === 'selling' ? 'Selling' : 'Buying'}`,
      'tcName',
      { name: row.name, module },
    );
  return row;
}
