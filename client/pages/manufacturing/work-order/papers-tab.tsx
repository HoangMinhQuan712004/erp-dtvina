/**
 * "Chứng từ" of a work order's view (mock `xem-lenh`): the order it is made for and the papers made from it, in the
 * shared strip and table. Read from the page bundle, so nothing more is asked of the server.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { RecordPageBundle } from '#components/record-page/model';

import {
  LinkedDocuments,
  linkedRows,
} from '../../catalogs/linked-documents.js';
import { usePapersWithPage } from '../../../project/dtvina/work-order/card-links.js';
import { relatedDocuments } from '../../purchasing/model.js';

const PATHS: Readonly<Record<string, string>> = {
  salesOrder: '/sales/orders',
  jobCard: '/manufacturing/job-cards',
  manufactureTransfer: '/manufacturing/transfers',
  manufactureConsumption: '/manufacturing/consumptions',
  manufactureEntry: '/manufacturing/entries',
  materialRequest: '/purchasing/material-requests',
  purchaseOrder: '/purchasing/purchase-orders',
  purchaseReceipt: '/purchasing/purchase-receipts',
};

export function PapersTab({
  bundle,
}: {
  readonly bundle: RecordPageBundle;
}): ReactElement {
  const { t } = useTranslation();
  // Project edition: dtvina, a job card has no page.
  const paths = usePapersWithPage(PATHS);
  return (
    <LinkedDocuments
      rows={linkedRows(relatedDocuments(bundle), paths, t)}
      empty={t('shortForms.view.noPapers')}
      slot='work-order-papers'
    />
  );
}
