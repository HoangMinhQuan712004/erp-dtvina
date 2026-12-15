import { createServiceToken, type ServiceToken } from '@nocobase/service-provider';

import type { StockMethodChangeService } from './method-change.js';
import type { StockPeriodService } from './period.js';
import type { StockRatesService } from './rates.js';

/** The services of the valuation methods (K1b), registered by `StockProvider` and resolved by the routes. */
export const stockRatesServiceToken: ServiceToken<StockRatesService> =
  createServiceToken<StockRatesService>('erp2.stock.rates');
export const stockPeriodServiceToken: ServiceToken<StockPeriodService> =
  createServiceToken<StockPeriodService>('erp2.stock.period');
export const stockMethodChangeServiceToken: ServiceToken<StockMethodChangeService> =
  createServiceToken<StockMethodChangeService>('erp2.stock.methodChange');
