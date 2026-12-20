import { useTranslation } from '@nocobase/i18n/client';
import { useSearchParams } from 'react-router';
import { Hash } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { DataTable } from '#components/data-table';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';

import { useCatalogRows } from '../catalog-rows.js';
import { figure, useStockBreadcrumb } from '../reports/model.js';
import { FilterSelect, VoucherLink } from './kit.js';
import { reportCard } from './report-card.js';
import { column, useTraceData } from './kit-data.js';

interface LedgerRow {
  readonly date: string | null;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly voucherNumber: string | null;
  readonly warehouseName: string;
  readonly serialNo: string;
  readonly batchNo: string | null;
  readonly qty: number;
  readonly rate: number;
  readonly supplier: string | null;
}

interface LedgerData {
  readonly rows: readonly LedgerRow[];
  readonly summary: Readonly<Record<string, number>>;
  readonly capped: boolean;
}

/** Sổ số sê-ri (docs/design/kho-ui-k57.md, mục 3; ERPNext `Serial No Ledger`): every move of the serials of one item, the latest first. */
export function StockSerialLedgerPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  useStockBreadcrumb('k57b.serialLedger.title');
  const [params] = useSearchParams();
  const [itemCode, setItemCode] = useState(params.get('itemCode') ?? '');
  const [warehouse, setWarehouse] = useState('');
  const [serialNo, setSerialNo] = useState('');
  const items = useCatalogRows('item');
  const warehouses = useCatalogRows('warehouse');
  const report = useTraceData<LedgerData>(
    'stock/trace/serial-ledger',
    { itemCode, warehouse, serialNo: serialNo.trim() },
    itemCode !== '',
  );
  const data = itemCode ? report.data?.data : undefined;
  const columns = useMemo(
    () => [
      column<LedgerRow>('date', t('k57b.serialLedger.date'), (row) => row.date ?? '', {
        cell: (row) => (row.date ? dayText(row.date) : ''),
      }),
      column<LedgerRow>('serial', t('k57b.serialLedger.serial'), (row) => row.serialNo),
      column<LedgerRow>('warehouse', t('k57b.serialLedger.warehouse'), (row) => row.warehouseName),
      column<LedgerRow>('batch', t('k57b.serialLedger.batch'), (row) => row.batchNo ?? ''),
      column<LedgerRow>('voucher', t('k57b.serialLedger.voucher'), (row) => row.voucherNumber ?? row.voucherId, {
        width: 180,
        cell: (row) => <VoucherLink type={row.voucherType} id={row.voucherId} number={row.voucherNumber} />,
      }),
      column<LedgerRow>('supplier', t('k57b.serialLedger.supplier'), (row) => row.supplier ?? ''),
      column<LedgerRow>('in', t('k57b.serialLedger.in'), (row) => (row.qty > 0 ? row.qty : ''), {
        end: true,
        width: 70,
        cell: (row) => (row.qty > 0 ? figure(row.qty, language, 3) : ''),
      }),
      column<LedgerRow>('out', t('k57b.serialLedger.out'), (row) => (row.qty < 0 ? -row.qty : ''), {
        end: true,
        width: 70,
        cell: (row) => (row.qty < 0 ? figure(-row.qty, language, 3) : ''),
      }),
      column<LedgerRow>('rate', t('k57b.serialLedger.rate'), (row) => row.rate, {
        end: true,
        cell: (row) => figure(row.rate, language, 0),
      }),
    ],
    [t, language],
  );
  return (
    <PageContainer data-slot='stock-serial-ledger-report'>
      <PageHeader title={t('k57b.serialLedger.title')} icon={Hash} tone='teal' compact />
      <div className='flex flex-wrap items-end gap-3'>
        <FilterSelect
          label={t('k57b.serialLedger.item')}
          all={t('k57b.serialLedger.pickItem')}
          value={itemCode}
          onChange={setItemCode}
          options={items.rows.map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id }))}
          wide
        />
        <FilterSelect
          label={t('k57b.serialLedger.warehouse')}
          all={t('k57b.serialLedger.allWarehouses')}
          value={warehouse}
          onChange={setWarehouse}
          options={warehouses.rows.map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id }))}
        />
        <Input
          type='search'
          value={serialNo}
          onChange={(event) => setSerialNo(event.target.value)}
          aria-label={t('k57b.serialLedger.search')}
          placeholder={t('k57b.serialLedger.search')}
          className='w-full sm:w-64'
        />
      </div>
      {data ? (
        <p className='text-sm text-muted-foreground'>
          {t('k57b.serialLedger.summary', {
            total: data.summary.total ?? 0,
            active: data.summary.Active ?? 0,
            delivered: (data.summary.Delivered ?? 0) + (data.summary.Consumed ?? 0),
          })}
        </p>
      ) : null}
      {!itemCode ? (
        <p className='text-sm text-muted-foreground'>{t('k57b.serialLedger.choose')}</p>
      ) : report.loading && !data ? null : (data?.rows.length ?? 0) === 0 ? (
        <p className='text-sm text-muted-foreground'>{t('k57b.serialLedger.empty')}</p>
      ) : (
        <DataTable
          tableId='stock.reports.serialLedger'
          columns={columns}
          data={data?.rows ?? []}
          showSelectedCount={false}
          getRowId={(row) => `${row.voucherId}/${row.serialNo}/${row.qty}`}
          pagination={(data?.rows.length ?? 0) > 10}
          actionsColumnId={null}
          renderCard={reportCard}
        />
      )}
      {data?.capped ? <p className='text-xs text-muted-foreground'>{t('k57b.serialLedger.capped')}</p> : null}
    </PageContainer>
  );
}

export default StockSerialLedgerPage;
