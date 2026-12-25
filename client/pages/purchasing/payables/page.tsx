import { useApiClient, useToaster } from '@nocobase/app-client';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
} from '@tanstack/react-table';
import {
  Banknote,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  HandCoins,
  History,
  MoreHorizontal,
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
import { cn } from 'cn';

import { useRowOpen } from '#hooks/use-row-open';
import {
  DataTable,
  DataTableColumnHeader,
  type DataTableLine,
} from '#components/data-table';
import { CutText } from '#components/cut-text';
import { EmptyState } from '#components/empty-state';
import { useExcelExport } from '#components/excel/use-excel-export';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { useIsMobile } from '#hooks/use-mobile';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { useFeatureOff } from '#lib/features';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { OPENING_DEBTS_PATH, PAYMENT_PATH, RECEIPT_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods-model.js';
import { PAYMENT_ENTRY, plainNumber } from '../pay/model.js';
import { useSettled } from '../shared-hooks.js';

type View = 'supplier' | 'invoice';

interface Figures {
  readonly thisWeek: number;
  readonly overdue: number;
  readonly nextWeek: number;
  readonly later: number;
  readonly debt: number;
  readonly unbilled: number | null;
  readonly prepaid: number;
  readonly returned: number;
}

type DueNote =
  | { readonly kind: 'overdue'; readonly amount: number; readonly days: number }
  | { readonly kind: 'due'; readonly date: string; readonly daysLeft: number }
  | null;

interface SupplierRow extends Figures {
  readonly supplier: string;
  readonly name: string;
  readonly currency: string;
  readonly note: DueNote;
  readonly hasDue: boolean;
}

interface InvoiceRow {
  readonly supplier: string;
  readonly name: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly outstanding: number;
  readonly bucket: 'overdue' | 'thisWeek' | 'nextWeek' | 'later' | null;
  readonly overdueDays: number;
  readonly daysLeft: number | null;
}

interface Head {
  readonly weekEnd: string;
  readonly nextWeekEnd: string;
  readonly currency: string;
  readonly dueByWeekEnd: number;
  readonly totals: Figures;
  readonly foreign?: readonly (Figures & { readonly currency: string })[];
  readonly notInBooks: number | null;
  readonly total: number;
}

/** A line of the supplier view: the supplier, or one of its invoices under it. */
type Line =
  | (SupplierRow & { readonly kind: 'supplier'; readonly open: boolean })
  | (InvoiceRow & { readonly kind: 'invoice'; readonly group: boolean });

const PAGE_SIZE = 100;

/** `dd/mm`, the week's days as the head and the column name say them. */
const dayMonth = (day: string): string => dayText(day).slice(0, 5);

const keyOf = (row: { supplier: string; currency: string }): string =>
  `${row.supplier}|${row.currency}`;

export default function PayablesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  // With Kế toán off nothing on the screen speaks of the books.
  const noAccounting = useFeatureOff('accounting');
  const search = usePageSearch();
  const canPayRight = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const canPay = useMoneySide('pay') && canPayRight;
  const canOpening = useCan({
    resource: { type: 'settings', id: 'purchasing.settings' },
    action: 'update',
  }).can;
  const excel = useExcelExport();
  const canExport = useDocumentCan('purchaseInvoice', 'export').can;
  const phone = useIsMobile();
  const [view, setView] = useState<View>('supplier');
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const first = (): void => setPage((held) => ({ ...held, pageIndex: 0 }));
  const path = `purchasing/payables?${new URLSearchParams({
    view,
    page: String(page.pageIndex + 1),
    pageSize: String(page.pageSize),
    ...(q ? { search: q } : {}),
  }).toString()}`;
  const read = useListData<{
    data: Head & { readonly rows: readonly (SupplierRow | InvoiceRow)[] };
  }>(path, {
    keepPreviousData: true,
    scopes: [`documents/${PAYMENT_ENTRY}`, 'documents/purchaseInvoice'],
  });
  const data = read.data?.data;
  // The invoices of the suppliers opened, read when first opened.
  const [opened, setOpened] = useState<
    Readonly<Record<string, readonly InvoiceRow[]>>
  >({});
  const toggle = useCallback(
    async (row: SupplierRow): Promise<void> => {
      const key = keyOf(row);
      if (opened[key]) {
        setOpened((held) => {
          const next = { ...held };
          delete next[key];
          return next;
        });
        return;
      }
      try {
        const answer = await api.request<{
          data: { rows: readonly InvoiceRow[] };
        }>({
          path: `purchasing/payables?${new URLSearchParams({
            view: 'invoice',
            supplier: row.supplier,
            currency: row.currency,
            pageSize: '200',
          }).toString()}`,
        });
        setOpened((held) => ({ ...held, [key]: answer.data.rows }));
      } catch {
        toaster.show({ type: 'error', title: t('purchasingPay.loadFailed') });
      }
    },
    [api, opened, t, toaster],
  );

  const figure = useCallback(
    (value: number | null | undefined, currency?: string): string => {
      if (!value) return '';
      const text = formatAmount(plainNumber(value), i18n.language);
      return currency && data && currency !== data.currency
        ? `${text} ${currency}`
        : text;
    },
    [i18n.language, data],
  );
  const noteText = useCallback(
    (row: SupplierRow): string => {
      const note = row.note;
      if (!note) return '';
      if (note.kind === 'overdue')
        return note.amount >= row.thisWeek
          ? t('purchasingPay.overdueDays', { count: note.days })
          : t('purchasingPay.payables.overdueOf', {
              amount: figure(note.amount, row.currency),
              count: note.days,
            });
      return note.daysLeft === 0
        ? t('purchasingPay.payables.dueToday')
        : note.daysLeft === 1
          ? t('purchasingPay.payables.dueTomorrow')
          : t('purchasingPay.payables.dueOn', { date: dayText(note.date) });
    },
    [t, figure],
  );
  const payLink = useCallback(
    (query: string, outline = false): ReactElement => (
      <Link
        to={`${PAYMENT_PATH}/new?${query}`}
        className={cn(
          'relative z-10 inline-flex items-center gap-1.5 font-medium whitespace-nowrap text-primary hover:underline pointer-coarse:min-h-11',
          outline &&
            'min-h-9 rounded-md border px-3 text-foreground hover:bg-muted hover:no-underline',
        )}
      >
        <Banknote aria-hidden className='size-4' />
        {t('purchasingPay.pay')}
      </Link>
    ),
    [t],
  );
  const invoiceLink = (row: InvoiceRow): ReactElement =>
    row.voucherType === 'purchaseInvoice' ||
    row.voucherType === 'buyingCharge' ? (
      <Link
        to={`${row.voucherType === 'buyingCharge' ? RECEIPT_PATH : INVOICE_PATH}/${encodeURIComponent(row.voucherId)}`}
        className='relative z-10 font-medium text-primary underline-offset-4 hover:underline'
      >
        {row.number}
      </Link>
    ) : (
      <span>{row.number}</span>
    );
  const openInvoiceRow = useRowOpen<InvoiceRow>((row) =>
    row.voucherType === 'purchaseInvoice' ||
    row.voucherType === 'buyingCharge'
      ? `${row.voucherType === 'buyingCharge' ? RECEIPT_PATH : INVOICE_PATH}/${encodeURIComponent(row.voucherId)}`
      : undefined,
  );
  const dueCell = (row: InvoiceRow): ReactElement => (
    <span className='grid'>
      <span className='tabular-nums'>
        {row.dueDate ? dayText(row.dueDate) : ''}
      </span>
      {row.overdueDays > 0 ? (
        <span className='text-12 text-destructive'>
          {t('purchasingPay.overdueDays', { count: row.overdueDays })}
        </span>
      ) : row.daysLeft !== null && row.daysLeft <= 7 ? (
        <span className='text-12 text-tone-amber-foreground'>
          {row.daysLeft === 0
            ? t('purchasingPay.dueToday')
            : t('purchasingPay.daysLeft', { count: row.daysLeft })}
        </span>
      ) : null}
    </span>
  );

  const laterLabel = data
    ? t('purchasingPay.payables.after', { date: dayMonth(data.nextWeekEnd) })
    : t('purchasingPay.payables.later');

  const column = <T,>(
    id: string,
    label: string,
    meta: Record<string, unknown>,
    cell: (row: T) => ReactNode,
  ): ColumnDef<T> => ({
    id,
    header: ({ column: held }) => (
      <DataTableColumnHeader column={held} title={label} />
    ),
    enableSorting: false,
    meta: { label, ...meta },
    cell: ({ row }) => cell(row.original),
  });
  const end = { fitWidth: 120, minWidth: 104, align: 'end' };
  const number = (value: ReactNode): ReactElement => (
    <span className='tabular-nums'>{value}</span>
  );

  const supplierColumns: ColumnDef<Line>[] = [
    column<Line>(
      'name',
      t('purchasingPay.supplier'),
      { fitWidth: 340, minWidth: 210, wrap: true },
      (row) =>
        row.kind === 'supplier' ? (
          <span className='flex min-w-0 items-center gap-1'>
            <button
              type='button'
              aria-expanded={row.open}
              aria-label={t('purchasingPay.payables.invoicesOf', {
                name: row.name,
              })}
              className='grid size-6 shrink-0 place-items-center rounded hover:bg-muted pointer-coarse:size-11'
              onClick={() => void toggle(row)}
            >
              {row.open ? (
                <ChevronDown aria-hidden className='size-4' />
              ) : (
                <ChevronRight aria-hidden className='size-4' />
              )}
            </button>
            <Link
              to={`/purchasing/suppliers/${encodeURIComponent(row.supplier)}`}
              className='min-w-0 flex-1 font-semibold hover:underline pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center'
            >
              {/* One line where the column is wide; a tablet takes a second before the name is cut (rule 22). */}
              <CutText text={row.name} />
            </Link>
          </span>
        ) : (
          <span className='block pl-7 whitespace-normal pointer-coarse:py-2.5'>
            {invoiceLink(row)}{' '}
            <span className='text-muted-foreground'>
              {row.dueDate
                ? t('purchasingPay.payables.dueShort', {
                    date: dayText(row.dueDate),
                  })
                : ''}
            </span>
          </span>
        ),
    ),
    column<Line>(
      'thisWeek',
      t('purchasingPay.payables.thisWeek'),
      end,
      (row) =>
        row.kind === 'supplier' ? (
          row.thisWeek ? (
            <span className='grid'>
              <span className='font-semibold tabular-nums'>
                {figure(row.thisWeek, row.currency)}
              </span>
              <span
                className={cn(
                  // Wraps inside its column: a long note must not widen it past a tablet.
                  'ml-auto max-w-40 text-12 text-balance whitespace-normal',
                  row.note?.kind === 'overdue'
                    ? 'text-destructive'
                    : 'text-tone-amber-foreground',
                )}
              >
                {noteText(row)}
              </span>
            </span>
          ) : null
        ) : (
          number(
            row.bucket === 'overdue' || row.bucket === 'thisWeek' ? (
              <span
                className={cn(row.bucket === 'overdue' && 'text-destructive')}
              >
                {figure(row.outstanding, row.currency)}
              </span>
            ) : null,
          )
        ),
    ),
    column<Line>(
      'nextWeek',
      t('purchasingPay.payables.nextWeek'),
      {
        ...end,
        autoHide: 4,
      },
      (row) =>
        number(
          row.kind === 'supplier'
            ? figure(row.nextWeek, row.currency)
            : row.bucket === 'nextWeek'
              ? figure(row.outstanding, row.currency)
              : '',
        ),
    ),
    column<Line>('later', laterLabel, { ...end, autoHide: 3 }, (row) =>
      number(
        row.kind === 'supplier'
          ? figure(row.later, row.currency)
          : row.bucket === 'later'
            ? figure(row.outstanding, row.currency)
            : '',
      ),
    ),
    column<Line>(
      'debt',
      t('purchasingPay.payables.debt'),
      {
        ...end,
        autoHide: 5,
      },
      (row) =>
        number(
          row.kind === 'supplier' ? (
            <span className='font-medium'>
              {figure(row.debt, row.currency)}
            </span>
          ) : (
            ''
          ),
        ),
    ),
    column<Line>(
      'unbilled',
      t('purchasingPay.payables.unbilled'),
      {
        ...end,
        autoHide: 2,
      },
      (row) =>
        number(
          row.kind === 'supplier' ? figure(row.unbilled, row.currency) : '',
        ),
    ),
    column<Line>(
      'prepaid',
      t('purchasingPay.payables.prepaid'),
      {
        ...end,
        autoHide: 1,
      },
      (row) => (
        <span className='grid justify-items-end'>
          {number(
            row.kind === 'supplier' ? figure(row.prepaid, row.currency) : '',
          )}
          {row.kind === 'supplier' && row.returned ? (
            <span className='text-12 text-muted-foreground'>
              {t('purchasingPay.payables.ofReturned', {
                amount: figure(row.returned, row.currency),
              })}
            </span>
          ) : null}
        </span>
      ),
    ),
    ...(canPay
      ? [
          column<Line>(
            'pay',
            t('purchasingPay.payables.action'),
            { fitWidth: 90, minWidth: 88 },
            (row) =>
              row.kind === 'supplier' && row.thisWeek
                ? payLink(`supplier=${encodeURIComponent(row.supplier)}`)
                : null,
          ),
        ]
      : []),
  ];

  const invoiceColumns: ColumnDef<InvoiceRow>[] = [
    column<InvoiceRow>(
      'name',
      t('purchasingPay.supplier'),
      { fitWidth: 220, minWidth: 180, wrap: true },
      (row) => <CutText text={row.name} className='font-medium' />,
    ),
    column<InvoiceRow>(
      'billNo',
      t('purchasingPay.columns.billNo'),
      { fitWidth: 120, minWidth: 100, autoHide: 2 },
      (row) => number(row.billNo),
    ),
    column<InvoiceRow>(
      'voucher',
      t('purchasingPay.columns.voucher'),
      { fitWidth: 170, minWidth: 140 },
      invoiceLink,
    ),
    column<InvoiceRow>(
      'invoiceDate',
      t('purchasingPay.columns.invoiceDate'),
      { fitWidth: 110, minWidth: 100, autoHide: 1 },
      (row) => number(row.invoiceDate ? dayText(row.invoiceDate) : ''),
    ),
    column<InvoiceRow>(
      'dueDate',
      t('purchasingPay.columns.dueDate'),
      { fitWidth: 130, minWidth: 110 },
      dueCell,
    ),
    column<InvoiceRow>(
      'outstanding',
      t('purchasingPay.columns.outstanding'),
      end,
      (row) => number(figure(row.outstanding, row.currency)),
    ),
    ...(canPay
      ? [
          column<InvoiceRow>(
            'pay',
            t('purchasingPay.payables.action'),
            { fitWidth: 110, minWidth: 100 },
            (row) =>
              row.voucherType === 'purchaseInvoice'
                ? payLink(`invoice=${encodeURIComponent(row.voucherId)}`)
                : payLink(`supplier=${encodeURIComponent(row.supplier)}`),
          ),
        ]
      : []),
  ];

  const lines = useMemo<readonly Line[]>(() => {
    if (view !== 'supplier') return [];
    // While the other view is still loading, its rows are not suppliers.
    const rows = (data?.rows ?? []).filter(
      (row) => !('voucherId' in row),
    ) as readonly SupplierRow[];
    return rows.flatMap((row): Line[] => {
      const children = opened[keyOf(row)];
      return [
        { ...row, kind: 'supplier', open: Boolean(children) },
        ...(children ?? []).map((child): Line => ({
          ...child,
          kind: 'invoice',
          group: row.hasDue,
        })),
      ];
    });
  }, [view, data, opened]);

  const totals = data?.totals;
  const totalLines: readonly DataTableLine[] = totals
    ? [
        {
          key: 'total',
          tone: 'grand',
          label: t('purchasingPay.payables.total'),
          cells:
            view === 'supplier'
              ? {
                  thisWeek: number(figure(totals.thisWeek)),
                  nextWeek: number(figure(totals.nextWeek)),
                  later: number(figure(totals.later)),
                  debt: number(figure(totals.debt)),
                  unbilled: number(figure(totals.unbilled)),
                  prepaid: number(figure(totals.prepaid)),
                }
              : { outstanding: number(figure(totals.debt)) },
        },
        ...(data?.foreign ?? []).map((part): DataTableLine => {
          const own = (value: number) => number(figure(value, part.currency));
          return {
            key: `abroad-${part.currency}`,
            tone: 'total',
            label: t('purchasingPay.payables.ofWhich', {
              currency: part.currency,
            }),
            cells:
              view === 'supplier'
                ? {
                    thisWeek: own(part.thisWeek),
                    nextWeek: own(part.nextWeek),
                    later: own(part.later),
                    debt: own(part.debt),
                    unbilled: own(part.unbilled ?? 0),
                    prepaid: own(part.prepaid),
                  }
                : { outstanding: own(part.debt) },
          };
        }),
      ]
    : [];

  const supplierCard = useCallback(
    (row: Row<Line>) => {
      const line = row.original;
      if (line.kind === 'invoice')
        return (
          <div className='ml-4 grid gap-1 rounded-lg border bg-card px-3 py-2 text-13'>
            <div className='flex justify-between gap-3'>
              <span>{line.number}</span>
              <span className='font-medium tabular-nums'>
                {figure(line.outstanding, line.currency)}
              </span>
            </div>
            <span className='text-muted-foreground'>
              {line.dueDate
                ? t('purchasingPay.payables.dueShort', {
                    date: dayText(line.dueDate),
                  })
                : ''}
            </span>
          </div>
        );
      return (
        <div
          data-slot='payable-card'
          className='relative grid gap-1.5 rounded-lg border bg-card px-3 py-2 text-sm'
        >
          <div className='flex items-center justify-between gap-3'>
            <Link
              to={`/purchasing/suppliers/${encodeURIComponent(line.supplier)}`}
              className='min-w-0 font-semibold break-words after:absolute after:inset-0 pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center'
            >
              {line.name}
            </Link>
            <span
              className={cn(
                'whitespace-nowrap tabular-nums',
                line.thisWeek && 'text-base font-semibold',
              )}
            >
              {figure(line.thisWeek || line.debt, line.currency)}
            </span>
          </div>
          {line.thisWeek ? (
            <>
              <div className='flex items-center justify-between gap-3'>
                <span
                  className={cn(
                    'min-w-0 font-medium',
                    line.note?.kind === 'overdue'
                      ? 'text-destructive'
                      : 'text-tone-amber-foreground',
                  )}
                >
                  {noteText(line)}
                </span>
                {canPay
                  ? payLink(
                      `supplier=${encodeURIComponent(line.supplier)}`,
                      true,
                    )
                  : null}
              </div>
              {/* The same figure is not printed twice: only when more is owed than is due by this week. */}
              {line.debt === line.thisWeek ? null : (
                <div className='text-13 text-muted-foreground'>
                  {t('purchasingPay.payables.debtOf', {
                    amount: figure(line.debt, line.currency),
                  })}
                </div>
              )}
            </>
          ) : null}
        </div>
      );
    },
    [t, figure, noteText, canPay, payLink],
  );
  const invoiceCard = (row: Row<InvoiceRow>): ReactElement => {
    const line = row.original;
    return (
      <div
        data-slot='payable-invoice-card'
        className='grid gap-1.5 rounded-lg border bg-card px-3 py-2 text-sm'
      >
        <div className='flex items-start justify-between gap-3'>
          <span className='min-w-0 font-semibold break-words'>{line.name}</span>
          <span className='font-semibold whitespace-nowrap tabular-nums'>
            {figure(line.outstanding, line.currency)}
          </span>
        </div>
        <div className='flex items-start justify-between gap-3'>
          {invoiceLink(line)}
          <span className='text-right'>{dueCell(line)}</span>
        </div>
        {canPay ? (
          <div className='flex justify-end'>
            {payLink(
              line.voucherType === 'purchaseInvoice'
                ? `invoice=${encodeURIComponent(line.voucherId)}`
                : `supplier=${encodeURIComponent(line.supplier)}`,
              true,
            )}
          </div>
        ) : null}
      </div>
    );
  };

  const onPage: OnChangeFn<PaginationState> = (updater) =>
    setPage((held) =>
      typeof updater === 'function' ? updater(held) : updater,
    );
  const exportList = (): void =>
    void excel.start(
      'purchasing/payables/export',
      { ...(q ? { search: q } : {}), language: i18n.language },
      t('purchasingPay.payables.title'),
    );
  const exportButton = !canExport ? null : (
    <Button
      type='button'
      variant='secondary'
      // A phone has it in "…", as the head there holds only the name.
      className='max-sm:hidden pointer-coarse:min-h-11'
      disabled={!data?.total}
      onClick={exportList}
    >
      <FileSpreadsheet aria-hidden className='size-4' />
      {t('purchasingPay.exportExcel')}
    </Button>
  );
  const shared = {
    loading: !data,
    loadingIdentity: path,
    manualPagination: true,
    rowCount: data?.total ?? 0,
    paginationState: page,
    onPaginationChange: onPage,
    bottomLines: data?.total ? totalLines : undefined,
    filtered: Boolean(q),
    onClearFilters: () => {
      setTyped('');
      first();
    },
    search: (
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
          placeholder={t('purchasingPay.payables.search')}
          aria-label={t('purchasingPay.payables.search')}
          className='pointer-coarse:min-h-11'
        />
      </InputGroup>
    ),
    emptyState: (
      <EmptyState
        icon={HandCoins}
        tone='green'
        title={t('purchasingPay.payables.empty.title')}
        description={t('purchasingPay.payables.empty.description')}
      />
    ),
  };

  return (
    <PageContainer className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 space-y-0 sm:space-y-0'>
      <PageHeader
        title={t('purchasingPay.payables.title')}
        icon={HandCoins}
        tone='green'
        compact
        inlineActions
        actions={
          <div className='flex items-center gap-2'>
            {exportButton}
            {canOpening || phone ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      className='pointer-coarse:size-11'
                      aria-label={t('purchasingPay.payables.more')}
                    />
                  }
                >
                  <MoreHorizontal aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end' className='w-auto'>
                  {phone && canExport ? (
                    <DropdownMenuItem
                      disabled={!data?.total}
                      onClick={exportList}
                    >
                      <FileSpreadsheet aria-hidden />
                      {t('purchasingPay.exportExcel')}
                    </DropdownMenuItem>
                  ) : null}
                  {canOpening ? (
                    <DropdownMenuItem
                      render={
                        <Link to={{ pathname: OPENING_DEBTS_PATH, search }} />
                      }
                    >
                      <History aria-hidden />
                      {t('purchasingPay.payables.openingDebts')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        }
      />
      {read.error && !data ? (
        <EmptyState
          icon={HandCoins}
          tone='green'
          title={t('purchasingPay.loadFailed')}
        />
      ) : (
        <>
          <div className='flex flex-wrap items-end justify-between gap-3'>
            <div data-slot='due-lead'>
              {data ? (
                <>
                  <p className='text-13 text-muted-foreground'>
                    {t('purchasingPay.payables.dueBy', {
                      date: dayMonth(data.weekEnd),
                    })}
                  </p>
                  <p className='text-[28px] leading-9 font-semibold whitespace-nowrap tabular-nums'>
                    {formatAmount(
                      plainNumber(data.dueByWeekEnd),
                      i18n.language,
                    )}{' '}
                    {t('purchasingScreens.currency')}
                  </p>
                  {data.notInBooks && !noAccounting ? (
                    <p className='text-12 text-muted-foreground'>
                      {t('purchasingPay.payables.notInBooks', {
                        amount: figure(data.notInBooks),
                      })}
                    </p>
                  ) : null}
                </>
              ) : null}
            </div>
            <SegmentedButtons<View>
              ariaLabel={t('purchasingPay.payables.viewLabel')}
              value={view}
              options={[
                {
                  value: 'supplier',
                  label: t('purchasingPay.payables.bySupplier'),
                },
                {
                  value: 'invoice',
                  label: t('purchasingPay.payables.byInvoice'),
                },
              ]}
              onChange={(next) => {
                setView(next);
                first();
              }}
            />
          </div>
          {view === 'supplier' ? (
            <DataTable<Line>
              {...shared}
              tableId='purchasing.payables'
              tableLabel={t('purchasingPay.payables.title')}
              columns={supplierColumns}
              data={lines}
              getRowId={(row) =>
                row.kind === 'supplier' ? keyOf(row) : row.voucherId
              }
              groups={{
                by: (row) =>
                  (row.kind === 'supplier' ? row.hasDue : row.group)
                    ? ''
                    : 'rest',
                head: () => [
                  {
                    key: 'rest',
                    tone: 'group',
                    label: t('purchasingPay.payables.nothingDue'),
                  },
                ],
              }}
              renderCard={supplierCard}
            />
          ) : (
            <div className='contents' onClickCapture={openInvoiceRow.onClickCapture}>
<DataTable<InvoiceRow>
              onRowClick={openInvoiceRow.onRowClick}
              {...shared}
              tableId='purchasing.payables.invoices'
              tableLabel={t('purchasingPay.payables.title')}
              columns={invoiceColumns}
              data={(data?.rows ?? []).filter((row) => 'voucherId' in row)}
              getRowId={(row) => row.voucherId}
              renderCard={invoiceCard}
            />
</div>
          )}
        </>
      )}
      {excel.dialog}
      <Outlet />
    </PageContainer>
  );
}
