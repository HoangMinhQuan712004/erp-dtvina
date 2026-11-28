import { useTranslation } from '@nocobase/i18n/client';
import { CheckIcon } from 'lucide-react';
import { type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import {
  rangeLabels,
  type AgingItem,
  type AgingKind,
  type AgingRow,
  type AgingSummaryRow,
  type AgingTotals,
} from './aging-model.js';
import type { AgingLayout } from './aging-layout.js';
import type { ReportFailure } from './use-report.js';
import { useVoucherOpener, type VoucherOpener } from './voucher.js';

/**
 * The rows of the ageing reports (docs/design/accounting-ui.md 8.3): the invoices (Chi tiết) or the parties (Tổng hợp), as
 * a table where every column fits and as cards where it does not. As with the ledgers the choice is made from the width the
 * report itself has, and nothing scrolls sideways. Three widths of table: the essential columns, then the amounts of the
 * invoice (invoiced, paid, credit notes) and the ledger comparison when the width allows, then cards.
 */

export interface AgingViewProps {
  readonly kind: AgingKind;
  readonly ranges: readonly number[];
  readonly width: number;
  /** The age range the table is cut to, to light its column. */
  readonly slice: 'notDue' | number | null;
  readonly totals: AgingTotals | undefined;
  readonly showRemarks: boolean;
  readonly showGlBalance: boolean;
  readonly more: {
    readonly loading: boolean;
    readonly failure: ReportFailure | undefined;
    readonly load: () => void;
    readonly shown: number;
    readonly all: number;
    readonly filling: boolean;
  };
}

function LoadMore({ more }: Pick<AgingViewProps, 'more'>): ReactElement | null {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language);
  if (more.shown >= more.all && !more.failure) return null;
  return (
    <div
      data-slot='aging-more'
      className='flex flex-col items-center gap-2 py-2 text-sm text-muted-foreground'
    >
      <span role='status'>
        {more.filling
          ? t('accountingReports.aging.filling', {
              shown: number.format(more.shown),
              all: number.format(more.all),
            })
          : t('accountingReports.aging.shown', {
              shown: number.format(more.shown),
              all: number.format(more.all),
            })}
      </span>
      {more.failure ? (
        <span role='alert' className='text-destructive'>
          {t('accountingReports.more.failed')}
        </span>
      ) : null}
      <Button
        type='button'
        variant='outline'
        disabled={more.loading}
        onClick={more.load}
      >
        {more.loading ? <Spinner aria-hidden /> : null}
        {more.failure
          ? t('accountingReports.states.retry')
          : t('accountingReports.more.load')}
      </Button>
    </div>
  );
}

function DocumentNumber({
  row,
  opener,
  stretched,
}: {
  readonly row: AgingRow;
  readonly opener: VoucherOpener;
  readonly stretched?: boolean;
}): ReactElement {
  const label = row.voucherNumber ?? row.voucherNo;
  const href = opener.hrefOf(row);
  const stretch = stretched && 'after:absolute after:inset-0 after:content-[""]';
  if (href)
    return (
      <Link
        to={href}
        data-slot='voucher-link'
        className={cn(
          'font-medium whitespace-nowrap underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          stretch,
        )}
      >
        {label}
      </Link>
    );
  if (opener.access(row) === 'denied')
    return (
      <button
        type='button'
        className={cn(
          'font-medium whitespace-nowrap underline-offset-4 hover:underline',
          stretch,
        )}
        onClick={() => opener.open(row)}
      >
        {label}
      </button>
    );
  return <span className='font-medium'>{label}</span>;
}

type Translate = ReturnType<typeof useTranslation>['t'];

/** How old an invoice is, in words: "45 ngày" or "Chưa đến hạn, còn 12 ngày". */
function ageText(row: AgingRow, t: Translate): string {
  return row.notDue !== 0
    ? t('accountingReports.aging.cols.notDueIn', { days: Math.abs(row.age) })
    : t('accountingReports.aging.cols.ageDays', { days: row.age });
}

