import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { useFeatureOff } from '#lib/features';

import type { LineDraft } from '../../catalogs/form-model.js';

interface Expired {
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string | null;
  readonly warehouse: string;
  readonly batchNo: string;
  readonly qty: number;
}

/**
 * "Lấy lô hết hạn" on a disposal voucher (ERPNext `get_expired_batch_items`): puts every lot of the warehouse that is past its expiry
 * and still holds stock on the lines, whole. Lots already on a line are not added again.
 */
export function ExpiredLotsButton({
  rows,
  warehouse,
  fields,
  onRows,
}: {
  readonly rows: readonly LineDraft[];
  readonly warehouse: string;
  readonly fields: {
    readonly item: string;
    readonly qty: string;
    readonly batch: string;
    readonly warehouse: string;
    readonly uom: string;
    readonly stockUom: string;
    readonly factor: string;
  };
  readonly onRows: (next: readonly LineDraft[]) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const off = useFeatureOff('batchExpiry');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  if (off) return null;
  const load = async (): Promise<void> => {
    setBusy(true);
    setNote('');
    try {
      const { data } = await api.request<{ data: Expired[] }>({
        path: `stock/batch-expiry/expired?warehouse=${encodeURIComponent(warehouse)}`,
      });
      const have = new Set(
        rows.map((row) => `${row.values[fields.item]}|${row.values[fields.batch]}`),
      );
      const fresh = data.filter((lot) => !have.has(`${lot.itemCode}|${lot.batchNo}`));
      const kept = rows.filter((row) => Boolean(row.values[fields.item]));
      onRows([
        ...kept,
        ...fresh.map(
          (lot, at): LineDraft => ({
            key: `expired-${Date.now()}-${at}`,
            values: {
              [fields.item]: lot.itemCode,
              [fields.batch]: lot.batchNo,
              [fields.qty]: String(lot.qty),
              [fields.warehouse]: warehouse,
              [fields.uom]: lot.uom ?? '',
              [fields.stockUom]: lot.uom ?? '',
              [fields.factor]: '1',
            },
          }),
        ),
      ]);
      setNote(
        data.length === 0
          ? t('k57b.suggest.noneExpired')
          : t('k57b.suggest.added', { count: fresh.length }),
      );
    } catch {
      setNote(t('k57b.suggest.failed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className='flex flex-wrap items-center gap-3'>
      <Button
        type='button'
        size='sm'
        variant='outline'
        disabled={busy || !warehouse}
        className='pointer-coarse:h-11'
        onClick={() => void load()}
      >
        <CalendarClock aria-hidden />
        {t('k57b.suggest.fetchExpired')}
      </Button>
      {!warehouse ? (
        <span className='text-xs text-muted-foreground'>
          {t('k57b.suggest.pickWarehouse')}
        </span>
      ) : note ? (
        <span className='text-xs text-muted-foreground'>{note}</span>
      ) : null}
    </span>
  );
}
