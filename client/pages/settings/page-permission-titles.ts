import { CATALOG_PLACES } from '../catalogs/modules.js';
import type { PagePermissionTitles } from './page-permissions.js';

/** Permission labels for application pages without navigation/breadcrumb titles (including overlays).
 * Keys are existing route names; values are application translation keys.
 * Do not add navigation/breadcrumbs or change authorization ids just to name a permission.
 */
export const pagePermissionTitles: PagePermissionTitles = {
  // A notification's drawer shares the delivery history's grant (`page:notification.logs`).
  notificationLog: 'notificationSettings.history.tab',
  // A journal entry's add form and drawer share their list's grant.
  accountingJournalEntriesNew: 'accountingDocument.journal.title',
  accountingJournalEntriesRecord: 'accountingDocument.journal.title',
  salesInvoicesNew: 'accountingInvoice.sales.title',
  salesInvoicesRecord: 'accountingInvoice.sales.title',
  purchaseInvoicesNew: 'accountingInvoice.purchase.title',
  purchaseInvoicesRecord: 'accountingInvoice.purchase.title',
  // A catalog's add form and record drawer share their list's grant.
  ...Object.fromEntries(
    CATALOG_PLACES.flatMap((place) =>
      ['New', 'Record'].map((child) => [
        `${place.name}${child}`,
        `catalogs.${place.key}.title`,
      ]),
    ),
  ),
};
