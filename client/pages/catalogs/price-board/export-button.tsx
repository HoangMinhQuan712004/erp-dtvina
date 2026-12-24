/** "Xuất Excel" of "Bảng giá": the rows the filter finds, with the columns as shown (`GET /api/priceBoard/export`). */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Download } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { DropdownMenuItem } from '#components/ui/dropdown-menu';
import { Spinner } from '#components/ui/spinner';
import { saveBlob } from '#components/print/model';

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
  asItem = false,
}: {
  readonly levels: Levels;
  /** The table's columns as shown, in their order. */
  readonly columns: readonly string[];
  /** Whether items have groups at all. */
  readonly groups: boolean;
  readonly search: string;
  readonly group?: string;
  readonly missing: Missing;
  /** Drawn as an item of the toolbar's "⋯" menu (a phone), as the item list's export is. */
  readonly asItem?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const can = useDocumentCan('priceList', 'export').can;
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const run = async (): Promise<void> => {
    const keys = columns.filter((key) => {
      // The file starts with the code by itself, and the menu column holds nothing.
      if (key === 'code' || key === 'actions') return false;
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
  if (asItem)
    return (
      <DropdownMenuItem data-slot='price-export' onClick={() => void run()}>
        <Download aria-hidden />
        {t('excel.export.menu')}
      </DropdownMenuItem>
    );
  return (
    <Button
      type='button'
      variant='secondary'
      disabled={busy}
      data-slot='price-export'
      onClick={() => void run()}
    >
      {busy ? <Spinner /> : <Download aria-hidden />}
      <span className='max-md:sr-only'>{t('excel.export.menu')}</span>
    </Button>
  );
}
