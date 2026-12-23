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
  ListFilter,
  MoreHorizontal,
  Search as SearchIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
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
import { CutText } from '#components/cut-text';
import { EmptyState } from '#components/empty-state';
import { useExcelExport } from '#components/excel/use-excel-export';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { SegmentedButtons } from '#components/segmented-buttons';
import { useFeatureOff } from '#lib/features';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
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

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { INVOICE_PATH } from '../return/model.js';
import { PAYMENT_ENTRY, plainNumber } from '../receipts/model.js';
import { OPENING_DEBTS_PATH, PAYMENT_PATH } from '../receipts/paths.js';

const CUSTOMER_PATH = '/sales/customers';
import { useSettled } from '../../purchasing/shared-hooks.js';

type View = 'customer' | 'invoice';

interface Figures {
  readonly thisWeek: number;
  readonly overdue: number;
  readonly nextWeek: number;
  readonly later: number;
  /** Returns not paid back, below zero. */
  readonly returns: number;
  /** What the customer owes at all: invoices less returns and money received ahead. */
  readonly total: number;
}

type DueNote =
  | {
      readonly kind: 'overdue';
      readonly amount: number;
      readonly days: number;
      readonly invoices: number;
    }
  | { readonly kind: 'due'; readonly date: string; readonly daysLeft: number }
  | null;

interface CustomerRow extends Figures {
  readonly customer: string;
  readonly name: string;
  readonly currency: string;
  readonly note: DueNote;
  readonly hasDue: boolean;
  /** Delivered or ordered, not yet invoiced (company currency). */
  readonly unbilled: number;
  readonly creditLimit: number;
  readonly creditLeft: number | null;
}

interface InvoiceRow {
  readonly customer: string;
  readonly name: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly number: string | null;
  readonly einvoiceNumber: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly currency: string;
  readonly grandTotal: number;
  readonly outstanding: number;
  readonly bucket: 'overdue' | 'thisWeek' | 'nextWeek' | 'later' | 'return';
  readonly overdueDays: number;
  readonly daysLeft: number | null;
  readonly isReturn: boolean;
}

interface Head {
  readonly weekEnd: string;
  readonly nextWeekEnd: string;
  readonly currency: string;
  readonly totals: {
    readonly receivable: number;
    readonly overdue: number;
    readonly thisWeek: number;
    readonly nextWeek: number;
    readonly later: number;
    readonly returns: number;
    readonly unbilled: number;
    readonly overdueInvoices: number;
    readonly overdueCustomers: number;
  };
  readonly rows: readonly (CustomerRow | InvoiceRow)[];
  readonly total: number;
  readonly nextCursor: string | null;
}

/** What `GET /api/sales/receivables` answers (`server/routes/sales-receivables.ts`). */
interface ReceivablesAnswer {
  readonly weekEnd: string;
  readonly currency: string;
  readonly totals: Head['totals'];
  readonly customers: readonly {
    readonly customer: string;
    readonly name: string;
    readonly currency: string;
    readonly own: Figures & {
      readonly debt: number;
      readonly advances: number;
    };
    readonly note: DueNote;
    readonly hasDue: boolean;
    readonly unbilled: number;
    readonly creditLimit: number;
    readonly creditLeft: number | null;
  }[];
  readonly invoices: readonly {
    readonly voucherType: string;
    readonly invoice: string;
    readonly number: string | null;
    readonly einvoiceNumber: string | null;
    readonly customer: { readonly id: string; readonly name: string };
    readonly postingDate: string | null;
    readonly dueDate: string | null;
    readonly currency: string;
    readonly grandTotal: number;
    readonly outstanding: number;
    readonly daysOverdue: number;
    readonly daysLeft: number | null;
    readonly group: 'overdue' | 'thisWeek' | 'nextWeek' | 'later' | 'return';
    readonly isReturn: boolean;
  }[];
  readonly total: number;
  readonly nextCursor: string | null;
}

const daysAfter = (day: string, n: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
};

