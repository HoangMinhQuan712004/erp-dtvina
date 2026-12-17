import { defineMigration, type MigrationDefinition, type QueryAdapter } from '@nocobase/db';

/**
 * MH0a: the common conversions of yến (10 kg) and lạng (100 g), which `202612170100_item_uoms` did not carry. Only between
 * the units the app installed; a pair already there, whichever way round, keeps the value a person gave it. The rows have
 * fixed ids, so `down` removes what this migration added and nothing else.
 *
 * Self-contained; the pairs are a copy of the yến and lạng rows of `UNIT_CONVERSIONS`
 * (server/catalogs/default-masters/data.ts).
 */
const PAIRS: readonly (readonly [string, string, string, number])[] = [
  ['ton-yen', 'tấn', 'yến', 100],
  ['ton-lang', 'tấn', 'lạng', 10000],
  ['ta-yen', 'tạ', 'yến', 10],
  ['ta-lang', 'tạ', 'lạng', 1000],
  ['yen-kg', 'yến', 'kg', 10],
  ['yen-lang', 'yến', 'lạng', 100],
  ['yen-g', 'yến', 'g', 10000],
  ['yen-mg', 'yến', 'mg', 10000000],
  ['kg-lang', 'kg', 'lạng', 10],
  ['lang-g', 'lạng', 'g', 100],
  ['lang-mg', 'lạng', 'mg', 100000],
];

const idOf = (slug: string): string => `default-uomconv-${slug}`;

async function install(query: QueryAdapter): Promise<void> {
  const units = await query
    .selectFrom('uoms')
    .select(['id', 'name'])
    .execute<{ id: string; name: string }>();
  const byName = new Map(
    units.filter((row) => row.id.startsWith('default-uom-')).map((row) => [row.name, row.id]),
  );
  const have = await query
    .selectFrom('uomConversions')
    .select(['fromUom', 'toUom'])
    .execute<{ fromUom: string; toUom: string }>();
  const taken = new Set(have.flatMap((row) => [`${row.fromUom}|${row.toUom}`, `${row.toUom}|${row.fromUom}`]));
  const now = new Date();
  for (const [slug, fromName, toName, factor] of PAIRS) {
    const fromUom = byName.get(fromName);
    const toUom = byName.get(toName);
    if (!fromUom || !toUom || taken.has(`${fromUom}|${toUom}`)) continue;
    await query
      .insertInto('uomConversions')
      .values({ id: idOf(slug), fromUom, toUom, factor, createdAt: now, updatedAt: now })
      .execute();
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202612170400_uom_conversions_yen_lang',
  async up({ query }) {
    await install(query);
  },
  async down({ query }) {
    for (const [slug] of PAIRS) await query.deleteFrom('uomConversions').where('id', '=', idOf(slug)).execute();
  },
});

export default migration;
