import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `audit_events.object_id` was created as varchar(64) (`202611211500_audit_v2`), but the audit trail also names things
 * that are not records: a background job is `jobs/<base64 name>` and a denied call is "GET /api/…", up to 72 characters in
 * the development data. SQLite does not enforce the length; PostgreSQL refuses the insert ("value too long for type
 * character varying(64)"), which was found when the whole development database was copied into the Docker environment
 * (2026-12-04). Widened to 255. Self-contained.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612040200_audit_object_id_length',
  async up({ builder }) {
    await builder.alterCollection('auditEvents', (c) => {
      c.alterField('objectId', { type: 'string', length: 255 });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('auditEvents', (c) => {
      c.alterField('objectId', { type: 'string', length: 64 });
    });
  },
});
export default migration;
