import { describe, expect, it } from 'vitest';

import {
  matches,
  tableMatches,
} from '../../client/pages/settings/database-explorer/model.js';

const entry = (name: string, tableName: string, title?: string) =>
  ({ name, tableName, title }) as Parameters<typeof tableMatches>[1];

describe('database explorer table search', () => {
  const audit = entry('auditEvents', 'audit_events');
  const other = entry('accounts', 'accounts', 'Tài khoản');

  it('finds a table by the start of its collection name or its physical name, in any case', () => {
    const missed = ['audit', 'AUDIT', 'Audit', ' audit ', 'events'].filter(
      (query) => !tableMatches(query, audit),
    );
    expect(missed).toEqual([]);
    expect(tableMatches('audit', other)).toBe(false);
  });

  it('finds the collection by the physical name and the physical name by the collection name', () => {
    const missed = [
      'audit_events',
      'AUDIT_EVENTS',
      'auditEvents',
      'auditevents',
      'audit events',
      'audit_ev',
    ].filter((query) => !tableMatches(query, audit));
    expect(missed).toEqual([]);
    expect(tableMatches('audit_events', other)).toBe(false);
  });

  it('keeps every term mandatory and an empty query matching everything', () => {
    expect(matches('audit tài', ['auditEvents', 'Tài khoản'])).toBe(true);
    expect(matches('audit nope', ['auditEvents'])).toBe(false);
    expect(matches('   ', ['auditEvents'])).toBe(true);
    expect(matches('___', ['auditEvents'])).toBe(false);
  });
});
