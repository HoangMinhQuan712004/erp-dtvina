import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  PaginationState,
  Updater,
} from '@tanstack/react-table';
import { Contact, Search as SearchIcon } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { CatalogPicker } from '#components/catalog-picker';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { ToneChip } from '#components/tone-chip';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { useSettled } from '../shared-hooks.js';
import { newReturnPath, type ReturnType } from './model.js';

/** A receipt or an invoice of `GET purchasing/returns/sources`. */
export interface PickRow {
  readonly id: string;
  readonly type: ReturnType;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly supplierName: string | null;
  readonly postingDate: string | null;
  readonly items: readonly string[];
  readonly more: number;
}

const PAGE_SIZE = 20;

const LINK_CLASS =
  'font-semibold text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center';

/** Where a row leads: the new return of that document, the rest of the address kept. */
function useTarget(): (row: PickRow) => { pathname: string; search: string } {
  const [params] = useSearchParams();
  return useCallback(
    (row) => {
      const [pathname = '', query = ''] = newReturnPath(row.type, row.id).split(
        '?',
      );
      const search = new URLSearchParams(params);
      for (const [name, value] of new URLSearchParams(query))
        search.set(name, value);
      return { pathname, search: `?${search}` };
    },
    [params],
  );
}

/**
 * "Trả hàng nhà cung cấp", first opened: one table of the receipts and invoices that can still give goods back, found by
 * the server. A row, or its "Trả hàng", starts the return.
 */
