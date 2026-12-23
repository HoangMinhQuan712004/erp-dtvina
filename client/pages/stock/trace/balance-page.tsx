import { useTranslation } from '@nocobase/i18n/client';
import { Boxes, FileSpreadsheet } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { DataTable } from '#components/data-table';
import type { DataTableLine } from '#components/data-table/report-lines';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { dayText } from '#lib/day-text';

import { useCatalogRows } from '../catalog-rows.js';
import { ReportRange } from '../reports/report-bar.js';
import { figure, today, useStockBreadcrumb, useStockExport, yearStart } from '../reports/model.js';
import { ExpiryText, FilterSelect } from './kit.js';
import { reportCard } from './report-card.js';
import { column, useTraceData } from './kit-data.js';

interface BalanceRow {
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string | null;
  readonly uomName: string | null;
  readonly itemNumber: string | null;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly batchNo: string;
  readonly opening: number;
  readonly qtyIn: number;
  readonly qtyOut: number;
  readonly closing: number;
  readonly expiryDate: string | null;
  readonly daysLeft: number | null;
}

interface BalanceData {
  readonly rows: readonly BalanceRow[];
  readonly showExpiry: boolean;
  readonly capped: boolean;
}

/**
 * Tồn theo lô (docs/design/kho-ui-k57.md, mục 4; mock truy-vet-ton-lo; ERPNext `Batch-Wise Balance History`): the lots of each item under a
 * heading line that carries the item's name and its totals, with the date range, "Xuất Excel", and the days left as coloured text.
 */
export function StockBatchBalancePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  useStockBreadcrumb('k57b.balance.title');
  const [params] = useSearchParams();
  const [itemCode, setItemCode] = useState(params.get('itemCode') ?? '');
  const [warehouse, setWarehouse] = useState('');
  const [hideEmpty, setHideEmpty] = useState(true);
  const [range, setRange] = useState({ from: yearStart(), to: today() });
  const items = useCatalogRows('item');
  const warehouses = useCatalogRows('warehouse');
  const query = {
    itemCode,
    warehouse,
    hideEmpty: hideEmpty ? '1' : '0',
    from: range.from,
    to: range.to,
  };
  const report = useTraceData<BalanceData>('stock/trace/batch-balance', query, true);
  const exporter = useStockExport('batchBalance', query, t('k57b.balance.title'));
  const data = report.data?.data;
  const rows = useMemo(() => data?.rows ?? [], [data?.rows]);
  const columns = useMemo(() => {
    const qty = (key: 'opening' | 'qtyIn' | 'qtyOut' | 'closing') =>
      (row: BalanceRow) => (row[key] === 0 && key !== 'closing' && key !== 'opening' ? '' : figure(row[key], language, 3));
    return [
      column<BalanceRow>('batch', t('k57b.balance.batch'), (row) => row.batchNo, {
        width: 150,
        cell: (row) => <span className='pl-3 font-medium'>{row.batchNo}</span>,
      }),
      column<BalanceRow>('warehouse', t('k57b.balance.warehouse'), (row) => row.warehouseName, { width: 180 }),
      ...(data?.showExpiry
        ? [
            column<BalanceRow>('expiry', t('k57b.balance.expiry'), (row) => row.expiryDate ?? '', {
              width: 110,
              cell: (row) => (row.expiryDate ? dayText(row.expiryDate) : ''),
            }),
            column<BalanceRow>('left', t('k57b.balance.left'), (row) => (row.daysLeft === null ? '' : row.daysLeft), {
              width: 140,
              cell: (row) => <ExpiryText daysLeft={row.closing > 0 ? row.daysLeft : null} />,
            }),
          ]
        : []),
      column<BalanceRow>('opening', t('k57b.balance.opening'), (row) => row.opening, { end: true, width: 90, cell: qty('opening') }),
      column<BalanceRow>('in', t('k57b.balance.in'), (row) => (row.qtyIn === 0 ? '' : row.qtyIn), { end: true, width: 90, cell: qty('qtyIn') }),
      column<BalanceRow>('out', t('k57b.balance.out'), (row) => (row.qtyOut === 0 ? '' : row.qtyOut), { end: true, width: 90, cell: qty('qtyOut') }),
      column<BalanceRow>('closing', t('k57b.balance.closing'), (row) => row.closing, { end: true, width: 100, cell: qty('closing') }),
    ];
  }, [t, language, data?.showExpiry]);
  const groups = useMemo(
    () => ({
      by: (row: BalanceRow) => row.itemCode,
      head: (_key: string, group: readonly BalanceRow[]): readonly DataTableLine[] => {
        const first = group[0];
        const sum = (pick: (row: BalanceRow) => number): number => group.reduce((all, row) => all + pick(row), 0);
        return [
          {
            key: `item-${first?.itemCode ?? ''}`,
            tone: 'group',
            label: <span className='font-semibold'>{first?.itemName ?? ''}</span>,
            cells: {
              opening: <span className='font-semibold'>{figure(sum((row) => row.opening), language, 3)}</span>,
              in: <span className='font-semibold'>{figure(sum((row) => row.qtyIn), language, 3)}</span>,
              out: <span className='font-semibold'>{figure(sum((row) => row.qtyOut), language, 3)}</span>,
              closing: (
                <span className='font-semibold'>
                  {`${figure(sum((row) => row.closing), language, 3)} ${first?.uomName ?? ''}`.trim()}
                </span>
              ),
            },
          },
        ];
      },
    }),
    [language],
  );
  return (
    <PageContainer data-slot='stock-batch-balance-report'>
      <PageHeader
        title={t('k57b.balance.title')}
        icon={Boxes}
        tone='teal'
        compact
        inlineActions
        actions={
          exporter.can ? (
            <Button variant='secondary' onClick={() => void exporter.start()}>
            <FileSpreadsheet aria-hidden />
            {t('stockReports.common.excel')}
          </Button>
          ) : null
        }
      />
      <div className='flex flex-wrap items-end gap-3'>
        <ReportRange from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />
        <FilterSelect
          label={t('k57b.balance.warehouse')}
          all={t('k57b.balance.allWarehouses')}
          value={warehouse}
          onChange={setWarehouse}
          options={warehouses.rows.map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id }))}
        />
        <FilterSelect
          label={t('k57b.balance.item')}
          all={t('k57b.balance.allItems')}
          value={itemCode}
          onChange={setItemCode}
          options={items.rows.map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id }))}
          wide
        />
        <label className='flex items-center gap-2 text-sm pointer-coarse:min-h-11'>
          <Checkbox checked={hideEmpty} onCheckedChange={(next) => setHideEmpty(next === true)} />
          {t('k57b.balance.hideEmpty')}
        </label>
      </div>
      {report.loading && !data ? null : rows.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{t('k57b.balance.empty')}</p>
      ) : (
        <DataTable
          tableId='stock.reports.batchBalance'
          columns={columns}
          data={rows}
          groups={groups}
          pagination={false}
          showSelectedCount={false}
          getRowId={(row) => `${row.itemCode}/${row.warehouse}/${row.batchNo}`}
          actionsColumnId={null}
          renderCard={reportCard}
        />
      )}
      {data?.showExpiry ? <p className='text-xs text-muted-foreground'>{t('k57b.balance.footnote')}</p> : null}
      {data?.capped ? <p className='text-xs text-muted-foreground'>{t('k57b.balance.capped')}</p> : null}
      {exporter.dialog}
    </PageContainer>
  );
}

export default StockBatchBalancePage;
