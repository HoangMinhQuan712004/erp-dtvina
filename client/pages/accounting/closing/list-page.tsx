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
import { CLOSING_COLUMNS, CLOSING_KEY, CLOSING_PATH } from './config.js';

const LIST_PATH = `/accounting${CLOSING_PATH}`;

/** The period closing vouchers, listed with the shared document list; a row opens the voucher's drawer over it. */
export function ClosingListPage(): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(CLOSING_KEY, 'create').can;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${LIST_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  return (
    <DocumentListPage
      type={CLOSING_KEY}
      columns={CLOSING_COLUMNS}
      recordHref={recordHref}
      listToolbar={{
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
          ],
        },
        hideByDefault: 'cancelled',
        savedViews: true,
        common: ['fiscalYear', 'periodEndDate', 'gleProcessingStatus', 'ownerId'],
      }}
      actions={
        create ? (
          <Button
            className='pointer-coarse:min-h-11'
            render={<Link to={{ pathname: `${LIST_PATH}/new`, search }} />}
            nativeButton={false}
          >
            <Plus aria-hidden />
            {t('accountingClosing.new')}
          </Button>
        ) : undefined
      }
    />
  );
}
