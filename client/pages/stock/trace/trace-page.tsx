import { useTranslation } from '@nocobase/i18n/client';
import { GitBranch } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { DataTable } from '#components/data-table';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Input } from '#components/ui/input';
import { dayText } from '#lib/day-text';

import { useCatalogRows } from '../catalog-rows.js';
import { figure, useStockBreadcrumb } from '../reports/model.js';
import { ExpiryText, FilterSelect, VoucherLink } from './kit.js';
import { reportCard } from './report-card.js';
import { column, useTraceData } from './kit-data.js';

interface TraceRow {
  readonly date: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly voucherNumber: string | null;
  readonly purpose: string | null;
  readonly entryType: string | null;
  readonly disposal: boolean;
  readonly warehouseName: string;
  readonly qty: number;
  readonly remaining: number;
  readonly supplier: string | null;
  readonly serialNo: string | null;
  readonly step: 'in' | 'out';
}

interface TraceData {
  readonly found: boolean;
  readonly subject?: {
    readonly kind: 'batch' | 'serial';
    readonly itemCode: string;
    readonly itemName: string;
    readonly uom: string | null;
    readonly uomName: string | null;
    readonly itemNumber: string | null;
    readonly batchNo: string | null;
    readonly serialNo: string | null;
    readonly expiryDate: string | null;
    readonly daysLeft: number | null;
  };
  readonly summary?: {
    readonly received: number;
    readonly issued: number;
    readonly remaining: number;
    readonly suppliers: readonly string[];
    readonly warehouses: readonly string[];
  };
  readonly tooMany?: boolean;
  readonly rows?: readonly TraceRow[];
  readonly candidates?: readonly { readonly batchNo: string; readonly qty: number }[];
}

type Direction = 'both' | 'back' | 'forward';

/**
 * Truy vết (docs/design/kho-ui-k57.md, mục 5; mock truy-vet.html; ERPNext `Serial No and Batch Traceability`): from a lot or a serial, back
 * to the vouchers that brought it in and forward to those that took it out, with what is left after each. A trace of more than 500
 * moves is not drawn: the lots that still hold stock are offered instead. The sale to a customer joins when Bán hàng has its delivery note.
 */
