import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Giá thành kỳ keeps the work in progress by cost element, as the cost card asks for (S37-DN of Thông tư 99, S18-DNN of Thông tư 133: "Chi
 * phí SXKD dở dang đầu kỳ" and "... cuối kỳ" in the columns of the khoản mục): material, labour and overhead, each at the start and at the end
 * of the period, and the percentage finished of the ending work in progress for each of the three. The single `endingWipPercent` is replaced by
 * the three percentages. Costings written before this one carry no split: they are test data (no customer is on the system), so the new
 * columns start at zero and the old percentage is dropped.
 *
 * Self-contained: every column is written out; `down` is the reverse (the dropped percentage comes back as zero).
 */
const MONEY = { precision: 21, scale: 9 } as const;
const moneyZero = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).notNull().defaultTo(0);
};

const COLUMNS = [
  'openingWipMaterial',
  'openingWipLabor',
  'openingWipOverhead',
  'endingWipMaterial',
  'endingWipLabor',
  'endingWipOverhead',
  'endingWipMaterialPercent',
  'endingWipLaborPercent',
  'endingWipOverheadPercent',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612270300_manufacturing_costing_wip_split',
  async up({ builder }) {
    await builder.alterCollection('productionCostingLines', (c) => {
      for (const name of COLUMNS) moneyZero(c, name);
    });
    await builder.alterCollection('productionCostingLines', (c) => {
      c.dropFields('endingWipPercent');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('productionCostingLines', (c) => {
      moneyZero(c, 'endingWipPercent');
    });
    await builder.alterCollection('productionCostingLines', (c) => {
      c.dropFields(...COLUMNS);
    });
  },
});

export default migration;
