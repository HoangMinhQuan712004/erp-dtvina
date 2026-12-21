import { useTranslation } from '@nocobase/i18n/client';
import { Search, Warehouse } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Input } from '#components/ui/input';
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

import { Qty } from './qty.js';
import { numberText, type BalanceRow } from './data.js';
import { useWarehousePanel } from './warehouse-panel.js';
import { COUNT_PATH, ENTRY_PATH } from './voucher-config.js';

function voucherLink(row: BalanceRow): string | undefined {
  if (!row.lastVoucherNo) return undefined;
  if (row.lastVoucherType === 'stockEntry')
    return `${ENTRY_PATH}/${row.lastVoucherNo}`;
  if (row.lastVoucherType === 'stockCount')
    return `${COUNT_PATH}/${row.lastVoucherNo}`;
  return undefined;
}

function Last({ row }: { readonly row: BalanceRow }): ReactElement {
  const link = voucherLink(row);
  if (!row.lastVoucherNumber) return <span>-</span>;
  return (
    <div className='flex flex-col'>
      {link ? (
        <Link to={link} className='font-medium text-primary hover:underline'>
          {row.lastVoucherNumber}
        </Link>
      ) : (
        <span>{row.lastVoucherNumber}</span>
      )}
      {row.lastDate ? (
        <span className='text-xs text-muted-foreground'>
          {dayText(row.lastDate)}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The "Tồn kho" tab of a warehouse (docs/design/kho-ui.md, mục 7; mock kho.html ?s=ton): what the warehouse holds, the largest value
 * first, found by name or code. A group warehouse lists what its children hold, each row naming its own warehouse. The minimum-level
 * column and the "ton" report of the later stage are not drawn.
 */
export function WarehouseStockTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const id = String(page.bundle?.record.id ?? '');
  const panel = useWarehousePanel(id).data?.data;
  const [query, setQuery] = useState('');
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (panel?.balances ?? []).filter(
      (row) =>
        needle === '' ||
        row.itemCode.toLowerCase().includes(needle) ||
        (row.itemNumber ?? '').toLowerCase().includes(needle) ||
        (row.itemName ?? '').toLowerCase().includes(needle),
    );
  }, [panel, query]);
  if (!panel) return <div className='h-24' aria-busy />;
  if (panel.balances.length === 0)
    return (
      <EmptyState
        icon={Warehouse}
        tone='teal'
        title={t('stockUi.warehouse.noBalance')}
      />
    );
  const showWarehouse = panel.isGroup;
  // Without the item's group "Giá và chi phí" the tab shows quantities only.
  const priced = panel.priced !== false;
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return (
    <section className='flex flex-col gap-3'>
      <div className='flex flex-wrap items-center gap-3'>
        <div className='relative w-full max-w-sm'>
          <Search
            className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
            aria-hidden
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('stockUi.warehouse.search')}
            aria-label={t('stockUi.warehouse.search')}
            className='pl-9'
          />
        </div>
        {panel.emptyItems > 0 ? (
          <span className='text-sm text-muted-foreground'>
            {t('stockUi.warehouse.emptyItems', { count: panel.emptyItems })}
          </span>
        ) : null}
      </div>
      <div className='hidden overflow-x-auto rounded-xl border md:block'>
        <Table data-column-lines>
          <TableHeader>
            <TableRow>
              <TableHead>{t('stockUi.warehouse.columns.item')}</TableHead>
              {showWarehouse ? (
                <TableHead>{t('stockUi.item.columns.warehouse')}</TableHead>
              ) : null}
              <TableHead className='text-right'>
                {t('stockUi.item.columns.qty')}
              </TableHead>
              {priced ? (
                <>
                  <TableHead className='text-right'>
                    {t('stockUi.item.columns.value')}
                  </TableHead>
                  <TableHead className='text-right'>
                    {t('stockUi.item.columns.rate')}
                  </TableHead>
                </>
              ) : null}
              <TableHead className='min-[769px]:max-[1279px]:hidden'>
                {t('stockUi.item.columns.last')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.itemCode}/${row.warehouse}`}>
                <TableCell>
                  <div className='flex flex-col'>
                    <span className='font-medium'>
                      {row.itemName ?? row.itemCode}
                    </span>
                    <span className='text-xs text-muted-foreground'>
                      {row.itemNumber ?? row.itemCode}
                    </span>
                  </div>
                </TableCell>
                {showWarehouse ? (
                  <TableCell>{row.warehouseName ?? row.warehouse}</TableCell>
                ) : null}
                <TableCell className='text-right tabular-nums'>
                  <Qty value={row.qty} unit={row.uomName} language={language} />
                </TableCell>
                {priced ? (
                  <>
                    <TableCell className='text-right tabular-nums'>
                      {numberText(row.value, language)}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {numberText(row.rate, language)}
                    </TableCell>
                  </>
                ) : null}
                <TableCell className='min-[769px]:max-[1279px]:hidden'>
                  <Last row={row} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell
                colSpan={showWarehouse ? 3 : 2}
                className='font-medium'
              >
                {t('stockUi.warehouse.total')}
              </TableCell>
              {priced ? (
                <TableCell className='text-right font-semibold tabular-nums'>
                  {numberText(total, language)}
                </TableCell>
              ) : null}
              <TableCell colSpan={priced ? 2 : 1} />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      <ul className='flex flex-col gap-2 md:hidden'>
        {rows.map((row) => (
          <li
            key={`${row.itemCode}/${row.warehouse}`}
            className='flex flex-col gap-1 rounded-xl border p-3 text-sm'
          >
            <div className='flex items-baseline justify-between gap-3'>
              <span className='font-medium'>
                {row.itemName ?? row.itemCode}
              </span>
              {priced ? (
                <span className='font-semibold tabular-nums'>
                  {numberText(row.value, language)}
                </span>
              ) : null}
            </div>
            <div className='flex items-baseline justify-between gap-3 text-muted-foreground'>
              <span>
                {showWarehouse
                  ? (row.warehouseName ?? row.warehouse)
                  : row.itemCode}
              </span>
              <span className='tabular-nums'>
                <Qty value={row.qty} unit={row.uomName} language={language} />
              </span>
            </div>
          </li>
        ))}
        <li className='flex items-baseline justify-between gap-3 px-1 text-sm font-medium'>
          <span>{t('stockUi.warehouse.total')}</span>
          {priced ? (
            <span className='tabular-nums'>{numberText(total, language)}</span>
          ) : null}
        </li>
      </ul>
      {panel.moreBalances > 0 ? (
        <p className='text-xs text-muted-foreground'>
          {t('stockUi.warehouse.more', { count: panel.moreBalances })}
        </p>
      ) : null}
    </section>
  );
}
