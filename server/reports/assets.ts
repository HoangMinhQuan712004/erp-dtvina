/** Tài sản: thiết bị theo nơi đặt. No amounts. */
import {
  byIds,
  day,
  daysBetween,
  namesById,
  round,
  rows,
  str,
  visible,
  type Fact,
  type Payload,
  type ReportContext,
} from './common.js';

export async function assetsPlace(ctx: ReportContext): Promise<Payload> {
  const { knex } = ctx;
  let cards = await rows(
    knex('assets')
      .where('status', 'approved')
      .select(
        'id as doc',
        'number',
        'asset_name',
        'serial_number',
        'location',
        'custodian',
        'asset_category',
        'asset_status',
        'purchase_date',
      )
      .orderBy('number'),
  );
  cards = await visible(ctx, 'asset', cards);
  const ids = cards.map((row) => String(row.doc));
  const [places, people, categories, stations] = await Promise.all([
    namesById(knex, 'locations', cards.map((row) => row.location)),
    namesById(knex, 'user', cards.map((row) => row.custodian)),
    namesById(knex, 'asset_categories', cards.map((row) => row.asset_category)),
    byIds(ids, (part) => knex('workstations').whereIn('asset_id', part).select('asset_id', 'name')),
  ]);
  const facts = cards.map((row): Fact => {
    const bought = day(row.purchase_date);
    return {
      doc: str(row.doc),
      docType: 'asset',
      item: str(row.doc),
      name: str(row.asset_name) ?? '',
      number: str(row.number),
      serial: str(row.serial_number),
      place: places.get(String(row.location)) ?? null,
      holder: people.get(String(row.custodian)) ?? null,
      category: categories.get(String(row.asset_category)) ?? null,
      status: str(row.asset_status),
      station: stations.filter((station) => station.asset_id === row.doc).map((station) => String(station.name)).join(', ') || null,
      bought,
      age: bought ? round(Math.max(daysBetween(bought, ctx.today), 0) / 365.25, 1) : null,
    };
  });
  return { rows: facts, span: null, before: null, today: ctx.today, can: { money: false, cost: false, create: false } };
}
