import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `erpRoleProfiles`: the job description of each role (permissions.md, "Tab Vai trò": "câu mô tả công việc của vai
 * trò"). The authorization plugin's Permission Sets carry a key, a title and grants only; this table sits beside them,
 * keyed by the same key, and server/permissions/service.ts writes both in one transaction.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211400_create_role_profiles',
  async up({ builder }) {
    await builder.createCollection('erpRoleProfiles', (c) => {
      c.string('key', { length: 120 }).notNull();
      c.text('description').nullable();
      c.datetime('updatedAt').notNull();
      c.primary('key', { name: 'pk_erp_role_profiles' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('erpRoleProfiles');
  },
});

export default migration;