const customerOf = (
  line: ReceivablesAnswer['customers'][number],
): CustomerRow => ({
  customer: line.customer,
  name: line.name,
  currency: line.currency,
  thisWeek: line.own.thisWeek,
  overdue: line.own.overdue,
  nextWeek: line.own.nextWeek,
  later: line.own.later,
  returns: line.own.returns,
  total: line.own.total,
  note: line.note,
  hasDue: line.hasDue,
  unbilled: line.unbilled,
  creditLimit: line.creditLimit,
  creditLeft: line.creditLeft,
});

const invoiceOf = (row: ReceivablesAnswer['invoices'][number]): InvoiceRow => ({
  customer: row.customer.id,
  name: row.customer.name,
  voucherType: row.voucherType,
  voucherId: row.invoice,
  number: row.number,
  einvoiceNumber: row.einvoiceNumber,
  invoiceDate: row.postingDate,
  dueDate: row.dueDate,
  currency: row.currency,
  grandTotal: row.grandTotal,
  outstanding: row.outstanding,
  bucket: row.group,
  overdueDays: row.daysOverdue,
  daysLeft: row.daysLeft,
  isReturn: row.isReturn,
});

/** A line of the customer view: the customer, or one of its invoices under it. */
type Line =
  | (CustomerRow & { readonly kind: 'customer'; readonly open: boolean })
  | (InvoiceRow & { readonly kind: 'invoice'; readonly group: boolean });

const PAGE_SIZE = 100;

/** `dd/mm`, the week's days as the head and the column name say them. */
const dayMonth = (day: string): string => dayText(day).slice(0, 5);

const keyOf = (row: { customer: string; currency: string }): string =>
  `${row.customer}|${row.currency}`;

