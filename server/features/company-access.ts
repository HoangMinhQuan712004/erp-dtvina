/**
 * Who reads and saves the company and what hangs on it: `accounting.settings`, and with Kế toán off (that item is then
 * refused to everyone) the System settings item instead.
 */
import type { Application } from '@nocobase/app-server/application';

import type { AuditEventRow } from '../audit/service.js';
import { ACCOUNTING_SETTINGS } from '../providers/accounting.js';
import { SYSTEM_SETTINGS } from '../providers/features.js';
import { featuresServiceToken } from './service.js';

export const booksOff = async (app: Application): Promise<boolean> =>
  (await app.container.resolve(featuresServiceToken).closed()).has(
    'accounting',
  );

/** The project took the fuller entry out of its forms (`fullEntry`, `.agents/rules/features.md`). */
export const shortEntry = async (app: Application): Promise<boolean> =>
  (await app.container.resolve(featuresServiceToken).closed()).has(
    'fullEntry',
  );

export async function companySettingsItem(app: Application): Promise<string> {
  return (await booksOff(app)) ? SYSTEM_SETTINGS.id : ACCOUNTING_SETTINGS.id;
}

/** The company's columns Thiết lập kho reads (the first three) and saves: open to whoever holds `stock.settings` as well. */
export const COMPANY_STOCK_READ: readonly string[] = [
  'companyName',
  'framework',
  'inventoryAccountingMethod',
  'valuationPeriodKind',
  'enableItemWiseInventoryAccount',
  'defaultInventoryAccount',
  'defaultInTransitWarehouse',
  'defaultWarehouse',
];
export const COMPANY_STOCK_WRITE: readonly string[] = [
  'inventoryAccountingMethod',
  'valuationPeriodKind',
  ...COMPANY_STOCK_READ.slice(4),
];

/** The company's columns Thiết lập mua hàng reads and saves, for whoever holds `purchasing.settings`, books on or off. */
export const COMPANY_BUYING_READ: readonly string[] = [
  'companyName',
  'defaultBuyingTerms',
  'vatMethod',
];
export const COMPANY_BUYING_WRITE: readonly string[] =
  COMPANY_BUYING_READ.slice(1);

/** What the Company screen still shows and saves with Kế toán off; the rest of the row is the books'. */
export const COMPANY_OPEN_FIELDS: readonly string[] = [
  'companyName',
  'taxId',
  'country',
  'dateOfEstablishment',
  'address',
  'phoneNo',
  'email',
  'website',
  'registrationDetails',
  'companyDescription',
  'companyLogo',
  'defaultLetterHead',
  'defaultLetterHeadReport',
  'defaultWarehouse',
  'defaultInTransitWarehouse',
  'vatMethod',
];

/** Kế toán off: a change of the company without the fields that are the books' own. */
export function withoutBooks(row: AuditEventRow): AuditEventRow {
  const fields = row.changes?.fields;
  if (row.action !== 'accounting.companyUpdate' || !fields) return row;
  return {
    ...row,
    changes: {
      ...row.changes,
      fields: Object.fromEntries(
        Object.entries(fields).filter(([name]) =>
          COMPANY_OPEN_FIELDS.includes(name),
        ),
      ),
    },
  };
}
