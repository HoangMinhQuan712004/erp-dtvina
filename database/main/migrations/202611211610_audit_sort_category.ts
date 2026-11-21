import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The audit list sorts by "Loại thao tác" too (owner rule: every column sorts; build-decisions.md, 6k). A keyset page
 * reads (category, occurredAt, id) as one index range, like the other sort indexes of 202611211500_audit_v2; the
 * older `ix_audit_events_category` (category, occurredAt) stays for the filter.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211610_audit_sort_category',
  async up({ builder }) {
    await builder.alterCollection('auditEvents', (c) => {
      c.index(['category', 'occurredAt', 'id'], {
        name: 'ix_audit_events_sort_category',
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('auditEvents', (c) => {
      c.dropIndex('ix_audit_events_sort_category');
    });
  },
});
export default migration;
