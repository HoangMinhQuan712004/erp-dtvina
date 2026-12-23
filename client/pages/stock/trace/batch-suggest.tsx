import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { operationKey } from '#lib/server-clock';
import { Button } from '#components/ui/button';
import { useFeatureOff } from '#lib/features';

import type { LineDraft } from '../../catalogs/form-model.js';
import { figure } from '../reports/model.js';
import { useBatchTracked } from '../use-batch-tracked.js';

interface Pick {
  readonly batchNo: string;
  readonly qty: number;
  readonly expiryDate: string | null;
  readonly daysLeft: number | null;
}

interface Suggestion {
  readonly itemCode: string;
  readonly itemName: string;
  readonly uomName: string | null;
  readonly wanted: number;
  readonly picks: readonly Pick[];
  readonly short: number;
  readonly skipped: 'specific' | 'notBatch' | null;
  readonly by: 'expiry' | 'received';
}

const quantity = (text: string | undefined): number => {
  const value = Number((text ?? '').replace(/,/gu, ''));
  return Number.isFinite(value) ? value : 0;
};

/**
 * The box above the lines of an issue (docs/design/kho-ui-k57.md, mục 4; mock lo-han-dung.html `?s=xuat`; ERPNext `get_auto_batch_nos`):
 * for the lines that name no lot it says which lot goes first, the one that expires first. "Dùng đề xuất" puts the lots on the lines (a
 * line that needs two lots is split in two); "Tự chọn lô" closes the box and leaves the lines as they are. It only suggests.
 */
export function BatchSuggestBox({
  rows,
  warehouse,
  itemField,
  qtyField,
  batchField,
  onRows,
}: {
  readonly rows: readonly LineDraft[];
  readonly warehouse: string;
  readonly itemField: string;
  readonly qtyField: string;
  readonly batchField: string;
  readonly onRows: (next: readonly LineDraft[]) => void;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const off = useFeatureOff('batchExpiry');
  const tracked = useBatchTracked(
    rows.map((row) => row.values[itemField] ?? ''),
  );
  const [dismissed, setDismissed] = useState(false);
  const madeRef = useRef(0);
  const [list, setList] = useState<readonly Suggestion[]>([]);
  const open = rows.filter(
    (row) =>
      tracked.has(row.values[itemField] ?? '') &&
      !row.values[batchField] &&
      quantity(row.values[qtyField]) > 0,
  );
  const key = JSON.stringify([
    warehouse,
    open.map((row) => [row.values[itemField], row.values[qtyField]]),
  ]);
  useEffect(() => {
    if (off || !warehouse || open.length === 0) return;
    let live = true;
    const wanted = new Map<string, number>();
    for (const row of open)
      wanted.set(
        row.values[itemField] ?? '',
        (wanted.get(row.values[itemField] ?? '') ?? 0) +
          quantity(row.values[qtyField]),
      );
    const timer = setTimeout(() => {
      void api
        .request<{ data: Suggestion[] }>({
          path: 'stock/batch-expiry/suggest',
          method: 'POST',
          // A suggestion changes nothing, so a key made here for each ask is all the server wants.
          headers: { 'Idempotency-Key': operationKey() },
          json: {
            warehouse,
            lines: [...wanted].map(([itemCode, qty]) => ({ itemCode, qty })),
          },
        })
        .then(({ data }) => live && setList(data))
        .catch(() => live && setList([]));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the lines and the warehouse.
  }, [api, key, off]);
  // What was read for lines that are gone is not shown: with nothing left to name, the box has nothing to say.
  const useful =
    off || !warehouse || open.length === 0
      ? []
      : list.filter((one) => one.picks.length > 0);
  if (off || dismissed || useful.length === 0) return null;
  const apply = (): void => {
    const next: LineDraft[] = [];
    const left = new Map(
      useful.map((one) => [
        one.itemCode,
        one.picks.map((pick) => ({ ...pick })),
      ]),
    );
    for (const row of rows) {
      const picks = left.get(row.values[itemField] ?? '');
      if (
        !picks ||
        row.values[batchField] ||
        quantity(row.values[qtyField]) <= 0
      ) {
        next.push(row);
        continue;
      }
      let need = quantity(row.values[qtyField]);
      let first = true;
      while (need > 1e-9 && picks.length > 0) {
        const pick = picks[0];
        const take = Math.min(need, pick.qty);
        next.push({
          ...row,
          key: first ? row.key : `suggest-${(madeRef.current += 1)}-${row.key}`,
          values: {
            ...row.values,
            [batchField]: pick.batchNo,
            [qtyField]: String(Math.round(take * 1e6) / 1e6),
          },
        });
        first = false;
        need -= take;
        pick.qty -= take;
        if (pick.qty <= 1e-9) picks.shift();
      }
      if (need > 1e-9)
        next.push({
          ...row,
          key: `suggest-${(madeRef.current += 1)}-${row.key}`,
          values: { ...row.values, [qtyField]: String(need) },
        });
    }
    onRows(next);
  };
  const by = useful[0]?.by === 'received' ? 'byReceived' : 'byExpiry';
  return (
    <div
      data-slot='batch-suggest'
      className='mb-3 flex flex-col gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3 text-13'
    >
      {useful.map((one) => {
        const line =
          rows.findIndex((row) => row.values[itemField] === one.itemCode) + 1;
        const unit = one.uomName ? ` ${one.uomName}` : '';
        return (
          <p key={one.itemCode} className='flex items-start gap-2'>
            <Sparkles
              className='mt-0.5 size-4 shrink-0 text-primary'
              aria-hidden
            />
            <span>
              {one.short > 0 ? (
                <span className='text-destructive'>
                  {t('k57b.suggest.short', {
                    line,
                    qty: `${figure(one.short, i18n.language, 3)}${unit}`,
                  })}
                  .{' '}
                </span>
              ) : null}
              {one.picks.length > 1
                ? t('k57b.suggest.split', { line, count: one.picks.length })
                : t('k57b.suggest.one', { line })}
            </span>
          </p>
        );
      })}
      <div className='flex flex-wrap gap-2 pl-6'>
        <Button
          type='button'
          size='sm'
          className='pointer-coarse:h-11'
          onClick={apply}
        >
          {t('k57b.suggest.use')}
        </Button>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          className='pointer-coarse:h-11'
          onClick={() => setDismissed(true)}
        >
          {t('k57b.suggest.own')}
        </Button>
      </div>
      <p className='pl-6 text-12 text-muted-foreground'>
        {t('k57b.suggest.note', { by: t(`k57b.suggest.${by}`) })}
      </p>
    </div>
  );
}
