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
