import { freeOf, PendingNote } from '#components/pending-note';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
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
import { Due, DueLine, type PayLine } from './lines.js';
import { LINK, linePath, plainNumber, useAmountText } from './model.js';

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

type Kind = 'invoices' | 'orders';

const fullOf = (kind: Kind, row: PayLine): string =>
  plainNumber(
    kind === 'orders' ? (row.left ?? row.figure) : freeOf(row.figure, row),
  );

const nameOf = (row: PayLine): string => row.billNo || row.number || row.id;

/** A click on a control of a row is not a click on the row. */
const own = (event: MouseEvent): void => event.stopPropagation();

function TickBox({
  kind,
  row,
}: {
  readonly kind: Kind;
  readonly row: PayLine;
}): ReactElement {
  const { t } = useTranslation();
  const { paid, tick } = useTicks();
  return (
    <span className='inline-flex' onClick={own}>
      <Checkbox
        checked={paid[row.id] !== undefined}
        aria-label={t('purchasingPay.tickRow', { number: nameOf(row) })}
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
      aria-label={t('purchasingPay.tickAll')}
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
        label={t('purchasingPay.payNowOf', { number: nameOf(row) })}
        // A line not ticked stands blank, as in the mock.
        placeholder={paid[row.id] === undefined ? '' : '0'}
        onChange={(next) => tick(row.id, Number(next) > 0 ? next : undefined)}
        className='bg-background'
      />
    </span>
  );
}

function OrderLeft({ row }: { readonly row: PayLine }): ReactElement {
  const amount = useAmountText();
  const { paid } = useTicks();
  return (
    <span className='tabular-nums'>
      {amount((row.left ?? row.figure) - Number(paid[row.id] ?? 0))}
    </span>
  );
}

function Voucher({
  kind,
  row,
  children,
}: {
  readonly kind: Kind;
  readonly row: PayLine;
  readonly children: ReactNode;
}): ReactNode {
  const to = linePath(kind, row);
  return (
    <>
      {to ? (
        <Link to={to} className={LINK} onClick={own}>
          {children}
        </Link>
      ) : (
        children
      )}
      <PendingNote amount={row.pending} />
    </>
  );
}

