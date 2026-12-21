import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Sản xuất đợt 3 và 5 gộp (docs/design/san-xuat-fields/dot-3-xuat-nvl.md, dot-5-nhap-thanh-pham.md): the columns of the three papers on
 * the shells `202612250100_manufacturing_foundation` made, and their line tables.
 *
 *  - `manufactureTransfers` (Phiếu xuất nguyên liệu: a normal transfer, an additional one, or a return of what was left) with the lines
 *    `manufactureTransferItems`;
 *  - `manufactureConsumptions` (Phiếu tiêu hao, only with `materialConsumption` on) with `manufactureConsumptionItems`;
 *  - `manufactureEntries` (Phiếu nhập thành phẩm) with the raw material lines `manufactureEntryItems` and the extra costs
 *    `manufactureEntryCosts`. The one finished good line is the head's own fields (`itemId`, `fgQty`, `rate`).
 *
 * Self-contained: every column and index is written out. No foreign keys. A line carries `documentId`; the business key of a paper is its
 * number, unique through the registry's `(type, number)`. A catalog column gets its `belongsTo` (a catalog record is not deleted while a
 * paper names it), whose automatic index is dropped by the `down` before the column.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};
const moneyZero = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).notNull().defaultTo(0);
};

const unitColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('uomId', { length: 64 }).nullable();
  money(c, 'conversionFactor');
  money(c, 'stockQty');
};

/** The lines every paper has: the item, the quantity in the unit written and in the stock unit, the batch, the rate. */
const lineColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.string('itemId', { length: 64 }).nullable();
  c.string('itemName', { length: 255 }).nullable();
  money(c, 'qty');
  unitColumns(c);
  c.string('sourceWarehouseId', { length: 64 }).nullable();
  c.string('workOrderItemId', { length: 64 }).nullable();
  c.string('batchNo', { length: 140 }).nullable();
  c.text('serialNo').nullable();
  money(c, 'rate');
  money(c, 'amount');
};

interface Head {
  readonly name: string;
  readonly table: string;
  readonly lines: string;
  readonly linesTable: string;
  /** The relations: [relation name, target collection, column, automatic index]. */
  readonly relations: readonly (readonly [string, string, string, string])[];
}

const HEADS: readonly Head[] = [
  {
    name: 'manufactureTransfers',
    table: 'manufacture_transfers',
    lines: 'manufactureTransferItems',
    linesTable: 'manufacture_transfer_items',
    relations: [
      [
        'fromWarehouseIdRecord',
        'warehouses',
        'fromWarehouseId',
        'idx_manufacture_transfers_from_warehouse_id',
      ],
      [
        'toWarehouseIdRecord',
        'warehouses',
        'toWarehouseId',
        'idx_manufacture_transfers_to_warehouse_id',
      ],
    ],
  },
  {
    name: 'manufactureConsumptions',
    table: 'manufacture_consumptions',
    lines: 'manufactureConsumptionItems',
    linesTable: 'manufacture_consumption_items',
    relations: [
      [
        'fromWarehouseIdRecord',
        'warehouses',
        'fromWarehouseId',
        'idx_manufacture_consumptions_from_warehouse_id',
      ],
    ],
  },
  {
    name: 'manufactureEntries',
    table: 'manufacture_entries',
    lines: 'manufactureEntryItems',
    linesTable: 'manufacture_entry_items',
    relations: [
      [
        'itemIdRecord',
        'items',
        'itemId',
        'idx_manufacture_entries_item_id',
      ],
      [
        'uomIdRecord',
        'uoms',
        'uomId',
        'idx_manufacture_entries_uom_id',
      ],
      [
        'fromWarehouseIdRecord',
        'warehouses',
        'fromWarehouseId',
        'idx_manufacture_entries_from_warehouse_id',
      ],
      [
        'toWarehouseIdRecord',
        'warehouses',
        'toWarehouseId',
        'idx_manufacture_entries_to_warehouse_id',
      ],
    ],
  },
];

/** The columns each head adds to its shell (the shell has the document columns, `postingDate` and `remarks`). */
const headColumns = (
  c: CollectionDefinitionBuilder,
  name: string,
): void => {
  c.string('workOrderId', { length: 64 }).nullable();
  c.string('postingTime', { length: 8 }).nullable();
  c.string('fromWarehouseId', { length: 64 }).nullable();
  if (name === 'manufactureTransfers') {
    c.string('toWarehouseId', { length: 64 }).nullable();
    c.boolean('isReturn').notNull().defaultTo(false);
    c.boolean('isAdditionalTransfer').notNull().defaultTo(false);
    money(c, 'fgCompletedQty');
    moneyZero(c, 'totalAmount');
  } else if (name === 'manufactureConsumptions') {
    moneyZero(c, 'totalAmount');
  } else {
    c.string('toWarehouseId', { length: 64 }).nullable();
    c.string('bomId', { length: 64 }).nullable();
    c.string('itemId', { length: 64 }).nullable();
    c.string('itemName', { length: 255 }).nullable();
    c.string('uomId', { length: 64 }).nullable();
    money(c, 'fgCompletedQty');
    moneyZero(c, 'processLossQty');
    // What reaches the finished goods warehouse: `fgCompletedQty - processLossQty` (stock_entry manufacturing.py:149).
    moneyZero(c, 'fgQty');
    moneyZero(c, 'rate');
    moneyZero(c, 'totalOutgoingValue');
    moneyZero(c, 'totalAdditionalCosts');
    // The share of the work order's operating cost this entry takes, and the cost of consumption papers it takes in (work_order cost).
    moneyZero(c, 'operatingCost');
    moneyZero(c, 'consumptionValue');
    moneyZero(c, 'totalAmount');
    c.string('batchNo', { length: 140 }).nullable();
  }
};

