import type { DatabaseConnection } from '@nocobase/db';

import { featureIsOff } from '../features/off-gate.js';
import { stockError } from './errors.js';
import { PERIOD_METHODS } from './methods.js';

/**
 * The switch `periodValuation` (.agents/rules/features.md): while it is off nothing may choose a method that waits for the close of a
 * period, or keep stock by counting at the end of it. Who writes the choice calls {@link assertPeriodValuationOpen}; (`features/off-gate.ts`: the writers hold a transaction and no container).
 */
/** 400 `ACCOUNTING_STOCK_PERIOD_VALUATION_OFF` when the method is a period one, or the inventory method is `periodic`, and the switch is off. */
export async function assertPeriodValuationOpen(
  tx: DatabaseConnection,
  choice: {
    readonly method?: string | null;
    readonly inventoryMethod?: string | null;
  },
  field: string,
): Promise<void> {
  const asked =
    (typeof choice.method === 'string' &&
      (PERIOD_METHODS as readonly string[]).includes(choice.method)) ||
    choice.inventoryMethod === 'periodic';
  if (!asked || !(await featureIsOff(tx, 'periodValuation'))) return;
  throw stockError(
    'ACCOUNTING_STOCK_PERIOD_VALUATION_OFF',
    'Closing the price by period is switched off: choose a method that needs no close.',
    field,
    { method: choice.method ?? null, inventoryMethod: choice.inventoryMethod ?? null },
  );
}