function Card({
  kind,
  row,
  currency,
}: {
  readonly kind: Kind;
  readonly row: PayLine;
  readonly currency: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const { paid, tick } = useTicks();
  const orders = kind === 'orders';
  const picked = paid[row.id] !== undefined;
  return (
    <div
      data-slot='pay-card'
      className={cn(
        'bg-card grid cursor-pointer gap-1.5 rounded-lg border p-3 text-13',
        picked && 'border-primary bg-tone-blue-surface/50',
      )}
      onClick={() => tick(row.id, picked ? undefined : fullOf(kind, row))}
    >
      <div className='flex items-center gap-3'>
        <TickBox kind={kind} row={row} />
        <span className='min-w-0 flex-1 font-semibold'>
          <Voucher kind={kind} row={row}>
            {orders || !row.billNo
              ? row.number
              : t('purchasingPay.invoiceNamed', { number: row.billNo })}
          </Voucher>
        </span>
        <span className='font-semibold whitespace-nowrap tabular-nums'>
          {amount(row.figure)}
          {currency ? ` ${currency}` : ''}
        </span>
      </div>
      {!orders ? (
        <>
          <div className='text-muted-foreground'>
            {row.billNo ? `${row.number ?? ''}, ` : ''}
            {row.date ? dayText(row.date) : ''}
          </div>
          <DueLine row={row} />
        </>
      ) : (
        <div className='text-muted-foreground'>
          {row.date ? dayText(row.date) : ''}
          {row.dueDate
            ? `, ${t('purchasingPay.needOn', { date: dayText(row.dueDate) })}`
            : ''}
        </div>
      )}
      <div className='flex items-center justify-between gap-3'>
        <span className='text-muted-foreground'>
          {t('purchasingPay.columns.payNow')}
        </span>
        <span className='w-40 text-right'>
          <PayInput row={row} />
        </span>
      </div>
      {orders ? (
        <div className='flex justify-between gap-3'>
          <span className='text-muted-foreground'>
            {t('purchasingPay.columns.orderLeft')}
          </span>
          <OrderLeft row={row} />
        </div>
      ) : null}
    </div>
  );
}

/** The table of what a payment being filled can pay: a line clicked is ticked, an amount typed on it ticks it. */
export function PayTable({
  kind,
  rows,
  paid,
  onTick,
  currency,
  framed = false,
}: {
  /** The short form: the invoice and the supplier's own number are one column. */
  readonly framed?: boolean;
  readonly kind: Kind;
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
      meta: Record<string, unknown>,
      cell: (row: PayLine) => ReactNode,
    ): ColumnDef<PayLine> => {
      const label = `${t(`purchasingPay.columns.${id}`)}${
        currency && meta.align === 'end' ? ` (${currency})` : ''
      }`;
      return {
        id,
        header: ({ column: held }) => (
          <DataTableColumnHeader column={held} title={label} />
        ),
        enableSorting: false,
        enableHiding: id !== 'payNow',
        meta: { label, ...meta },
        cell: ({ row }) => cell(row.original),
      };
    };
    const date = (value: string | null): ReactElement => (
      <span className='tabular-nums'>{value ? dayText(value) : ''}</span>
    );
    const money = (value: number): ReactElement => (
      <span className='tabular-nums'>{amount(value)}</span>
    );
    const day = { fitWidth: 108, minWidth: 100 };
    const figure = { fitWidth: 116, minWidth: 108, align: 'end' };
    const pay = { fitWidth: 156, minWidth: 148, align: 'end' };
    // Not named `select`: that name is the table's own bulk column, and one it did not add is put last.
    const select: ColumnDef<PayLine> = {
      id: 'tick',
      header: () => <TickAll />,
      enableSorting: false,
      enableHiding: false,
      meta: {
        label: t('purchasingPay.tickAll'),
        fitWidth: 44,
        minWidth: 44,
        tight: true,
      },
      cell: ({ row }) => <TickBox kind={kind} row={row.original} />,
    };
    // The short form's column settings stand in a column of their own, never over the money.
    const settings: ColumnDef<PayLine> = {
      id: 'actions',
      header: () => null,
      enableSorting: false,
      enableHiding: false,
      meta: {
        label: t('doc.lines.columns.open'),
        fitWidth: 48,
        minWidth: 48,
        tight: true,
      },
      cell: () => null,
    };
    if (kind === 'orders')
      return [
        select,
        column('order', { fitWidth: 140, minWidth: 136, wrap: true }, (row) => (
          <Voucher kind={kind} row={row}>
            {row.number}
          </Voucher>
        )),
        column('orderDate', { ...day, autoHide: 4 }, (row) => date(row.date)),
        column('needDate', { ...day, autoHide: 3 }, (row) => date(row.dueDate)),
        column('orderTotal', { ...figure, autoHide: 1 }, (row) =>
          money(row.figure),
        ),
        column('payNow', pay, (row) => <PayInput row={row} />),
        column('orderLeft', { ...figure, autoHide: 2 }, (row) => (
          <OrderLeft row={row} />
        )),
        ...(framed ? [settings] : []),
      ];
    if (framed)
      return [
        select,
        column('voucher', { fitWidth: 172, minWidth: 140, wrap: true }, (row) => (
          <span className='grid min-w-0'>
            <span className='font-semibold'>
              <Voucher kind={kind} row={row}>
                {row.number}
              </Voucher>
            </span>
            {row.billNo ? (
              <span className='truncate text-13 text-muted-foreground'>
                {t('purchasingPay.invoiceNamed', { number: row.billNo })}
              </span>
            ) : null}
          </span>
        )),
        column('invoiceDate', day, (row) => date(row.date)),
        column('dueDate', { fitWidth: 124, minWidth: 116 }, (row) => (
          <Due row={row} />
        )),
        column('outstanding', figure, (row) => (
          <span className='font-semibold'>{money(row.figure)}</span>
        )),
        column('payNow', pay, (row) => <PayInput row={row} />),
        settings,
      ];
    return [
      select,
      column('billNo', { fitWidth: 108, minWidth: 100, wrap: true }, (row) => (
        <span className='font-semibold tabular-nums'>{row.billNo}</span>
      )),
      column(
        'voucher',
        { fitWidth: 140, minWidth: 136, autoHide: 1 },
        (row) => (
          <Voucher kind={kind} row={row}>
            {row.number}
          </Voucher>
        ),
      ),
      column('invoiceDate', { ...day, autoHide: 2 }, (row) => date(row.date)),
      column('dueDate', { fitWidth: 124, minWidth: 116 }, (row) => (
        <Due row={row} />
      )),
      column('outstanding', figure, (row) => money(row.figure)),
      column('payNow', pay, (row) => <PayInput row={row} />),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- `amount` is new on every render and reads the language `t` follows
  }, [kind, currency, framed, t]);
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
          tableId={`purchasing.pay.${kind}`}
          tableLabel={t(
            kind === 'orders'
              ? 'purchasingPay.sideOrders'
              : 'purchasingPay.sideInvoices',
          )}
          columns={columns}
          data={rows}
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
