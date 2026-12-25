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
import { StatusBadge } from '#components/status-badge';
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

/** The status of a return: draft, in review, sent back and cancelled as everywhere, anything confirmed in green. */
function ReturnChip({ row }: { readonly row: ReturnRow }): ReactElement {
  const { t } = useTranslation();
  if (
    row.status === 'draft' ||
    row.status === 'review' ||
    row.status === 'returned' ||
    row.status === 'cancelled'
  )
    return (
      <StatusBadge size='sm' status={row.status}>
        {t(`sales.returns.status.${row.status}`)}
      </StatusBadge>
    );
  return (
    <StatusBadge
      size='sm'
      className='border-tone-green-border bg-tone-green-surface text-tone-green-foreground'
    >
      {t('sales.returns.status.confirmed')}
    </StatusBadge>
  );
}

/** What kind of return the row is: the note that takes goods back, or what its invoice gives. */
const kindKey = (row: ReturnRow): string =>
  `sales.returns.kind.${row.type === 'deliveryNote' ? 'note' : row.returnKind}Chip`;

/** "Trả lại hàng bán": the return notes and the return invoices in one list; a row opens its own document. */
export function ReturnListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const fromNote = useDocumentCan('deliveryNote', 'create').can;
  const fromInvoice = useDocumentCan('salesInvoice', 'create').can;
  const excel = useExcelExport();
  const exportNotes = useDocumentCan('deliveryNote', 'export').can;
  const exportInvoices = useDocumentCan('salesInvoice', 'export').can;
  const canExport = exportNotes || exportInvoices;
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
        name: 'customerName',
        label: t('sales.returns.list.customer'),
        kind: 'string',
      },
      { name: 'date', label: t('sales.returns.list.date'), kind: 'date' },
      { name: 'number', label: t('sales.returns.list.number'), kind: 'string' },
      {
        name: 'returnReason',
        label: t('sales.returns.list.reason'),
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
  const path = `sales/returns?${new URLSearchParams({
    tab,
    page: String(page.pageIndex + 1),
    pageSize: String(page.pageSize),
    ...(q ? { search: q } : {}),
    ...(filterText ? { filter: filterText } : {}),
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
  // What goes back is said as a plain figure, like the returns of Mua hàng.
  const figure = useCallback(
    (value: number | undefined): string =>
      value === undefined
        ? ''
        : formatAmount(String(Math.abs(value)), i18n.language),
    [i18n.language],
  );
  const to = useCallback(
    (row: ReturnRow) => ({ pathname: recordPath(row.type, row.id), search }),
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
        'kind',
        { fitWidth: 160, minWidth: 130 },
        (row) => row.type,
        (row) => <span>{t(kindKey(row))}</span>,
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
              {[t(kindKey(record)), record.returnReason]
                .filter(Boolean)
                .join(', ')}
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

  const send = async (ids: readonly string[]): Promise<void> => {
    await excel.start(
      'sales/returns/export',
      {
        tab,
        ...(q ? { search: q } : {}),
        conditions,
        includeCancelled: withCancelled,
        ...(ids.length ? { ids: ids.slice(0, 1000) } : {}),
        language: i18n.language,
      },
      t('sales.returns.title'),
    );
  };
  const exportButton = !canExport ? null : (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      disabled={!found?.total}
      onClick={() => void send([])}
    >
      <FileSpreadsheet aria-hidden className='size-4' />
      {t('sales.returns.list.export')}
    </Button>
  );
  // In a phone's "⋯" menu the export is a row like the others, not a button inside the menu.
  const exportItem = !canExport ? null : (
    <DropdownMenuItem
      disabled={!found?.total}
      onClick={() => void send([])}
    >
      <FileSpreadsheet aria-hidden />
      {t('sales.returns.list.export')}
    </DropdownMenuItem>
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
        <div className='contents' onClickCapture={openReturnRow.onClickCapture}>
<DataTable<ReturnRow>
          onRowClick={openReturnRow.onRowClick}
          tableId='sales.returns'
          tableLabel={t('sales.returns.title')}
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
              icon={Undo2}
              tone='amber'
              title={t('sales.returns.list.empty.title')}
              description={t('sales.returns.list.empty.description')}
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
