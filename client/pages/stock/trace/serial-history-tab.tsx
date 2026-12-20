import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, type ReactElement } from 'react';

import { DataTable } from '#components/data-table';
import type { RecordPageContextValue } from '#components/record-page/context';
import { dayText } from '#lib/day-text';

import { VoucherLink } from './kit.js';
import { reportCard } from './report-card.js';
import { figure } from '../reports/model.js';
import { column, useTraceData } from './kit-data.js';

interface Move {
  readonly date: string | null;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly voucherNumber: string | null;
  readonly warehouseName: string;
  readonly qty: number;
}

/** The "Lịch sử" tab of a serial number (docs/design/kho-ui-k57.md, mục 3): every live move of it, the latest first (`stock/serials/:id/history`). */
export function SerialHistoryTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const id = String(page.bundle.record.id);
  const report = useTraceData<{ readonly moves: readonly Move[] }>(
    `stock/serials/${encodeURIComponent(id)}/history`,
    {},
    true,
  );
  const moves = report.data?.data.moves ?? [];
  const columns = useMemo(
    () => [
      column<Move>('date', t('k57b.serialHistory.at'), (row) => row.date ?? '', {
        cell: (row) => (row.date ? dayText(row.date) : ''),
      }),
      column<Move>('voucher', t('k57b.serialHistory.voucher'), (row) => row.voucherNumber ?? row.voucherId, {
        width: 180,
        cell: (row) => <VoucherLink type={row.voucherType} id={row.voucherId} number={row.voucherNumber} />,
      }),
      // A receipt has only a warehouse it goes to, an issue only the one it leaves; a transfer is two moves, one of each.
      column<Move>('from', t('k57b.serialHistory.from'), (row) => (row.qty < 0 ? row.warehouseName : '')),
      column<Move>('to', t('k57b.serialHistory.to'), (row) => (row.qty > 0 ? row.warehouseName : '')),
      column<Move>('type', t('k57b.serialHistory.note'), (row) => t(`k57b.serialHistory.types.${row.voucherType}`, { defaultValue: '' }), {
        cell: (row) => t(`k57b.serialHistory.types.${row.voucherType}`, { defaultValue: '' }),
      }),
    ],
    [t, language],
  );
  if (report.loading && !report.data) return <div data-slot='serial-history-tab' />;
  if (!moves.length)
    return (
      <p className='text-sm text-muted-foreground' data-slot='serial-history-tab'>
        {t('k57b.serialHistory.empty')}
      </p>
    );
  return (
    <div data-slot='serial-history-tab'>
      <DataTable
        tableId='stock.serial.history'
        columns={columns}
        data={moves}
        showSelectedCount={false}
        getRowId={(row) => `${row.voucherId}/${row.qty}/${row.date ?? ''}`}
        pagination={moves.length > 10}
        actionsColumnId={null}
        renderCard={reportCard}
      />
    </div>
  );
}
