/** "Xuất Excel" of "Bảng giá": the rows the filter finds, with the columns as shown (`GET /api/priceBoard/export`). */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Download } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { saveBlob } from '#components/print/model';
import { cn } from '#lib/utils';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import type { Levels, Missing } from './model';

const SIDE_OF: Readonly<Record<string, keyof Levels>> = {
  lastRate: 'buying',
  buying: 'buying',
  selling: 'selling',
};

export function PriceExportButton({
  levels,
  columns,
  groups,
  search,
  group,
  missing,
  phone,
}: {
  readonly levels: Levels;
  /** The table's columns as shown; absent where no table is drawn. */
  readonly columns?: readonly string[];
  /** Whether items have groups at all. */
  readonly groups: boolean;
  readonly search: string;
  readonly group?: string;
  readonly missing: Missing;
  readonly phone: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const can = useDocumentCan('priceList', 'export').can;
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const run = async (): Promise<void> => {
    const keys = (
      columns ?? ['name', 'group', 'uom', 'lastRate', 'buying', 'selling']
    ).filter((key) => {
      if (key === 'group') return groups;
      const side = SIDE_OF[key];
      return !side || levels[side] === 'view' || levels[side] === 'edit';
    });
    const params = new URLSearchParams({
      columns: JSON.stringify(
        keys.map((key) => ({
          key,
          title: t(`priceBoard.columns.${key === 'name' ? 'item' : key}`),
        })),
      ),
      codeTitle: t('documents.columns.code', { defaultValue: 'Mã' }),
    });
    if (search) params.set('q', search);
    if (group) params.set('itemGroup', group);
    if (missing !== 'all') params.set('missing', missing);
    setBusy(true);
    try {
      const stream = await api.stream({
        path: `priceBoard/export?${params.toString()}`,
      });
      await saveBlob(await new Response(stream).blob(), 'bang-gia.xlsx');
    } catch {
      toaster.show({ type: 'error', title: t('priceBoard.exportFailed') });
    } finally {
      setBusy(false);
    }
  };
  if (!can) return null;
  return (
    <Button
      type='button'
      variant='secondary'
      disabled={busy}
      aria-label={t('excel.export.menu')}
      data-slot='price-export'
      className={cn('rounded-[9px]', phone ? 'size-[44px] px-0' : 'h-[38px]')}
      onClick={() => void run()}
    >
      {busy ? <Spinner /> : <Download aria-hidden />}
      {phone ? null : t('excel.export.menu')}
    </Button>
  );
}
