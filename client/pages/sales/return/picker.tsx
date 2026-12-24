/**
 * "Khách trả hàng", first opened in a project of short forms (mb-moi-luc-moi-mo): one table of the sales a customer may still
 * give goods back from, found by the server. A row, or its "Trả hàng", starts the return.
 */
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
import { ItemThumb } from '#components/item-photo';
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

import { useSettled } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { newReturnPath, type ReturnType } from './model.js';

interface PickRow {
  readonly id: string;
  readonly type: ReturnType;
  readonly number: string | null;
  readonly customerName: string | null;
  readonly date: string | null;
  readonly notes: readonly string[];
  readonly items: readonly string[];
  readonly itemCodes?: readonly string[];
  readonly more: number;
}

const PAGE_SIZE = 20;
const LINK_CLASS =
  'font-semibold text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

export function SalesReturnPicker({
  customerSource,
}: {
  /** The customer options of a document type the person may create. */
  readonly customerSource: string;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [typed, setTyped] = useState('');
  const [customer, setCustomer] = useState<string | null>(null);
  const search = useSettled(typed.trim());
  // A new search or customer starts at the first page.
  const scope = `${search}\n${customer ?? ''}`;
  const [paged, setPaged] = useState({ scope, index: 0 });
  const index = paged.scope === scope ? paged.index : 0;
  const query = new URLSearchParams({
    pageSize: String(PAGE_SIZE),
    page: String(index + 1),
    ...(search ? { search } : {}),
    ...(customer ? { customer } : {}),
  });
  const read = useListData<{
    data: { total: number; rows: readonly PickRow[] };
  }>(`sales/returns/sources?${query.toString()}`, {
    keepPreviousData: true,
    scopes: ['documents/deliveryNote', 'documents/salesInvoice'],
  });
  const found = read.data?.data;
  const pictures = useCatalogRows('item').byId;

  const target = useCallback(
    (row: PickRow): { pathname: string; search: string } => {
      const [pathname = '', made = ''] = newReturnPath(row.type, row.id).split(
        '?',
      );
      const to = new URLSearchParams(params);
      for (const [name, value] of new URLSearchParams(made))
        to.set(name, value);
      return { pathname, search: `?${to.toString()}` };
    },
    [params],
  );

  const goods = useCallback(
    (row: PickRow): ReactElement => (
      <span className='flex min-w-0 items-center gap-2'>
        <span className='flex shrink-0 gap-1'>
          {[...new Set(row.itemCodes ?? [])].map((code) => {
            const file = pictures.get(code)?.imageFileId;
            return (
              <ItemThumb
                key={code}
                itemId={code}
                fileId={typeof file === 'string' ? file : null}
                size={32}
              />
            );
          })}
        </span>
        <span className='min-w-0 break-words whitespace-normal'>
          {row.items.length + row.more > 1
            ? t('salesShort.pickMore', {
                first: row.items[0],
                count: row.items.length + row.more - 1,
              })
            : row.items[0]}
        </span>
      </span>
    ),
    [pictures, t],
  );
  const kind = useCallback(
    (row: PickRow): ReactElement => (
      <ToneChip tone={row.type === 'deliveryNote' ? 'teal' : 'blue'}>
        {t(
          row.type === 'deliveryNote'
            ? 'salesShort.pickNote'
            : 'salesShort.pickInvoice',
        )}
      </ToneChip>
    ),
    [t],
  );
  const under = useCallback(
    (row: PickRow): ReactElement | null => {
      const text =
        row.type === 'deliveryNote'
          ? t('sales.returns.pick.unbilled')
          : row.notes.join(', ');
      return text ? (
        <span className='block text-12 text-muted-foreground'>{text}</span>
      ) : null;
    },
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
          t('salesShort.pickDocument'),
          (row) => (
            <span className='block min-w-0'>
              <Link
                to={target(row)}
                className={LINK_CLASS}
                onClick={(event) => event.stopPropagation()}
              >
                {row.number}
              </Link>
              {under(row)}
            </span>
          ),
          { fitWidth: 160, minWidth: 140 },
        ),
        enableHiding: false,
      },
      column('kind', t('salesShort.pickKind'), kind, {
        fitWidth: 140,
        minWidth: 130,
        autoHide: 2,
      }),
      column(
        'customer',
        t('sales.returns.customer'),
        (row) => row.customerName ?? '',
        { fitWidth: 240, minWidth: 160, wrap: true },
      ),
      column(
        'date',
        t('salesShort.pickDay'),
        (row) => (row.date ? dayText(row.date) : ''),
        { fitWidth: 116, minWidth: 108, autoHide: 3 },
      ),
      column('goods', t('salesShort.pickGoods'), goods, {
        fitWidth: 320,
        minWidth: 200,
        wrap: true,
        autoHide: 1,
      }),
      column(
        'go',
        t('salesShort.pickReturn'),
        (row) => (
          <Link
            to={target(row)}
            className={LINK_CLASS}
            onClick={(event) => event.stopPropagation()}
          >
            {t('salesShort.pickReturn')}
          </Link>
        ),
        { fitWidth: 116, minWidth: 108 },
      ),
    ];
  }, [goods, kind, under, t, target]);

  const renderCard = useCallback(
    (row: { original: PickRow }): ReactElement => (
      <div className='grid gap-1 rounded-lg border bg-card p-3 text-13'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <Link to={target(row.original)} className={LINK_CLASS}>
            {row.original.number}
          </Link>
          {kind(row.original)}
        </div>
        {under(row.original)}
        <span>{row.original.customerName}</span>
        <span className='text-muted-foreground tabular-nums'>
          {row.original.date ? dayText(row.original.date) : ''}
        </span>
        {goods(row.original)}
        <Button
          variant='outline'
          className='mt-1 pointer-coarse:min-h-11'
          render={<Link to={target(row.original)} />}
          nativeButton={false}
        >
          {t('salesShort.pickReturn')}
        </Button>
      </div>
    ),
    [goods, kind, under, t, target],
  );

  const turn = (updater: Updater<PaginationState>): void => {
    const state = { pageIndex: index, pageSize: PAGE_SIZE };
    const next = typeof updater === 'function' ? updater(state) : updater;
    setPaged({ scope, index: next.pageIndex });
  };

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
            placeholder={t('sales.returns.pick.search')}
            aria-label={t('sales.returns.pick.search')}
            className='pointer-coarse:min-h-11'
          />
        </InputGroup>
        <div data-slot='return-customer' className='min-w-0'>
          <CatalogPicker
            label={t('sales.returns.customer')}
            noun={t('sales.returns.customer')}
            source={customerSource}
            value={customer}
            onChange={(id) => setCustomer(id)}
            icon={Contact}
            tone='amber'
            clearable
            emptyText={t('sales.returns.pick.anyCustomer')}
          />
        </div>
      </div>
      {read.error ? (
        <Alert variant='destructive'>
          <AlertTitle>{t('sales.returns.pick.loadFailed')}</AlertTitle>
        </Alert>
      ) : (
        <DataTable
          tableId='sales.returnSources'
          tableLabel={t('salesShort.returnTitle')}
          columns={columns}
          data={[...(found?.rows ?? [])]}
          loading={!found}
          getRowId={(row) => `${row.type}:${row.id}`}
          manualPagination
          paginationState={{ pageIndex: index, pageSize: PAGE_SIZE }}
          onPaginationChange={turn}
          pageSizeOptions={[PAGE_SIZE]}
          pageSize={PAGE_SIZE}
          pagination={(found?.total ?? 0) > PAGE_SIZE}
          rowCount={found?.total ?? 0}
          renderCard={renderCard}
          onRowClick={(row) => void navigate(target(row.original))}
          emptyMessage={t(
            search || customer
              ? 'sales.returns.pick.noMatch'
              : 'sales.returns.pick.empty',
          )}
        />
      )}
    </div>
  );
}