function Remarks({
  row,
  show,
}: {
  readonly row: AgingRow;
  readonly show: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!row.billNo && !(show && row.remarks)) return null;
  return (
    <span className='flex flex-col text-xs text-muted-foreground'>
      {row.billNo ? (
        <span>{t('accountingReports.columns.billNo', { number: row.billNo })}</span>
      ) : null}
      {show && row.remarks ? (
        <span className='break-words'>{row.remarks}</span>
      ) : null}
    </span>
  );
}

const Money = ({
  value,
  format,
  strong,
}: {
  readonly value: number;
  readonly format: ReportFormat;
  readonly strong?: boolean;
}): ReactElement => (
  <span className={cn('tabular-nums', strong && 'font-medium')}>
    {format.moneyOrDash(value)}
  </span>
);

const HEAD = 'sticky top-0 z-[2]';
const NUMBER_HEAD = `${HEAD} text-right`;

function SliceHeads({
  labels,
  slice,
}: {
  readonly labels: readonly string[];
  readonly slice: 'notDue' | number | null;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <TableHead
        data-slice-head='notDue'
        className={cn(NUMBER_HEAD, slice === 'notDue' && 'bg-accent')}
      >
        {t('accountingReports.aging.notDue')}
      </TableHead>
      {labels.map((label, index) => (
        <TableHead
          key={label}
          data-slice-head={index}
          className={cn(NUMBER_HEAD, slice === index && 'bg-accent')}
        >
          {t('accountingReports.aging.daysRange', { range: label })}
        </TableHead>
      ))}
    </>
  );
}

export function AgingDetail({
  items,
  props,
  layout,
}: {
  readonly items: readonly AgingItem<AgingRow>[];
  readonly props: AgingViewProps;
  readonly layout: AgingLayout;
}): ReactElement {
  return (
    <div
      data-slot='aging-result'
      data-layout={layout.cards ? 'cards' : 'table'}
      className='flex flex-col gap-3'
    >
      {layout.cards ? (
        <DetailCards items={items} props={props} />
      ) : (
        <DetailTable items={items} props={props} layout={layout} />
      )}
      <LoadMore more={props.more} />
    </div>
  );
}

