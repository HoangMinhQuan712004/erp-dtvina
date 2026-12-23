/** The view of a warehouse in a project of short forms (mau-that/xem-kho): its value beside what it holds. */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import type { DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ShortFacts } from '#components/short-form';
import { ViewBar, ViewFact } from '#components/short-form/view';
import { useListData } from '#hooks/use-list-data';

import type { LineDraft } from '../catalogs/form-model.js';
import type { BalanceRow } from './data.js';
import { useViewText, viewItem, ViewLines, ViewPager } from './view-parts.js';
import { useWarehousePanel } from './warehouse-panel.js';

const PAGE_SIZE = 20;

/** One pair the warehouse holds, with what is coming, what is promised and its minimum. */
type HeldRow = BalanceRow & {
  readonly incoming: number;
  readonly promised: number;
  readonly level: number | null;
};

interface Held {
  readonly rows: readonly HeldRow[];
  readonly total: number;
  readonly below: number;
  readonly itemsWithStock: number;
  /** Absent, like the value of a row, for a caller without the money groups. */
  readonly totalValue?: number;
  readonly isGroup: boolean;
  readonly priced?: boolean;
}

const keyOf = (item: string, warehouse: string): string =>
  `${item}|${warehouse}`;

function useHeld(id: string, page: number) {
  return useListData<{ data: Held }>(
    `stock/warehouses/${encodeURIComponent(id)}/held?page=${String(page)}&pageSize=${String(PAGE_SIZE)}`,
    { active: id !== '', scopes: ['stock/panel'] },
  ).data?.data;
}

export function WarehouseViewLeft({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const text = useViewText();
  const record = page.bundle.record;
  const id = String(record.id);
  const panel = useWarehousePanel(id).data?.data;
  const held = useHeld(id, 1);
  if (!panel || !held) return null;
  const below = held.below;
  const priced = held.priced !== false;
  const address = [record.addressLine1, record.city]
    .filter((part) => typeof part === 'string' && part)
    .join(', ');
  return (
    <>
      <section data-short-party>
        {priced ? (
          <>
            <span className='text-13 font-semibold text-muted-foreground'>
              {t('stockShort.view.stockValue')}
            </span>
            <b className='block text-3xl tabular-nums'>
              {text.money(held.totalValue)}{' '}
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
          <dd className='font-semibold tabular-nums'>{held.itemsWithStock}</dd>
          <dt className='text-muted-foreground'>
            {t('stockShort.view.below')}
          </dt>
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
      <ShortFacts>
        <ViewFact label={t('stockShort.view.whName')}>
          {typeof record.name === 'string' ? record.name : ''}
        </ViewFact>
        <ViewFact
          label={t('stockShort.view.parent')}
          empty={t('stockShort.view.none')}
        >
          {panel.parentName}
        </ViewFact>
        {address ? (
          <ViewFact label={t('stockShort.view.address')}>{address}</ViewFact>
        ) : null}
      </ShortFacts>
    </>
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
  const [at, setAt] = useState(1);
  const held = useHeld(id, at);
  if (!held) return <div className='h-24' aria-busy />;
  const rows: readonly LineDraft[] = held.rows.map((row) => ({
    key: keyOf(row.itemCode, row.warehouse),
    values: {},
  }));
  const balances = new Map<string, HeldRow>(
    held.rows.map((row) => [keyOf(row.itemCode, row.warehouse), row]),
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
    ...(held.isGroup
      ? [column('warehouse', t('stockShort.count.place'), 'text', '104px')]
      : []),
    column('qty', t('stockShort.view.onHand'), 'quantity', '64px'),
    column('uom', t('k57b.unitColumn'), 'text', '44px'),
    column('level', t('stockShort.view.level'), 'text', '128px'),
    column('incoming', t('stockShort.view.incoming'), 'quantity', '76px'),
    column('promised', t('stockShort.view.promised'), 'quantity', '96px'),
    ...(held.priced === false
      ? []
      : [column('value', t('stockShort.view.value'), 'amount', '128px')]),
  ];
  const cell = (row: LineDraft, key: string): ReactNode => {
    const balance = balances.get(row.key);
    if (!balance) return null;
    const level = balance.level;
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
                  short > 0 ? 'text-destructive' : 'text-tone-green-foreground'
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
          <span className='tabular-nums'>{text.qty(balance.incoming)}</span>
        );
      case 'promised':
        return (
          <span className='tabular-nums'>{text.qty(balance.promised)}</span>
        );
      case 'value':
        return (
          <span className='tabular-nums'>{text.money(balance.value)}</span>
        );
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
      <ViewPager
        page={at}
        pageSize={PAGE_SIZE}
        total={held.total}
        onPage={setAt}
      />
    </div>
  );
}
