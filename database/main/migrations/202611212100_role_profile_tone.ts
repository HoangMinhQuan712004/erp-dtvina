import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `erpRoleProfiles.tone`: the identity tone an administrator picks for a role (docs/design/visual-language.md, "Gán màu
 * cho từng thứ", step 5), beside the role's description. Null keeps the tone hashed from the role key, which is what
 * every role shows until someone picks one; roles without a profile row read as null too.
 *
 * One of the ten identity tone names (`blue` … `violet`); the route checks the value, the column only bounds it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611212100_role_profile_tone',
  async up({ builder }) {
    await builder.alterCollection('erpRoleProfiles', (c) => {
      c.string('tone', { length: 16 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('erpRoleProfiles', (c) => {
      c.dropFields('tone');
    });
  },
});

export default migration;
