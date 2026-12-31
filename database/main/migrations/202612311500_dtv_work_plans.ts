import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Kế hoạch sản xuất of DT Vina. `dtvWorkPlans`: how urgent a work order is, who answers for it and a note, one row an order (`id`
 * is that of the order). `dtvWorkPlanSteps`: the machine, the person and the hours of each operation. An operation is named by its
 * place in the order and its catalog entry, because the core writes the rows of a draft anew. `typed`: the hours are a person's and
 * stay when the rest is laid out again. The day an order starts and the day it is due are the core's own fields.
 *
 * No foreign keys. `down` drops exactly what `up` made.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612311500_dtv_work_plans',
  async up({ builder }) {
    await builder.createCollection('dtvWorkPlans', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('priority', { length: 16 }).notNull().defaultTo('normal');
      c.string('assignee', { length: 140 }).nullable();
      c.text('note').nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_dtv_work_plans' });
    });
    await builder.createCollection('dtvWorkPlanSteps', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('workOrderId', { length: 64 }).notNull();
      c.integer('place').notNull();
      c.string('operationId', { length: 64 }).notNull();
      c.string('workstationId', { length: 64 }).nullable();
      c.string('person', { length: 140 }).nullable();
      c.datetime('startsAt').nullable();
      c.datetime('endsAt').nullable();
      c.boolean('typed').notNull().defaultTo(false);
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_dtv_work_plan_steps' });
      c.unique(['workOrderId', 'place'], {
        name: 'uq_dtv_work_plan_steps_place',
      });
      c.index(['endsAt'], { name: 'ix_dtv_work_plan_steps_ends' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('dtvWorkPlanSteps');
    await builder.dropCollection('dtvWorkPlans');
  },
});

export default migration;
