import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { createElement, useMemo } from 'react';

import type { DocumentRecord } from '#components/document-list';

import { underTest } from '../../../../server/features/project.js';
import { quickTabsOf } from '../../../pages/catalogs/list-options.js';
import { BOM_KEY } from '../../../pages/manufacturing/bom/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { BomCell } from './bom-cell.js';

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
              cell: ({ row }) =>
                createElement(BomCell, { itemId: row.original.id }),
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
