import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardCheck, Plus } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentCellRenderers,
} from '#components/document-list';
import { usePageSearch } from '#hooks/use-page-search';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { INSPECTION, inspectionHref, INSPECTIONS_PATH } from './model.js';
import { ResultBadge } from './result.js';

const QUANTITIES = ['checkedQty', 'passedQty', 'failedQty'] as const;
const COLUMNS = [
  'number',
  'workOrderId',
  'itemId',
  'result',
  'operationId',
  'inspectedOn',
  'inspector',
  ...QUANTITIES,
  'status',
];

/** Phiếu KCS: every inspection, the newest first. */
export default function InspectionsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(INSPECTION, 'create').can;
  const cells = useMemo<DocumentCellRenderers>(
    () => ({
      workOrderId: (record) => (
        <Link
          to={`${WORK_ORDER_PATH}/${encodeURIComponent(textOf(record.workOrderId))}`}
          className='relative z-10 text-primary tabular-nums hover:underline'
        >
          {textOf(record.workOrderNumber)}
        </Link>
      ),
      result: (record) => (
        <ResultBadge
          result={record.result === 'fail' ? 'fail' : 'pass'}
          waived={Boolean(record.waivedAt)}
        />
      ),
      ...Object.fromEntries(
        QUANTITIES.map((name) => [
          name,
          (record: Readonly<Record<string, unknown>>) => (
            <span
              className={
                name === 'failedQty' && Number(record[name]) > 0
                  ? 'text-destructive tabular-nums'
                  : 'tabular-nums'
              }
            >
              {formatAmount(textOf(record[name]) || '0', i18n.language)}
            </span>
          ),
        ]),
      ),
    }),
    [i18n.language],
  );
  return (
    <DocumentListPage
      type={INSPECTION}
      titleKey='dtvInspection.title'
      headIcon={{ icon: ClipboardCheck, tone: 'amber' }}
      columns={COLUMNS}
      hiddenColumns={['passedQty']}
      cellOf={cells}
      recordHref={(record) => inspectionHref(record.id)}
      listToolbar={{
        quickTabs: {
          label: t('listToolbar.tabsLabel'),
          tabs: [
            { value: 'all', label: t('listToolbar.tabs.all') },
            ...(['pass', 'fail'] as const).map((value) => ({
              value,
              label: t(`dtvInspection.results.${value}`),
              conditions: [
                { field: 'result', op: 'in' as const, value: [value] },
              ],
            })),
          ],
        },
        hideByDefault: 'cancelled',
      }}
      primaryAction={
        create
          ? {
              label: t('dtvInspection.new'),
              icon: Plus,
              render: (
                <Link to={{ pathname: `${INSPECTIONS_PATH}/new`, search }} />
              ),
            }
          : undefined
      }
    />
  );
}