export function StockTracePage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  useStockBreadcrumb('k57b.trace.title');
  const [params, setParams] = useSearchParams();
  const [itemCode, setItemCode] = useState(params.get('itemCode') ?? '');
  const [batchNo, setBatchNo] = useState(params.get('batchNo') ?? '');
  const [serialNo, setSerialNo] = useState(params.get('serialNo') ?? '');
  const [direction, setDirection] = useState<Direction>('both');
  const items = useCatalogRows('item');
  const ready = itemCode !== '' && (batchNo.trim() !== '' || serialNo.trim() !== '');
  const report = useTraceData<TraceData>(
    'stock/trace/trace',
    { itemCode, batchNo: batchNo.trim(), serialNo: serialNo.trim(), direction },
    ready,
  );
  const data = ready ? report.data?.data : undefined;
  const choose = (next: { batchNo?: string; serialNo?: string }): void => {
    setBatchNo(next.batchNo ?? '');
    setSerialNo(next.serialNo ?? '');
    setParams(
      { itemCode, ...(next.batchNo ? { batchNo: next.batchNo } : {}), ...(next.serialNo ? { serialNo: next.serialNo } : {}) },
      { replace: true },
    );
  };
  const columns = useMemo(
    () => [
      column<TraceRow>('date', t('k57b.trace.date'), (row) => row.date, { cell: (row) => dayText(row.date) }),
      column<TraceRow>('step', t('k57b.trace.step'), (row) => row.step, {
        cell: (row) =>
          t(
            row.disposal
              ? 'k57b.trace.steps.disposal'
              : `k57b.trace.steps.${row.purpose === 'materialTransfer' ? 'transfer' : row.step}`,
          ),
      }),
      column<TraceRow>('voucher', t('k57b.trace.voucher'), (row) => row.voucherNumber ?? row.voucherId, {
        width: 180,
        cell: (row) => <VoucherLink type={row.voucherType} id={row.voucherId} number={row.voucherNumber} />,
      }),
      column<TraceRow>('warehouse', t('k57b.trace.warehouse'), (row) => row.warehouseName),
      column<TraceRow>('supplier', t('k57b.trace.supplier'), (row) => row.supplier ?? ''),
      column<TraceRow>('qty', t('k57b.trace.qty'), (row) => row.qty, {
        end: true,
        cell: (row) => `${row.qty > 0 ? '+' : ''}${figure(row.qty, language, 3)}`,
      }),
      column<TraceRow>('remaining', t('k57b.trace.remaining'), (row) => row.remaining, {
        end: true,
        cell: (row) => figure(row.remaining, language, 3),
      }),
    ],
    [t, language],
  );
  const subject = data?.subject;
  const summary = data?.summary;
  return (
    <PageContainer data-slot='stock-trace-report'>
      <PageHeader title={t('k57b.trace.title')} icon={GitBranch} tone='teal' compact />
      <div className='flex flex-wrap items-end gap-3'>
        <FilterSelect
          label={t('k57b.trace.item')}
          all={t('k57b.trace.pickItem')}
          value={itemCode}
          onChange={(next) => {
            setItemCode(next);
            choose({});
          }}
          options={items.rows.map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id }))}
          wide
        />
        <label className='flex flex-col gap-1.5 text-13 text-muted-foreground'>
          {t('k57b.trace.batch')}
          <Input
            value={batchNo}
            onChange={(event) => choose({ batchNo: event.target.value })}
            aria-label={t('k57b.trace.batch')}
            className='w-full sm:w-52'
          />
        </label>
        <label className='flex flex-col gap-1.5 text-13 text-muted-foreground'>
          {t('k57b.trace.serial')}
          <Input
            value={serialNo}
            onChange={(event) => choose({ serialNo: event.target.value })}
            aria-label={t('k57b.trace.serial')}
            className='w-full sm:w-52'
          />
        </label>
        <div role='tablist' className='flex gap-2'>
          {(['both', 'back', 'forward'] as const).map((key) => (
            <button
              key={key}
              type='button'
              role='tab'
              aria-selected={direction === key}
              onClick={() => setDirection(key)}
              className={`rounded-md border px-3 py-1.5 text-sm pointer-coarse:min-h-11 ${
                direction === key
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {t(`k57b.trace.directions.${key}`)}
            </button>
          ))}
        </div>
      </div>
      {!ready ? (
        <p className='text-sm text-muted-foreground'>{t('k57b.trace.choose')}</p>
      ) : report.loading && !data ? null : data && !data.found ? (
        <p className='text-sm text-muted-foreground'>{t('k57b.trace.notFound')}</p>
      ) : subject && summary ? (
        <>
          <p className='flex flex-wrap items-center gap-2 text-sm'>
            <span className='font-medium'>
              {subject.kind === 'serial' ? subject.serialNo : subject.batchNo}{' '}
              <span className='text-muted-foreground'>{subject.itemName}</span>
            </span>
            {subject.expiryDate ? (
              <span className='text-muted-foreground'>
                {t('k57b.trace.expiry')} {dayText(subject.expiryDate)}
                {' '}
                <ExpiryText daysLeft={subject.daysLeft} />
              </span>
            ) : null}
          </p>
          <p className='text-sm text-muted-foreground'>
            {t('k57b.trace.summary', {
              received: figure(summary.received, language, 3),
              issued: figure(summary.issued, language, 3),
              remaining: figure(summary.remaining, language, 3),
              unit: subject.uomName ?? '',
            })}
          </p>
          {data?.tooMany ? (
            <div className='flex flex-col gap-2 rounded-md border p-3 text-sm'>
              <p>{t('k57b.trace.tooMany')}</p>
              <div className='flex flex-wrap gap-2'>
                {(data.candidates ?? []).map((lot) => (
                  <button
                    key={lot.batchNo}
                    type='button'
                    onClick={() => choose({ batchNo: lot.batchNo })}
                    className='rounded-md border px-3 py-1.5 hover:bg-muted pointer-coarse:min-h-11'
                  >
                    {lot.batchNo} {figure(lot.qty, language, 3)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <DataTable
              tableId='stock.reports.trace'
              columns={columns}
              data={data?.rows ?? []}
              showSelectedCount={false}
              getRowId={(row) => `${row.voucherId}/${row.step}/${row.qty}/${row.serialNo ?? ''}`}
              pagination={(data?.rows?.length ?? 0) > 10}
              actionsColumnId={null}
              renderCard={reportCard}
            />
          )}
          <p className='text-xs text-muted-foreground'>{t('k57b.trace.salesHook')}</p>
        </>
      ) : null}
    </PageContainer>
  );
}

export default StockTracePage;
