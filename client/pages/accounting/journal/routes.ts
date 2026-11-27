import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { BookOpenText } from 'lucide-react';

import { JOURNAL_KEY } from './config.js';

const title = 'accountingDocument.journal.title';

/**
 * The journal entry under the accounting module: its list, the add form and the entry's drawer as the list's children.
 * Like the catalogs, the page opens for whoever may view the document type (owner decision 2026-11-25); the server checks
 * every request on its own.
 */
export const JOURNAL_ROUTE: AppClientRouteDefinition = {
  name: 'accountingJournalEntries',
  path: 'journal-entries',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: `doc.${JOURNAL_KEY}` },
    action: 'view',
  },
  navigation: { title, icon: BookOpenText },
  breadcrumb: { title },
  componentLoader: () =>
    import('./list-page.js').then((page) => ({
      default: page.JournalListPage,
    })),
  children: [
    {
      name: 'accountingJournalEntriesNew',
      path: 'new',
      presentation: {
        kind: 'drawer',
        title: 'accountingDocument.journal.newTitle',
      },
      componentLoader: () =>
        import('./create.js').then((page) => ({
          default: page.JournalCreatePage,
        })),
    },
    {
      name: 'accountingJournalEntriesRecord',
      path: ':id',
      presentation: { kind: 'drawer', title },
      componentLoader: () =>
        import('./record-drawer.js').then((page) => ({
          default: page.JournalRecordPage,
        })),
    },
  ],
};