const migration: MigrationDefinition = defineMigration({
  name: '202612260400_manufacturing_material_papers',
  async up({ builder }) {
    for (const head of HEADS) {
      await builder.createCollection(head.lines, (c) => {
        lineColumns(c);
        c.primary('id', { name: `pk_${head.linesTable}` });
        c.index(['documentId'], { name: `ix_${head.linesTable}_document` });
        c.index(['itemId', 'documentId'], {
          name: `ix_${head.linesTable}_item`,
        });
        c.index(['uomId', 'documentId'], { name: `ix_${head.linesTable}_uom` });
        c.index(['sourceWarehouseId', 'documentId'], {
          name: `ix_${head.linesTable}_source_warehouse`,
        });
        c.index(['workOrderItemId'], {
          name: `ix_${head.linesTable}_work_order_item`,
        });
      });
    }
    // The transfer's lines also name where they go; the entry's lines have no target (the finished good is the head).
    await builder.alterCollection('manufactureTransferItems', (c) => {
      c.string('targetWarehouseId', { length: 64 }).nullable();
      c.index(['targetWarehouseId', 'documentId'], {
        name: 'ix_manufacture_transfer_items_target_warehouse',
      });
    });
    await builder.createCollection('manufactureEntryCosts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.text('description').nullable();
      money(c, 'amount');
      c.string('expenseAccountId', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_manufacture_entry_costs' });
      c.index(['documentId'], { name: 'ix_manufacture_entry_costs_document' });
    });

    for (const head of HEADS) {
      await builder.alterCollection(head.name, (c) => {
        headColumns(c, head.name);
        c.hasMany('items', head.lines, {
          foreignKey: 'documentId',
          sourceKey: 'id',
          constraints: false,
        });
        if (head.name === 'manufactureEntries')
          c.hasMany('costs', 'manufactureEntryCosts', {
            foreignKey: 'documentId',
            sourceKey: 'id',
            constraints: false,
          });
        c.index(['workOrderId'], { name: `ix_${head.table}_work_order` });
        for (const [relation, target, key] of head.relations)
          c.belongsTo(relation, target, {
            foreignKey: key,
            targetKey: 'id',
            constraints: false,
          });
      });
    }
  },
  async down({ builder }) {
    // Each change on its own: on SQLite one that also drops columns rebuilds the table first.
    for (const head of [...HEADS].reverse()) {
      await builder.alterCollection(head.name, (c) => {
        c.dropIndex(`ix_${head.table}_work_order`);
        for (const [, , , auto] of head.relations) c.dropIndex(auto);
      });
      await builder.alterCollection(head.name, (c) => {
        c.dropFields(
          ...head.relations.map(([relation]) => relation),
          'items',
          ...(head.name === 'manufactureEntries' ? ['costs'] : []),
        );
      });
      await builder.alterCollection(head.name, (c) => {
        const columns: Record<string, string[]> = {
          manufactureTransfers: [
            'workOrderId',
            'postingTime',
            'fromWarehouseId',
            'toWarehouseId',
            'isReturn',
            'isAdditionalTransfer',
            'fgCompletedQty',
            'totalAmount',
          ],
          manufactureConsumptions: [
            'workOrderId',
            'postingTime',
            'fromWarehouseId',
            'totalAmount',
          ],
          manufactureEntries: [
            'workOrderId',
            'postingTime',
            'fromWarehouseId',
            'toWarehouseId',
            'bomId',
            'itemId',
            'itemName',
            'uomId',
            'fgCompletedQty',
            'processLossQty',
            'fgQty',
            'rate',
            'totalOutgoingValue',
            'totalAdditionalCosts',
            'operatingCost',
            'consumptionValue',
            'totalAmount',
            'batchNo',
          ],
        };
        c.dropFields(...(columns[head.name] ?? []));
      });
    }
    await builder.dropCollection('manufactureEntryCosts');
    for (const head of [...HEADS].reverse())
      await builder.dropCollection(head.lines);
  },
});

export default migration;
