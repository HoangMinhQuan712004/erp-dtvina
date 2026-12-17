import { useApiClient, useToaster } from '@nocobase/app-client';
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

import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { useExcelTypes } from '#components/excel/model';
import { useExcelExport } from '#components/excel/use-excel-export';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';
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
import { PAYMENT_PATH } from '../config.js';
import { usePurchaseDefaults, useSettled } from '../shared-hooks.js';
import { PAYMENT_ENTRY, plainNumber } from './model.js';
import { PayChip } from './status.js';

interface PaymentRow {
  readonly id: string;
  readonly number: string | null;
  readonly supplier: string | null;
  readonly supplierName: string | null;
  readonly status: string;
  readonly date: string | null;
  readonly source: {
    readonly kind: 'cash' | 'bank';
    readonly name: string | null;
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
  const create = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const canExport = useExcelTypes().data?.find(
    (item) => item.key === PAYMENT_ENTRY,
  )?.export;
  const excel = useExcelExport();
  const base = usePurchaseDefaults().companyCurrency;
  const [tab, setTab] = useState<Tab>('all');
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const query = useCallback(
    (pageIndex: number, pageSize: number): string =>
      `purchasing/payments?${new URLSearchParams({
        tab,
        page: String(pageIndex + 1),
        pageSize: String(pageSize),
        ...(q ? { search: q } : {}),
      }).toString()}`,
    [tab, q],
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
        return t('purchasingPay.invoiceCount', { count: row.invoices.length });
      return row.orders.length
        ? t('purchasingPay.aheadOf', { number: row.orders.join(', ') })
        : t('purchasingPay.tabs.ahead');
    },
    [t],
  );
  const sourceText = useCallback(
    (row: PaymentRow): string =>
      row.source.kind === 'cash'
        ? t('purchasingPay.cash')
        : (row.source.name ?? ''),
    [t],
  );

  const columns = useMemo<ColumnDef<PaymentRow>[]>(() => {
    const column = (
      key: string,
      meta: Record<string, unknown>,
      value: (row: PaymentRow) => string | number,
      cell: (row: PaymentRow) => ReactElement,
    ): ColumnDef<PaymentRow> => {
      const label = t(`purchasingPay.list.${key}`);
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
          <RecordLink
            to={{
              pathname: `${PAYMENT_PATH}/${encodeURIComponent(row.id)}`,
              search,
            }}
            className='font-medium tabular-nums'
          >
            {row.number}
          </RecordLink>
        ),
      ),
      column(
        'supplier',
        { fitWidth: 240, minWidth: 160, wrap: true },
        (row) => row.supplierName ?? '',
        (row) => words(row.supplierName ?? ''),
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
        { fitWidth: 160, minWidth: 120, wrap: true },
        sourceText,
        (row) => words(sourceText(row)),
      ),
      column(
        'paidFor',
        { fitWidth: 200, minWidth: 130, wrap: true },
        paidFor,
        (row) => words(paidFor(row)),
      ),
      column(
        'amount',
        { fitWidth: 150, minWidth: 120, align: 'end' },
        (row) => row.amount,
        (row) => <span className='tabular-nums'>{money(row)}</span>,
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
          <div className='flex min-h-9 flex-wrap items-center gap-2'>
            {card.select ? (
              <span className='relative z-10 flex'>{card.select}</span>
            ) : null}
            <RecordLink
              to={{
                pathname: `${PAYMENT_PATH}/${encodeURIComponent(record.id)}`,
                search,
              }}
              className='font-medium tabular-nums after:absolute after:inset-0 after:rounded-lg'
            >
              {record.number}
            </RecordLink>
            <PayChip status={record.status} />
          </div>
          <div className='flex flex-wrap justify-between gap-x-3'>
            <span className='min-w-0 break-words'>{record.supplierName}</span>
            <span className='font-medium whitespace-nowrap tabular-nums'>
              {money(record)}
            </span>
          </div>
          <div className='flex flex-wrap justify-between gap-x-3 text-13 text-muted-foreground'>
            <span className='min-w-0 break-words'>
              {`${paidFor(record)}, ${sourceText(record)}`}
            </span>
            <span className='tabular-nums'>
              {record.date ? dayText(record.date).slice(0, 5) : ''}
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
          ['partyName', 'supplier'],
          ['status', 'status'],
          ['postingDate', 'date'],
          ['paidAmount', 'amount'],
          ['referenceNo', 'referenceNo'],
        ].map(([field, key]) => ({
          field,
          title: t(`purchasingPay.list.${String(key)}`),
        })),
        typeTitle: t('purchasingPay.title'),
        locale: i18n.language,
      },
      t('purchasingPay.title'),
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
      toaster.show({ type: 'error', title: t('purchasingPay.loadFailed') });
    }
  };

  const onPage: OnChangeFn<PaginationState> = (updater) =>
    setPage((held) =>
      typeof updater === 'function' ? updater(held) : updater,
    );
  const exportButton = canExport ? (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      disabled={!found?.total}
      onClick={() => void exportAll()}
    >
      <FileSpreadsheet aria-hidden className='size-4' />
      {t('purchasingPay.exportExcel')}
    </Button>
  ) : null;

  return (
    <div className='grid min-w-0 gap-3'>
      <PageHeader
        title={t('purchasingPay.title')}
        icon={Banknote}
        tone='green'
        primaryAction={
          create
            ? {
                label: t('purchasingPay.pay'),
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
          title={t('purchasingPay.loadFailed')}
        />
      ) : (
        <DataTable<PaymentRow>
          tableId='purchasing.payments'
          tableLabel={t('purchasingPay.title')}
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
                  ? `${t('purchasingPay.tabs.draft')} ${found.counts.draft}`
                  : t(`purchasingPay.tabs.${value}`),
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
                placeholder={t('purchasingPay.search')}
                aria-label={t('purchasingPay.search')}
                className='pointer-coarse:min-h-11'
              />
            </InputGroup>
          }
          filtered={Boolean(q) || tab !== 'all'}
          onClearFilters={() => {
            setTyped('');
            setTab('all');
            first();
          }}
          toolbar={() => exportButton}
          moreMenu={() => exportButton}
          bulkActions={
            canExport
              ? () => [
                  {
                    key: 'excel',
                    label: t('excel.export.selected'),
                    icon: FileSpreadsheet,
                    onSelect: (rows) => send(rows.map((row) => row.original.id)),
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
              title={t('purchasingPay.empty.title')}
              description={t('purchasingPay.empty.description')}
            />
          }
        />
      )}
      {excel.dialog}
      <Outlet />
    </div>
  );
}
