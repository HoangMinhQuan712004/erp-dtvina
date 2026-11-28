import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react';
import { type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';
import { Link } from 'react-router';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { againstOf, type LedgerItem, type LedgerView } from './ledger-items.js';
import { neededWidth, netOf, type DrCr, type LedgerRow } from './model.js';
import type { ReportFailure } from './use-report.js';
import { useVoucherOpener, type VoucherOpener } from './voucher.js';

/**
 * The lines of a ledger report (docs/design/accounting-ui.md 8.1, 8.4), as a table where every column fits and as cards
 * where it does not. The choice is made from the width the report itself has, not the window's, and nothing scrolls
 * sideways: a sideways scroll would carry the Nợ and Có columns of a line off the screen from the voucher it belongs
 * to and would stop the column heads from staying in view.
 */

export type LedgerKind = 'generalLedger' | 'partyLedger';

interface Columns {
  /** One column for the account and, under it, the party. */
  readonly who: boolean;
  /** The account is not already the group's heading. */
  readonly account: boolean;
  readonly party: boolean;
  readonly due: boolean;
  readonly against: boolean;
}

function columnsOf(view: LedgerView, kind: LedgerKind): Omit<Columns, 'against'> {
  const rows = view.items.flatMap((item) => (item.kind === 'row' ? [item.row] : []));
  const accounts = new Set(rows.map((row) => row.account));
  const account =
    view.groupBy !== 'account' &&
    (kind === 'generalLedger' || accounts.size > 1);
  const party = view.groupBy !== 'party' && rows.some((row) => row.party);
  return { who: account || party, account, party, due: kind === 'partyLedger' };
}

function Balance({
  value,
  format,
  className,
}: {
  readonly value: number;
  readonly format: ReportFormat;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { text, side } = format.balance(value);
  return (
    <span className={cn('tabular-nums', className)}>
      {text}
      {side ? (
        <span className='ml-1 text-xs text-muted-foreground'>
          {t(side === 'debit' ? 'accountingReports.debit' : 'accountingReports.credit')}
        </span>
      ) : null}
    </span>
  );
}

function VoucherNumber({
  row,
  opener,
  stretched,
}: {
  readonly row: LedgerRow;
  readonly opener: VoucherOpener;
  readonly stretched?: boolean;
}): ReactElement {
  const label = row.voucherNumber ?? row.voucherNo;
  const href = opener.hrefOf(row);
  const state = opener.access(row);
  if (href)
    return (
      <Link
        to={href}
        data-slot='voucher-link'
        className={cn(
          'font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          stretched && 'after:absolute after:inset-0 after:content-[""]',
        )}
      >
        {label}
      </Link>
    );
  if (state === 'denied')
    return (
      <button
        type='button'
        className={cn('font-medium underline-offset-4 hover:underline', stretched && 'after:absolute after:inset-0 after:content-[""]')}
        onClick={() => opener.open(row)}
      >
        {label}
      </button>
    );
  return <span className='font-medium'>{label}</span>;
}

function RowText({ row }: { readonly row: LedgerRow }): ReactElement | null {
  const { t } = useTranslation();
  if (!row.remarks && !row.billNo && !row.isCancelled) return null;
  return (
    <span className='flex flex-col gap-0.5'>
      {row.remarks ? <span className='break-words'>{row.remarks}</span> : null}
      {row.billNo ? (
        <span className='text-xs text-muted-foreground'>
          {t('accountingReports.columns.billNo', { number: row.billNo })}
        </span>
      ) : null}
      {row.isCancelled ? (
        <span className='text-xs text-muted-foreground'>
          {t('accountingReports.columns.cancelled')}
        </span>
      ) : null}
    </span>
  );
}

/** The account (its number in bold, its name beside) and, under it, the party; either may be the group's heading. */
const whoText = (row: LedgerRow, columns: Columns): ReactNode => (
  <span className='flex flex-col gap-0.5'>
    {columns.account ? (
      <span className='flex gap-2'>
        <span className='font-medium tabular-nums'>{row.accountNumber}</span>
        <span className='min-w-0 break-words text-muted-foreground'>
          {row.accountName}
        </span>
      </span>
    ) : null}
    {columns.party && row.partyName ? (
      <span className='break-words'>{row.partyName}</span>
    ) : null}
  </span>
);

function Toggle({
  item,
  label,
}: {
  readonly item: Extract<LedgerItem, { kind: 'group' }>;
  readonly label: string;
}): ReactElement {
  const Icon = item.collapsed ? ChevronRightIcon : ChevronDownIcon;
  return <Icon aria-hidden className='size-4 shrink-0 text-muted-foreground' data-label={label} />;
}

export interface LedgerViewProps {
  readonly view: LedgerView;
  readonly kind: LedgerKind;
  readonly width: number;
  readonly collapsed: ReadonlySet<string>;
  readonly onToggle: (key: string) => void;
  readonly more: {
    readonly loading: boolean;
    readonly failure: ReportFailure | undefined;
    readonly load: () => void;
  };
}

export function LedgerResult(props: LedgerViewProps): ReactElement {
  const { view, kind, width } = props;
  const base = columnsOf(view, kind);
  const need = neededWidth(base);
  const cards = width > 0 && width < need;
  const columns: Columns = { ...base, against: width === 0 || width >= need + 110 };
  return (
    <div data-slot='ledger-result' data-layout={cards ? 'cards' : 'table'} className='flex flex-col gap-3'>
      {cards ? <LedgerCards {...props} columns={columns} /> : <LedgerTable {...props} columns={columns} />}
      <LoadMore {...props} />
    </div>
  );
}

function LoadMore({ view, more }: LedgerViewProps): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!view.hasMore && !more.failure) return null;
  return (
    <div data-slot='ledger-more' className='flex flex-col items-center gap-2 py-2 text-sm text-muted-foreground'>
      <span>
        {t('accountingReports.more.shown', {
          rows: new Intl.NumberFormat(i18n.language).format(view.rows),
        })}
      </span>
      {more.failure ? (
        <span role='alert' className='text-destructive'>
          {t('accountingReports.more.failed')}
        </span>
      ) : null}
      <Button type='button' variant='outline' disabled={more.loading} onClick={more.load}>
        {more.loading ? <Spinner aria-hidden /> : null}
        {more.failure ? t('accountingReports.states.retry') : t('accountingReports.more.load')}
      </Button>
    </div>
  );
}

