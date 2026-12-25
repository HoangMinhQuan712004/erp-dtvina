import { useApiClient, useToaster } from '@nocobase/app-client';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
} from '@tanstack/react-table';
import {
  Banknote,
  FileSpreadsheet,
  Plus,
  Undo2,
  Search as SearchIcon,
} from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, Outlet } from 'react-router';

import { useRowOpen } from '#hooks/use-row-open';
import { CutText } from '#components/cut-text';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import {
  toServerConditions,
  type DataTableFilterField,
} from '#components/data-table/filter-model';
import { DOCUMENT_STATUSES } from '#components/document-status';
import { EmptyState } from '#components/empty-state';
import { useExcelTypes } from '#components/excel/model';
import { useExcelExport } from '#components/excel/use-excel-export';
import { useToolbarUrlState } from '#components/list-toolbar/use-toolbar-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { useListData } from '#hooks/use-list-data';
import { useIsMobile } from '#hooks/use-mobile';
import { DropdownMenuItem } from '#components/ui/dropdown-menu';
import { usePageSearch } from '#hooks/use-page-search';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { PAYMENT_PATH } from './paths.js';
import { useSalesDefaults } from '../selling/defaults.js';
import { useSettled } from '../../purchasing/shared-hooks.js';
import { PAYMENT_ENTRY, plainNumber } from './model.js';
import { PayChip } from './status.js';
import { StatusBadge } from '#components/status-badge';

interface PaymentRow {
  readonly id: string;
  readonly number: string | null;
  readonly kind: 'receipt' | 'refund';
  readonly customer: string | null;
  readonly customerName: string | null;
  readonly status: string;
  readonly date: string | null;
  readonly source: {
    readonly kind: 'cash' | 'bank';
    readonly name: string | null;
    readonly short: string | null;
  };
  readonly invoices: readonly string[];
  readonly orders: readonly string[];
  readonly ahead: number;
  readonly amount: number;
  readonly currency: string | null;
}

type Tab = 'all' | 'draft' | 'ahead' | 'cash' | 'bank';

interface Found {
  readonly total: number;
  readonly all: number;
  readonly counts: Readonly<Record<Tab, number>>;
  readonly rows: readonly PaymentRow[];
}

const TABS: readonly Tab[] = ['all', 'draft', 'ahead', 'cash', 'bank'];
const PAGE_SIZE = 50;

