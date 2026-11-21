import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The organisation (docs/design/organization.md): a tree of units with a head and deputies, and memberships with one
 * primary unit per person. `orgState` holds one row whose version every organisation write raises, so each process
 * knows when its cached tree is stale.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211200_create_organization',
  async up({ builder }) {
    await builder.createCollection('orgUnits', (c) => {
      // The code an administrator chooses; permission assignments store it, so it never changes.
      c.string('id', { length: 64 }).notNull();
      c.string('title', { length: 200 }).notNull();
      c.string('parentId', { length: 64 }).nullable();
      c.string('headId', { length: 64 }).nullable();
      c.integer('sortOrder').notNull().defaultTo(0);
      c.boolean('active').notNull().defaultTo(true);
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_org_units' });
      c.index(['parentId'], { name: 'ix_org_units_parent' });
      c.index(['headId'], { name: 'ix_org_units_head' });
    });
    await builder.createCollection('orgUnitDeputies', (c) => {
      c.string('unitId', { length: 64 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.primary(['unitId', 'userId'], { name: 'pk_org_unit_deputies' });
      c.index(['userId'], { name: 'ix_org_unit_deputies_user' });
    });
    await builder.createCollection('orgMemberships', (c) => {
      c.string('unitId', { length: 64 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.boolean('isPrimary').notNull().defaultTo(false);
      c.datetime('createdAt').notNull();
      c.primary(['unitId', 'userId'], { name: 'pk_org_memberships' });
      c.index(['userId'], { name: 'ix_org_memberships_user' });
    });
    await builder.createCollection('orgState', (c) => {
      c.integer('id').notNull();
      c.integer('version').notNull().defaultTo(0);
      c.primary('id', { name: 'pk_org_state' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('orgState');
    await builder.dropCollection('orgMemberships');
    await builder.dropCollection('orgUnitDeputies');
    await builder.dropCollection('orgUnits');
  },
});
export default migration;