function DetailTable({
  items,
  props,
  layout,
}: {
  readonly items: readonly AgingItem<AgingRow>[];
  readonly props: AgingViewProps;
  readonly layout: AgingLayout;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const labels = rangeLabels(props.ranges);
  const lead = 4;
  const columns =
    lead + (layout.full ? 3 : 0) + 1 + 1 + labels.length + 1 + (layout.full ? 1 : 0);
  const { totals } = props;
  return (
    <div
      data-slot='aging-table'
      className='[&_[data-slot=table-container]]:overflow-x-clip'
    >
      <Table className='table-auto'>
        <TableHeader>
          <TableRow>
            <TableHead className={HEAD}>{t('accountingReports.aging.cols.date')}</TableHead>
            <TableHead className={HEAD}>{t('accountingReports.aging.cols.voucher')}</TableHead>
            <TableHead className={HEAD}>{t('accountingReports.aging.cols.party')}</TableHead>
            <TableHead className={HEAD}>{t('accountingReports.aging.cols.due')}</TableHead>
            {layout.full ? (
              <>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.invoiced')}</TableHead>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.paid')}</TableHead>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.creditNote')}</TableHead>
              </>
            ) : null}
            <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.outstanding')}</TableHead>
            <SliceHeads labels={labels} slice={props.slice} />
            <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.age')}</TableHead>
            {layout.full ? (
              <TableHead className={HEAD}>{t('accountingReports.aging.cols.costCenter')}</TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            if (item.kind === 'group')
              return (
                <TableRow key={item.key} data-slot='aging-group' className='bg-muted/50'>
                  <TableCell colSpan={columns - 1} className='font-medium whitespace-normal'>
                    {item.label}
                    <span className='ml-2 text-xs font-normal text-muted-foreground'>
                      {t('accountingReports.aging.groupInvoices', { count: item.rows })}
                    </span>
                  </TableCell>
                  <TableCell className='text-right font-medium tabular-nums'>
                    {format.money(item.outstanding)}
                  </TableCell>
                </TableRow>
              );
            const { row } = item;
            const linked = opener.access(row) !== 'none';
            return (
              <TableRow
                key={item.key}
                data-slot='aging-row'
                data-voucher-type={row.voucherType}
                className={cn(linked && 'cursor-pointer')}
                onClick={(event) => {
                  if (!linked || (event.target as HTMLElement).closest('a,button')) return;
                  opener.open(row);
                }}
              >
                <TableCell className='tabular-nums'>{row.postingDate ? format.date(row.postingDate) : ''}</TableCell>
                <TableCell className='min-w-28 whitespace-normal'>
                  <span className='flex flex-col'>
                    <DocumentNumber row={row} opener={opener} />
                    <span className='text-xs text-muted-foreground'>{opener.typeName(row.voucherType)}</span>
                    <Remarks row={row} show={props.showRemarks} />
                  </span>
                </TableCell>
                <TableCell className='min-w-32 whitespace-normal'>{row.partyName ?? row.party}</TableCell>
                <TableCell className='tabular-nums'>{row.dueDate ? format.date(row.dueDate) : ''}</TableCell>
                {layout.full ? (
                  <>
                    <TableCell className='text-right'><Money value={row.invoiced} format={format} /></TableCell>
                    <TableCell className='text-right'><Money value={row.paid} format={format} /></TableCell>
                    <TableCell className='text-right'><Money value={row.creditNote} format={format} /></TableCell>
                  </>
                ) : null}
                <TableCell className='text-right'><Money value={row.outstanding} format={format} strong /></TableCell>
                <TableCell className={cn('text-right', props.slice === 'notDue' && 'bg-accent/50')}>
                  <Money value={row.notDue} format={format} />
                </TableCell>
                <TableCell className={cn('text-right', props.slice === 'notDue' && 'bg-accent/50')}>
                <Money value={row.notDue} format={format} />
              </TableCell>
              {row.buckets.map((value, index) => (
                  <TableCell key={index} className={cn('text-right', props.slice === index && 'bg-accent/50')}>
                    <Money value={value} format={format} />
                  </TableCell>
                ))}
                <TableCell
                  className={cn('text-right whitespace-normal tabular-nums', row.notDue !== 0 && 'text-muted-foreground')}
                >
                  {ageText(row, t)}
                </TableCell>
                {layout.full ? (
                  <TableCell className='min-w-24 whitespace-normal'>{row.costCenter ?? ''}</TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
        {totals ? (
          <TableFooter>
            <TableRow data-slot='aging-total'>
              <TableCell colSpan={lead} className='font-semibold'>{t('accountingReports.aging.cols.total')}</TableCell>
              {layout.full ? (
                <>
                  <TableCell className='text-right'><Money value={totals.invoiced} format={format} strong /></TableCell>
                  <TableCell className='text-right'><Money value={totals.paid} format={format} strong /></TableCell>
                  <TableCell className='text-right'><Money value={totals.creditNote} format={format} strong /></TableCell>
                </>
              ) : null}
              <TableCell className='text-right'><Money value={totals.outstanding} format={format} strong /></TableCell>
              <TableCell className='text-right'><Money value={totals.notDue} format={format} strong /></TableCell>
              {totals.buckets.map((value, index) => (
                <TableCell key={index} className='text-right'><Money value={value} format={format} strong /></TableCell>
              ))}
              <TableCell />
              {layout.full ? <TableCell /> : null}
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </div>
  );
}

/** The one range an invoice sits in, "31–60 ngày", or "Chưa đến hạn". */
function sliceNote(
  row: { readonly notDue: number; readonly buckets: readonly number[] },
  labels: readonly string[],
  t: Translate,
): string {
  if (row.notDue !== 0) return t('accountingReports.aging.notDue');
  const index = row.buckets.findIndex((value) => value !== 0);
  return index < 0
    ? ''
    : t('accountingReports.aging.daysRange', { range: labels[index] ?? '' });
}

function DetailCards({
  items,
  props,
}: {
  readonly items: readonly AgingItem<AgingRow>[];
  readonly props: AgingViewProps;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const opener = useVoucherOpener();
  const labels = rangeLabels(props.ranges);
  return (
    <ul data-slot='aging-cards' className='flex flex-col gap-2'>
      {items.map((item) => {
        if (item.kind === 'group')
          return (
            <li
              key={item.key}
              data-slot='aging-group'
              className='mt-2 flex items-baseline justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm font-medium'
            >
              <span className='min-w-0 break-words'>{item.label}</span>
              <span className='tabular-nums'>{format.money(item.outstanding)}</span>
            </li>
          );
        const { row } = item;
        const linked = opener.access(row) !== 'none';
        return (
          <li
            key={item.key}
            data-slot='aging-row'
            data-voucher-type={row.voucherType}
            className={cn(
              'relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-lg border bg-card p-3 text-sm',
              linked && 'hover:bg-muted/40',
            )}
          >
            <span className='flex min-w-0 flex-col gap-0.5'>
              <span className='flex flex-wrap items-baseline gap-x-2'>
                <DocumentNumber row={row} opener={opener} stretched />
                <span className='text-xs text-muted-foreground'>{opener.typeName(row.voucherType)}</span>
              </span>
              <span className='break-words'>{row.partyName ?? row.party}</span>
              <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
                {row.postingDate ? (
                  <span className='tabular-nums'>{format.date(row.postingDate)}</span>
                ) : null}
                {row.dueDate ? (
                  <span className='tabular-nums'>
                    {t('accountingReports.columns.dueOn', { date: format.date(row.dueDate) })}
                  </span>
                ) : null}
              </span>
              <Remarks row={row} show={props.showRemarks} />
            </span>
            <span className='flex min-w-28 flex-col items-end gap-0.5'>
              <span className='font-medium tabular-nums'>{format.money(row.outstanding)}</span>
              <span className='text-xs text-muted-foreground'>{ageText(row, t)}</span>
              <span className='rounded-md bg-accent px-1.5 text-xs leading-5'>{sliceNote(row, labels, t)}</span>
            </span>
          </li>
        );
      })}
      {props.totals ? (
        <li
          data-slot='aging-total'
          className='flex items-baseline justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm font-semibold'
        >
          <span>{t('accountingReports.aging.cols.total')}</span>
          <span className='tabular-nums'>{format.money(props.totals.outstanding)}</span>
        </li>
      ) : null}
    </ul>
  );
}

// ---- Tổng hợp ----

export function AgingSummary({
  rows,
  props,
  layout,
  onOpen,
}: {
  readonly rows: readonly AgingSummaryRow[];
  readonly props: AgingViewProps;
  readonly layout: AgingLayout;
  readonly onOpen: (party: string) => void;
}): ReactElement {
  return (
    <div
      data-slot='aging-result'
      data-layout={layout.cards ? 'cards' : 'table'}
      className='flex flex-col gap-3'
    >
      {layout.cards ? (
        <SummaryCards rows={rows} props={props} onOpen={onOpen} />
      ) : (
        <SummaryTable rows={rows} props={props} layout={layout} onOpen={onOpen} />
      )}
      <LoadMore more={props.more} />
    </div>
  );
}

function PartyButton({
  row,
  onOpen,
  stretched,
}: {
  readonly row: AgingSummaryRow;
  readonly onOpen: (party: string) => void;
  readonly stretched?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const name = row.partyName ?? row.party;
  return (
    <button
      type='button'
      data-slot='aging-party'
      aria-label={t('accountingReports.aging.openParty', { name })}
      className={cn(
        'text-left font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        stretched && 'after:absolute after:inset-0 after:content-[""]',
      )}
      onClick={() => onOpen(row.party)}
    >
      {name}
    </button>
  );
}

function SummaryTable({
  rows,
  props,
  layout,
  onOpen,
}: {
  readonly rows: readonly AgingSummaryRow[];
  readonly props: AgingViewProps;
  readonly layout: AgingLayout;
  readonly onOpen: (party: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const labels = rangeLabels(props.ranges);
  const receivable = props.kind === 'receivable';
  const { totals } = props;
  return (
    <div
      data-slot='aging-table'
      className='[&_[data-slot=table-container]]:overflow-x-clip'
    >
      <Table className='table-auto'>
        <TableHeader>
          <TableRow>
            <TableHead className={HEAD}>{t('accountingReports.aging.cols.party')}</TableHead>
            <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.advance')}</TableHead>
            {layout.full ? (
              <>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.invoiced')}</TableHead>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.paid')}</TableHead>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.creditNote')}</TableHead>
              </>
            ) : null}
            <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.outstanding')}</TableHead>
            <SliceHeads labels={labels} slice={props.slice} />
            {layout.full && receivable ? (
              <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.creditLimit')}</TableHead>
            ) : null}
            {props.showGlBalance ? (
              <>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.glBalance')}</TableHead>
                <TableHead className={NUMBER_HEAD}>{t('accountingReports.aging.cols.difference')}</TableHead>
              </>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={`${row.partyType}:${row.party}`}
              data-slot='aging-row'
              className='cursor-pointer'
              onClick={(event) => {
                if ((event.target as HTMLElement).closest('a,button')) return;
                onOpen(row.party);
              }}
            >
              <TableCell className='min-w-40 whitespace-normal'>
                <span className='flex flex-col'>
                  <PartyButton row={row} onOpen={onOpen} />
                  {row.groupName || row.territoryName ? (
                    <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
                      {row.groupName ? <span>{row.groupName}</span> : null}
                      {row.territoryName ? <span>{row.territoryName}</span> : null}
                    </span>
                  ) : null}
                </span>
              </TableCell>
              <TableCell className='text-right'><Money value={row.advance} format={format} /></TableCell>
              {layout.full ? (
                <>
                  <TableCell className='text-right'><Money value={row.invoiced} format={format} /></TableCell>
                  <TableCell className='text-right'><Money value={row.paid} format={format} /></TableCell>
                  <TableCell className='text-right'><Money value={row.creditNote} format={format} /></TableCell>
                </>
              ) : null}
              <TableCell className='text-right'><Money value={row.outstanding} format={format} strong /></TableCell>
              {row.buckets.map((value, index) => (
                <TableCell key={index} className={cn('text-right', props.slice === index && 'bg-accent/50')}>
                  <Money value={value} format={format} />
                </TableCell>
              ))}
              {layout.full && receivable ? (
                <TableCell className='text-right'>
                  {row.creditLimit === null ? '' : <Money value={row.creditLimit} format={format} />}
                </TableCell>
              ) : null}
              {props.showGlBalance ? (
                <>
                  <TableCell className='text-right'><Money value={row.glBalance} format={format} /></TableCell>
                  <TableCell className={cn('text-right', Math.abs(row.difference) >= 0.5 && 'font-medium text-destructive')}>
                    <Money value={row.difference} format={format} />
                  </TableCell>
                </>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
        {totals ? (
          <TableFooter>
            <TableRow data-slot='aging-total'>
              <TableCell className='font-semibold'>{t('accountingReports.aging.cols.total')}</TableCell>
              <TableCell />
              {layout.full ? (
                <>
                  <TableCell className='text-right'><Money value={totals.invoiced} format={format} strong /></TableCell>
                  <TableCell className='text-right'><Money value={totals.paid} format={format} strong /></TableCell>
                  <TableCell className='text-right'><Money value={totals.creditNote} format={format} strong /></TableCell>
                </>
              ) : null}
              <TableCell className='text-right'><Money value={totals.outstanding} format={format} strong /></TableCell>
              <TableCell className='text-right'><Money value={totals.notDue} format={format} strong /></TableCell>
              {totals.buckets.map((value, index) => (
                <TableCell key={index} className='text-right'><Money value={value} format={format} strong /></TableCell>
              ))}
              {layout.full && receivable ? <TableCell /> : null}
              {props.showGlBalance ? (
                <>
                  <TableCell />
                  <TableCell />
                </>
              ) : null}
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </div>
  );
}

function SummaryCards({
  rows,
  props,
  onOpen,
}: {
  readonly rows: readonly AgingSummaryRow[];
  readonly props: AgingViewProps;
  readonly onOpen: (party: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const labels = rangeLabels(props.ranges);
  return (
    <ul data-slot='aging-cards' className='flex flex-col gap-2'>
      {rows.map((row) => {
        const shown = row.buckets
          .map((value, index) => ({ value, label: labels[index] ?? '' }))
          .filter((slice) => slice.value !== 0);
        return (
          <li
            key={`${row.partyType}:${row.party}`}
            data-slot='aging-row'
            className='relative flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm hover:bg-muted/40'
          >
            <span className='flex items-baseline justify-between gap-3'>
              <PartyButton row={row} onOpen={onOpen} stretched />
              <span className='font-medium tabular-nums'>{format.money(row.outstanding)}</span>
            </span>
            {row.notDue !== 0 || shown.length ? (
              <span className='flex flex-wrap gap-1.5'>
                {row.notDue !== 0 ? (
                  <span className='rounded-md bg-accent px-1.5 text-xs leading-5 tabular-nums'>
                    {t('accountingReports.aging.notDue')} {format.money(row.notDue)}
                  </span>
                ) : null}
                {shown.map((slice) => (
                  <span key={slice.label} className='rounded-md bg-accent px-1.5 text-xs leading-5 tabular-nums'>
                    {t('accountingReports.aging.daysRange', { range: slice.label })} {format.money(slice.value)}
                  </span>
                ))}
              </span>
            ) : null}
            {props.showGlBalance ? (
              <span className='flex flex-wrap gap-x-4 text-xs text-muted-foreground'>
                <span>{t('accountingReports.aging.cols.glBalance')} {format.money(row.glBalance)}</span>
                <span className={cn(Math.abs(row.difference) >= 0.5 && 'font-medium text-destructive')}>
                  {t('accountingReports.aging.cols.difference')} {format.money(row.difference)}
                </span>
              </span>
            ) : null}
            {row.groupName || row.territoryName ? (
              <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
                {row.groupName ? <span>{row.groupName}</span> : null}
                {row.territoryName ? <span>{row.territoryName}</span> : null}
              </span>
            ) : null}
          </li>
        );
      })}
      {props.totals ? (
        <li
          data-slot='aging-total'
          className='flex items-baseline justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm font-semibold'
        >
          <span>{t('accountingReports.aging.cols.total')}</span>
          <span className='tabular-nums'>{format.money(props.totals.outstanding)}</span>
        </li>
      ) : null}
    </ul>
  );
}

/** The chip that says the table is cut to one age range, with the way to let it go. */
export function SliceChip({
  label,
  onClear,
}: {
  readonly label: string;
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      data-slot='aging-slice-chip'
      className='inline-flex min-h-8 items-center gap-2 rounded-lg bg-accent px-2.5 text-sm pointer-coarse:min-h-11'
    >
      <CheckIcon aria-hidden className='size-3.5 text-primary' />
      {t('accountingReports.aging.slice', { label })}
      <button
        type='button'
        className='rounded-md px-1.5 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring'
        onClick={onClear}
      >
        {t('accountingReports.aging.clearSlice')}
      </button>
    </span>
  );
}
