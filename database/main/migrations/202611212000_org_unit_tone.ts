import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `orgUnits.tone`: the identity tone an administrator picks for a unit (docs/design/visual-language.md, "Gán màu cho
 * từng thứ", step 5). Only a top-level unit's tone is read: a sub-unit takes the tone of the top-level unit that holds
 * it. Null keeps the tone hashed from the unit code, which is what every unit shows until someone picks one.
 *
 * One of the ten identity tone names (`blue` … `violet`); the service checks the value, the column only bounds it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611212000_org_unit_tone',
  async up({ builder }) {
    await builder.alterCollection('orgUnits', (c) => {
      c.string('tone', { length: 16 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('orgUnits', (c) => {
      c.dropFields('tone');
    });
  },
});

export default migration;