export function ReturnPicker({
  supplierSource,
}: {
  /** The supplier options of a document type the person may create. */
  readonly supplierSource: string;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const target = useTarget();
  const [typed, setTyped] = useState('');
  const [supplier, setSupplier] = useState<string | null>(null);
  const search = useSettled(typed.trim());
  // The cursor each page starts after; a new search or supplier starts over.
  const scope = `${search}\n${supplier ?? ''}`;
  const [paged, setPaged] = useState({ scope, index: 0, after: [''] });
  const at = paged.scope === scope ? paged : { scope, index: 0, after: [''] };
  const query = new URLSearchParams({ pageSize: String(PAGE_SIZE) });
  if (search) query.set('search', search);
  if (supplier) query.set('supplier', supplier);
  const after = at.after[at.index];
  if (after) query.set('after', after);
  const read = useListData<{
    data: { items: readonly PickRow[]; next: string | null };
  }>(`purchasing/returns/sources?${query}`, {
    keepPreviousData: true,
    scopes: ['documents/purchaseReceipt', 'documents/purchaseInvoice'],
  });
  const found = read.data?.data;
  const rows = found?.items ?? [];
  const next = found?.next ?? null;

  const turn = (updater: Updater<PaginationState>): void => {
    const state = { pageIndex: at.index, pageSize: PAGE_SIZE };
    const index =
      typeof updater === 'function'
        ? updater(state).pageIndex
        : updater.pageIndex;
    if (index > at.index && next)
      setPaged({
        scope,
        index: at.index + 1,
        after: [...at.after.slice(0, at.index + 1), next],
      });
    else if (index < at.index)
      setPaged({ scope, index: Math.max(index, 0), after: at.after });
  };

  const goods = useCallback(
    (row: PickRow): ReactElement => (
      <span className='block min-w-0'>
        <span className='block break-words whitespace-normal'>
          {row.items.join(', ')}
        </span>
        {row.more ? (
          <span className='block text-12 text-muted-foreground'>
            {t('purchasingReturns.pick.more', { count: row.more })}
          </span>
        ) : null}
      </span>
    ),
    [t],
  );
  const kind = useCallback(
    (row: PickRow): ReactElement => (
      <ToneChip tone={row.type === 'purchaseReceipt' ? 'teal' : 'blue'}>
        {t(`purchasingReturns.pick.${row.type}`)}
      </ToneChip>
    ),
    [t],
  );
  const bill = useCallback(
    (row: PickRow): ReactElement | null =>
      row.billNo ? (
        <span className='block text-12 text-muted-foreground'>
          {t('purchasingReturns.pick.billNo', { number: row.billNo })}
        </span>
      ) : null,
    [t],
  );

  const columns = useMemo<ColumnDef<PickRow>[]>(() => {
    const column = (
      id: string,
      label: string,
      cell: (row: PickRow) => ReactElement | string,
      meta: Record<string, unknown>,
    ): ColumnDef<PickRow> => ({
      id,
      header: ({ column: held }) => (
        <DataTableColumnHeader column={held} title={label} />
      ),
      cell: ({ row }) => cell(row.original),
      enableSorting: false,
      meta: { label, ...meta },
    });
    return [
      {
        ...column(
          'number',
          t('purchasingReturns.pick.document'),
          (row) => (
            <span className='block min-w-0'>
              <Link
                to={target(row)}
                className={LINK_CLASS}
                onClick={(event) => event.stopPropagation()}
              >
                {row.number}
              </Link>
              {bill(row)}
            </span>
          ),
          { fitWidth: 160, minWidth: 140 },
        ),
        enableHiding: false,
      },
      column('kind', t('purchasingReturns.pick.kind'), kind, {
        fitWidth: 140,
        minWidth: 130,
        autoHide: 2,
      }),
      column(
        'supplier',
        t('purchasingReturns.list.supplier'),
        (row) => row.supplierName ?? '',
        { fitWidth: 240, minWidth: 160, wrap: true },
      ),
      column(
        'date',
        t('purchasingReturns.pick.date'),
        (row) => (row.postingDate ? dayText(row.postingDate) : ''),
        { fitWidth: 116, minWidth: 108, autoHide: 3 },
      ),
      column('goods', t('purchasingReturns.pick.goods'), goods, {
        fitWidth: 300,
        minWidth: 180,
        wrap: true,
        autoHide: 1,
      }),
      column(
        'go',
        t('purchasingReturns.make'),
        (row) => (
          <Link
            to={target(row)}
            className={LINK_CLASS}
            onClick={(event) => event.stopPropagation()}
          >
            {t('purchasingReturns.make')}
          </Link>
        ),
        { fitWidth: 132, minWidth: 124 },
      ),
    ];
  }, [bill, goods, kind, t, target]);

  const renderCard = useCallback(
    (row: { original: PickRow }): ReactElement => (
      <div className='grid gap-1 rounded-lg border bg-card p-3 text-13'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <Link to={target(row.original)} className={LINK_CLASS}>
            {row.original.number}
          </Link>
          {kind(row.original)}
        </div>
        {bill(row.original)}
        <span>{row.original.supplierName}</span>
        <span className='text-muted-foreground tabular-nums'>
          {row.original.postingDate ? dayText(row.original.postingDate) : ''}
        </span>
        {goods(row.original)}
        <Button
          variant='outline'
          className='mt-1 pointer-coarse:min-h-11'
          render={<Link to={target(row.original)} />}
          nativeButton={false}
        >
          {t('purchasingReturns.make')}
        </Button>
      </div>
    ),
    [bill, goods, kind, t, target],
  );

  const filtered = Boolean(search || supplier);
  return (
    <div
      data-slot='return-pick-table'
      className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3'
    >
      <div className='grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]'>
        <InputGroup className='h-10'>
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={t('purchasingReturns.pick.search')}
            aria-label={t('purchasingReturns.pick.search')}
            className='pointer-coarse:min-h-11'
          />
        </InputGroup>
        <CatalogPicker
          label={t('purchasingReturns.list.supplier')}
          noun={t('purchasingPay.supplierNoun')}
          source={supplierSource}
          value={supplier}
          onChange={(id) => setSupplier(id)}
          icon={Contact}
          tone='blue'
          clearable
          emptyText={t('purchasingReturns.pick.allSuppliers')}
          triggerClassName='min-h-10! pointer-coarse:min-h-11!'
        />
      </div>
      {read.error ? (
        <Alert variant='destructive'>
          <AlertTitle>{t('purchasingReturns.pick.loadFailed')}</AlertTitle>
        </Alert>
      ) : (
        <DataTable
          tableId='purchasing.returnSources'
          tableLabel={t('purchasingReturns.newTitle')}
          columns={columns}
          data={rows}
          loading={!found}
          getRowId={(row) => `${row.type}:${row.id}`}
          manualPagination
          paginationState={{ pageIndex: at.index, pageSize: PAGE_SIZE }}
          onPaginationChange={turn}
          pageSizeOptions={[PAGE_SIZE]}
          pageSize={PAGE_SIZE}
          pagination={at.index > 0 || Boolean(next)}
          pageBounds={
            at.index > 0 || next
              ? {
                  hasPrevious: at.index > 0,
                  hasNext: Boolean(next),
                  countCapped: true,
                }
              : undefined
          }
          rowCount={at.index * PAGE_SIZE + rows.length + (next ? 1 : 0)}
          renderCard={renderCard}
          onRowClick={(row) => void navigate(target(row.original))}
          emptyMessage={t(
            filtered
              ? 'purchasingReturns.pick.notFound'
              : 'purchasingReturns.pick.empty',
          )}
        />
      )}
    </div>
  );
}