export function PaymentListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const createRight = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const create = useMoneySide('collect') && createRight;
  const canExport = useExcelTypes().data?.find(
    (item) => item.key === PAYMENT_ENTRY,
  )?.export;
  const excel = useExcelExport();
  const base = useSalesDefaults().companyCurrency;
  const [tab, setTab] = useState<Tab>('all');
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  // "Lọc", "Đã huỷ" and the saved filters are the order list's own parts, on the address.
  const fields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'customerName',
        label: t('salesCollect.list.customer'),
        kind: 'string',
      },
      {
        name: 'status',
        label: t('salesCollect.list.status'),
        kind: 'string',
        options: DOCUMENT_STATUSES.map((status) => ({
          value: status,
          label: t(`docs.statuses.${status}`),
        })),
      },
      { name: 'date', label: t('salesCollect.list.date'), kind: 'date' },
      {
        name: 'amount',
        label: t('salesCollect.list.amount'),
        kind: 'decimal',
      },
      {
        name: 'referenceNo',
        label: t('salesCollect.list.referenceNo'),
        kind: 'string',
      },
    ],
    [t],
  );
  const filter = useTableFilterUrlState({ fields });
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
  const bar = useToolbarUrlState({ toggles, fields });
  const withCancelled = bar.toggles[0]?.on === true;
  const conditions = useMemo(
    () => toServerConditions(filter.conditions, fields),
    [filter.conditions, fields],
  );
  const filterText = conditions.length ? JSON.stringify(conditions) : '';
  const query = useCallback(
    (pageIndex: number, pageSize: number): string =>
      `sales/receipts?${new URLSearchParams({
        tab,
        page: String(pageIndex + 1),
        pageSize: String(pageSize),
        ...(q ? { search: q } : {}),
        ...(filterText ? { filter: filterText } : {}),
        ...(withCancelled ? { includeCancelled: 'true' } : {}),
      }).toString()}`,
    [tab, q, filterText, withCancelled],
  );
  const path = query(page.pageIndex, page.pageSize);
  const read = useListData<{ data: Found }>(path, {
    keepPreviousData: true,
    scopes: [`documents/${PAYMENT_ENTRY}`],
  });
  const found = read.data?.data;
  const first = (): void => setPage((held) => ({ ...held, pageIndex: 0 }));

  const money = useCallback(
    (row: PaymentRow): string => {
      const text = formatAmount(plainNumber(row.amount), i18n.language);
      return row.currency && row.currency !== base
        ? `${text} ${row.currency}`
        : text;
    },
    [base, i18n.language],
  );
  const paidFor = useCallback(
    (row: PaymentRow): string => {
      if (row.invoices.length === 1) return row.invoices[0] ?? '';
      if (row.invoices.length)
        return t('salesCollect.invoiceCount', { count: row.invoices.length });
      return row.orders.length
        ? t('salesCollect.aheadOf', { number: row.orders.join(', ') })
        : t('salesCollect.tabs.ahead');
    },
    [t],
  );
  const sourceText = useCallback(
    (row: PaymentRow): string =>
      row.source.kind === 'cash'
        ? t('salesCollect.cash')
        : (row.source.short ?? t('salesCollect.tabs.bank')),
    [t],
  );

  const openPaymentRow = useRowOpen<PaymentRow>((row) => ({
    pathname: `${PAYMENT_PATH}/${encodeURIComponent(row.id)}`,
    search,
  }));
  const columns = useMemo<ColumnDef<PaymentRow>[]>(() => {
    const column = (
      key: string,
      meta: Record<string, unknown>,
      value: (row: PaymentRow) => string | number,
      cell: (row: PaymentRow) => ReactElement,
    ): ColumnDef<PaymentRow> => {
      const label = t(`salesCollect.list.${key}`);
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
    const words = (text: string): ReactElement => (
      <span className='break-words whitespace-normal'>{text}</span>
    );
    return [
      column(
        'number',
        { fitWidth: 170, minWidth: 150 },
        (row) => row.number ?? '',
        (row) => (
          <span className='flex items-center gap-2'>
            <RecordLink
              to={{
                pathname: `${PAYMENT_PATH}/${encodeURIComponent(row.id)}`,
                search,
              }}
              className='font-medium tabular-nums'
            >
              {row.number}
            </RecordLink>
            {row.kind === 'refund' ? (
              <StatusBadge size='sm' status='returned'>
                {t('salesCollect.refundChip')}
              </StatusBadge>
            ) : null}
          </span>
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
        { fitWidth: 130, minWidth: 110 },
        (row) => row.status,
        (row) => <PayChip status={row.status} />,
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
      column(
        'source',
        { fitWidth: 160, minWidth: 120, autoHide: 1 },
        sourceText,
        (row) => (
          <span title={row.source.name ?? undefined}>{sourceText(row)}</span>
        ),
      ),
      column(
        'paidFor',
        { fitWidth: 200, minWidth: 130, autoHide: 2 },
        paidFor,
        (row) => words(paidFor(row)),
      ),
      column(
        'amount',
        { fitWidth: 150, minWidth: 120, align: 'end' },
        (row) => row.amount,
        (row) => (
          <span className='font-semibold tabular-nums'>{money(row)}</span>
        ),
      ),
    ];
  }, [t, search, sourceText, paidFor, money]);

  const renderCard = useCallback(
    (row: Row<PaymentRow>, card: { select?: ReactNode }) => {
      const record = row.original;
      return (
        <div
          data-slot='payment-card'
          className='relative flex flex-col gap-1.5 rounded-lg border bg-card px-3 py-2 text-sm'
        >
          <div className='flex min-h-6 items-center justify-between gap-3'>
            <span className='flex min-w-0 items-center gap-2'>
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{
                  pathname: `${PAYMENT_PATH}/${encodeURIComponent(record.id)}`,
                  search,
                }}
                className='font-semibold tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {record.number}
              </RecordLink>
            </span>
            <PayChip status={record.status} />
          </div>
          <div className='flex justify-between gap-x-3'>
            <span className='min-w-0 break-words'>
              {record.customerName ?? ''}
            </span>
            <span className='font-semibold whitespace-nowrap tabular-nums'>
              {money(record)}
            </span>
          </div>
          <div className='flex justify-between gap-x-3 text-13 text-muted-foreground'>
            <span className='min-w-0 break-words'>{paidFor(record)}</span>
            <span className='whitespace-nowrap tabular-nums'>
              {`${sourceText(record)}${record.date ? `, ${dayText(record.date).slice(0, 5)}` : ''}`}
            </span>
          </div>
        </div>
      );
    },
    [search, money, paidFor, sourceText],
  );

  const send = async (ids: readonly string[]): Promise<void> => {
    if (!ids.length) return;
    await excel.start(
      `excel/types/${PAYMENT_ENTRY}/exports`,
      {
        mode: 'rows',
        ids: ids.slice(0, 1000),
        columns: [
          ['number', 'number'],
          ['partyName', 'customer'],
          ['status', 'status'],
          ['postingDate', 'date'],
          ['paidAmount', 'amount'],
          ['referenceNo', 'referenceNo'],
        ].map(([field, key]) => ({
          field,
          title: t(`salesCollect.list.${String(key)}`),
        })),
        typeTitle: t('salesCollect.title'),
        locale: i18n.language,
      },
      t('salesCollect.title'),
    );
  };
  // Every payment of the tab and search, not only the page on screen.
  const exportAll = async (): Promise<void> => {
    try {
      const ids: string[] = [];
      for (let index = 0; index < 5; index += 1) {
        const answer = await api.request<{ data: Found }>({
          path: query(index, 200),
        });
        ids.push(...answer.data.rows.map((row) => row.id));
        if (ids.length >= answer.data.total || !answer.data.rows.length) break;
      }
      await send(ids);
    } catch {
      toaster.show({ type: 'error', title: t('salesCollect.loadFailed') });
    }
  };

  const onPage: OnChangeFn<PaginationState> = (updater) =>
    setPage((held) =>
      typeof updater === 'function' ? updater(held) : updater,
    );
  const phone = useIsMobile();
  const exportButton = canExport ? (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      disabled={!found?.total}
      onClick={() => void exportAll()}
    >
      <FileSpreadsheet aria-hidden className='size-4' />
      {t('salesCollect.exportExcel')}
    </Button>
  ) : null;
  // In a phone's "⋯" menu the export is a row like the others, not a button inside the menu.
  const exportItem = !canExport ? null : (
    <DropdownMenuItem
      disabled={!found?.total}
      onClick={() => void exportAll()}
    >
      <FileSpreadsheet aria-hidden />
      {t('salesCollect.exportExcel')}
    </DropdownMenuItem>
  );

  return (
    <PageContainer className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 space-y-0 sm:space-y-0'>
      <PageHeader
        title={t('salesCollect.title')}
        icon={Banknote}
        tone='green'
        actions={
          create && !phone ? (
            <Button
              variant='outline'
              nativeButton={false}
              className='pointer-coarse:min-h-11'
              render={
                <Link
                  to={{ pathname: `${PAYMENT_PATH}/new`, search: '?refund=1' }}
                />
              }
            >
              <Undo2 aria-hidden className='size-4' />
              {t('salesCollect.refund')}
            </Button>
          ) : undefined
        }
        primaryAction={
          create
            ? {
                label: t('salesCollect.pay'),
                icon: Plus,
                render: (
                  <Link to={{ pathname: `${PAYMENT_PATH}/new`, search }} />
                ),
              }
            : undefined
        }
      />
      {read.error && !found ? (
        <EmptyState
          icon={Banknote}
          tone='green'
          title={t('salesCollect.loadFailed')}
        />
      ) : (
        <>
          <div className='contents' onClickCapture={openPaymentRow.onClickCapture}>
<DataTable<PaymentRow>
          onRowClick={openPaymentRow.onRowClick}
            tableId='sales.receipts'
            tableLabel={t('salesCollect.title')}
            columns={columns}
            data={found?.rows ?? []}
            getRowId={(row) => row.id}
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
                label:
                  value === 'draft' && found?.counts.draft
                    ? `${t('salesCollect.tabs.draft')} ${found.counts.draft}`
                    : t(`salesCollect.tabs.${value}`),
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
                  placeholder={t('salesCollect.search')}
                  aria-label={t('salesCollect.search')}
                  className='pointer-coarse:min-h-11'
                />
              </InputGroup>
            }
            conditions={{
              fields,
              value: filter.conditions,
              onChange: (next) => {
                filter.setConditions(next);
                first();
              },
              mainGroup: t('documents.list.documentFields'),
            }}
            toggles={bar.toggles}
            savedViews={bar.savedViews}
            filtered={
              Boolean(q) || tab !== 'all' || filter.conditions.length > 0
            }
            onClearFilters={() => {
              setTyped('');
              setTab('all');
              bar.savedViews.reset();
              first();
            }}
            toolbar={() => exportButton}
            moreMenu={() => (
              <>
                {create && phone ? (
                  <DropdownMenuItem
                    render={
                      <Link
                        to={{
                          pathname: `${PAYMENT_PATH}/new`,
                          search: '?refund=1',
                        }}
                      />
                    }
                  >
                    <Undo2 aria-hidden />
                    {t('salesCollect.refund')}
                  </DropdownMenuItem>
                ) : null}
                {exportItem}
              </>
            )}
            bulkActions={
              canExport
                ? () => [
                    {
                      key: 'excel',
                      label: t('excel.export.selected'),
                      icon: FileSpreadsheet,
                      onSelect: (rows) =>
                        send(rows.map((row) => row.original.id)),
                    },
                  ]
                : undefined
            }
            selectOnDemand
            renderCard={renderCard}
            emptyState={
              <EmptyState
                icon={Banknote}
                tone='green'
                title={t('salesCollect.empty.title')}
                description={t('salesCollect.empty.description')}
              />
            }
          />
</div>
        </>
      )}
      {excel.dialog}
      <Outlet />
    </PageContainer>
  );
}
