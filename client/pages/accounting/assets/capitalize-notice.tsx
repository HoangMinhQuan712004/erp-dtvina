import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  CAPITALIZATION_KEY,
  CAPITALIZATION_PATH,
  needsCapitalization,
} from './adjust-model.js';

interface Row {
  readonly id: string;
  readonly status: string;
}

/** The address of the capitalisation form that takes this card as its target (asset.js `create_asset_capitalization`). */
// eslint-disable-next-line react-refresh/only-export-components -- the address is shared with the card's actions.
export const newCapitalizationTo = (assetId: string, search = ''): string =>
  `/accounting${CAPITALIZATION_PATH}/new?fromAsset=${encodeURIComponent(assetId)}${search ? `&${search.replace(/^\?/u, '')}` : ''}`;

/**
 * "Vốn hoá tài sản này trước khi duyệt" on a composite card that is still a draft (asset.js `refresh`): the card cannot be approved until
 * an approved capitalisation names it (`ACCOUNTING_ASSET_CAPITALIZE_FIRST`). The button makes the capitalisation (or opens the draft one
 * that already exists) with this card as its target.
 */
export function CapitalizeNotice({
  id,
  draft,
  assetType,
}: {
  readonly id: string;
  readonly draft: boolean;
  readonly assetType: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const search = usePageSearch();
  const canCreate = useDocumentCan(CAPITALIZATION_KEY, 'create').can;
  const wanted = needsCapitalization({ approved: !draft, draft, assetType }, false);
  const filter = JSON.stringify([{ field: 'targetAsset', op: 'eq', value: id }]);
  const read = useListData<{ data: { items: Row[] } }>(
    `documents/${CAPITALIZATION_KEY}/records?filter=${encodeURIComponent(filter)}&limit=20`,
    { active: wanted && Boolean(id), scopes: [`documents/${CAPITALIZATION_KEY}`] },
  );
  const rows = read.data?.data.items;
  if (!wanted || !rows) return null;
  // asset.js `has_active_capitalization`: with an approved capitalisation naming the card there is nothing to say.
  if (rows.some((row) => row.status === 'approved')) return null;
  return (
    <Alert data-slot='asset-capitalize-first' className='items-start'>
      <TriangleAlert aria-hidden />
      <AlertTitle>{t('accounting.assetAdjustActions.capitalizeFirst')}</AlertTitle>
      {canCreate ? (
        <AlertDescription>
          <Button
            size='sm'
            variant='outline'
            className='pointer-coarse:min-h-11'
            data-action='asset-capitalize'
            render={<Link to={newCapitalizationTo(id, search)} />}
            nativeButton={false}
          >
            {t('accounting.assetAdjustActions.capitalize')}
          </Button>
        </AlertDescription>
      ) : null}
    </Alert>
  );
}
