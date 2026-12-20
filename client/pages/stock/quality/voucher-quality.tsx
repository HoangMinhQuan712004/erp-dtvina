import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';
import { QUALITY_PATH } from './config.js';
import {
  newInspectionHref,
  type VoucherQuality,
} from './voucher-hook.js';
import { ResultText } from './result-text.js';

/** The "Kiểm chất lượng" cell of a row (mock chat-luong.html `nhan`): the check and its result, or the way to make one. */
export function QualityCell({
  quality,
  index,
  canCreate,
}: {
  readonly quality: VoucherQuality;
  readonly index: number;
  readonly canCreate: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const row = quality.state.rows.find((item) => item.index === index);
  if (!row || !row.required)
    return (
      <span className='text-muted-foreground'>
        {row?.inspection
          ? ''
          : t('stockQuality.voucher.notNeeded')}
      </span>
    );
  if (row.inspection)
    return (
      <span className='flex min-w-0 flex-wrap items-center gap-x-2'>
        <Link
          to={`${QUALITY_PATH}/${encodeURIComponent(row.inspection.id)}`}
          className='font-medium tabular-nums text-primary hover:underline'
        >
          {row.inspection.number}
        </Link>
        {row.inspection.docStatus === 'approved' ? (
          <ResultText value={row.inspection.result ?? ''} />
        ) : (
          <span className='text-tone-amber-foreground'>
            {t('stockQuality.voucher.notApproved')}
          </span>
        )}
      </span>
    );
  return (
    <span className='flex min-w-0 flex-wrap items-center gap-x-2'>
      <span className='text-tone-amber-foreground'>
        {t('stockQuality.voucher.notChecked')}
      </span>
      {canCreate ? (
        <Link
          to={newInspectionHref(quality, row)}
          className='inline-flex items-center gap-1 text-primary hover:underline pointer-coarse:min-h-11'
        >
          <Plus className='size-3.5' aria-hidden />
          {t('stockQuality.voucher.make')}
        </Link>
      ) : null}
    </span>
  );
}

/**
 * The box above the lines when the rows are held back (mock `nhan-chan`: red, approval is stopped; `nhan-canh-bao`: amber, it only
 * warns). Each held row is named with what is wrong and, for a draft, a button that drops the row from the voucher.
 */
export function QualityBanner({
  quality,
  names,
  onDrop,
}: {
  readonly quality: VoucherQuality;
  /** The row's name as the voucher shows it. */
  readonly names: (index: number) => string;
  readonly onDrop?: (index: number) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  // A row dropped from the draft stops being held at once; the saved state is read again when the voucher is saved (the indexes then change).
  const [dropped, setDropped] = useState<{ state: unknown; rows: readonly number[] }>({ state: quality.state, rows: [] });
  const gone = dropped.state === quality.state ? dropped.rows : [];
  const held = quality.state.rows.filter(
    (row) => row.required && row.problems.length && !gone.includes(row.index),
  );
  if (!held.length) return null;
  const blocks = held.some((row) => row.problems.some((problem) => problem.blocks));
  return (
    <div
      role='alert'
      data-slot='quality-banner'
      data-blocks={blocks ? 'true' : 'false'}
      className={
        blocks
          ? 'flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5'
          : 'flex items-start gap-3 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2.5'
      }
    >
      <CircleAlert
        className={
          blocks
            ? 'mt-0.5 size-4 shrink-0 text-destructive'
            : 'mt-0.5 size-4 shrink-0 text-(--status-warning)'
        }
        aria-hidden
      />
      <div className='min-w-0 flex-1 text-13'>
        <p className='font-semibold'>
          {t(
            blocks
              ? 'stockQuality.voucher.blocked'
              : 'stockQuality.voucher.warned',
            { count: held.length },
          )}
        </p>
        <ul className='mt-1 grid gap-1.5'>
          {held.map((row) => {
            const kind = row.problems[0]?.kind ?? 'required';
            return (
              <li key={row.lineId} className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                <span className='min-w-0 break-words'>
                  {t(`stockQuality.voucher.problems.${kind}`, {
                    row: row.index + 1,
                    item: names(row.index - gone.filter((at) => at < row.index).length) || row.itemName || row.itemCode,
                    inspection: row.inspection?.number ?? '',
                  })}
                </span>
                {row.recent && row.recent.rejected > 0 ? (
                  <span className='text-muted-foreground'>
                    {t('stockQuality.voucher.recent', {
                      rejected: row.recent.rejected,
                      total: row.recent.total,
                      parameters: row.recent.parameters.join(', '),
                    })}
                  </span>
                ) : null}
                {onDrop ? (
                  <Button
                    type='button'
                    variant='secondary'
                    size='sm'
                    className='pointer-coarse:h-11'
                    onClick={() => {
                      setDropped({ state: quality.state, rows: [...gone, row.index] });
                      // The draft has lost the rows dropped before, so this one now sits earlier.
                      onDrop(row.index - gone.filter((at) => at < row.index).length);
                    }}
                  >
                    {t('stockQuality.voucher.drop', { row: row.index + 1 })}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
