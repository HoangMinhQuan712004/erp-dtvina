import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `erpRoleUnitLimits`: a role given directly to a person "tại đơn vị" (docs/design/access-redesign.md, "Gán vai trò
 * tại đơn vị"; server/organization/role-units.ts). One row per role, person and unit; no row means every unit.
 *
 * - `permissionSet`: the role key (the authorization plugin's Permission Set key, at most 120 as `erpRoleProfiles`).
 * - `userId`, `unitId`: the person and one unit their "Cùng đơn vị" of that role is limited to.
 * - `assignedAt`: the `createdAt` of the direct assignment the row was written for; a row whose assignment was
 *   revoked and given again elsewhere no longer matches and is ignored.
 * - `createdAt`: when the row was written.
 * - `(userId)` serves the permission check (one person's limits per request); `(unitId)` the unit deletion check.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611231300_create_role_unit_limits',
  async up({ builder }) {
    await builder.createCollection('erpRoleUnitLimits', (c) => {
      c.string('permissionSet', { length: 120 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.string('unitId', { length: 64 }).notNull();
      c.datetime('assignedAt').notNull();
      c.datetime('createdAt').notNull();
      c.primary(['permissionSet', 'userId', 'unitId'], {
        name: 'pk_erp_role_unit_limits',
      });
      c.index(['userId'], { name: 'ix_erp_role_unit_limits_user' });
      c.index(['unitId'], { name: 'ix_erp_role_unit_limits_unit' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('erpRoleUnitLimits');
  },
});

export default migration;
