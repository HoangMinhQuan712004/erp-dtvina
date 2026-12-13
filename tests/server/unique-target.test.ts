// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { uniqueTargetOf } from '../../server/documents/unique-target.js';

const pg = (constraint: string) =>
  Object.assign(
    new Error(`duplicate key value violates unique constraint "${constraint}"`),
    {
      code: '23505',
      constraint,
    },
  );
const sqlite = (columns: string) =>
  Object.assign(new Error(`UNIQUE constraint failed: ${columns}`), {
    code: 'SQLITE_CONSTRAINT_UNIQUE',
  });

describe('uniqueTargetOf', () => {
  it('knows the keys of a number', () => {
    expect(uniqueTargetOf(pg('uq_doc_registry_number'))).toBe('number');
    expect(uniqueTargetOf(pg('uq_items_code'))).toBe('number');
    expect(uniqueTargetOf(pg('uq_doc_registry_amended_from'))).toBe('number');
    expect(
      uniqueTargetOf(sqlite('doc_registry.type, doc_registry.number')),
    ).toBe('number');
    expect(uniqueTargetOf(sqlite('items.code'))).toBe('number');
  });

  it('knows the key of a name, also under a wrapper', () => {
    expect(uniqueTargetOf(pg('uq_tax_categories_name'))).toBe('name');
    expect(uniqueTargetOf(sqlite('tax_categories.name'))).toBe('name');
    expect(
      uniqueTargetOf(
        new Error('save failed', { cause: pg('uq_payment_terms_name') }),
      ),
    ).toBe('name');
  });

  it('calls any other unique key "other", so it stays a server error', () => {
    expect(uniqueTargetOf(pg('pk_audit_events'))).toBe('other');
    expect(uniqueTargetOf(sqlite('audit_events.id'))).toBe('other');
    expect(uniqueTargetOf(pg('uq_accounting_dimensions_slot'))).toBe('other');
  });

  it('is undefined for an error that is not a unique violation', () => {
    expect(uniqueTargetOf(new Error('boom'))).toBeUndefined();
    expect(uniqueTargetOf(undefined)).toBeUndefined();
  });
});
