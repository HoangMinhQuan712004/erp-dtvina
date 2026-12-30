import { useTranslation } from '@nocobase/i18n/client';
import { Calculator, Plus } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentCellRenderers,
  type DocumentRecord,
} from '#components/document-list';
import { usePageSearch } from '#hooks/use-page-search';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { COSTING, costingHref, COSTINGS_PATH } from './model.js';

const MONEY = [
  'matTotal',
  'addTotal',
  'laborTotal',
  'deprTotal',
  'mgmtTotal',
  'unitCost',
  'lotTotal',
] as const;
const COLUMNS = [
  'number',
  'name',
  'itemId',
  'status',
  'postingDate',
  ...MONEY,
  'lot',
];

export default function CostingPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(COSTING, 'create').can;
  const cells = useMemo<DocumentCellRenderers>(
    () =>
      Object.fromEntries(
        MONEY.map((name) => [
          name,
          (record: DocumentRecord) =>
            record[name] == null ? null : (
              <span className='tabular-nums'>
                {formatAmount(
                  String(Math.round(Number(record[name]))),
                  i18n.language,
                )}
              </span>
            ),
        ]),
      ),
    [i18n.language],
  );
  return (
    <DocumentListPage
      type={COSTING}
      titleKey='dtvCosting.title'
      headIcon={{ icon: Calculator, tone: 'orange' }}
      columns={COLUMNS}
      hiddenColumns={['addTotal', 'lot']}
      cellOf={cells}
      recordHref={(record) => costingHref(record.id)}
      primaryAction={
        create
          ? {
              label: t('dtvCosting.create.title'),
              icon: Plus,
              render: (
                <Link to={{ pathname: `${COSTINGS_PATH}/new`, search }} />
              ),
            }
          : undefined
      }
    />
  );
}
