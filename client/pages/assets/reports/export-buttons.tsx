import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useExcelExport } from '#components/excel/use-excel-export';
import { Button } from '#components/ui/button';

type Report = 'byLocation' | 'maintenanceDue';
type Format = 'xlsx' | 'pdf';

/**
 * "Xuất Excel" and "In" (a PDF) of an equipment report: the filters of the screen go to the server, which writes the same rows in the
 * background like every export (import-export.md); the dialog follows the task and the file downloads when it is ready.
 */
export function ExportButtons({
  report,
  filters,
  title,
}: {
  readonly report: Report;
  readonly filters: Readonly<Record<string, string>>;
  readonly title: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const exporter = useExcelExport();
  const [busy, setBusy] = useState<Format | null>(null);
  const can = useDocumentCan('asset', 'export').can;
  const run = (format: Format): void => {
    const language = i18n.language.startsWith('vi')
      ? 'vi'
      : i18n.language.startsWith('zh')
        ? 'zh'
        : 'en';
    setBusy(format);
    exporter
      .start(
        'assets/reports/export',
        {
          report,
          format,
          language,
          filters: Object.fromEntries(
            Object.entries(filters).filter(([, value]) => value !== ''),
          ),
        },
        title,
      )
      .catch(() =>
        toaster.show({
          type: 'error',
          title: t('assetsOwn.reports.exportFailed'),
        }),
      )
      .finally(() => setBusy(null));
  };
  if (!can) return <></>;
  return (
    <>
      <Button
        type='button'
        variant='secondary'
        disabled={busy !== null}
        data-slot='assets-report-excel'
        className='pointer-coarse:min-h-11'
        onClick={() => run('xlsx')}
      >
        <FileSpreadsheet aria-hidden />
        {t('assetsOwn.reports.excel')}
      </Button>
      <Button
        type='button'
        variant='secondary'
        disabled={busy !== null}
        data-slot='assets-report-print'
        className='pointer-coarse:min-h-11'
        onClick={() => run('pdf')}
      >
        <Printer aria-hidden />
        {t('assetsOwn.reports.print')}
      </Button>
      {exporter.dialog}
    </>
  );
}
