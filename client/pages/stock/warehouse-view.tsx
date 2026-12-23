/** The view of a warehouse in a project of short forms (mau-that/xem-kho): its value beside what it holds. */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import type { DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ViewBar } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';

import type { LineDraft } from '../catalogs/form-model.js';
import type { BalanceRow } from './data.js';
import { useViewText, viewItem, ViewLines } from './view-parts.js';
import { useWarehousePanel } from './warehouse-panel.js';

interface Supply {
  readonly item: string;
  readonly warehouse: string;
  readonly incoming: number;
  readonly promised: number;
  readonly level: number | null;
}

const keyOf = (item: string, warehouse: string): string =>
  `${item}|${warehouse}`;

function useSupply(id: string): ReadonlyMap<string, Supply> {
  const list = useListData<{ data: Supply[] }>(
    `stock/warehouses/${encodeURIComponent(id)}/supply`,
    { active: id !== '', scopes: ['stock/panel'] },
  );
  return new Map(
    (list.data?.data ?? []).map((row) => [
      keyOf(row.item, row.warehouse),
      row,
    ]),
  );
}

export function WarehouseViewLeft({
  id,
}: {
  readonly id: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const text = useViewText();
  const panel = useWarehousePanel(id).data?.data;
  const supply = useSupply(id);
  if (!panel) return null;
  const below = panel.balances.filter((row) => {
    const level = supply.get(keyOf(row.itemCode, row.warehouse))?.level;
    return level !== null && level !== undefined && row.qty < level;
  }).length;
  const priced = panel.priced !== false;
  return (
    <section data-short-party>
      {priced ? (
        <>
          <span className='text-13 font-semibold text-muted-foreground'>
            {t('stockShort.view.stockValue')}
          </span>
          <b className='block text-3xl tabular-nums'>
            {text.money(panel.totalValue)}{' '}
            <small className='text-14 font-normal text-muted-foreground'>
              {t('stockScreens.currency')}
            </small>
          </b>
        </>
      ) : null}
      <dl
        className={cn(
          'grid grid-cols-[1fr_auto] gap-y-2 text-14',
          priced && 'mt-3 border-t pt-3',
        )}
      >
        <dt className='text-muted-foreground'>
          {t('stockShort.view.itemCount')}
        </dt>
        <dd className='font-semibold tabular-nums'>{panel.itemsWithStock}</dd>
        <dt className='text-muted-foreground'>{t('stockShort.view.below')}</dt>
        <dd
          className={cn(
            'font-semibold tabular-nums',
            below > 0 && 'text-destructive',
          )}
        >
          {below}
        </dd>
      </dl>
    </section>
  );
}

export function WarehouseViewStock({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const text = useViewText();
  const id = String(page.bundle.record.id);
  const panel = useWarehousePanel(id).data?.data;
  const supply = useSupply(id);
  if (!panel) return <div className='h-24' aria-busy />;
  const rows: readonly LineDraft[] = panel.balances.map((row) => ({
    key: keyOf(row.itemCode, row.warehouse),
    values: {},
  }));
  const balances = new Map<string, BalanceRow>(
    panel.balances.map((row) => [keyOf(row.itemCode, row.warehouse), row]),
  );
  const nameOf = (row: LineDraft): string =>
    balances.get(row.key)?.itemName ?? '';
  const column = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({ key, header, role, width });
  const columns: DocLineColumn[] = [
    column('item', t('stockScreens.entry.lines.item'), 'name'),
    ...(panel.isGroup
      ? [column('warehouse', t('stockShort.count.place'), 'text', '160px')]
      : []),
    column('qty', t('stockShort.view.onHand'), 'quantity', '88px'),
    column('uom', t('k57b.unitColumn'), 'text', '64px'),
    column('level', t('stockShort.view.level'), 'text', '180px'),
    column('incoming', t('stockShort.view.incoming'), 'quantity', '96px'),
    column('promised', t('stockShort.view.promised'), 'quantity', '104px'),
    ...(panel.priced === false
      ? []
      : [column('value', t('stockShort.view.value'), 'amount', '128px')]),
  ];
  const cell = (row: LineDraft, key: string): ReactNode => {
    const balance = balances.get(row.key);
    if (!balance) return null;
    const own = supply.get(row.key);
    const level = own?.level ?? null;
    const short = level === null ? 0 : level - balance.qty;
    switch (key) {
      case 'item':
        return viewItem(balance.itemCode, nameOf(row));
      case 'warehouse':
        return balance.warehouseName;
      case 'qty':
        return <b className='tabular-nums'>{text.qty(balance.qty)}</b>;
      case 'uom':
        return balance.uomName;
      case 'level':
        return level === null ? (
          <span className='text-muted-foreground'>
            {t('stockShort.view.noLevel')}
          </span>
        ) : (
          <span className='flex w-full min-w-0 flex-col gap-1'>
            <span className='flex justify-between gap-2 text-13'>
              <span>
                {t('stockShort.view.minimum', { qty: text.qty(level) })}
              </span>
              <b
                className={
                  short > 0
                    ? 'text-destructive'
                    : 'text-tone-green-foreground'
                }
              >
                {short > 0
                  ? t('stockShort.count.under', { qty: text.qty(short) })
                  : t('stockShort.view.enough')}
              </b>
            </span>
            <ViewBar
              percent={(balance.qty / level) * 100}
              tone={short > 0 ? 'part' : 'done'}
            />
          </span>
        );
      case 'incoming':
        return (
          <span className='tabular-nums'>{text.qty(own?.incoming ?? 0)}</span>
        );
      case 'promised':
        return (
          <span className='tabular-nums'>{text.qty(own?.promised ?? 0)}</span>
        );
      case 'value':
        return <span className='tabular-nums'>{text.money(balance.value)}</span>;
      default:
        return null;
    }
  };
  return (
    <div data-slot='view-main' className='flex min-h-0 flex-1 flex-col gap-3'>
      <ViewLines
        tableId='stock.warehouseView'
        rows={rows}
        columns={columns}
        cell={cell}
        nameOf={nameOf}
      />
      {panel.moreBalances > 0 ? (
        <p className='text-13 text-muted-foreground'>
          {t('stockShort.view.more', { count: panel.moreBalances })}
        </p>
      ) : null}
    </div>
  );
}
