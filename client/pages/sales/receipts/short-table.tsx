/**
 * What a payment being filled can pay, in a project of short forms (mb-moi-thu-tien, mb-moi-tien-khac): a table whose columns
 * the person sets up, a line clicked is ticked, an amount typed on it ticks it. On a phone each line is a card.
 */
import { freeOf, PendingNote } from '#components/pending-note';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { Checkbox } from '#components/ui/checkbox';
import { dayText } from '#lib/day-text';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { INVOICE_PATH } from '../return/model.js';
import { ORDER_PATH } from '../selling/config.js';
import { Due, type PayLine } from './lines.js';
import { plainNumber, useAmountText } from './model.js';

export type ShortPayKind = 'invoices' | 'orders' | 'refund';

interface Ticks {
  readonly rows: readonly PayLine[];
  readonly paid: Readonly<Record<string, string>>;
  readonly tick: (id: string, amount: string | undefined) => void;
  readonly tickAll: (on: boolean) => void;
}

/** The cells read what is ticked from here, so the columns never change and a typed cell keeps its focus. */
const TickContext = createContext<Ticks | undefined>(undefined);
const useTicks = (): Ticks => {
  const found = useContext(TickContext);
  if (!found) throw new Error('outside a payment table');
  return found;
};

const LINK =
  'font-semibold text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

const fullOf = (kind: ShortPayKind, row: PayLine): string =>
  plainNumber(
    kind === 'orders' ? (row.left ?? row.figure) : freeOf(row.figure, row),
  );

/** A click on a control of a row is not a click on the row. */
const own = (event: MouseEvent): void => event.stopPropagation();

function Voucher({
  kind,
  row,
}: {
  readonly kind: ShortPayKind;
  readonly row: PayLine;
}): ReactElement {
  const base = kind === 'orders' ? ORDER_PATH : INVOICE_PATH;
  return (
    <>
      <Link
        to={`${base}/${encodeURIComponent(row.id)}`}
        className={LINK}
        onClick={own}
      >
        {row.number}
      </Link>
      <PendingNote amount={row.pending} />
    </>
  );
}

function TickBox({
  kind,
  row,
}: {
  readonly kind: ShortPayKind;
  readonly row: PayLine;
}): ReactElement {
  const { t } = useTranslation();
  const { paid, tick } = useTicks();
  return (
    <span className='inline-flex' onClick={own}>
      <Checkbox
        checked={paid[row.id] !== undefined}
        aria-label={t('salesCollect.tickRow', {
          number: row.einvoiceNumber || row.number || row.id,
        })}
        onCheckedChange={(next) =>
          tick(row.id, next === true ? fullOf(kind, row) : undefined)
        }
      />
    </span>
  );
}

function TickAll(): ReactElement {
  const { t } = useTranslation();
  const { rows, paid, tickAll } = useTicks();
  const count = rows.filter((row) => paid[row.id] !== undefined).length;
  return (
    <Checkbox
      checked={count > 0 && count === rows.length}
      indeterminate={count > 0 && count < rows.length}
      aria-label={t('salesShort.tickAll')}
      onCheckedChange={(next) => tickAll(next === true)}
    />
  );
}

function PayInput({ row }: { readonly row: PayLine }): ReactElement {
  const { t } = useTranslation();
  const { paid, tick } = useTicks();
  return (
    <span className='block min-w-0' onClick={own}>
      <NumberCell
        value={paid[row.id] ?? ''}
        unit='money'
        label={t('salesCollect.payNowOf', {
          number: row.einvoiceNumber || row.number || row.id,
        })}
        // A line not ticked stands blank, as in the mock.
        placeholder={paid[row.id] === undefined ? '' : '0'}
        onChange={(next) => tick(row.id, Number(next) > 0 ? next : undefined)}
        // The cell is the box: no frame inside a frame.
        className='border-transparent bg-background font-semibold shadow-none hover:border-input pointer-coarse:h-11'
      />
    </span>
  );
}

function OrderLeft({ row }: { readonly row: PayLine }): ReactElement {
  const amount = useAmountText();
  const { paid } = useTicks();
  return (
    <span className='text-muted-foreground tabular-nums'>
      {amount((row.left ?? row.figure) - Number(paid[row.id] ?? 0))}
    </span>
  );
}

