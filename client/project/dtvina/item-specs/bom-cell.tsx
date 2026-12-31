import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { BOM_PATH } from '../../../pages/manufacturing/bom/model.js';
import { useItemBoms } from './item-boms.js';

/** The BOM of the item of a row: its number, or that a product has none. Nothing for what is bought. */
export function BomCell({
  itemId,
}: {
  readonly itemId: string;
}): ReactElement | null {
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
