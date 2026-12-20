import type { Knex } from 'knex';

/**
 * The boxes of lots and serial numbers in Thiết lập kho (migration `202612230500_stock_settings_lots_serials`; docs/design/mockups/kho/cong-tac.html).
 * Read where they take effect: the batch a receipt makes, the lot offered first, the days the expiry report opens with, and the serials an
 * issue takes when it names none. The numbers of lots and serials are the numbering page's (lot-numbering.ts).
 */
export interface LotSettings {
  readonly autoCreateBatch: boolean;
  readonly pickBatchBy: 'expiry' | 'fifo';
  readonly batchExpiryAlertDays: number;
  readonly pickSerialBy: 'fifo' | 'none';
}

export const LOT_DEFAULTS: LotSettings = {
  autoCreateBatch: true,
  pickBatchBy: 'expiry',
  batchExpiryAlertDays: 30,
  pickSerialBy: 'fifo',
};

export async function readLotSettings(knex: Knex): Promise<LotSettings> {
  const row = (await knex('stock_settings').where('id', 'main').first()) as Record<string, unknown> | undefined;
  if (!row) return LOT_DEFAULTS;
  const days = Number(row.batch_expiry_alert_days);
  return {
    autoCreateBatch: !(row.auto_create_batch === false || row.auto_create_batch === 0),
    pickBatchBy: row.pick_batch_by === 'fifo' ? 'fifo' : 'expiry',
    batchExpiryAlertDays: Number.isFinite(days) && days > 0 ? Math.floor(days) : LOT_DEFAULTS.batchExpiryAlertDays,
    pickSerialBy: row.pick_serial_by === 'none' ? 'none' : 'fifo',
  };
}
