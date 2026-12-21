import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, CircleCheck, Clock, Info, TriangleAlert } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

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

function Box({
  tone,
  icon,
  children,
  slot,
}: {
  readonly tone: 'info' | 'warning';
  readonly icon: ReactElement;
  readonly children: ReactNode;
  readonly slot: string;
}): ReactElement {
  return (
    <div
      data-slot={slot}
      className={
        tone === 'warning'
          ? 'flex items-start gap-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2.5 text-13'
          : 'flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-13'
      }
    >
      {icon}
      <div className='min-w-0 space-y-0.5'>{children}</div>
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
    <div data-slot='invoice-notices' className='mb-3 grid gap-2'>
      {data.undelivered ? (
        <Box
          slot='invoice-undelivered'
          tone='info'
          icon={icon(Info, 'text-primary')}
        >
          <p>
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
          </p>
        </Box>
      ) : null}
      {late.map((one) => {
        const number = textOf(one.metadata.number);
        const left = data.notes.find((note) => note.number === number)?.date;
        return (
          <Box
            key={`late-${textOf(one.metadata.number)}`}
            slot='invoice-late'
            tone='warning'
            icon={icon(Clock, 'text-(--status-warning)')}
          >
            <p className='font-semibold'>
              {t('sales.screens.invoice.notices.lateHead', {
                days: Number(one.metadata.days ?? 0),
              })}
            </p>
            <p>
              {t('sales.screens.invoice.notices.lateBody', {
                number,
                left: left ? dayText(left) : '',
                day: dayText(postingDate),
              })}
            </p>
            <p>{t('sales.screens.invoice.notices.onlyWarning')}</p>
          </Box>
        );
      })}
      {moved.length ? (
        <Box
          slot='invoice-stock-not-moved'
          tone='warning'
          icon={icon(TriangleAlert, 'text-(--status-warning)')}
        >
          <p className='font-semibold'>
            {t('sales.screens.invoice.notices.notMovedHead')}
          </p>
          <p>
            {t('sales.screens.invoice.notices.notMovedBody', {
              items: [
                ...new Set(moved.map((one) => textOf(one.metadata.item))),
              ].join(', '),
            })}
          </p>
          <p>{t('sales.screens.invoice.notices.onlyWarning')}</p>
        </Box>
      ) : null}
      {rate.length ? (
        <Box
          slot='invoice-rate-changed'
          tone='warning'
          icon={icon(TriangleAlert, 'text-(--status-warning)')}
        >
          <p className='font-semibold'>
            {t('sales.screens.invoice.notices.rateHead')}
          </p>
          <p>
            {t('sales.screens.invoice.notices.rateBody', {
              items: [
                ...new Set(rate.map((one) => textOf(one.metadata.item))),
              ].join(', '),
            })}
          </p>
          <p>{t('sales.screens.invoice.notices.onlyWarning')}</p>
        </Box>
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