export default function ReceivablesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const canPayRight = useDocumentCan(PAYMENT_ENTRY, 'create').can;
  const canPay = useMoneySide('collect') && canPayRight;
  const excel = useExcelExport();
  const canExport = useDocumentCan('salesInvoice', 'export').can;
  const phone = useIsMobile();
  const search = usePageSearch();
  const canOpening = useCan({
    resource: { type: 'settings', id: 'sales.settings' },
    action: 'update',
  }).can;
  const accountingOff = useFeatureOff('accounting');
  const [view, setView] = useState<View>('customer');
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const [due, setDue] = useState<'all' | 'overdue' | 'week'>('all');
  const [group, setGroup] = useState('all');
  const [groups, setGroups] = useState<readonly { id: string; name: string }[]>(
    [],
  );
  useEffect(() => {
    const request = new AbortController();
    void api
      .request<{ data: { items: { id: string; name: string }[] } }>({
        path: 'documents/customerGroup/records?limit=100',
        signal: request.signal,
      })
      .then((answer) => setGroups(answer.data.items))
      .catch(() => undefined);
    return () => request.abort();
  }, [api]);
  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const first = (): void => setPage((held) => ({ ...held, pageIndex: 0 }));
  // The server pages by a cursor it gives; the screen asks for the first 200 and for more on request.
  const [more, setMore] = useState<{
    readonly key: string;
    readonly rows: readonly (CustomerRow | InvoiceRow)[];
    readonly cursor: string | null;
  }>();
  const path = `sales/receivables?${new URLSearchParams({
    view,
    limit: '200',
    ...(q ? { search: q } : {}),
    ...(due !== 'all' ? { due } : {}),
    ...(group !== 'all' ? { customerGroup: group } : {}),
  }).toString()}`;
  const read = useListData<{ data: ReceivablesAnswer }>(path, {
    keepPreviousData: true,
    scopes: [`documents/${PAYMENT_ENTRY}`, 'documents/salesInvoice'],
  });
  const answer = read.data?.data;
  const loaded = useMemo<Head | undefined>(() => {
    if (!answer) return undefined;
    return {
      weekEnd: answer.weekEnd,
      nextWeekEnd: daysAfter(answer.weekEnd, 7),
      currency: answer.currency,
      totals: answer.totals,
      rows:
        view === 'customer'
          ? answer.customers.map(customerOf)
          : answer.invoices.map(invoiceOf),
      total: answer.total,
      nextCursor: answer.nextCursor,
    };
  }, [answer, view]);
  const data = useMemo(
    () =>
      loaded
        ? {
            ...loaded,
            rows:
              more?.key === path ? [...loaded.rows, ...more.rows] : loaded.rows,
            nextCursor: more?.key === path ? more.cursor : loaded.nextCursor,
          }
        : undefined,
    [loaded, more, path],
  );
  const loadMore = async (): Promise<void> => {
    if (!data?.nextCursor) return;
    try {
      const next = await api.request<{ data: ReceivablesAnswer }>({
        path: `${path}&cursor=${encodeURIComponent(data.nextCursor)}`,
      });
      const rows =
        view === 'customer'
          ? next.data.customers.map(customerOf)
          : next.data.invoices.map(invoiceOf);
      setMore({
        key: path,
        rows: [...(more?.key === path ? more.rows : []), ...rows],
        cursor: next.data.nextCursor,
      });
    } catch {
      toaster.show({ type: 'error', title: t('salesCollect.loadFailed') });
    }
  };
  // The invoices of the customers opened, read when first opened.
  const [opened, setOpened] = useState<
    Readonly<Record<string, readonly InvoiceRow[]>>
  >({});
  const toggle = useCallback(
    async (row: CustomerRow): Promise<void> => {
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
        const reply = await api.request<{ data: ReceivablesAnswer }>({
          path: `sales/receivables?${new URLSearchParams({
            view: 'invoice',
            customer: row.customer,
            currency: row.currency,
            limit: '200',
          }).toString()}`,
        });
        setOpened((held) => ({
          ...held,
          [key]: reply.data.invoices.map(invoiceOf),
        }));
      } catch {
        toaster.show({ type: 'error', title: t('salesCollect.loadFailed') });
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
    (row: CustomerRow): string => {
      const note = row.note;
      if (!note) return '';
      if (note.kind === 'overdue')
        return note.amount >= row.thisWeek
          ? t('salesCollect.overdueDays', { count: note.days })
          : t('salesCollect.payables.overdueOf', {
              amount: figure(note.amount, row.currency),
              count: note.days,
            });
      return note.daysLeft === 0
        ? t('salesCollect.payables.dueToday')
        : note.daysLeft === 1
          ? t('salesCollect.payables.dueTomorrow')
          : t('salesCollect.payables.dueOn', { date: dayText(note.date) });
    },
    [t, figure],
  );
  const payLink = useCallback(
    (query: string, outline = false, back = false): ReactElement => (
      <Link
        to={`${PAYMENT_PATH}/new?${query}`}
        className={cn(
          'relative z-10 inline-flex items-center gap-1.5 font-medium whitespace-nowrap text-primary hover:underline pointer-coarse:min-h-11',
          outline &&
            'min-h-9 rounded-md border px-3 text-foreground hover:bg-muted hover:no-underline',
        )}
      >
        <Banknote aria-hidden className='size-4' />
        {t(back ? 'salesCollect.refund' : 'salesCollect.pay')}
      </Link>
    ),
    [t],
  );
  const invoiceLink = (row: InvoiceRow): ReactElement => (
    <Link
      to={`${INVOICE_PATH}/${encodeURIComponent(row.voucherId)}`}
      className='relative z-10 font-medium text-primary underline-offset-4 hover:underline'
    >
      {row.number}
    </Link>
  );
  const dueCell = (row: InvoiceRow): ReactElement => (
    <span className='grid'>
      <span className='tabular-nums'>
        {row.dueDate ? dayText(row.dueDate) : ''}
      </span>
      {row.overdueDays > 0 ? (
        <span className='text-12 text-destructive'>
          {t('salesCollect.overdueDays', { count: row.overdueDays })}
        </span>
      ) : row.daysLeft !== null && row.daysLeft <= 7 ? (
        <span className='text-12 text-tone-amber-foreground'>
          {row.daysLeft === 0
            ? t('salesCollect.dueToday')
            : t('salesCollect.daysLeft', { count: row.daysLeft })}
        </span>
      ) : null}
    </span>
  );

  const laterLabel = data
    ? t('salesCollect.payables.after', { date: dayMonth(data.nextWeekEnd) })
    : t('salesCollect.payables.later');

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
  const end = { fitWidth: 108, minWidth: 96, align: 'end' };
  const number = (value: ReactNode): ReactElement => (
    <span className='tabular-nums'>{value}</span>
  );

  const customerColumns: ColumnDef<Line>[] = [
    column<Line>(
      'name',
      t('salesCollect.customer'),
      { fitWidth: 280, minWidth: 200, wrap: true },
      (row) =>
        row.kind === 'customer' ? (
          <span className='flex min-w-0 items-center gap-1'>
            <button
              type='button'
              aria-expanded={row.open}
              aria-label={t('salesCollect.payables.invoicesOf', {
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
              to={`${CUSTOMER_PATH}/${encodeURIComponent(row.customer)}`}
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
                ? t('salesCollect.payables.dueShort', {
                    date: dayText(row.dueDate),
                  })
                : ''}
            </span>
          </span>
        ),
    ),
    column<Line>('thisWeek', t('salesCollect.payables.thisWeek'), end, (row) =>
      row.kind === 'customer' ? (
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
      t('salesCollect.payables.nextWeek'),
      {
        ...end,
        autoHide: 5,
      },
      (row) =>
        number(
          row.kind === 'customer'
            ? figure(row.nextWeek, row.currency)
            : row.bucket === 'nextWeek'
              ? figure(row.outstanding, row.currency)
              : '',
        ),
    ),
    column<Line>('later', laterLabel, { ...end, autoHide: 4 }, (row) =>
      number(
        row.kind === 'customer'
          ? figure(row.later, row.currency)
          : row.bucket === 'later'
            ? figure(row.outstanding, row.currency)
            : '',
      ),
    ),
    column<Line>(
      'returns',
      t('salesCollect.payables.returnsCol'),
      { ...end, autoHide: 3 },
      (row) =>
        number(
          row.kind === 'customer'
            ? figure(row.returns, row.currency)
            : row.bucket === 'return'
              ? figure(row.outstanding, row.currency)
              : '',
        ),
    ),
    column<Line>('total', t('salesCollect.payables.total'), end, (row) =>
      number(
        row.kind === 'customer' ? (
          <span className='font-medium'>{figure(row.total, row.currency)}</span>
        ) : (
          ''
        ),
      ),
    ),
    column<Line>(
      'unbilled',
      t('salesCollect.payables.unbilled'),
      { ...end, autoHide: 2 },
      (row) =>
        number(row.kind === 'customer' ? figure(row.unbilled, undefined) : ''),
    ),
    column<Line>(
      'creditLeft',
      t('salesCollect.payables.creditLeft'),
      { ...end, autoHide: 1 },
      (row) =>
        row.kind === 'customer' && row.creditLeft !== null ? (
          <span
            className={cn(
              'tabular-nums',
              row.creditLeft < 0 && 'font-semibold text-destructive',
              row.creditLeft >= 0 &&
                row.creditLimit > 0 &&
                row.creditLeft < row.creditLimit * 0.2 &&
                'text-tone-amber-foreground',
            )}
          >
            {formatAmount(plainNumber(row.creditLeft), i18n.language)}
          </span>
        ) : null,
    ),
    ...(canPay
      ? [
          column<Line>(
            'pay',
            t('salesCollect.payables.action'),
            { fitWidth: 90, minWidth: 88 },
            (row) =>
              row.kind === 'customer' && (row.thisWeek || row.returns)
                ? payLink(
                    row.thisWeek
                      ? `customer=${encodeURIComponent(row.customer)}`
                      : `refund=1&customer=${encodeURIComponent(row.customer)}`,
                    false,
                    !row.thisWeek,
                  )
                : null,
          ),
        ]
      : []),
  ];

  const invoiceColumns: ColumnDef<InvoiceRow>[] = [
    column<InvoiceRow>(
      'voucher',
      t('salesCollect.columns.voucher'),
      { fitWidth: 170, minWidth: 140 },
      invoiceLink,
    ),
    column<InvoiceRow>(
      'einvoiceNumber',
      t('salesCollect.columns.einvoiceNumber'),
      { fitWidth: 120, minWidth: 100, autoHide: 2 },
      (row) => number(row.einvoiceNumber),
    ),
    column<InvoiceRow>(
      'name',
      t('salesCollect.customer'),
      { fitWidth: 220, minWidth: 180, wrap: true },
      (row) => <CutText text={row.name} className='font-medium' />,
    ),
    column<InvoiceRow>(
      'invoiceDate',
      t('salesCollect.columns.invoiceDate'),
      { fitWidth: 110, minWidth: 100, autoHide: 1 },
      (row) => number(row.invoiceDate ? dayText(row.invoiceDate) : ''),
    ),
    column<InvoiceRow>(
      'dueDate',
      t('salesCollect.columns.dueDate'),
      { fitWidth: 130, minWidth: 110 },
      dueCell,
    ),
    column<InvoiceRow>(
      'grandTotal',
      t('salesCollect.columns.grandTotal'),
      { ...end, autoHide: 3 },
      (row) => number(figure(row.grandTotal, row.currency)),
    ),
    column<InvoiceRow>(
      'outstanding',
      t('salesCollect.columns.outstanding'),
      end,
      (row) => number(figure(row.outstanding, row.currency)),
    ),
    ...(canPay
      ? [
          column<InvoiceRow>(
            'pay',
            t('salesCollect.payables.action'),
            { fitWidth: 110, minWidth: 100 },
            (row) =>
              row.isReturn
                ? payLink(
                    `refund=1&customer=${encodeURIComponent(row.customer)}`,
                    false,
                    true,
                  )
                : payLink(`invoice=${encodeURIComponent(row.voucherId)}`),
          ),
        ]
      : []),
  ];

  const lines = useMemo<readonly Line[]>(() => {
    if (view !== 'customer') return [];
    // While the other view is still loading, its rows are not customers.
    const rows = (data?.rows ?? []).filter(
      (row) => !('voucherId' in row),
    ) as readonly CustomerRow[];
    return rows.flatMap((row): Line[] => {
      const children = opened[keyOf(row)];
      return [
        { ...row, kind: 'customer', open: Boolean(children) },
        ...(children ?? []).map((child): Line => ({
          ...child,
          kind: 'invoice',
          group: row.hasDue,
        })),
      ];
    });
  }, [view, data, opened]);

  const groupName = (key: string): string =>
    key === 'overdue'
      ? t('salesCollect.payables.groupOverdue')
      : key === 'thisWeek'
        ? t('salesCollect.payables.thisWeek')
        : key === 'nextWeek'
          ? t('salesCollect.payables.nextWeek')
          : key === 'later'
            ? data
              ? t('salesCollect.payables.after', {
                  date: dayMonth(data.nextWeekEnd),
                })
              : t('salesCollect.payables.groupLater')
            : t('salesCollect.payables.groupReturn');
  const totals = data?.totals;
  const totalLines: readonly DataTableLine[] = totals
    ? [
        {
          key: 'total',
          tone: 'grand',
          label: t('salesCollect.payables.sum'),
          cells:
            view === 'customer'
              ? {
                  thisWeek: number(figure(totals.thisWeek)),
                  nextWeek: number(figure(totals.nextWeek)),
                  later: number(figure(totals.later)),
                  returns: number(figure(totals.returns)),
                  total: number(figure(totals.receivable)),
                  unbilled: number(figure(totals.unbilled)),
                }
              : { outstanding: number(figure(totals.receivable)) },
        },
      ]
    : [];

  const customerCard = useCallback(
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
                ? t('salesCollect.payables.dueShort', {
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
              to={`${CUSTOMER_PATH}/${encodeURIComponent(line.customer)}`}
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
              {figure(line.thisWeek || line.total, line.currency)}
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
                      `customer=${encodeURIComponent(line.customer)}`,
                      true,
                    )
                  : null}
              </div>
              <div className='text-13 text-muted-foreground'>
                {t('salesCollect.payables.debtOf', {
                  amount: figure(line.total, line.currency),
                })}
              </div>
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
              line.isReturn
                ? `refund=1&customer=${encodeURIComponent(line.customer)}`
                : `invoice=${encodeURIComponent(line.voucherId)}`,
              true,
              line.isReturn,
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
      'sales/receivables/export',
      { ...(q ? { search: q } : {}), language: i18n.language },
      t('salesCollect.payables.title'),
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
      {t('salesCollect.exportExcel')}
    </Button>
  );
  const shared = {
    loading: !data,
    loadingIdentity: path,
    manualPagination: true,
    rowCount: data?.total ?? 0,
    paginationState: {
      ...page,
      pageSize: Math.max(page.pageSize, data?.rows.length ?? 0),
    },
    onPaginationChange: onPage,
    bottomLines: data?.total ? totalLines : undefined,
    filtered: Boolean(q) || due !== 'all' || group !== 'all',
    onClearFilters: () => {
      setTyped('');
      setDue('all');
      setGroup('all');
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
          placeholder={t('salesCollect.payables.search')}
          aria-label={t('salesCollect.payables.search')}
          className='pointer-coarse:min-h-11'
        />
      </InputGroup>
    ),
    toolbar: () => (
      <div className='flex flex-wrap items-center gap-2'>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type='button'
                variant='outline'
                className='pointer-coarse:min-h-11'
                aria-label={t('salesCollect.payables.filterDue')}
              />
            }
          >
            <ListFilter aria-hidden className='size-4' />
            {t('salesCollect.payables.filterButton')}
            {due !== 'all' ? (
              <span className='rounded-full bg-primary px-1.5 text-12 text-primary-foreground'>
                1
              </span>
            ) : null}
          </DropdownMenuTrigger>
          <DropdownMenuContent align='start' className='w-auto min-w-44'>
            <DropdownMenuRadioGroup
              value={due}
              onValueChange={(next) => {
                setDue(next as 'all' | 'overdue' | 'week');
                first();
              }}
            >
              <DropdownMenuRadioItem value='all'>
                {t('salesCollect.payables.dueAll')}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value='overdue'>
                {t('salesCollect.payables.dueOverdue')}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value='week'>
                {t('salesCollect.payables.dueWeek')}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        {groups.length ? (
          <Select
            items={[
              { value: 'all', label: t('salesCollect.payables.groupAll') },
              ...groups.map((one) => ({ value: one.id, label: one.name })),
            ]}
            value={group}
            onValueChange={(next) => {
              setGroup(String(next));
              first();
            }}
          >
            <SelectTrigger
              aria-label={t('salesCollect.payables.groupFilter')}
              className='w-auto min-w-40 gap-2 pointer-coarse:h-11'
            >
              <span className='text-muted-foreground'>
                {t('salesCollect.payables.groupLabel')}
              </span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='all'>
                {t('salesCollect.payables.groupAll')}
              </SelectItem>
              {groups.map((one) => (
                <SelectItem key={one.id} value={one.id}>
                  {one.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>
    ),
    emptyState: (
      <EmptyState
        icon={HandCoins}
        tone='green'
        title={t('salesCollect.payables.empty.title')}
        description={t('salesCollect.payables.empty.description')}
      />
    ),
  };

  return (
    <PageContainer className='grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 space-y-0 sm:space-y-0'>
      <PageHeader
        title={t('salesCollect.payables.title')}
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
                      aria-label={t('salesCollect.payables.more')}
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
                      {t('salesCollect.exportExcel')}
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
          title={t('salesCollect.loadFailed')}
        />
      ) : (
        <>
          <div className='flex flex-wrap items-end justify-between gap-3'>
            <div
              data-slot='due-lead'
              className='flex flex-wrap items-end gap-x-8 gap-y-2'
            >
              {data ? (
                <>
                  <div>
                    <p className='text-13 text-muted-foreground'>
                      {t('salesCollect.payables.dueBy', {
                        date: dayMonth(data.weekEnd),
                      })}
                    </p>
                    <p className='text-[28px] leading-9 font-semibold whitespace-nowrap tabular-nums'>
                      {formatAmount(
                        plainNumber(data.totals.thisWeek),
                        i18n.language,
                      )}{' '}
                      {t('salesCollect.screens.currency')}
                    </p>
                  </div>
                  <div data-slot='lead-overdue'>
                    <p className='text-13 text-muted-foreground'>
                      {t('salesCollect.payables.ofWhichOverdue')}
                    </p>
                    <p
                      // Red says something is late: a zero is an ordinary figure.
                      className={`text-20 font-semibold whitespace-nowrap tabular-nums ${
                        data.totals.overdue > 0 ? 'text-destructive' : ''
                      }`}
                    >
                      {formatAmount(
                        plainNumber(data.totals.overdue),
                        i18n.language,
                      )}{' '}
                      {t('salesCollect.screens.currency')}
                    </p>
                    <p className='text-12 text-muted-foreground'>
                      {t('salesCollect.payables.overdueCount', {
                        invoices: data.totals.overdueInvoices,
                        customers: data.totals.overdueCustomers,
                      })}
                    </p>
                  </div>
                  <div data-slot='lead-unbilled'>
                    <p className='text-13 text-muted-foreground'>
                      {t('salesCollect.payables.unbilledLead')}
                    </p>
                    <p className='text-20 font-semibold whitespace-nowrap tabular-nums'>
                      {formatAmount(
                        plainNumber(data.totals.unbilled),
                        i18n.language,
                      )}{' '}
                      {t('salesCollect.screens.currency')}
                    </p>
                    <p className='text-12 text-muted-foreground'>
                      {t('salesCollect.payables.unbilledNote')}
                    </p>
                  </div>
                </>
              ) : null}
            </div>
            <SegmentedButtons<View>
              ariaLabel={t('salesCollect.payables.viewLabel')}
              value={view}
              options={[
                {
                  value: 'customer',
                  label: t('salesCollect.payables.byCustomer'),
                },
                {
                  value: 'invoice',
                  label: t('salesCollect.payables.byInvoice'),
                },
              ]}
              onChange={(next) => {
                setView(next);
                first();
              }}
            />
          </div>
          {view === 'invoice' && !accountingOff ? (
            <p
              data-slot='ledger-note'
              className='text-13 text-muted-foreground'
            >
              {t('salesCollect.payables.ledgerNote')}
            </p>
          ) : null}
          {view === 'customer' ? (
            <DataTable<Line>
              {...shared}
              tableId='sales.receivables'
              tableLabel={t('salesCollect.payables.title')}
              columns={customerColumns}
              data={lines}
              getRowId={(row) =>
                row.kind === 'customer' ? keyOf(row) : row.voucherId
              }
              groups={{
                by: (row) =>
                  (row.kind === 'customer' ? row.hasDue : row.group)
                    ? ''
                    : 'rest',
                head: () => [
                  {
                    key: 'rest',
                    tone: 'group',
                    label: t('salesCollect.payables.nothingDue'),
                  },
                ],
              }}
              renderCard={customerCard}
            />
          ) : (
            <DataTable<InvoiceRow>
              {...shared}
              tableId='sales.receivables.invoices'
              tableLabel={t('salesCollect.payables.title')}
              columns={invoiceColumns}
              data={(data?.rows ?? []).filter((row) => 'voucherId' in row)}
              getRowId={(row) => row.voucherId}
              groups={{
                by: (row) => row.bucket,
                head: (key, rows) => [
                  {
                    key: `head-${key}`,
                    tone: 'group',
                    label: t('salesCollect.payables.groupLine', {
                      name: groupName(key),
                      count: rows.length,
                      sum: figure(
                        rows.reduce((sum, row) => sum + row.outstanding, 0),
                      ),
                    }),
                  },
                ],
              }}
              renderCard={invoiceCard}
            />
          )}
        </>
      )}
      {data?.nextCursor ? (
        <Button
          type='button'
          variant='outline'
          className='justify-self-center pointer-coarse:min-h-11'
          onClick={() => void loadMore()}
        >
          {t('salesCollect.payables.loadMore')}
        </Button>
      ) : null}
      {excel.dialog}
      <Outlet />
    </PageContainer>
  );
}
