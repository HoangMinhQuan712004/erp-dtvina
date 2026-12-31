import { useTranslation } from '@nocobase/i18n/client';
import { ListTree } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { BOM_KEY, BOM_PATH } from '../../../pages/manufacturing/bom/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useItemBom } from './item-boms.js';

/** "BOM" of a product: which one, and each material for one unit of it. */
export function ItemBomTab({
  itemId,
  uom,
}: {
  readonly itemId: string;
  readonly uom: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { made, failed } = useItemBom(itemId);
  const mayCreate = useDocumentCan(BOM_KEY, 'create').can;
  if (failed)
    return (
      <p role='alert' className='text-sm text-destructive'>
        {t('dtvBom.failed')}
      </p>
    );
  if (!made) return <Skeleton className='h-40 w-full' />;
  const { bom, materials, hidden } = made;
  if (hidden)
    return (
      <p className='py-6 text-sm text-muted-foreground'>{t('dtvBom.hidden')}</p>
    );
  if (!bom)
    return (
      <EmptyState
        icon={ListTree}
        tone='amber'
        title={t('dtvBom.noneYet')}
        description={t('dtvBom.noneHint')}
        action={
          mayCreate ? (
            <Button
              nativeButton={false}
              className='pointer-coarse:min-h-11'
              render={
                <Link
                  to={`${BOM_PATH}/new?itemId=${encodeURIComponent(itemId)}`}
                />
              }
            >
              {t('dtvBom.create')}
            </Button>
          ) : undefined
        }
      />
    );
  return (
    <div className='grid gap-3' data-slot='dtv-item-bom'>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
        <b className='text-base tabular-nums'>
          {bom.number ?? t('dtvBom.unnumbered')}
        </b>
        <span className='text-sm text-muted-foreground'>
          {t('dtvBom.lines', { count: materials.length })}
        </span>
        {bom.standard ? null : (
          <span className='text-sm text-tone-amber-foreground'>
            {t('dtvBom.notStandardHint')}
          </span>
        )}
        <Button
          variant='outline'
          nativeButton={false}
          className='ml-auto pointer-coarse:min-h-11'
          render={<Link to={`${BOM_PATH}/${encodeURIComponent(bom.id)}`} />}
        >
          <ListTree aria-hidden />
          {t('dtvBom.open')}
        </Button>
      </div>
      <div className='rounded-lg border bg-card'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('dtvBom.material')}</TableHead>
              <TableHead className='text-right'>
                {t('dtvBom.perUnit', { uom: uom.toLocaleLowerCase() })}
              </TableHead>
              <TableHead>{t('dtvBom.uom')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {materials.map((row) => (
              <TableRow key={row.id}>
                <TableCell className='whitespace-normal'>
                  <Link
                    to={`/stock/items/${encodeURIComponent(row.itemId)}`}
                    className='font-medium text-primary hover:underline'
                  >
                    {row.itemName}
                  </Link>
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  {formatAmount(String(row.qty), i18n.language)}
                </TableCell>
                <TableCell>{row.uom}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** Over what a BOM says of itself (`record-parts.tsx`): the way back to the product it makes. */
export function ProductOfBom({
  itemId,
  name,
}: {
  readonly itemId: string;
  readonly name: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <p className='text-sm text-muted-foreground'>
      {t('dtvBom.product')}{' '}
      <Link
        to={`/stock/items/${encodeURIComponent(itemId)}?detailTab=dtvBom`}
        className='font-medium text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
      >
        {name}
      </Link>
    </p>
  );
}
