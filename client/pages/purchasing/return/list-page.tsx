import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
} from '@tanstack/react-table';
import {
  FileSpreadsheet,
  Plus,
  Search as SearchIcon,
  Undo2,
} from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';

import { useRowOpen } from '#hooks/use-row-open';
import { CutText } from '#components/cut-text';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import {
  toServerConditions,
  type DataTableFilterField,
} from '#components/data-table/filter-model';
import { EmptyState } from '#components/empty-state';
import { useExcelExport } from '#components/excel/use-excel-export';
import { useToolbarUrlState } from '#components/list-toolbar/use-toolbar-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { DropdownMenuItem } from '#components/ui/dropdown-menu';
import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { usePurchaseDefaults, useSettled } from '../shared-hooks.js';
import {
  returnPath,
  RETURNS_PATH,
  type ReturnType,
  type ViewStatus,
} from './model.js';
import { ReturnChip } from './status.js';

interface ReturnRow {
  readonly id: string;
  readonly type: ReturnType;
  readonly number: string | null;
  readonly supplierName: string | null;
  readonly status: ViewStatus;
  readonly date: string | null;
  readonly returnDocumentNo: string | null;
  readonly source: { readonly id: string; readonly number: string | null };
  readonly currency: string | null;
  /** Left out without the price fields. */
  readonly amount?: number;
}

type Tab = 'all' | 'draft' | 'awaiting' | 'owed';

interface Found {
  readonly total: number;
  readonly counts: Readonly<Record<Tab, number>>;
  readonly rows: readonly ReturnRow[];
}

const TABS: readonly Tab[] = ['all', 'draft', 'awaiting', 'owed'];
const PAGE_SIZE = 50;

