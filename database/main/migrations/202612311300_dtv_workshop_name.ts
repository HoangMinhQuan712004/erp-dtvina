import {
  defineMigration,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';

/**
 * DT Vina (`.agents/rules/project.md`): the warehouse of the workshop, made by the core as "Kho sản xuất dở dang", takes the word
 * every screen uses, "Kho xưởng", where the company is already declared. A new installation gets it when the company is declared
 * (`server/project/masters.ts`). Only the core's own row, still under the core's name, and only where that word is free: what a
 * person named is left alone. Papers keep the id of the warehouse, so none of them changes.
 */
const ID = 'default-warehouse-kho-san-xuat-do-dang';
const NAMES = {
  core: { name: 'Kho sản xuất dở dang', searchText: 'kho san xuat do dang' },
  ours: { name: 'Kho xưởng', searchText: 'kho xuong' },
} as const;

async function rename(
  query: QueryAdapter,
  from: (typeof NAMES)[keyof typeof NAMES],
  to: (typeof NAMES)[keyof typeof NAMES],
): Promise<void> {
  const rows = await query
    .selectFrom('warehouses')
    .select(['id', 'name', 'code'])
    .execute<{ id: string; name: string; code: string }>();
  if (!rows.some((row) => row.id === ID && row.name === from.name)) return;
  if (rows.some((row) => row.name === to.name || row.code === to.name)) return;
  await query
    .updateTable('warehouses')
    .set({
      name: to.name,
      code: to.name,
      searchText: `|${to.searchText}|${to.searchText}|`,
    })
    .where('id', '=', ID)
    .execute();
}

const migration: MigrationDefinition = defineMigration({
  name: '202612311300_dtv_workshop_name',
  async up({ query }) {
    await rename(query, NAMES.core, NAMES.ours);
  },
  async down({ query }) {
    await rename(query, NAMES.ours, NAMES.core);
  },
});

export default migration;
