import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { CalendarCheck, Percent } from 'lucide-react';

/**
 * Cuối kỳ kho and Tỷ lệ lợi nhuận biên under the Kho module (docs/design/kho-ui.md, mục 7). Both read the settings items of the
 * valuation service (`stock.valuationPeriods`, `stock.retailMargins`); the server checks every request again.
 */
export const STOCK_PERIODS_ROUTE: AppClientRouteDefinition = {
  name: 'stockPeriods',
  path: 'periods',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'stock.valuationPeriods' },
    action: 'read',
  },
  navigation: { title: 'stockUi.period.title', icon: CalendarCheck },
  breadcrumb: { title: 'stockUi.period.title' },
  componentLoader: () => import('./period-close.js'),
};

export const STOCK_MARGINS_ROUTE: AppClientRouteDefinition = {
  name: 'stockRetailMargins',
  path: 'retail-margins',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'stock.retailMargins' },
    action: 'read',
  },
  navigation: { title: 'stockUi.margins.title', icon: Percent },
  breadcrumb: { title: 'stockUi.margins.title' },
  componentLoader: () => import('./retail-margins.js'),
};
