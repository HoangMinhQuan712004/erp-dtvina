import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A station may name the one asset card that is its machine, and says when that machine is stopped
 * (storage/ui-workflow/qt-bo-o/de-bai-noi-phan-he.md, part C, point 5). A machine belongs to one station only. Old stations keep
 * null and work as before.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612300920_workstation_machine',

  async up({ builder }) {
    await builder.alterCollection('workstations', (c) => {
      c.string('assetId', { length: 64 }).nullable();
      c.string('downReason', { length: 500 }).nullable();
      c.date('downUntil').nullable();
      c.datetime('downSince').nullable();
      c.unique(['assetId'], { name: 'uq_workstations_asset' });
    });
  },

  async down({ builder }) {
    await builder.alterCollection('workstations', (c) => {
      c.dropConstraint('uq_workstations_asset');
      c.dropFields('assetId', 'downReason', 'downUntil', 'downSince');
    });
  },
});

export default migration;
