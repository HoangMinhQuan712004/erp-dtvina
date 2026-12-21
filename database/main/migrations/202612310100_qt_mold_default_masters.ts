import {
  defineMigration,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';

/**
 * erp-qt-mold (`.agents/rules/project.md`): the item groups Khuôn, Sơn and Nhựa under "Tất cả nhóm hàng", and the unit "Phuy"
 * (a drum), for an installation whose company is already declared (its default masters installed). A new installation gets the
 * same when the company is declared (`server/project/masters.ts`, called by the core's `installCommonMasters`).
 *
 * The units bộ, kg, lít (named "L") and thùng are among the core's default units (`202612151815_default_units_short`) and are not
 * made again. Only rows missing by name or by their fixed id are added; a row a person made or renamed is never touched. With no
 * chart of accounts on the company (not declared) it does nothing. Self-contained: a copy of that code as of this migration.
 *
 * `down` removes the rows with these fixed ids that nothing refers to (no child group, no item, no item line naming the unit) and
 * numbers the tree again; a group that this migration turned into a group stays one.
 */
const ROOT_GROUP = 'Tất cả nhóm hàng';
const GROUPS: readonly (readonly [id: string, name: string])[] = [
  ['default-itemgroup-khuon', 'Khuôn'],
  ['default-itemgroup-son', 'Sơn'],
  ['default-itemgroup-nhua', 'Nhựa'],
];
const DRUM = ['default-uom-phuy', 'Phuy'] as const;

/** Tables and columns that name a unit, as far as this migration knows (the core's `USES` of its default masters). */
const UNIT_USES: readonly (readonly [string, string])[] = [
  ['items', 'uom'],
  ['stockSettings', 'stockUom'],
  ['purchaseInvoiceItems', 'uom'],
  ['purchaseInvoiceItems', 'stockUom'],
  ['salesInvoiceItems', 'uom'],
  ['salesInvoiceItems', 'stockUom'],
];

const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

interface NamedRow {
  readonly id: string;
  readonly name: string;
}

async function existing(
  query: QueryAdapter,
  table: string,
): Promise<Map<string, string>> {
  const rows = await query
    .selectFrom(table)
    .select(['id', 'name'])
    .execute<NamedRow>();
  const have = new Map(rows.map((row) => [row.name, row.id]));
  for (const row of rows) have.set(`id:${row.id}`, row.id);
  return have;
}

const base = (id: string, name: string, now: Date): Record<string, unknown> => ({
  id,
  code: name.slice(0, 100),
  active: true,
  name,
  searchText: `|${[name, name].map(normal).join('|')}|`,
  createdAt: now,
  updatedAt: now,
});

async function renumber(query: QueryAdapter): Promise<void> {
  const rows = await query
    .selectFrom('itemGroups')
    .select(['id', 'parentItemGroup', 'lft', 'rgt'])
    .execute<Record<string, unknown>>();
  const children = new Map<string | null, Record<string, unknown>[]>();
  for (const one of rows) {
    const parent = (one.parentItemGroup as string | null) ?? null;
    const list = children.get(parent) ?? [];
    list.push(one);
    children.set(parent, list);
  }
  for (const list of children.values())
    list.sort((a, b) => Number(a.lft) - Number(b.lft));
  let counter = 1;
  const writes: { id: string; lft: number; rgt: number }[] = [];
  const walk = (parent: string | null): void => {
    for (const one of children.get(parent) ?? []) {
      const lft = counter;
      counter += 1;
      walk(one.id as string);
      writes.push({ id: one.id as string, lft, rgt: counter });
      counter += 1;
    }
  };
  walk(null);
  const before = new Map(rows.map((one) => [one.id as string, one]));
  for (const write of writes) {
    const was = before.get(write.id);
    if (Number(was?.lft) === write.lft && Number(was?.rgt) === write.rgt)
      continue;
    await query
      .updateTable('itemGroups')
      .set({ lft: write.lft, rgt: write.rgt })
      .where('id', '=', write.id)
      .execute();
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202612310100_qt_mold_default_masters',
  async up({ query }) {
    // The core's own test: only a company already declared (its chart loaded) has its default masters.
    const company = await query
      .selectFrom('companies')
      .select('chartOfAccounts')
      .where('id', '=', 'main')
      .executeTakeFirst<{ chartOfAccounts: string | null }>();
    if (!company?.chartOfAccounts) return;
    const now = new Date();
    const groups = await existing(query, 'itemGroups');
    const rootId = groups.get(ROOT_GROUP);
    if (!rootId) return;
    let added = 0;
    for (const [id, name] of GROUPS) {
      if (groups.has(name) || groups.has(`id:${id}`)) continue;
      await query
        .insertInto('itemGroups')
        .values({
          ...base(id, name, now),
          isGroup: false,
          parentItemGroup: rootId,
          oldParent: rootId,
          lft: 1_000_000 + added,
          rgt: 1_000_001 + added,
        })
        .execute();
      added += 1;
    }
    if (added) {
      await query
        .updateTable('itemGroups')
        .set({ isGroup: true })
        .where('id', '=', rootId)
        .execute();
      await renumber(query);
    }
    const units = await existing(query, 'uoms');
    if (!units.has(DRUM[1]) && !units.has(`id:${DRUM[0]}`))
      await query
        .insertInto('uoms')
        .values({
          ...base(DRUM[0], DRUM[1], now),
          wholeNumber: true,
          symbol: null,
          commonCode: null,
          description: null,
          category: null,
        })
        .execute();
  },
  async down({ query }) {
    for (const [id] of GROUPS) {
      const row = await query
        .selectFrom('itemGroups')
        .select('id')
        .where('id', '=', id)
        .executeTakeFirst();
      if (!row) continue;
      const child = await query
        .selectFrom('itemGroups')
        .select('id')
        .where('parentItemGroup', '=', id)
        .executeTakeFirst();
      const item = await query
        .selectFrom('items')
        .select('id')
        .where('itemGroup', '=', id)
        .executeTakeFirst();
      if (!child && !item)
        await query.deleteFrom('itemGroups').where('id', '=', id).execute();
    }
    await renumber(query);
    let used = false;
    for (const [table, column] of UNIT_USES)
      if (
        await query
          .selectFrom(table)
          .select(column)
          .where(column, '=', DRUM[0])
          .executeTakeFirst()
      )
        used = true;
    if (!used)
      await query.deleteFrom('uoms').where('id', '=', DRUM[0]).execute();
  },
});

export default migration;