/** A phone card: two lines (mock mb-moi-dt-ban). The amount of this receipt shows when the card is open, or when it is not the whole debt. */
function Card({
  kind,
  row,
  currency,
}: {
  readonly kind: ShortPayKind;
  readonly row: PayLine;
  readonly currency: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const { paid } = useTicks();
  const [open, setOpen] = useState(false);
  const typed = paid[row.id];
  const picked = typed !== undefined;
  const asked = open || (picked && typed !== fullOf(kind, row));
  const late = row.daysOverdue ?? 0;
  const soon = row.daysLeft;
  const due =
    kind === 'orders'
      ? row.dueDate
        ? t('salesCollect.needOn', { date: dayText(row.dueDate) })
        : ''
      : late > 0
        ? t('salesCollect.overdueDays', { count: late })
        : soon !== undefined && soon !== null && soon <= 7
          ? soon === 0
            ? t('salesCollect.dueToday')
            : t('salesCollect.daysLeft', { count: soon })
          : row.dueDate
            ? t('salesCollect.dueOn', { date: dayText(row.dueDate) })
            : row.date
              ? dayText(row.date)
              : '';
  return (
    <div
      data-slot='pay-card'
      className={cn(
        'bg-card grid cursor-pointer gap-2 rounded-xl border px-3 py-2.5 text-13',
        picked && 'border-primary/30 bg-tone-blue-surface/50',
      )}
      onClick={() => setOpen((was) => !was)}
    >
      <div className='flex items-center gap-3'>
        <TickBox kind={kind} row={row} />
        <span className='grid min-w-0 flex-1'>
          <span>
            <Voucher kind={kind} row={row} />
          </span>
          {due ? (
            <span
              className={cn(
                'text-12 font-semibold',
                kind !== 'orders' && late > 0
                  ? 'text-destructive'
                  : kind !== 'orders' &&
                      soon !== undefined &&
                      soon !== null &&
                      soon <= 7
                    ? 'text-tone-amber-foreground'
                    : 'text-muted-foreground font-normal',
              )}
            >
              {due}
            </span>
          ) : null}
        </span>
        <span className='font-semibold whitespace-nowrap tabular-nums'>
          {amount(row.figure)}
          {currency ? ` ${currency}` : ''}
        </span>
      </div>
      {asked ? (
        <div className='flex items-center justify-between gap-3'>
          <span className='text-muted-foreground'>
            {t(
              `salesCollect.columns.${kind === 'refund' ? 'refundNow' : 'payNow'}`,
            )}
          </span>
          <span className='w-40 text-right'>
            <PayInput row={row} />
          </span>
        </div>
      ) : null}
      {kind === 'orders' && open ? (
        <div className='flex justify-between gap-3'>
          <span className='text-muted-foreground'>
            {t('salesCollect.columns.orderLeft')}
          </span>
          <OrderLeft row={row} />
        </div>
      ) : null}
    </div>
  );
}

export function ShortPayTable({
  kind,
  rows,
  paid,
  onTick,
  currency,
}: {
  readonly kind: ShortPayKind;
  readonly rows: readonly PayLine[];
  readonly paid: Readonly<Record<string, string>>;
  readonly onTick: (id: string, amount: string | undefined) => void;
  /** The currency of the debts when it is not the company's: the money columns say it. */
  readonly currency?: string;
}): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const columns = useMemo<ColumnDef<PayLine>[]>(() => {
    const column = (
      id: string,
      words: string,
      meta: Record<string, unknown>,
      cell: (row: PayLine) => ReactNode,
    ): ColumnDef<PayLine> => {
      const label = `${words}${currency && meta.align === 'end' ? ` (${currency})` : ''}`;
      return {
        id,
        header: ({ column: held }) => (
          <DataTableColumnHeader column={held} title={label} />
        ),
        enableSorting: false,
        enableHiding: id !== 'payNow' && id !== 'voucher',
        meta: { label, ...meta },
        cell: ({ row }) => cell(row.original),
      };
    };
    const head = (name: string): string => t(`salesCollect.columns.${name}`);
    const date = (value: string | null): ReactElement => (
      <span className='tabular-nums'>{value ? dayText(value) : ''}</span>
    );
    const money = (value: number): ReactElement => (
      <span className='tabular-nums'>{amount(value)}</span>
    );
    // The mock's widths (988px at 1440); the floors let every column stand in the 668px of a tablet.
    const day = { fitWidth: 150, minWidth: 104 };
    const figure = { fitWidth: 160, minWidth: 104, align: 'end' };
    const pay = { fitWidth: 170, minWidth: 112, align: 'end' };
    // Not named `select`: that name is the table's own bulk column, and one it did not add is put last.
    // The column settings stand in a column of their own, never over the money.
    const settings: ColumnDef<PayLine> = {
      id: 'actions',
      header: () => null,
      enableSorting: false,
      enableHiding: false,
      meta: {
        label: t('doc.lines.columns.open'),
        fitWidth: 48,
        minWidth: 36,
        tight: true,
      },
      cell: () => null,
    };
    const tick: ColumnDef<PayLine> = {
      id: 'tick',
      header: () => <TickAll />,
      enableSorting: false,
      enableHiding: false,
      meta: {
        label: t('salesShort.tickAll'),
        fitWidth: 59,
        minWidth: 35,
        tight: true,
      },
      cell: ({ row }) => <TickBox kind={kind} row={row.original} />,
    };
    const document = (words: string): ColumnDef<PayLine> =>
      column('voucher', words, { fitWidth: 230, minWidth: 130, wrap: true }, (row) => (
        <Voucher kind={kind} row={row} />
      ));
    if (kind === 'orders')
      return [
        tick,
        document(head('order')),
        column(
          'orderDate',
          head('orderDate'),
          { ...day, autoHide: 4 },
          (row) => date(row.date),
        ),
        column('needDate', head('needDate'), { ...day, autoHide: 3 }, (row) =>
          date(row.dueDate),
        ),
        column(
          'orderTotal',
          head('orderTotal'),
          { ...figure, autoHide: 1 },
          (row) => money(row.figure),
        ),
        column('payNow', head('payNow'), pay, (row) => <PayInput row={row} />),
        column(
          'orderLeft',
          head('orderLeft'),
          { ...figure, autoHide: 2 },
          (row) => <OrderLeft row={row} />,
        ),
        settings,
      ];
    const refund = kind === 'refund';
    return [
      tick,
      document(
        t(refund ? 'salesShort.returnInvoice' : 'salesShort.invoiceColumn'),
      ),
      ...(refund
        ? [
            column(
              'order',
              head('order'),
              { fitWidth: 150, minWidth: 136, autoHide: 2 },
              (row) =>
                row.order ? (
                  <Link
                    to={`${ORDER_PATH}/${encodeURIComponent(row.order.id)}`}
                    className={LINK}
                    onClick={own}
                  >
                    {row.order.number}
                  </Link>
                ) : null,
            ),
          ]
        : []),
      column(
        'invoiceDate',
        head('invoiceDate'),
        { ...day, autoHide: 1 },
        (row) => date(row.date),
      ),
      ...(refund
        ? []
        : [
            column(
              'dueDate',
              head('dueDate'),
              { fitWidth: 124, minWidth: 116 },
              (row) => <Due row={row} always />,
            ),
          ]),
      column(
        'outstanding',
        head(refund ? 'refundLeft' : 'outstanding'),
        figure,
        (row) => <span className='font-semibold'>{money(row.figure)}</span>,
      ),
      column('payNow', head(refund ? 'refundNow' : 'payNow'), pay, (row) => (
        <PayInput row={row} />
      )),
      settings,
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- `amount` is new on every render and reads the language `t` follows
  }, [kind, currency, t]);
  const renderCard = useCallback(
    (row: Row<PayLine>) => (
      <Card kind={kind} row={row.original} currency={currency} />
    ),
    [kind, currency],
  );
  const ticks: Ticks = {
    rows,
    paid,
    tick: onTick,
    tickAll: (on) => {
      for (const row of rows) {
        if (on && paid[row.id] === undefined) onTick(row.id, fullOf(kind, row));
        if (!on && paid[row.id] !== undefined) onTick(row.id, undefined);
      }
    },
  };
  return (
    <TickContext.Provider value={ticks}>
      <div data-slot={`pay-lines-${kind}`} className='min-w-0'>
        <DataTable
          tableId={`sales.receipts.${kind}`}
          tableLabel={t(`salesCollect.modes.${kind}`)}
          columns={columns}
          data={[...rows]}
          getRowId={(row) => row.id}
          pagination={false}
          renderCard={renderCard}
          onRowClick={(row) =>
            onTick(
              row.original.id,
              paid[row.original.id] === undefined
                ? fullOf(kind, row.original)
                : undefined,
            )
          }
        />
      </div>
    </TickContext.Provider>
  );
}
