import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { PackageSearch, TriangleAlert } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ChoiceCombobox } from '#components/choice-combobox';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { PaperLink } from '../plan/refs.js';
import { choicesOf, filtered, valueOf, type OnHand } from './model.js';

const PAGE = 100;
/** How many orders a row names before it says how many more there are. */
const NAMED = 2;
const NUMBER = 'text-right tabular-nums';

/** Tồn kho: what each warehouse holds of each item now, what of it is owed, what is coming, and what has run low. */
export default function StockPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(PAGE);
  const read = useListData<{ data: readonly OnHand[] }>('dtv/stock/onHand', {
    keepPreviousData: true,
    scopes: [
      'documents/item',
      'documents/dtvGoodsReceipt',
      'documents/dtvGoodsIssue',
      'documents/stockEntry',
      'documents/salesOrder',
      'documents/purchaseOrder',
      'documents/workOrder',
    ],
  });
  const all = read.data?.data;
  const filter = {
    q: params.get('q') ?? '',
    warehouse: params.get('warehouse') ?? '',
    group: params.get('group') ?? '',
    low: params.get('low') === '1',
  };
  const set = (name: string, value: string): void => {
    setLimit(PAGE);
    setParams(
      (held) => {
        const next = new URLSearchParams(held);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  };
  const rows = all && filtered(all, filter);
  const lowCount = (all ?? []).filter((row) => row.low).length;
  const total = rows && valueOf(rows);
  const priced = total !== undefined;
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const word = (key: string): string => t(`dtvStock.${key}`);
  const held = (row: OnHand): ReactNode =>
    row.held ? (
      <>
        {figure(row.held)}
        <small className='block text-xs whitespace-normal text-muted-foreground'>
          {row.holders.slice(0, NAMED).map(({ type, id, number }, index) => (
            <span key={id ?? index}>
              {index ? ', ' : ''}
              <PaperLink
                to={
                  id
                    ? `${type === 'workOrder' ? WORK_ORDER_PATH : '/sales/orders'}/${encodeURIComponent(id)}`
                    : undefined
                }
              >
                {number ?? t(`dtvOrder.materials.${type}`)}
              </PaperLink>
            </span>
          ))}
          {row.holders.length > NAMED
            ? ` ${t('dtvOrder.materials.heldMore', { count: row.holders.length - NAMED })}`
            : ''}
        </small>
      </>
    ) : (
      ''
    );
  const coming = (row: OnHand): ReactNode => (
    <>
      {row.coming ? figure(row.coming) : ''}
      {row.making ? (
        <small className='block text-xs text-muted-foreground'>
          {t('dtvStock.making', { qty: figure(row.making) })}
        </small>
      ) : null}
    </>
  );
  const least = (row: OnHand): ReactNode =>
    row.min === null ? null : (
      <span
        className={cn(
          'inline-flex items-center gap-1',
          row.low && 'font-semibold text-destructive',
        )}
      >
        {row.low ? (
          <TriangleAlert aria-label={word('low')} className='size-3.5' />
        ) : null}
        {figure(row.min)}
      </span>
    );
  const name = (row: OnHand): ReactElement => (
    <Link
      to={`/stock/items/${encodeURIComponent(row.item)}`}
      className='font-medium text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
    >
      {row.name}
    </Link>
  );
  const place = (row: OnHand): string => row.warehouseName ?? word('noPlace');
  return (
    <PageContainer className='space-y-4' data-slot='dtv-stock'>
      <PageHeader title={word('title')} icon={PackageSearch} tone='teal' />
      <div className='flex flex-wrap gap-2'>
        <Input
          type='search'
          aria-label={word('search')}
          placeholder={word('search')}
          className='w-full sm:w-72'
          value={filter.q}
          onChange={(event) => set('q', event.target.value)}
        />
        <ChoiceCombobox
          label={word('warehouse')}
          value={filter.warehouse}
          options={choicesOf(
            all ?? [],
            (row) => row.warehouse,
            (row) => row.warehouseName,
          )}
          placeholder={word('anyWarehouse')}
          clearable
          className='w-full sm:w-52'
          onChange={(value) => set('warehouse', value)}
        />
        <ChoiceCombobox
          label={word('group')}
          value={filter.group}
          options={choicesOf(
            all ?? [],
            (row) => row.group,
            (row) => row.group,
          )}
          placeholder={word('anyGroup')}
          clearable
          className='w-full sm:w-52'
          onChange={(value) => set('group', value)}
        />
        <Button
          type='button'
          variant={filter.low ? 'default' : 'outline'}
          aria-pressed={filter.low}
          className='pointer-coarse:min-h-11'
          onClick={() => set('low', filter.low ? '' : '1')}
        >
          <TriangleAlert aria-hidden />
          {t('dtvStock.onlyLow', { count: lowCount })}
        </Button>
      </div>
      {read.error && !all ? (
        <EmptyState
          icon={PackageSearch}
          tone='teal'
          title={word('failed')}
          action={
            <Button type='button' variant='outline' onClick={read.reload}>
              {word('retry')}
            </Button>
          }
        />
      ) : !rows ? (
        <Skeleton className='h-96 w-full rounded-xl' />
      ) : !rows.length ? (
        <EmptyState
          icon={PackageSearch}
          tone='teal'
          title={word(all?.length ? 'noMatch' : 'empty')}
          description={all?.length ? undefined : word('emptyHint')}
        />
      ) : (
        <>
          <ul className='grid gap-2 md:hidden'>
            {rows.slice(0, limit).map((row) => (
              <li
                key={`${row.item}|${row.warehouse ?? ''}`}
                className='grid gap-1 rounded-lg border bg-card p-3 text-sm'
              >
                <span className='flex items-baseline justify-between gap-3'>
                  <span className='min-w-0'>{name(row)}</span>
                  <b className='shrink-0 tabular-nums'>
                    {figure(row.qty)} {row.uom.toLocaleLowerCase()}
                  </b>
                </span>
                <span className='text-muted-foreground'>{place(row)}</span>
                <span className='flex flex-wrap gap-x-4 text-muted-foreground tabular-nums'>
                  {row.held ? (
                    <span>
                      {word('held')} {held(row)}
                    </span>
                  ) : null}
                  {row.coming || row.making ? (
                    <span>
                      {word('coming')} {coming(row)}
                    </span>
                  ) : null}
                  {row.min === null ? null : (
                    <span>
                      {word('min')} {least(row)}
                    </span>
                  )}
                  {row.value === undefined ? null : (
                    <span>
                      {word('value')} {figure(row.value)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className='hidden rounded-lg border bg-card md:block'>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{word('item')}</TableHead>
                  <TableHead>{word('warehouse')}</TableHead>
                  <TableHead className={NUMBER}>{word('qty')}</TableHead>
                  <TableHead>{word('uom')}</TableHead>
                  <TableHead className={NUMBER}>{word('held')}</TableHead>
                  <TableHead className={NUMBER}>{word('coming')}</TableHead>
                  <TableHead className={NUMBER}>{word('min')}</TableHead>
                  {priced ? (
                    <TableHead className={NUMBER}>{word('value')}</TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, limit).map((row) => (
                  <TableRow key={`${row.item}|${row.warehouse ?? ''}`}>
                    <TableCell className='min-w-48 whitespace-normal'>
                      {name(row)}
                      <small className='block text-xs text-muted-foreground'>
                        {[row.code, row.group].filter(Boolean).join(', ')}
                      </small>
                    </TableCell>
                    <TableCell className='whitespace-normal'>
                      {place(row)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        NUMBER,
                        'font-semibold',
                        row.qty < 0 && 'text-destructive',
                      )}
                    >
                      {figure(row.qty)}
                    </TableCell>
                    <TableCell>{row.uom}</TableCell>
                    <TableCell className={NUMBER}>{held(row)}</TableCell>
                    <TableCell className={NUMBER}>{coming(row)}</TableCell>
                    <TableCell className={NUMBER}>{least(row)}</TableCell>
                    {priced ? (
                      <TableCell className={NUMBER}>
                        {row.value ? figure(row.value) : ''}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
              {priced ? (
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={7}>
                      {t('dtvStock.total', { count: rows.length })}
                    </TableCell>
                    <TableCell className={NUMBER}>{figure(total)}</TableCell>
                  </TableRow>
                </TableFooter>
              ) : null}
            </Table>
          </div>
          {rows.length > limit ? (
            <Button
              type='button'
              variant='outline'
              onClick={() => setLimit(limit + PAGE)}
            >
              {t('dtvStock.more', { count: rows.length - limit })}
            </Button>
          ) : null}
        </>
      )}
    </PageContainer>
  );
}
