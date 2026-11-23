import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `erpRoleRebinds`: the last time writing a role's "tại đơn vị" units named the role in its "Cùng đơn vị" grants
 * (`PermissionAdminService.bindRole`, server/permissions/service.ts). That save makes a new Permission Set revision
 * without changing the matrix, so a matrix draft opened from the revision before is still accepted.
 *
 * - `permissionSet`: the role key (at most 120, as `erpRoleProfiles`); one row per role, replaced each time.
 * - `fromRevision`, `toRevision`: the plugin's revision replaced and the one the naming made (UUIDs).
 * - `createdAt`: when it happened.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611231600_create_role_rebinds',
  async up({ builder }) {
    await builder.createCollection('erpRoleRebinds', (c) => {
      c.string('permissionSet', { length: 120 }).notNull();
      c.string('fromRevision', { length: 64 }).notNull();
      c.string('toRevision', { length: 64 }).notNull();
      c.datetime('createdAt').notNull();
      c.primary(['permissionSet'], { name: 'pk_erp_role_rebinds' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('erpRoleRebinds');
  },
});

export default migration;
