import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
} from '@tanstack/react-table';
import { Plus, Search as SearchIcon, Undo2 } from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';

import { CutText } from '#components/cut-text';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { useToolbarUrlState } from '#components/list-toolbar/use-toolbar-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { useSettled } from '../../purchasing/shared-hooks.js';
import { RETURNS_PATH, recordPath, type ReturnRow } from './model.js';

type Tab = 'all' | 'draft' | 'owed';

interface Found {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly rows: readonly ReturnRow[];
}

const TABS: readonly Tab[] = ['all', 'draft', 'owed'];
const PAGE_SIZE = 50;

/** One chip for a return: the draft and the cancelled ones as everywhere, a confirmed one in the colour of its kind. */
function ReturnChip({ row }: { readonly row: ReturnRow }): ReactElement {
  const { t } = useTranslation();
  if (
    row.status === 'draft' ||
    row.status === 'cancelled' ||
    row.status === 'review'
  )
    return (
      <StatusBadge size='sm' status={row.status}>
        {t(`sales.returns.status.${row.status}`, { defaultValue: row.status })}
      </StatusBadge>
    );
  return (
    <StatusBadge
      size='sm'
      className='border-tone-amber-border bg-tone-amber-surface text-tone-amber-foreground'
    >
      {t(
        `sales.returns.kind.${row.type === 'deliveryNote' ? 'note' : row.returnKind}Chip`,
      )}
    </StatusBadge>
  );
}

