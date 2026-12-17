import { useApiClient, useToaster } from '@nocobase/app-client';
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

import {
  DataTable,
  DataTableColumnHeader,
  type DataTableLine,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { useExcelExport } from '#components/excel/use-excel-export';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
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
import { OPENING_DEBTS_PATH, PAYMENT_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods.js';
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
  readonly notInBooks: number | null;
  readonly total: number;
}

/** A line of the supplier view: the supplier, or one of its invoices under it. */
type Line =
  | (SupplierRow & { readonly kind: 'supplier'; readonly open: boolean })
  | (InvoiceRow & { readonly kind: 'invoice'; readonly group: boolean });

const PAGE_SIZE = 100;

const keyOf = (row: { supplier: string; currency: string }): string =>
  `${row.supplier}|${row.currency}`;

export default function PayablesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const search = usePageSearch();
  const canPay = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const canOpening = useCan({
    resource: { type: 'settings', id: 'purchasing.settings' },
    action: 'update',
  }).can;
  const excel = useExcelExport();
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
    row.voucherType === 'purchaseInvoice' ? (
      <Link
        to={`${INVOICE_PATH}/${encodeURIComponent(row.voucherId)}`}
        className='relative z-10 font-medium text-primary underline-offset-4 hover:underline'
      >
        {row.number}
      </Link>
    ) : (
      <span>{row.number}</span>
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
    ? t('purchasingPay.payables.after', { date: dayText(data.nextWeekEnd) })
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
  const end = { fitWidth: 140, minWidth: 110, align: 'end' };
  const number = (value: ReactNode): ReactElement => (
    <span className='tabular-nums'>{value}</span>
  );

  const supplierColumns: ColumnDef<Line>[] = [
    column<Line>(
      'name',
      t('purchasingPay.supplier'),
      { fitWidth: 280, minWidth: 190, wrap: true },
      (row) =>
        row.kind === 'supplier' ? (
          <span className='flex min-w-0 items-start gap-1'>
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
              className='pt-0.5 font-semibold break-words whitespace-normal hover:underline'
            >
              {row.name}
            </Link>
          </span>
        ) : (
          <span className='block pl-7 whitespace-normal'>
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
    column<Line>('thisWeek', t('purchasingPay.payables.thisWeek'), end, (row) =>
      row.kind === 'supplier' ? (
        row.thisWeek ? (
          <span className='grid'>
            <span className='font-semibold tabular-nums'>
              {figure(row.thisWeek, row.currency)}
            </span>
            <span
              className={cn(
                'text-12 whitespace-normal',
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
    column<Line>('nextWeek', t('purchasingPay.payables.nextWeek'), end, (row) =>
      number(
        row.kind === 'supplier'
          ? figure(row.nextWeek, row.currency)
          : row.bucket === 'nextWeek'
            ? figure(row.outstanding, row.currency)
            : '',
      ),
    ),
    column<Line>('later', laterLabel, end, (row) =>
      number(
        row.kind === 'supplier'
          ? figure(row.later, row.currency)
          : row.bucket === 'later'
            ? figure(row.outstanding, row.currency)
            : '',
      ),
    ),
    column<Line>('debt', t('purchasingPay.payables.debt'), end, (row) =>
      number(
        row.kind === 'supplier' ? (
          <span className='font-medium'>{figure(row.debt, row.currency)}</span>
        ) : (
          ''
        ),
      ),
    ),
    column<Line>('unbilled', t('purchasingPay.payables.unbilled'), end, (row) =>
      number(
        row.kind === 'supplier' ? figure(row.unbilled, row.currency) : '',
      ),
    ),
    column<Line>('prepaid', t('purchasingPay.payables.prepaid'), end, (row) =>
      number(row.kind === 'supplier' ? figure(row.prepaid, row.currency) : ''),
    ),
    ...(canPay
      ? [
          column<Line>(
            'pay',
            t('purchasingPay.payables.action'),
            { fitWidth: 110, minWidth: 100 },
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
      { fitWidth: 240, minWidth: 160, wrap: true },
      (row) => (
        <span className='font-medium break-words whitespace-normal'>
          {row.name}
        </span>
      ),
    ),
    column<InvoiceRow>(
      'billNo',
      t('purchasingPay.columns.billNo'),
      { fitWidth: 120, minWidth: 100 },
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
      { fitWidth: 110, minWidth: 100 },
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
    const rows = (data?.rows ?? []) as readonly SupplierRow[];
    return rows.flatMap((row): Line[] => {
      const children = opened[keyOf(row)];
      return [
        { ...row, kind: 'supplier', open: Boolean(children) },
        ...(children ?? []).map(
          (child): Line => ({
            ...child,
            kind: 'invoice',
            group: row.hasDue,
          }),
        ),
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
          className='grid gap-1.5 rounded-lg border bg-card px-3 py-2 text-sm'
        >
          <div className='flex items-start justify-between gap-3'>
            <Link
              to={`/purchasing/suppliers/${encodeURIComponent(line.supplier)}`}
              className='min-w-0 font-semibold break-words'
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
              <div className='text-13 text-muted-foreground'>
                {t('purchasingPay.payables.debtOf', {
                  amount: figure(line.debt, line.currency),
                })}
              </div>
            </>
          ) : null}
          <button
            type='button'
            aria-expanded={line.open}
            className='flex min-h-11 items-center gap-1 text-13 font-medium text-primary'
            onClick={() => void toggle(line)}
          >
            {line.open ? (
              <ChevronDown aria-hidden className='size-4' />
            ) : (
              <ChevronRight aria-hidden className='size-4' />
            )}
            {t('purchasingPay.payables.byInvoiceHere')}
          </button>
        </div>
      );
    },
    [t, figure, noteText, canPay, payLink, toggle],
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
  const exportButton = (
    <Button
      type='button'
      variant='outline'
      className='pointer-coarse:min-h-11'
      disabled={!data?.total}
      onClick={() =>
        void excel.start(
          'purchasing/payables/export',
          { ...(q ? { search: q } : {}), language: i18n.language },
          t('purchasingPay.payables.title'),
        )
      }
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
    toolbar: () => exportButton,
    moreMenu: () => exportButton,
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
    <div className='grid min-w-0 gap-3'>
      <PageHeader
        title={t('purchasingPay.payables.title')}
        icon={HandCoins}
        tone='green'
        actions={
          canOpening ? (
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              nativeButton={false}
              render={
                <Link to={{ pathname: OPENING_DEBTS_PATH, search }} />
              }
            >
              <History aria-hidden className='size-4' />
              {t('purchasingPay.payables.openingDebts')}
            </Button>
          ) : undefined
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
                      date: dayText(data.weekEnd),
                    })}
                  </p>
                  <p className='text-2xl font-semibold whitespace-nowrap tabular-nums'>
                    {formatAmount(
                      plainNumber(data.dueByWeekEnd),
                      i18n.language,
                    )}{' '}
                    {t('purchasingScreens.currency')}
                  </p>
                  {data.notInBooks ? (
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
            <DataTable<InvoiceRow>
              {...shared}
              tableId='purchasing.payables.invoices'
              tableLabel={t('purchasingPay.payables.title')}
              columns={invoiceColumns}
              data={(data?.rows ?? []) as readonly InvoiceRow[]}
              getRowId={(row) => row.voucherId}
              renderCard={invoiceCard}
            />
          )}
        </>
      )}
      {excel.dialog}
      <Outlet />
    </div>
  );
}
