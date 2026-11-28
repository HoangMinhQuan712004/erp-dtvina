import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentRecord,
} from '#components/document-list';
import { Button } from '#components/ui/button';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { JOURNAL_KEY } from './config.js';

/** The columns of the list: the number and status first, then what an accountant scans for (docs/design/accounting-ui.md 4). */
const COLUMNS = [
  'number',
  'status',
  'voucherType',
  'postingDate',
  'payToRecdFrom',
  'remark',
  'totalDebit',
  'chequeNo',
  'billNo',
  'ownerId',
  'createdAt',
  'updatedAt',
] as const;

/** The journal entries, listed with the shared document list; a row opens the entry's drawer over it. */
export function JournalListPage(): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const links = useCatalogLinks('accounting');
  const listPath = links.listPath(JOURNAL_KEY) ?? '/accounting/journal-entries';
  const create = useDocumentCan(JOURNAL_KEY, 'create').can;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${listPath}/${encodeURIComponent(record.id)}`,
    [listPath],
  );
  return (
    <DocumentListPage
      type={JOURNAL_KEY}
      columns={COLUMNS}
      recordHref={recordHref}
      listToolbar={{
        // Quick tabs: delete this declaration to turn them off (components.md, "client/components/list-toolbar/").
        quickTabs: {
          label: t('listToolbar.tabsLabel'),
          tabs: [
            { value: 'all', label: t('listToolbar.tabs.all') },
            {
              value: 'draft',
              label: t('listToolbar.tabs.draft'),
              conditions: [{ field: 'status', op: 'in', value: ['draft'] }],
            },
            {
              value: 'approved',
              label: t('listToolbar.tabs.approved'),
              conditions: [{ field: 'status', op: 'in', value: ['approved'] }],
            },
            {
              value: 'opening',
              label: t('listToolbar.tabs.opening'),
              conditions: [
                { field: 'voucherType', op: 'eq', value: 'openingEntry' },
              ],
            },
          ],
        },
        hideByDefault: 'cancelled',
        savedViews: true,
        common: ['postingDate', 'voucherType', 'totalDebit', 'ownerId'],
      }}
      actions={
        create ? (
          <Button
            className='pointer-coarse:min-h-11'
            render={<Link to={{ pathname: `${listPath}/new`, search }} />}
            nativeButton={false}
          >
            <Plus aria-hidden />
            {t('accountingDocument.journal.new')}
          </Button>
        ) : undefined
      }
    />
  );
}
