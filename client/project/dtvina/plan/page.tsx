import {
  CalendarRange,
  ClipboardList,
  Clock,
  PackageX,
  Rocket,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { ScrollTabs } from '#components/scroll-tabs';
import { StatStrip, StatTile } from '#components/stat-tile';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { Tabs, TabsContent } from '#components/ui/tabs';
import { useListData } from '#hooks/use-list-data';

import { SCOPES } from '../order/use-order-next.js';
import { LinesTab } from './lines-tab.js';
import {
  countsOf,
  FILTERS,
  lineMatches,
  orderMatches,
  ordersShown,
  PLAN_LINES,
  PLAN_ORDERS,
  TABS,
  type PlanOrder,
  type WaitingLine,
} from './model.js';
import { OrdersTab } from './orders-tab.js';
import { usePlanWords } from './words.js';

const TILES = [
  { key: 'lines', icon: ClipboardList, tone: 'blue' },
  { key: 'orders', icon: Rocket, tone: 'violet' },
  { key: 'short', icon: PackageX, tone: 'amber' },
  { key: 'late', icon: Clock, tone: 'rose' },
] as const;

/**
 * Kế hoạch sản xuất: from the lines of the orders to the work orders of the workshop. The tab, the figure pressed and the order
 * opened stay in the address, so a link or a reload comes back to the same place.
 */
export default function PlanPage(): ReactElement {
  const { t, words } = usePlanWords();
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState('');
  const lines = useListData<{ data: readonly WaitingLine[] }>(PLAN_LINES, {
    keepPreviousData: true,
    scopes: SCOPES,
  });
  const orders = useListData<{ data: readonly PlanOrder[] }>(PLAN_ORDERS, {
    keepPreviousData: true,
    scopes: SCOPES,
  });
  const tab = TABS.find((one) => one === params.get('tab')) ?? 'lines';
  const filter =
    tab === 'orders'
      ? FILTERS.find((one) => one === params.get('show'))
      : undefined;
  const go = (values: Readonly<Record<string, string>>): void =>
    setParams(new URLSearchParams(values), { replace: true });
  const allLines = lines.data?.data;
  const allOrders = orders.data?.data;
  const counts = countsOf(allLines ?? [], allOrders ?? []);
  const sales = new Set(allLines?.map(({ order }) => order.id)).size;
  const known = (key: (typeof TILES)[number]['key']): boolean =>
    (key === 'lines' ? allLines : allOrders) !== undefined;
  const failed = (tab === 'lines' ? lines : orders).error;
  return (
    <PageContainer>
      <PageHeader
        title={t('dtvPlan.title')}
        icon={CalendarRange}
        tone='violet'
      />
      <StatStrip label={words('figures')}>
        {TILES.map(({ key, icon, tone }) => (
          <StatTile
            key={key}
            icon={icon}
            tone={tone}
            label={words(`tiles.${key}`)}
            value={known(key) ? counts[key] : '…'}
            hint={
              key === 'lines' && sales
                ? words('tiles.linesOf', { count: sales })
                : words(`tiles.${key}Hint`)
            }
            pressed={
              key === 'lines'
                ? tab === 'lines'
                : tab === 'orders' &&
                  (key === 'orders' ? !filter : filter === key)
            }
            onPressedChange={(on) =>
              go(
                key === 'lines'
                  ? { tab: 'lines' }
                  : key === 'orders' || !on
                    ? { tab: 'orders' }
                    : { tab: 'orders', show: key },
              )
            }
          />
        ))}
      </StatStrip>
      <Tabs value={tab} onValueChange={(next) => go({ tab: String(next) })}>
        <ScrollTabs
          label={t('dtvPlan.title')}
          value={tab}
          tabs={TABS.map((value) => ({
            value,
            label: words(`tabs.${value}`),
            count: known(value) ? counts[value] : undefined,
          }))}
        />
        <Input
          type='search'
          aria-label={words('search')}
          placeholder={words('search')}
          className='my-3 w-full sm:w-96'
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        {failed && !known(tab) ? (
          <p role='alert' className='py-6 text-sm text-destructive'>
            {words('readFailed')}
          </p>
        ) : null}
        <TabsContent value='lines'>
          {allLines ? (
            <LinesTab
              lines={allLines.filter((line) => lineMatches(line, typed))}
              searching={typed.trim() !== ''}
            />
          ) : lines.error ? null : (
            <Skeleton className='h-40 w-full' />
          )}
        </TabsContent>
        <TabsContent value='orders'>
          {allOrders ? (
            <OrdersTab
              orders={ordersShown(allOrders, filter).filter((order) =>
                orderMatches(order, typed),
              )}
              filter={filter}
              searching={typed.trim() !== ''}
              opened={params.get('order') ?? ''}
              onOpen={(order) =>
                go({
                  tab: 'orders',
                  ...(filter ? { show: filter } : {}),
                  ...(order ? { order } : {}),
                })
              }
            />
          ) : orders.error ? null : (
            <Skeleton className='h-40 w-full' />
          )}
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