export function ReturnListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const fromReceipt = useDocumentCan('purchaseReceipt', 'create').can;
  const fromInvoice = useDocumentCan('purchaseInvoice', 'create').can;
  const excel = useExcelExport();
  const exportReceipts = useDocumentCan('purchaseReceipt', 'export').can;
  const exportInvoices = useDocumentCan('purchaseInvoice', 'export').can;
  const canExport = exportReceipts || exportInvoices;
  const base = usePurchaseDefaults().companyCurrency;
  // The home's "Người bán còn nợ lại" opens the list on its tab.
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
  const fields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'supplierName',
        label: t('purchasingReturns.list.supplier'),
        kind: 'string',
      },
      { name: 'date', label: t('purchasingReturns.list.date'), kind: 'date' },
      {
        name: 'number',
        label: t('purchasingReturns.list.number'),
        kind: 'string',
      },
      {
        name: 'returnDocumentNo',
        label: t('purchasingReturns.fields.returnDocumentNo'),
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
  const path = `purchasing/returns?${new URLSearchParams({
    tab,
    page: String(page.pageIndex + 1),
    pageSize: String(page.pageSize),
    ...(q ? { search: q } : {}),
    ...(filterText ? { filter: filterText } : {}),
    ...(withCancelled ? { includeCancelled: 'true' } : {}),
  }).toString()}`;
  const read = useListData<{ data: Found }>(path, {
    keepPreviousData: true,
    scopes: ['documents/purchaseReceipt', 'documents/purchaseInvoice'],
  });
  const found = read.data?.data;
  const first = (): void => setPage((held) => ({ ...held, pageIndex: 0 }));
  const prices = found?.rows.some((row) => row.amount !== undefined) ?? false;

  const money = useCallback(
    (row: ReturnRow): string => {
      if (row.amount === undefined) return '';
      const text = formatAmount(String(row.amount), i18n.language);
      return row.currency && row.currency !== base
        ? `${text} ${row.currency}`
        : text;
    },
    [base, i18n.language],
  );
  const to = useCallback(
    (row: ReturnRow) => ({
      pathname: returnPath(row.type, row.id),
      search,
    }),
    [search],
  );

  const openReturnRow = useRowOpen<ReturnRow>(to);

  const columns = useMemo<ColumnDef<ReturnRow>[]>(() => {
    const column = (
      key: string,
      meta: Record<string, unknown>,
      value: (row: ReturnRow) => string | number,
      cell: (row: ReturnRow) => ReactElement,
    ): ColumnDef<ReturnRow> => {
      const label = t(`purchasingReturns.list.${key}`);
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
        { fitWidth: 170, minWidth: 150 },
        (row) => row.number ?? '',
        (row) => (
          <RecordLink to={to(row)} className='font-medium tabular-nums'>
            {row.number}
          </RecordLink>
        ),
      ),
      column(
        'supplier',
        { fitWidth: 300, minWidth: 180 },
        (row) => row.supplierName ?? '',
        (row) => (
          <CutText
            lines={1}
            text={row.supplierName ?? ''}
            className='block max-w-full'
          />
        ),
      ),
      column(
        'status',
        { fitWidth: 200, minWidth: 150 },
        (row) => row.status,
        (row) => <ReturnChip status={row.status} />,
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
              (row) => row.amount ?? 0,
              (row) => (
                <span className='font-semibold tabular-nums'>{money(row)}</span>
              ),
            ),
          ]
        : []),
      column(
        'source',
        { fitWidth: 170, minWidth: 140, autoHide: 2 },
        (row) => row.source.number ?? '',
        (row) => <span className='tabular-nums'>{row.source.number}</span>,
      ),
      column(
        'returnDocumentNo',
        // The settings button sits over the last heading: room for both.
        { fitWidth: 200, minWidth: 180, autoHide: 1 },
        (row) => row.returnDocumentNo ?? '',
        (row) => <span>{row.returnDocumentNo}</span>,
      ),
    ];
  }, [t, to, money, prices]);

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
                {record.number}
              </RecordLink>
            </span>
            <ReturnChip status={record.status} />
          </div>
          <div className='flex justify-between gap-x-3'>
            <CutText
              text={record.supplierName ?? ''}
              className='min-w-0'
            />
            <span className='font-semibold whitespace-nowrap tabular-nums'>
              {money(record)}
            </span>
          </div>
          <div className='flex justify-between gap-x-3 text-13 text-muted-foreground'>
            <span className='min-w-0 break-words'>{record.source.number}</span>
            <span className='whitespace-nowrap tabular-nums'>
              {record.date ? dayText(record.date) : ''}
            </span>
          </div>
        </div>
      );
    },
    [to, money],
  );

  const send = async (ids: readonly string[]): Promise<void> => {
    await excel.start(
      'purchasing/returns/export',
      {
        tab,
        ...(q ? { search: q } : {}),
        conditions,
        includeCancelled: withCancelled,
        ...(ids.length ? { ids: ids.slice(0, 1000) } : {}),
        language: i18n.language,
      },
      t('purchasingReturns.title'),
    );
  };

  const onPage: OnChangeFn<PaginationState> = (updater) =>
    setPage((held) =>
      typeof updater === 'function' ? updater(held) : updater,
    );
  const exportButton = !canExport ? null : (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      disabled={!found?.total}
      onClick={() => void send([])}
    >
      <FileSpreadsheet aria-hidden className='size-4' />
      {t('purchasingReturns.list.export')}
    </Button>
  );
  // In a phone's "⋯" menu the export is a row like the others, not a button inside the menu.
  const exportItem = !canExport ? null : (
    <DropdownMenuItem
      disabled={!found?.total}
      onClick={() => void send([])}
    >
      <FileSpreadsheet aria-hidden />
      {t('purchasingReturns.list.export')}
    </DropdownMenuItem>
  );

  return (
    <PageContainer className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 space-y-0 sm:space-y-0'>
      <PageHeader
        title={t('purchasingReturns.title')}
        icon={Undo2}
        tone='amber'
        primaryAction={
          fromReceipt || fromInvoice
            ? {
                label: t('purchasingReturns.list.make'),
                icon: Plus,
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
          title={t('purchasingReturns.list.loadFailed')}
        />
      ) : (
        <div className='contents' onClickCapture={openReturnRow.onClickCapture}>
<DataTable<ReturnRow>
          onRowClick={openReturnRow.onRowClick}
          tableId='purchasing.returns'
          tableLabel={t('purchasingReturns.title')}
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
                value !== 'all' && found?.counts[value]
                  ? `${t(`purchasingReturns.tabs.${value}`)} ${found.counts[value]}`
                  : t(`purchasingReturns.tabs.${value}`),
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
                placeholder={t('purchasingReturns.list.search')}
                aria-label={t('purchasingReturns.list.search')}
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
          filtered={Boolean(q) || tab !== 'all' || filter.conditions.length > 0}
          onClearFilters={() => {
            setTyped('');
            setTab('all');
            bar.savedViews.reset();
            first();
          }}
          toolbar={() => exportButton}
          moreMenu={() => exportItem}
          bulkActions={() => [
            {
              key: 'excel',
              label: t('excel.export.selected'),
              icon: FileSpreadsheet,
              onSelect: (rows) => send(rows.map((row) => row.original.id)),
            },
          ]}
          selectOnDemand
          renderCard={renderCard}
          emptyState={
            <EmptyState
              icon={Undo2}
              tone='amber'
              title={t('purchasingReturns.list.empty.title')}
              description={t('purchasingReturns.list.empty.description')}
            />
          }
        />
</div>
      )}
      {excel.dialog}
      <Outlet />
    </PageContainer>
  );
}
