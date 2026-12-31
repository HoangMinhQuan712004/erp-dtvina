import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocumentRecord } from '#components/document-list';

import { underTest } from '../../../../server/features/project.js';
import { quickTabsOf } from '../../../pages/catalogs/list-options.js';
import { BOM_KEY, BOM_PATH } from '../../../pages/manufacturing/bom/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useItemBoms } from './item-boms.js';

/** The BOM of the item of a row: its number, or that a product has none. Nothing for what is bought. */
function BomCell({ itemId }: { readonly itemId: string }): ReactElement | null {
  const { t } = useTranslation();
  const bom = useItemBoms()?.[itemId];
  if (bom === undefined) return null;
  if (!bom)
    return (
      <span className='text-tone-amber-foreground'>{t('dtvBom.none')}</span>
    );
  return (
    <span className='grid'>
      <Link
        to={`${BOM_PATH}/${encodeURIComponent(bom.id)}`}
        className='font-medium whitespace-nowrap text-primary tabular-nums hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
      >
        {bom.number ?? t('dtvBom.unnumbered')}
      </Link>
      {bom.standard ? null : (
        <small className='text-xs text-muted-foreground'>
          {t('dtvBom.notStandard')}
        </small>
      )}
    </span>
  );
}

const NONE: readonly ColumnDef<DocumentRecord>[] = [];

/** The column "BOM" of the list of products (`client/pages/catalogs/list-page.tsx`), for who may view BOMs. */
function useBomColumns(catalog: string): readonly ColumnDef<DocumentRecord>[] {
  const { t } = useTranslation();
  const may = useDocumentCan(catalog === 'item' ? BOM_KEY : '', 'view').can;
  return useMemo<readonly ColumnDef<DocumentRecord>[]>(
    () =>
      may
        ? [
            {
              id: 'dtvBom',
              header: t('dtvBom.title'),
              enableSorting: false,
              meta: { label: t('dtvBom.title'), fitWidth: 130, minWidth: 110 },
              cell: ({ row }) => <BomCell itemId={row.original.id} />,
            },
          ]
        : NONE,
    [may, t],
  );
}

/** The core's tests read the core's list. */
export const useOwnColumns: typeof useBomColumns = underTest
  ? () => NONE
  : useBomColumns;

/** Goods and services are a filter of the list of products, not tabs over it. */
export const ownQuickTabs: typeof quickTabsOf = (key, label) =>
  key === 'item' && !underTest ? undefined : quickTabsOf(key, label);
