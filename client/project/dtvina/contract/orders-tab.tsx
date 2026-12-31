import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, Plus } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { dayText } from '#lib/day-text';

import { ORDER_PATH } from '../../../pages/sales/selling/config.js';
import { useViewText } from '../../../pages/stock/view-parts.js';
import { useContractOrders } from './money.js';

const NUMBER = 'text-right tabular-nums';

/** "Đơn hàng" of a contract: each order with what was delivered and what came in on it. */
export function ContractOrdersTab({
  contractId,
  newOrder,
}: {
  readonly contractId: string;
  /** Where a new order of the contract is written; left out for who may not, or while it is not signed. */
  readonly newOrder?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { money, qty } = useViewText();
  const { data, error } = useContractOrders(contractId);
  const read = data?.data;
  const word = (key: string): string => t(`dtvContract.orders.${key}`);
  const add = newOrder ? (
    <Button
      nativeButton={false}
      className='pointer-coarse:min-h-11'
      render={<Link to={newOrder} />}
    >
      <Plus aria-hidden />
      {t('dtvContract.makeOrder')}
    </Button>
  ) : undefined;
  if (error && !read)
    return (
      <p role='alert' className='text-sm text-destructive'>
        {word('failed')}
      </p>
    );
  if (!read) return <Skeleton className='h-40 w-full' />;
  if (!read.orders.length && !read.hidden)
    return (
      <EmptyState
        icon={ClipboardList}
        tone='orange'
        title={word('empty')}
        description={word(newOrder ? 'emptyHint' : 'emptyUnsigned')}
        action={add}
      />
    );
  const sums = read.money;
  // An order not confirmed yet is in no sum, so its row says no money either.
  const figure = (value: number | undefined): string =>
    value === undefined ? '–' : money(value);
  const beyond = sums && read.ordered ? read.ordered - sums.total : 0;
  return (
    <div data-slot='dtv-contract-orders' className='grid gap-3'>
      {add ? <div className='flex justify-end'>{add}</div> : null}
      {beyond > 0 ? (
        <p className='text-sm text-tone-amber-foreground'>
          {t('dtvContract.orders.beyond', { value: money(beyond) })}
        </p>
      ) : null}
      <div className='rounded-lg border bg-card'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{word('number')}</TableHead>
              <TableHead>{word('date')}</TableHead>
              <TableHead>{word('status')}</TableHead>
              <TableHead className={NUMBER}>{word('delivered')}</TableHead>
              {sums ? (
                <>
                  <TableHead className={NUMBER}>{word('total')}</TableHead>
                  <TableHead className={NUMBER}>{word('paid')}</TableHead>
                  <TableHead className={NUMBER}>{word('owed')}</TableHead>
                </>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {read.orders.map((order) => (
              <TableRow key={order.id}>
                <TableCell>
                  <Link
                    to={`${ORDER_PATH}/${encodeURIComponent(order.id)}`}
                    className='font-medium text-primary tabular-nums hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                  >
                    {order.number ?? word('unnumbered')}
                  </Link>
                </TableCell>
                <TableCell className='tabular-nums'>
                  {dayText(order.date ?? '')}
                </TableCell>
                <TableCell>
                  <StatusBadge size='sm' status={order.status}>
                    {t(`docs.statuses.${order.status}`)}
                  </StatusBadge>
                </TableCell>
                <TableCell className={NUMBER}>
                  {`${qty(order.delivered)}%`}
                </TableCell>
                {sums ? (
                  <>
                    <TableCell className={NUMBER}>
                      {figure(order.money?.total)}
                    </TableCell>
                    <TableCell className={NUMBER}>
                      {figure(order.money?.paid)}
                    </TableCell>
                    <TableCell className={NUMBER}>
                      {figure(order.money?.owed)}
                    </TableCell>
                  </>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
          {sums ? (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4}>{word('sum')}</TableCell>
                <TableCell className={NUMBER}>{money(read.ordered)}</TableCell>
                <TableCell className={NUMBER}>{money(sums.paid)}</TableCell>
                <TableCell className={NUMBER}>
                  {money(Math.max((read.ordered ?? 0) - sums.paid, 0))}
                </TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
      {read.hidden ? (
        <p className='text-sm text-muted-foreground'>
          {t('dtvContract.orders.hidden', { count: read.hidden })}
        </p>
      ) : null}
    </div>
  );
}

/** What a contract is worth, what came in and what is still to come in, over everything it says. */
export function ContractMoneyFacts({
  contractId,
}: {
  readonly contractId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const { money } = useViewText();
  const sums = useContractOrders(contractId).data?.data.money;
  if (!sums) return null;
  return (
    <dl
      data-slot='dtv-contract-money'
      className='grid gap-1 rounded-xl border bg-card px-3 py-2.5 text-sm'
    >
      {(['total', 'paid', 'owed'] as const).map((key) => (
        <div key={key} className='flex items-baseline justify-between gap-3'>
          <dt className='text-muted-foreground'>
            {t(`dtvContract.money.${key}`)}
          </dt>
          <dd
            className={
              key === 'owed' && sums.owed
                ? 'text-base font-bold text-destructive tabular-nums'
                : 'text-base font-bold tabular-nums'
            }
          >
            {sums[key] === null ? '–' : money(sums[key])}
          </dd>
        </div>
      ))}
    </dl>
  );
}
