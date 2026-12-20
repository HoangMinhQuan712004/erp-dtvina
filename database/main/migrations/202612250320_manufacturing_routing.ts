import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Sản xuất dot 1, Quy trình công đoạn (docs/design/san-xuat-fields/dot-1-bom.md, 2.7; ERPNext `manufacturing/doctype/routing`): the catalog
 * `routings` (a name, a disabled flag, a description) with its table of operations `routingOperations`, the same row as a BOM's
 * operation (`bomOperations`), and the column `routingId` on the BOM that picks one.
 *
 * Self-contained: every column and index is written out here. No foreign keys. The business key of a routing is its name (unique, as
 * ERPNext `autoname: field:routing_name`) and its code (unique, from the numbering page).
 */
const MONEY = { precision: 21, scale: 9 } as const;

const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).notNull();
};

const migration: MigrationDefinition = defineMigration({
  name: '202612250320_manufacturing_routing',

  async up({ builder }) {
    // The table of rows first: the routing's relation names it.
    await builder.createCollection('routingOperations', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.integer('sequence').nullable();
      c.string('operationId', { length: 64 }).nullable();
      c.string('workstationId', { length: 64 }).nullable();
      c.decimal('timeInMins', MONEY).nullable();
      c.decimal('hourRate', MONEY).nullable();
      c.decimal('operatingCost', MONEY).nullable();
      c.primary('id', { name: 'pk_routing_operations' });
      c.index(['documentId'], { name: 'ix_routing_operations_document' });
      c.index(['operationId', 'documentId'], {
        name: 'ix_routing_operations_operation',
      });
      c.index(['workstationId', 'documentId'], {
        name: 'ix_routing_operations_workstation',
      });
    });

    await builder.createCollection('routings', (c) => {
      catalogColumns(c);
      c.text('description').nullable();
      c.integer('operationCount').notNull().defaultTo(0);
      c.hasMany('operations', 'routingOperations', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_routings' });
      c.index(['createdAt', 'id'], { name: 'ix_routings_created' });
      c.unique(['code'], { name: 'uq_routings_code' });
      c.index(['active'], { name: 'ix_routings_active' });
      c.index(['ownerId'], { name: 'ix_routings_owner' });
      c.index(['name'], { name: 'ix_routings_name' });
      c.unique(['name'], { name: 'uq_routings_name' });
    });

    await builder.alterCollection('boms', (c) => {
      c.string('routingId', { length: 64 }).nullable();
      c.belongsTo('routingIdRecord', 'routings', {
        foreignKey: 'routingId',
        targetKey: 'id',
        constraints: false,
      });
      c.index(['routingId'], { name: 'ix_boms_routing' });
    });
  },

  async down({ builder }) {
    await builder.alterCollection('boms', (c) => {
      c.dropIndex('ix_boms_routing');
    });
    // Each change on its own: on SQLite one that also drops columns rebuilds the table first.
    await builder.alterCollection('boms', (c) => {
      c.dropFields('routingIdRecord', 'routingId');
    });
    await builder.dropCollection('routingOperations');
    await builder.dropCollection('routings');
  },
});

export default migration;
