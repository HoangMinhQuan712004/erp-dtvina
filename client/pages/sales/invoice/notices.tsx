import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, CircleCheck, Clock, Info, TriangleAlert } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { useCatalogRows } from '../../stock/catalog-rows.js';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

/** What `GET /api/sales/invoiceNotices` answers (server/sales/invoice-notices.ts). */
interface Notices {
  readonly warnings: readonly {
    readonly code: string;
    readonly row?: number;
    readonly metadata: Readonly<Record<string, unknown>>;
  }[];
  readonly notes: readonly { number: string; date: string | null }[];
  readonly undelivered: {
    readonly order: string;
    readonly lines: readonly {
      item: string;
      qty: number;
      uom: string;
    }[];
  } | null;
  readonly payment:
    | { readonly state: 'paid'; readonly date: string; readonly daysEarly: number | null }
    | {
        readonly state: 'overdue';
        readonly days: number;
        readonly customer: string;
        readonly count: number;
        readonly total: number;
      }
    | null;
}

const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** One idea, one short line: its icon, what it says, and what stands behind "Xem". */
function Line({
  icon,
  children,
  detail,
  slot,
}: {
  readonly icon: ReactElement;
  readonly children: ReactNode;
  readonly detail?: string;
  readonly slot: string;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div data-slot={slot} className='flex items-start gap-2'>
      {icon}
      <div className='min-w-0'>
        <p>
          {children}
          {detail ? (
            <button
              type='button'
              aria-expanded={open}
              className='relative ms-2 font-semibold text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-3'
              onClick={() => setOpen(!open)}
            >
              {t(`sales.screens.invoice.notices.${open ? 'less' : 'more'}`)}
            </button>
          ) : null}
        </p>
        {open ? <p className='text-muted-foreground'>{detail}</p> : null}
      </div>
    </div>
  );
}

/**
 * The notices over the lines of a saved invoice (mock `hoa-don-nhap`, `hoa-don-lap-sau`): what the order still has to deliver, and the
 * three warnings of the chain rules, each said and none a refusal ("Đây chỉ là cảnh báo, vẫn xác nhận được"). The server computes them
 * from the saved rows, so a draft not yet saved says nothing.
 */
export function InvoiceNotices({
  id,
  postingDate,
  active,
}: {
  readonly id: string;
  readonly postingDate: string;
  readonly active: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const uoms = useCatalogRows('uom');
  const found = useListData<{ data: Notices }>(
    `sales/invoiceNotices?id=${encodeURIComponent(id)}`,
    { active: active && Boolean(id) },
  );
  const data = found.data?.data;
  if (!active || !data) return null;
  const late = data.warnings.filter((one) => one.code === 'SALES_LATE_INVOICE');
  const moved = data.warnings.filter(
    (one) => one.code === 'SALES_STOCK_NOT_MOVED',
  );
  const rate = data.warnings.filter((one) => one.code === 'SALES_RATE_CHANGED');
  if (!data.undelivered && !data.warnings.length) return null;
  const icon = (Tag: typeof Info, colour: string): ReactElement => (
    <Tag aria-hidden className={`mt-0.5 size-4 shrink-0 ${colour}`} />
  );
  return (
    <div
      data-slot='invoice-notices'
      className={
        data.warnings.length
          ? 'mb-3 grid gap-1.5 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2 text-13'
          : 'mb-3 grid gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-13'
      }
    >
      {data.undelivered ? (
        <Line
          slot='invoice-undelivered'
          icon={icon(Info, 'text-primary')}
        >
          {t('sales.screens.invoice.notices.undelivered', {
            order: data.undelivered.order,
            list: data.undelivered.lines
              .map(
                (line) =>
                  `${line.qty.toLocaleString('vi-VN')} ${uoms.name(line.uom) || line.uom} ${line.item}`,
              )
              .join(', '),
            notes: data.notes.map((note) => note.number).join(', '),
          })}
        </Line>
      ) : null}
      {moved.length ? (
        <Line
          slot='invoice-stock-not-moved'
          icon={icon(TriangleAlert, 'text-(--status-warning)')}
        >
          <b>{t('sales.screens.invoice.notices.notMovedHead')}</b>{' '}
          {t('sales.screens.invoice.notices.notMovedBody', {
            items: [
              ...new Set(moved.map((one) => textOf(one.metadata.item))),
            ].join(', '),
          })}
        </Line>
      ) : null}
      {late.map((one) => {
        const number = textOf(one.metadata.number);
        const left = data.notes.find((note) => note.number === number)?.date;
        return (
          <Line
            key={`late-${number}`}
            slot='invoice-late'
            icon={icon(Clock, 'text-(--status-warning)')}
            detail={t('sales.screens.invoice.notices.lateBody', {
              number,
              left: left ? dayText(left) : '',
              day: dayText(postingDate),
            })}
          >
            <b>
              {t('sales.screens.invoice.notices.lateHead', {
                days: Number(one.metadata.days ?? 0),
              })}
            </b>
          </Line>
        );
      })}
      {rate.length ? (
        <Line
          slot='invoice-rate-changed'
          icon={icon(TriangleAlert, 'text-(--status-warning)')}
        >
          <b>{t('sales.screens.invoice.notices.rateHead')}</b>{' '}
          {t('sales.screens.invoice.notices.rateBody', {
            items: [
              ...new Set(rate.map((one) => textOf(one.metadata.item))),
            ].join(', '),
          })}
        </Line>
      ) : null}
      {data.warnings.length ? (
        <p className='ps-6 text-muted-foreground'>
          {t('sales.screens.invoice.notices.onlyWarning')}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The line over the lines of an approved invoice (mock `hoa-don-da-thu`, `hoa-don-qua-han`): settled on a day, so many days before or
 * after the due day, or past due with what the customer owes past due in all. Nothing while it is open and not late.
 */
export function PaymentNotice({
  id,
  version,
}: {
  readonly id: string;
  /** Changes after a payment or a step, so the line is read again. */
  readonly version?: number;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const found = useListData<{ data: Notices }>(
    `sales/invoiceNotices?id=${encodeURIComponent(id)}${version ? `&v=${version}` : ''}`,
    { active: Boolean(id) },
  );
  const payment = found.data?.data.payment;
  if (!payment) return null;
  const money = (value: number): string =>
    new Intl.NumberFormat(i18n.language).format(value);
  if (payment.state === 'paid')
    return (
      <div
        data-slot='payment-notice'
        className='flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-13'
      >
        <CircleCheck aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
        <p>
          {t('sales.screens.invoice.paymentNotice.paid', {
            day: dayText(payment.date),
          })}
          {payment.daysEarly === null || payment.daysEarly === 0
            ? ''
            : ` ${t(
                payment.daysEarly > 0
                  ? 'sales.screens.invoice.paymentNotice.early'
                  : 'sales.screens.invoice.paymentNotice.late',
                { days: Math.abs(payment.daysEarly) },
              )}`}
        </p>
      </div>
    );
  return (
    <div
      data-slot='payment-notice'
      className='flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-13'
    >
      <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0 text-destructive' />
      <p>
        <strong>
          {t('sales.screens.invoice.paymentNotice.overdueHead', {
            days: payment.days,
          })}
        </strong>{' '}
        {t('sales.screens.invoice.paymentNotice.overdueBody', {
          customer: payment.customer,
          count: payment.count,
          total: money(payment.total),
        })}
      </p>
    </div>
  );
}
