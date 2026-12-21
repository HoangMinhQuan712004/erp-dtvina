import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Warehouse } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { numberText } from './data.js';
import { useWarehousePanel } from './warehouse-panel.js';

const LIST = '/stock/warehouses';

/**
 * The "Kho con" tab of a group warehouse (mock kho.html ?s=nhom): its direct children with what each, and everything under it, holds,
 * and "Thêm kho con", which opens the catalog's own form with this warehouse as the parent (`?under=`). The "Cần chú ý" column belongs
 * to the minimum levels of the later stage and is not drawn.
 */
export function WarehouseChildrenTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const id = String(page.bundle?.record.id ?? '');
  const panel = useWarehousePanel(id).data?.data;
  // Duplicating a record asks for the same permission as creating one.
  const mayAdd = page.bundle?.permissions.duplicate === true;
  const add = mayAdd ? (
    <Button
      nativeButton={false}
      render={
        <Link
          to={{
            pathname: `${LIST}/new`,
            search: `?under=${encodeURIComponent(id)}`,
          }}
        />
      }
    >
      <Plus aria-hidden />
      {t('stockUi.warehouse.addChild')}
    </Button>
  ) : null;
  if (!panel) return <div className='h-24' aria-busy />;
  if (panel.childRows.length === 0)
    return (
      <div className='flex flex-col items-start gap-3'>
        <EmptyState
          icon={Warehouse}
          tone='teal'
          title={t('stockUi.warehouse.noChildren')}
        />
        {add}
      </div>
    );
  return (
    <section className='flex flex-col gap-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='flex items-baseline gap-2 text-sm font-semibold'>
          {t('stockUi.warehouse.childrenTitle')}
          <span className='font-normal text-muted-foreground'>
            {t('stockUi.warehouse.childrenCount', {
              count: panel.childRows.length,
            })}
          </span>
        </h2>
        {add}
      </div>
      <div className='hidden overflow-x-auto rounded-xl border md:block'>
        <Table data-column-lines>
          <TableHeader>
            <TableRow>
              <TableHead>{t('stockUi.warehouse.childrenTitle')}</TableHead>
              <TableHead className='min-[769px]:max-[1279px]:hidden'>
                {t('stockUi.warehouse.facts.type')}
              </TableHead>
              <TableHead className='text-right'>
                {t('stockUi.warehouse.itemsWithStock')}
              </TableHead>
              {panel.priced === false ? null : (
                <TableHead className='text-right'>
                  {t('stockUi.item.columns.value')}
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {panel.childRows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <Link
                    to={`${LIST}/${encodeURIComponent(row.id)}`}
                    className='flex items-center gap-2 font-medium text-primary hover:underline'
                  >
                    <Warehouse
                      className='size-4 text-muted-foreground'
                      aria-hidden
                    />
                    {row.name ?? row.id}
                  </Link>
                </TableCell>
                <TableCell className='min-[769px]:max-[1279px]:hidden'>
                  {row.warehouseType ??
                    (row.isGroup ? t('stockUi.warehouse.groupKind') : '')}
                </TableCell>
                <TableCell className='text-right tabular-nums'>
                  {row.itemsWithStock}
                </TableCell>
                {panel.priced === false ? null : (
                  <TableCell className='text-right tabular-nums'>
                    {numberText(row.totalValue, language)}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className='flex flex-col gap-2 md:hidden'>
        {panel.childRows.map((row) => (
          <li key={row.id} className='rounded-xl border p-3 text-sm'>
            <Link
              to={`${LIST}/${encodeURIComponent(row.id)}`}
              className='flex items-baseline justify-between gap-3 font-medium text-primary'
            >
              <span>{row.name ?? row.id}</span>
              {panel.priced === false ? null : (
                <span className='tabular-nums text-foreground'>
                  {numberText(row.totalValue, language)}
                </span>
              )}
            </Link>
            <div className='flex items-baseline justify-between gap-3 text-muted-foreground'>
              <span>{row.warehouseType ?? ''}</span>
              <span>
                {t('stockUi.warehouse.itemsCount', {
                  count: row.itemsWithStock,
                })}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