function GroupLabel({ item }: { readonly item: Extract<LedgerItem, { kind: 'group' }> }): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
      <span className='font-medium break-words'>{item.label}</span>
      {item.sub ? (
        <span className='text-xs text-muted-foreground'>
          {t(`accountingReports.voucherTypes.${item.sub}`, {
            defaultValue: t(`accountingReports.partyTypes.${item.sub}`, { defaultValue: '' }),
          })}
        </span>
      ) : null}
    </span>
  );
}

/** What the amounts of a totals line are called. */
function useLabels(): Record<'opening' | 'total' | 'closing' | 'grand', string> {
  const { t } = useTranslation();
  return {
    opening: t('accountingReports.rows.opening'),
    total: t('accountingReports.rows.total'),
    closing: t('accountingReports.rows.closing'),
    grand: t('accountingReports.rows.grand'),
  };
}

function LedgerTable({
  view,
  kind,
  columns,
  onToggle,
}: LedgerViewProps & { readonly columns: Columns }): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const labels = useLabels();
  // Columns before the amounts: date, voucher, text, then the optional ones.
  const lead = 3 + (columns.who ? 1 : 0) + (columns.against ? 1 : 0) + (columns.due ? 1 : 0);
  const total = lead + 3;
  const headClass = 'sticky top-0 z-[2]';
  const amountHead = `${headClass} text-right`;
  void kind;
  return (
    <div data-slot='ledger-table' className='[&_[data-slot=table-container]]:overflow-x-clip'>
      <Table className='table-auto'>
        <TableHeader>
          <TableRow>
            <TableHead className={headClass}>{t('accountingReports.columns.date')}</TableHead>
            <TableHead className={headClass}>{t('accountingReports.columns.voucher')}</TableHead>
            <TableHead className={`${headClass} whitespace-normal`}>{t('accountingReports.columns.remarks')}</TableHead>
            {columns.who ? (
              <TableHead className={headClass}>
                {columns.account && columns.party
                  ? t('accountingReports.columns.accountParty')
                  : columns.account
                    ? t('accountingReports.columns.account')
                    : t('accountingReports.columns.party')}
              </TableHead>
            ) : null}
            {columns.against ? <TableHead className={headClass}>{t('accountingReports.columns.against')}</TableHead> : null}
            {columns.due ? <TableHead className={headClass}>{t('accountingReports.columns.due')}</TableHead> : null}
            <TableHead className={amountHead}>{t('accountingReports.columns.debit')}</TableHead>
            <TableHead className={amountHead}>{t('accountingReports.columns.credit')}</TableHead>
            <TableHead className={amountHead}>{t('accountingReports.columns.balance')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {view.items.map((item) => {
            switch (item.kind) {
              case 'group':
                return (
                  <TableRow key={`g:${item.key}`} data-slot='ledger-group' className='bg-muted/50'>
                    <TableCell colSpan={total - 1} className='whitespace-normal'>
                      <button
                        type='button'
                        aria-expanded={!item.collapsed}
                        aria-label={t(item.collapsed ? 'accountingReports.group.expand' : 'accountingReports.group.collapse', { name: item.label })}
                        className='-my-1 flex min-h-8 w-full items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
                        onClick={() => onToggle(item.key)}
                      >
                        <Toggle item={item} label={item.label} />
                        <GroupLabel item={item} />
                        {item.collapsed ? (
                          <span className='ml-auto text-xs text-muted-foreground'>
                            {t('accountingReports.group.lines', { count: item.rows })}
                          </span>
                        ) : null}
                      </button>
                    </TableCell>
                    <TableCell className='text-right'>
                      {item.closing ? (
                        <span className='flex flex-col items-end'>
                          <Balance value={netOf(item.closing)} format={format} className='font-medium' />
                          <span className='text-xs text-muted-foreground'>{labels.closing}</span>
                        </span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              case 'opening':
                return (
                  <TableRow key={`o:${item.key}`} data-slot='ledger-opening'>
                    <TableCell colSpan={total - 1} className='font-medium'>{labels.opening}</TableCell>
                    <TableCell className='text-right'>
                      <Balance value={netOf(item.amount)} format={format} className='font-medium' />
                    </TableCell>
                  </TableRow>
                );
              case 'total':
                return (
                  <TableRow key={`t:${item.key}`} data-slot='ledger-total' className='border-t'>
                    <TableCell colSpan={total - 3} className='font-medium'>{labels.total}</TableCell>
                    <TableCell className='text-right font-medium tabular-nums'>{format.money(item.amount.debit)}</TableCell>
                    <TableCell className='text-right font-medium tabular-nums'>{format.money(item.amount.credit)}</TableCell>
                    <TableCell />
                  </TableRow>
                );
              case 'closing':
                return (
                  <TableRow key={`c:${item.key}`} data-slot='ledger-closing'>
                    <TableCell colSpan={total - 1} className='font-medium'>{labels.closing}</TableCell>
                    <TableCell className='text-right'>
                      <Balance value={netOf(item.amount)} format={format} className='font-medium' />
                    </TableCell>
                  </TableRow>
                );
              case 'grand':
                return (
                  <TableRow key={`z:${item.key}`} data-slot='ledger-grand' className='border-t-2 bg-muted/50'>
                    <TableCell colSpan={total - 3} className='font-semibold'>{labels.grand}</TableCell>
                    <TableCell className='text-right font-semibold tabular-nums'>{format.money(item.amount.debit)}</TableCell>
                    <TableCell className='text-right font-semibold tabular-nums'>{format.money(item.amount.credit)}</TableCell>
                    <TableCell />
                  </TableRow>
                );
              case 'row': {
                const { row } = item;
                const linked = opener.access(row) !== 'none';
                return (
                  <TableRow
                    key={`r:${item.key}`}
                    data-slot='ledger-row'
                    data-voucher-type={row.voucherType}
                    className={cn(linked && 'cursor-pointer', row.isCancelled && 'text-muted-foreground line-through')}
                    onClick={(event) => {
                      if (!linked || (event.target as HTMLElement).closest('a,button')) return;
                      opener.open(row);
                    }}
                  >
                    <TableCell className='tabular-nums'>{format.date(row.postingDate)}</TableCell>
                    <TableCell>
                      <span className='flex flex-col'>
                        <VoucherNumber row={row} opener={opener} />
                        <span className='text-xs text-muted-foreground'>{opener.typeName(row.voucherType)}</span>
                      </span>
                    </TableCell>
                    <TableCell className='min-w-32 whitespace-normal'>
                      <RowText row={row} />
                    </TableCell>
                    {columns.who ? <TableCell className='min-w-36 whitespace-normal'>{whoText(row, columns)}</TableCell> : null}
                    {columns.against ? <TableCell className='whitespace-normal tabular-nums'>{againstOf(row.against)}</TableCell> : null}
                    {columns.due ? <TableCell className='tabular-nums'>{row.dueDate ? format.date(row.dueDate) : ''}</TableCell> : null}
                    <TableCell className='text-right tabular-nums'>{format.moneyOrDash(row.debit)}</TableCell>
                    <TableCell className='text-right tabular-nums'>{format.moneyOrDash(row.credit)}</TableCell>
                    <TableCell className='text-right'>
                      <Balance value={row.balance} format={format} />
                    </TableCell>
                  </TableRow>
                );
              }
            }
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function Amount({ label, value, format }: { readonly label: string; readonly value: number; readonly format: ReportFormat }): ReactElement {
  return (
    <span className='flex items-baseline justify-between gap-3'>
      <span className='text-xs text-muted-foreground'>{label}</span>
      <span className='tabular-nums'>{format.money(value)}</span>
    </span>
  );
}

function LedgerCards({
  view,
  columns,
  onToggle,
}: LedgerViewProps & { readonly columns: Columns }): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const labels = useLabels();
  void columns;
  return (
    <ul data-slot='ledger-cards' className='flex flex-col gap-2'>
      {view.items.map((item) => {
        switch (item.kind) {
          case 'group':
            return (
              <li key={`g:${item.key}`} data-slot='ledger-group' className='-mx-1 mt-2 rounded-lg bg-muted/60 px-1'>
                <button
                  type='button'
                  aria-expanded={!item.collapsed}
                  aria-label={t(item.collapsed ? 'accountingReports.group.expand' : 'accountingReports.group.collapse', { name: item.label })}
                  className='flex min-h-11 w-full items-center gap-2 rounded-md px-1 text-left focus-visible:outline-2 focus-visible:outline-ring'
                  onClick={() => onToggle(item.key)}
                >
                  <Toggle item={item} label={item.label} />
                  <span className='min-w-0 flex-1'>
                    <GroupLabel item={item} />
                  </span>
                  {item.closing ? (
                    <span className='flex flex-col items-end text-sm'>
                      <Balance value={netOf(item.closing)} format={format} className='font-medium' />
                      <span className='text-xs text-muted-foreground'>{labels.closing}</span>
                    </span>
                  ) : null}
                </button>
              </li>
            );
          case 'opening':
          case 'closing':
            return (
              <li key={`${item.kind}:${item.key}`} data-slot={`ledger-${item.kind}`} className='flex items-baseline justify-between gap-3 px-1 text-sm font-medium'>
                <span>{labels[item.kind]}</span>
                <Balance value={netOf(item.amount)} format={format} />
              </li>
            );
          case 'total':
          case 'grand':
            return (
              <li key={`${item.kind}:${item.key}`} data-slot={`ledger-${item.kind}`} className={cn('flex flex-col gap-0.5 rounded-lg px-2 py-2 text-sm font-medium', item.kind === 'grand' ? 'bg-muted/60' : 'border-t')}>
                <span>{labels[item.kind]}</span>
                <TotalPair amount={item.amount} format={format} />
              </li>
            );
          case 'row': {
            const { row } = item;
            const linked = opener.access(row) !== 'none';
            return (
              <li
                key={`r:${item.key}`}
                data-slot='ledger-row'
                data-voucher-type={row.voucherType}
                className={cn(
                  'relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-lg border bg-card p-3 text-sm',
                  linked && 'hover:bg-muted/40',
                  row.isCancelled && 'text-muted-foreground line-through',
                )}
              >
                <span className='flex min-w-0 flex-col gap-0.5'>
                  <span className='flex flex-wrap items-baseline gap-x-2'>
                    <span className='tabular-nums text-muted-foreground'>{format.date(row.postingDate)}</span>
                    <VoucherNumber row={row} opener={opener} stretched />
                  </span>
                  <span className='text-xs text-muted-foreground'>{opener.typeName(row.voucherType)}</span>
                  <RowText row={row} />
                  {columns.who ? <span className='text-xs'>{whoText(row, columns)}</span> : null}
                  {columns.due && row.dueDate ? (
                    <span className='text-xs text-muted-foreground'>
                      {t('accountingReports.columns.dueOn', { date: format.date(row.dueDate) })}
                    </span>
                  ) : null}
                </span>
                <span className='flex min-w-28 flex-col items-end gap-0.5'>
                  {row.debit ? (
                    <span className='tabular-nums'>
                      <span className='mr-1 text-xs text-muted-foreground'>{t('accountingReports.debit')}</span>
                      {format.money(row.debit)}
                    </span>
                  ) : null}
                  {row.credit ? (
                    <span className='tabular-nums'>
                      <span className='mr-1 text-xs text-muted-foreground'>{t('accountingReports.credit')}</span>
                      {format.money(row.credit)}
                    </span>
                  ) : null}
                  <span className='text-xs text-muted-foreground'>
                    {t('accountingReports.columns.balance')}: <Balance value={row.balance} format={format} />
                  </span>
                </span>
              </li>
            );
          }
        }
      })}
    </ul>
  );
}

function TotalPair({ amount, format }: { readonly amount: DrCr; readonly format: ReportFormat }): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex flex-col'>
      <Amount label={t('accountingReports.debit')} value={amount.debit} format={format} />
      <Amount label={t('accountingReports.credit')} value={amount.credit} format={format} />
    </span>
  );
}