/** "Trả lại hàng bán": the return notes and the return invoices in one list; a row opens its own document. */
export function ReturnListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const fromNote = useDocumentCan('deliveryNote', 'create').can;
  const fromInvoice = useDocumentCan('salesInvoice', 'create').can;
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(
    () => TABS.find((value) => value === params.get('tab')) ?? 'all',
  );
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const toggles = useMemo(
    () => [
      {
        key: 'cancelled',
        param: 'cancelled',
        label: t('listToolbar.toggles.cancelledLabel'),
        title: t('listToolbar.toggles.cancelledTitle'),
      },
    ],
    [t],
  );
  const bar = useToolbarUrlState({ toggles, fields: [] });
  const withCancelled = bar.toggles[0]?.on === true;
  const path = `sales/returns?${new URLSearchParams({
    tab,
    page: String(page.pageIndex + 1),
    pageSize: String(page.pageSize),
    ...(q ? { search: q } : {}),
    ...(withCancelled ? { includeCancelled: 'true' } : {}),
  }).toString()}`;
  const read = useListData<{ data: Found }>(path, {
    keepPreviousData: true,
    scopes: ['documents/deliveryNote', 'documents/salesInvoice'],
  });
  const found = read.data?.data;
  const first = (): void => setPage((held) => ({ ...held, pageIndex: 0 }));
  const prices =
    found?.rows.some((row) => row.grandTotal !== undefined) ?? false;
  const figure = useCallback(
    (value: number | undefined): string =>
      value === undefined ? '' : formatAmount(String(value), i18n.language),
    [i18n.language],
  );
  const to = useCallback(
    (row: ReturnRow) => ({ pathname: recordPath(row.type, row.id), search }),
    [search],
  );

  const columns = useMemo<ColumnDef<ReturnRow>[]>(() => {
    const column = (
      key: string,
      meta: Record<string, unknown>,
      value: (row: ReturnRow) => string | number,
      cell: (row: ReturnRow) => ReactElement,
    ): ColumnDef<ReturnRow> => {
      const label = t(`sales.returns.list.${key}`);
      return {
        id: key,
        accessorFn: value,
        header: ({ column: held }) => (
          <DataTableColumnHeader column={held} title={label} />
        ),
        enableSorting: false,
        meta: { label, ...meta },
        cell: ({ row }) => cell(row.original),
      };
    };
    return [
      column(
        'number',
        { fitWidth: 190, minWidth: 160, defaultPinned: true },
        (row) => row.number ?? '',
        (row) => (
          <RecordLink to={to(row)} className='font-medium tabular-nums'>
            {row.number ?? t('sales.returns.draftNumber')}
          </RecordLink>
        ),
      ),
      column(
        'customer',
        { fitWidth: 300, minWidth: 180 },
        (row) => row.customerName ?? '',
        (row) => (
          <CutText
            lines={1}
            text={row.customerName ?? ''}
            className='block max-w-full'
          />
        ),
      ),
      column(
        'status',
        { fitWidth: 200, minWidth: 150 },
        (row) => row.status,
        (row) => <ReturnChip row={row} />,
      ),
      column(
        'date',
        { fitWidth: 110, minWidth: 100 },
        (row) => row.date ?? '',
        (row) => (
          <span className='tabular-nums'>
            {row.date ? dayText(row.date) : ''}
          </span>
        ),
      ),
      ...(prices
        ? [
            column(
              'amount',
              { fitWidth: 170, minWidth: 150, align: 'end' },
              (row) => row.grandTotal ?? 0,
              (row) => (
                <span className='font-semibold tabular-nums'>
                  {figure(row.grandTotal)}
                </span>
              ),
            ),
            column(
              'owed',
              { fitWidth: 170, minWidth: 150, align: 'end', autoHide: 1 },
              (row) => row.refundDue ?? 0,
              (row) => (
                <span className='tabular-nums'>
                  {row.refundDue ? figure(row.refundDue) : ''}
                </span>
              ),
            ),
          ]
        : []),
      column(
        'reason',
        { fitWidth: 220, minWidth: 160, autoHide: 2 },
        (row) => row.returnReason ?? '',
        (row) => (
          <CutText
            lines={1}
            text={row.returnReason ?? ''}
            className='block max-w-full'
          />
        ),
      ),
    ];
  }, [t, to, figure, prices]);

  const renderCard = useCallback(
    (row: Row<ReturnRow>, card: { select?: ReactNode }) => {
      const record = row.original;
      return (
        <div
          data-slot='return-card'
          className='relative flex flex-col gap-1.5 rounded-lg border bg-card px-3 py-2 text-sm'
        >
          <div className='flex min-h-6 items-center justify-between gap-3'>
            <span className='flex min-w-0 items-center gap-2'>
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={to(record)}
                className='font-semibold tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {record.number ?? t('sales.returns.draftNumber')}
              </RecordLink>
            </span>
            <ReturnChip row={record} />
          </div>
          <div className='flex justify-between gap-x-3'>
            <span className='min-w-0 break-words'>
              {record.customerName ?? ''}
            </span>
            <span className='font-semibold whitespace-nowrap tabular-nums'>
              {figure(record.grandTotal)}
            </span>
          </div>
          <div className='flex justify-between gap-x-3 text-13 text-muted-foreground'>
            <span className='min-w-0 break-words'>
              {record.returnReason ?? ''}
            </span>
            <span className='whitespace-nowrap tabular-nums'>
              {record.date ? dayText(record.date) : ''}
            </span>
          </div>
        </div>
      );
    },
    [to, figure, t],
  );

  const onPage: OnChangeFn<PaginationState> = (updater) =>
    setPage((held) =>
      typeof updater === 'function' ? updater(held) : updater,
    );

  return (
    <PageContainer className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 space-y-0 sm:space-y-0'>
      <PageHeader
        title={t('sales.returns.title')}
        icon={Undo2}
        tone='amber'
        primaryAction={
          fromNote || fromInvoice
            ? {
                label: t('sales.returns.list.make'),
                icon: Plus,
                labelOnPhone: true,
                render: (
                  <Link to={{ pathname: `${RETURNS_PATH}/new`, search }} />
                ),
              }
            : undefined
        }
      />
      {read.error && !found ? (
        <EmptyState
          icon={Undo2}
          tone='amber'
          title={t('sales.returns.list.loadFailed')}
        />
      ) : (
        <DataTable<ReturnRow>
          tableId='sales.returns'
          tableLabel={t('sales.returns.title')}
          columns={columns}
          data={found?.rows ?? []}
          getRowId={(row) => `${row.type}:${row.id}`}
          loading={!found}
          loadingIdentity={path}
          manualPagination
          rowCount={found?.total ?? 0}
          paginationState={page}
          onPaginationChange={onPage}
          quickTabs={{
            label: t('listToolbar.tabsLabel'),
            value: tab,
            onChange: (next) => {
              setTab(next as Tab);
              first();
            },
            tabs: TABS.map((value) => ({
              value,
              label: t(`sales.returns.tabs.${value}`),
            })),
          }}
          search={
            <InputGroup className='w-full'>
              <InputGroupAddon>
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                  first();
                }}
                placeholder={t('sales.returns.list.search')}
                aria-label={t('sales.returns.list.search')}
                className='pointer-coarse:min-h-11'
              />
            </InputGroup>
          }
          toggles={bar.toggles}
          savedViews={bar.savedViews}
          filtered={Boolean(q) || tab !== 'all'}
          onClearFilters={() => {
            setTyped('');
            setTab('all');
            bar.savedViews.reset();
            first();
          }}
          renderCard={renderCard}
          emptyState={
            <EmptyState
              icon={Undo2}
              tone='amber'
              title={t('sales.returns.list.empty.title')}
              description={t('sales.returns.list.empty.description')}
            />
          }
        />
      )}
      <Outlet />
    </PageContainer>
  );
}
