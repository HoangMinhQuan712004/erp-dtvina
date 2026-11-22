import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheetIcon, FileUpIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Outlet } from 'react-router';

import { useExcelTypes } from '#components/excel/model';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { usePageNavigate } from '#hooks/use-page-navigate';
import { SHELL_PAGE_TONES } from '#lib/module-tone';

import { ExcelHistory } from './history.js';

/**
 * Route `/excel`, "Nhập và xuất Excel" (build-plan.md, phase 12): the person's own exports and imports, newest first,
 * and "Nhập dữ liệu", which asks which type and opens the import. `GET /api/excel/tasks` answers only the caller's own
 * tasks, so the page needs no page authorization of its own; each type's import checks its own `import` action.
 */
export default function ExcelPage(): ReactElement {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const types = useExcelTypes().data?.filter((type) => type.import) ?? [];
  return (
    <PageContainer>
      <PageHeader
        icon={FileSpreadsheetIcon}
        tone={SHELL_PAGE_TONES.excel}
        title={t('excel.page.title')}
        description={t('excel.page.description')}
        primaryAction={
          types.length
            ? {
                label: t('excel.import.start'),
                icon: FileUpIcon,
                onClick: () => setPicking(true),
              }
            : undefined
        }
      />
      <ExcelHistory scope='mine' />
      <TypePicker open={picking} onOpenChange={setPicking} />
      <Outlet />
    </PageContainer>
  );
}

function TypePicker({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = usePageNavigate();
  const types = useExcelTypes().data?.filter((type) => type.import) ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('excel.import.pickTitle')}</DialogTitle>
          <DialogDescription>
            {t('excel.import.pickDescription')}
          </DialogDescription>
        </DialogHeader>
        <ul className='flex max-h-80 flex-col gap-1 overflow-y-auto'>
          {types.map((type) => (
            <li key={type.key}>
              <Button
                variant='ghost'
                className='h-auto min-h-11 w-full justify-start text-left'
                onClick={() => {
                  onOpenChange(false);
                  void navigate(
                    `/excel/import/${encodeURIComponent(type.key)}`,
                  );
                }}
              >
                <FileSpreadsheetIcon />
                <span className='flex flex-col'>
                  <span>{t(type.title)}</span>
                  <span className='text-xs text-muted-foreground'>
                    {t(
                      type.kind === 'catalog'
                        ? 'excel.import.kindCatalog'
                        : 'excel.import.kindDocument',
                    )}
                  </span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
