import { useTranslation } from '@nocobase/i18n/client';
import { useFeatureOff } from '#lib/features';
import { CircleAlert, Banknote } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { Button } from '#components/ui/button';

import { numberOf } from '../../purchasing/model.js';
import { ORDER_PATH } from './config.js';
import { unbilledOf, type CreditStatus } from './credit-status.js';

const RECEIPTS_PATH = '/sales/receipts';

/**
 * "Hạn mức nợ của khách" of the property column: what the customer owes with this order, the limit, and what may still be owed
 * (don-ban.html). The bar is the share of the limit used; the bar and the figure keep their colour (the red box above the lines says it is over).
 */
export function CreditUsage({
  status,
  adds,
  money,
  label,
}: {
  /** Another document's words over the bar ("this invoice included"). */
  readonly label?: string;
  readonly status: CreditStatus;
  /** What the order adds to the debt: its total not yet invoiced, in the company's money. */
  readonly adds: number;
  readonly money: (value: number) => string;
}): ReactElement {
  const { t } = useTranslation();
  const limit = numberOf(status.limit);
  const used = numberOf(status.outstanding) + adds;
  const unbilled = unbilledOf(status);
  const share =
    limit > 0 ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  return (
    <div data-slot='credit-usage' className='grid gap-1'>
      <div className='flex items-baseline justify-between gap-3 text-13'>
        <span className='text-muted-foreground'>
          {label ?? t('sales.screens.credit.using')}
        </span>
        <span className='tabular-nums'>{money(used)}</span>
      </div>
      {unbilled > 0 ? (
        <p className='text-12 text-muted-foreground'>
          {t('shortForms.frame.unbilledIn', { amount: money(unbilled) })}
        </p>
      ) : null}
      <div
        className='h-1.5 w-full overflow-hidden rounded-full bg-muted'
        role='progressbar'
        aria-label={label ?? t('sales.screens.credit.using')}
        aria-valuenow={Math.round(share)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className='h-full rounded-full bg-primary'
          style={{ width: `${share}%` }}
        />
      </div>
      <div className='flex items-baseline justify-between gap-3 text-13'>
        <span className='text-muted-foreground'>
          {t('sales.screens.credit.limit')}
        </span>
        <span className='tabular-nums'>{money(limit)}</span>
      </div>
      {used > limit ? (
        <div className='flex items-baseline justify-between gap-3 text-13 font-semibold text-destructive'>
          <span>{t('sales.screens.credit.passed')}</span>
          <span className='tabular-nums'>{money(used - limit)}</span>
        </div>
      ) : (
        <div className='flex items-baseline justify-between gap-3 text-13'>
          <span className='text-muted-foreground'>
            {t('sales.screens.credit.left')}
          </span>
          <span className='tabular-nums'>{money(limit - used)}</span>
        </div>
      )}
    </div>
  );
}

/**
 * The box over the lines when this order takes the customer over the limit (don-ban-vuot-han-muc): the running total that is
 * checked, line by line, who may still confirm, and the way to take money in. Shown only while the order would go over.
 */
export function CreditOverBox({
  status,
  adds,
  money,
  customer,
  customerId,
  wide,
}: {
  /** The short order: the figures on the left, what to do about them on the right. */
  readonly wide?: boolean;
  readonly status: CreditStatus;
  readonly adds: number;
  readonly money: (value: number) => string;
  readonly customer: string;
  readonly customerId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  // With the short forms the level "Quản lý" of Bán hàng confirms, not a role: the words `…_manager`.
  const managed = useFeatureOff('fullEntry') ? { context: 'manager' } : {};
  const limit = numberOf(status.limit);
  const total = numberOf(status.outstanding) + adds;
  if (total <= limit) return null;
  const detail = status.detail;
  const orders = detail?.orders ?? [];
  const ordersSum = orders.reduce((sum, row) => sum + row.amount, 0);
  const late = detail?.overdue;
  const over = total - limit;
  const row = (
    key: string,
    label: React.ReactNode,
    value: number,
    strong = false,
  ): ReactElement => (
    <div
      key={key}
      className={cn(
        'flex items-baseline justify-between gap-6 tabular-nums',
        strong && 'border-t border-destructive/30 pt-1 font-semibold',
      )}
    >
      <span
        className={cn(
          'min-w-0',
          strong ? 'text-destructive' : 'text-foreground',
        )}
      >
        {label}
      </span>
      <span className={cn('shrink-0', strong && 'text-destructive')}>
        {money(value)}
      </span>
    </div>
  );
  return (
    <div
      data-slot='credit-box'
      data-over='true'
      data-wide={wide || undefined}
      role='alert'
      className='@container/credit mb-3 grid max-w-full gap-2 rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-3 text-13'
    >
      <p className='flex items-start gap-2 font-semibold'>
        <CircleAlert
          aria-hidden
          className='mt-0.5 size-4 shrink-0 text-destructive'
        />
        {t(
          status.controller
            ? 'sales.screens.credit.overController'
            : 'sales.screens.credit.over',
          {
            amount: money(over),
            ...managed,
          },
        )}
      </p>
      <div
        className={cn(
          'grid min-w-0 gap-2',
          wide &&
            '@min-[52rem]/credit:grid-cols-[minmax(0,32rem)_minmax(0,1fr)] @min-[52rem]/credit:items-end @min-[52rem]/credit:gap-8',
        )}
      >
        <div data-credit-rows className='grid max-w-2xl gap-0.5'>
          {row(
            'ledger',
            t('sales.screens.credit.rows.ledger'),
            numberOf(detail?.ledger),
          )}
          {orders.length > 0
            ? row(
                'orders',
                <>
                  {t('sales.screens.credit.rows.orders')}{' '}
                  {orders.length <= 3 ? (
                    <>
                      (
                      {orders.map((one, index) => (
                        <span key={one.id}>
                          {index > 0 ? ', ' : ''}
                          <Link
                            to={`${ORDER_PATH}/${encodeURIComponent(one.id)}`}
                            className='font-medium text-primary underline-offset-4 hover:underline'
                          >
                            {one.number}
                          </Link>
                        </span>
                      ))}
                      )
                    </>
                  ) : (
                    t('sales.screens.credit.rows.ordersMany', {
                      count: orders.length,
                    })
                  )}
                </>,
                ordersSum,
              )
            : null}
          {numberOf(detail?.deliveries) > 0
            ? row(
                'deliveries',
                t('sales.screens.credit.rows.deliveries'),
                numberOf(detail?.deliveries),
              )
            : null}
          {row('this', t('sales.screens.credit.rows.this'), adds)}
          {row(
            'sum',
            t('sales.screens.credit.rows.sum', { limit: money(limit) }),
            total,
            true,
          )}
        </div>
        <div data-credit-actions className='grid min-w-0 gap-2'>
          {late && late.count > 0 ? (
            <p data-credit-overdue>
              {t(
                late.amount >= over
                  ? 'sales.screens.credit.overdueBack'
                  : 'sales.screens.credit.overdue',
                { customer, count: late.count, amount: money(late.amount) },
              )}
            </p>
          ) : null}
          <p className='text-muted-foreground'>
            {status.controllers && status.controllers.length > 0
              ? t('sales.screens.credit.controllerNamed', {
                  names: status.controllers.join(', '),
                  ...managed,
                })
              : t('sales.screens.credit.askController', managed)}
          </p>
          <div>
            <Button
              variant='outline'
              size='sm'
              className='pointer-coarse:h-11'
              nativeButton={false}
              render={
                <Link
                  to={`${RECEIPTS_PATH}/new?party=${encodeURIComponent(customerId)}`}
                />
              }
            >
              <Banknote data-icon='inline-start' />
              <span data-credit-full>
                {t('sales.screens.credit.collect', { customer })}
              </span>
              {wide ? (
                <span data-credit-short>
                  {t('sales.screens.credit.collectShort')}
                </span>
              ) : null}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
