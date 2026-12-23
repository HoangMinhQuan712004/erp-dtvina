import { describe, expect, it } from 'vitest';

import { applyScan } from '../../client/components/scan-apply';
import type {
  ScanFields,
  ScanMatch,
} from '../../client/components/scan-input';

const fields: ScanFields = {
  item: 'itemCode',
  qty: 'qty',
  uom: 'uom',
  stockUom: 'stockUom',
  warehouse: 'warehouse',
  barcode: 'barcode',
  scanned: 'hasItemScanned',
};

const match = (extra: Partial<ScanMatch> = {}): ScanMatch => ({
  kind: 'item',
  itemCode: 'item-1',
  itemName: 'Cà phê',
  itemNumber: 'MH1',
  uom: 'case',
  uomName: 'thùng',
  conversionFactor: 48,
  stockUom: 'can',
  barcode: '123',
  batchNo: null,
  serialNo: null,
  warehouse: null,
  warehouseName: null,
  source: 'barcode',
  ...extra,
});

describe('applyScan (K57a)', () => {
  it('adds a line for a new item and marks it scanned', () => {
    const done = applyScan([], match(), fields, { warehouse: 'w1', now: 1 });
    expect(done.added).toBe(true);
    expect(done.line).toBe(1);
    expect(done.rows[0]?.values).toMatchObject({
      itemCode: 'item-1',
      qty: '1',
      uom: 'case',
      warehouse: 'w1',
      barcode: '123',
      hasItemScanned: 'true',
    });
  });

  it('adds one to the line of the same item, unit and warehouse', () => {
    const first = applyScan([], match(), fields, { warehouse: 'w1', now: 1 });
    const second = applyScan(first.rows, match(), fields, { warehouse: 'w1' });
    expect(second.added).toBe(false);
    expect(second.qty).toBe(2);
    expect(second.rows).toHaveLength(1);
  });

  it('counts on an order line with a warehouse of its own rather than adding a line in the common one', () => {
    const ordered = [
      {
        key: 'o1',
        values: {
          itemCode: 'item-1',
          uom: 'case',
          qty: '',
          warehouse: 'own',
          purchaseOrderItem: 'poi-1',
        },
      },
    ];
    const anyWarehouse = (row: { values: Record<string, string> }) =>
      Boolean(row.values.purchaseOrderItem);
    const done = applyScan(ordered, match(), fields, {
      warehouse: 'w1',
      anyWarehouse,
    });
    expect(done.added).toBe(false);
    expect(done.rows).toHaveLength(1);
    expect(done.rows[0]?.values).toMatchObject({ qty: '1', warehouse: 'own' });
    // A line of the scanned warehouse still comes first.
    const both = [
      ...ordered,
      {
        key: 'o2',
        values: { itemCode: 'item-1', uom: 'case', warehouse: 'w1' },
      },
    ];
    expect(
      applyScan(both, match(), fields, { warehouse: 'w1', anyWarehouse }).line,
    ).toBe(2);
  });

  it('makes another line for another unit of the same item', () => {
    const first = applyScan([], match(), fields, { now: 1 });
    const second = applyScan(
      first.rows,
      match({ uom: 'can', uomName: 'lon', conversionFactor: 1 }),
      fields,
      { now: 2 },
    );
    expect(second.added).toBe(true);
    expect(second.rows).toHaveLength(2);
  });

  it('counts in the stock unit for a count, a case adding its worth', () => {
    const done = applyScan(
      [],
      match(),
      { ...fields, uom: 'stockUom' },
      { inStockUnit: true, now: 1 },
    );
    expect(done.qty).toBe(48);
    expect(done.rows[0]?.values.uom).toBeUndefined();
    expect(done.rows[0]?.values.stockUom).toBe('can');
  });
});
