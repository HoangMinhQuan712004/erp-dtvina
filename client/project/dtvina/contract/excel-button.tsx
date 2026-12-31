import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheet } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { saveBlob } from '#components/print/model';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { contractSheet } from './excel.js';
import { CONTRACT_KEY } from './model.js';
import { isSigned, sumOf, type ContractRow } from './money.js';

/** "Xuất Excel" of the list of contracts: the rows its filters leave, with their money for who may see it. */
export function ContractExcelButton({
  rows,
}: {
  readonly rows: readonly ContractRow[];
}): ReactElement | null {
  const { t } = useTranslation();
  const can = useDocumentCan(CONTRACT_KEY, 'export').can;
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  if (!can) return null;
  const field = (name: string): string => t(`dtvContract.fields.${name}`);
  const money = (name: string): string => t(`dtvContract.money.${name}`);
  async function run(): Promise<void> {
    setBusy(true);
    try {
      const title = t('dtvContract.title');
      const today = companyToday();
      const sum = t('dtvContract.list.sum', {
        count: rows.filter(isSigned).length,
      });
      const stream = await api.stream({
        path: 'reports/export',
        method: 'POST',
        json: contractSheet(rows, sumOf(rows), {
          title,
          subtitle: dayText(today),
          number: t('documents.columns.number'),
          name: field('title'),
          customer: field('customerId'),
          signed: field('signDate'),
          ends: field('endDate'),
          total: money('total'),
          paid: money('paid'),
          owed: money('owed'),
          status: t('documents.columns.status'),
          sum,
          statusOf: (status) =>
            status === 'approved'
              ? t('dtvContract.signed')
              : t(`docs.statuses.${status}`, { defaultValue: status }),
          day: dayText,
        }),
      });
      await saveBlob(
        await new Response(stream).blob(),
        `${title} ${today}.xlsx`,
      );
    } catch {
      toaster.show({ type: 'error', title: t('dtvContract.list.excelFailed') });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      disabled={busy || !rows.length}
      onClick={() => void run()}
    >
      {busy ? <Spinner /> : <FileSpreadsheet aria-hidden />}
      {t('excel.export.menu')}
    </Button>
  );
}
