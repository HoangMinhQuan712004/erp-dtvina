import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { shownMark } from '#lib/content-mark';
import { DocDialog, DocField } from '#components/document-form';
import { recordPath } from '#components/record-page/model';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { ORDER_KEY } from '../config.js';
import { numberOf, remainingQty } from '../model.js';

export interface CloseLine {
  readonly key: string;
  readonly name: string;
  readonly unit: string;
  readonly qty: unknown;
  readonly receivedQty: unknown;
  readonly rate: unknown;
}

/**
 * "Đóng đơn" says what stops being awaited before it does it (mockups/mua-hang/don-mua.html?s=dong): the undelivered
 * part of each line with its money, and what was received and can still be invoiced.
 */
export function CloseOrderDialog({
  recordId,
  number,
  version,
  lines,
  prices,
  money,
  onClose,
  onDone,
}: {
  readonly recordId: string;
  readonly number: string;
  readonly version: number | undefined;
  readonly lines: readonly CloseLine[];
  readonly prices: boolean;
  readonly money: (value: number) => string;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const figure = (value: number): string =>
    formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language);
  const waiting = lines
    .map((line) => ({
      ...line,
      left: remainingQty(line.qty, line.receivedQty),
    }))
    .filter((line) => line.left > 0);
  const gone = waiting.reduce(
    (sum, line) => sum + line.left * numberOf(line.rate),
    0,
  );
  const received = lines.reduce(
    (sum, line) => sum + numberOf(line.receivedQty) * numberOf(line.rate),
    0,
  );

  async function close(): Promise<void> {
    if (!reason.trim()) {
      setMissing(true);
      return;
    }
    const path = `${recordPath(ORDER_KEY, recordId)}/transitions/close`;
    const json = {
      reason: reason.trim(),
      ...(version === undefined ? {} : { expectVersion: version }),
      mark: shownMark(ORDER_KEY, recordId),
    };
    setBusy(true);
    try {
      const sent = await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      const code = textOf((error as { reason?: unknown } | null)?.reason);
      toaster.show({
        type: 'error',
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${code}`, { ...refusalData(error),
              defaultValue: t('purchasingScreens.order.close.failed'),
            }),
      });
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${ORDER_KEY}`] });
    onDone();
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='lg'
      title={t('purchasingScreens.order.close.title', { number })}
      busy={busy}
      dirty={Boolean(reason)}
      primary={{
        label: t('purchasingScreens.order.close.confirm'),
        onSelect: () => void close(),
      }}
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'>
        <p className='text-sm text-muted-foreground'>
          {t('purchasingScreens.order.close.text')}
        </p>
        {waiting.length ? (
          <table className='w-full border-collapse text-13'>
            <thead>
              <tr className='border-b text-12 text-muted-foreground'>
                <th className='py-1.5 text-left font-medium'>
                  {t('purchasingScreens.order.close.notAwaited')}
                </th>
                <th className='border-l px-2 py-1.5 text-right font-medium'>
                  {t('purchasingScreens.order.qty')}
                </th>
                {prices ? (
                  <th className='border-l py-1.5 pl-2 text-right font-medium'>
                    {t('purchasingScreens.order.net')}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {waiting.map((line) => (
                <tr key={line.key} className='border-b'>
                  <td className='py-1.5 pr-2'>{line.name}</td>
                  <td className='border-l px-2 py-1.5 text-right tabular-nums'>
                    {figure(line.left)} {line.unit}
                  </td>
                  {prices ? (
                    <td className='border-l py-1.5 pl-2 text-right tabular-nums'>
                      {figure(line.left * numberOf(line.rate))}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
            {prices ? (
              <tfoot>
                <tr className='font-semibold'>
                  <td className='py-1.5' colSpan={2}>
                    {t('purchasingScreens.order.close.sum')}
                  </td>
                  <td className='py-1.5 pl-2 text-right tabular-nums'>
                    {money(gone)}
                  </td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        ) : null}
        {prices && received > 0 ? (
          <p className='text-13'>
            {t('purchasingScreens.order.close.stillBilled', {
              amount: money(received),
            })}
          </p>
        ) : null}
        <DocField
          label={t('purchasingScreens.order.close.reason')}
          required
          htmlFor='close-reason'
          error={
            missing && !reason.trim()
              ? t('purchasingScreens.order.close.reasonNeeded')
              : undefined
          }
        >
          <Textarea
            id='close-reason'
            rows={2}
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        </DocField>
      </div>
    </DocDialog>
  );
}
