import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { DocDialog, DocField } from '#components/document-form';
import { Input } from '#components/ui/input';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { today } from '../../accounting/invoices/draft.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { RECEIPT_KEY } from '../config.js';
import { numberOf } from '../model.js';

export interface HeldLine {
  readonly lineId: string;
  readonly name: string;
  readonly unit: string;
  readonly qty: number;
}

/** "Ghi đã trả lại người bán": a command on the receipt, no document of its own (mockups/mua-hang, `tra-lai`). */
export function ReturnDialog({
  recordId,
  number,
  supplier,
  lines,
  onClose,
}: {
  readonly recordId: string;
  readonly number: string;
  readonly supplier: string;
  readonly lines: readonly HeldLine[];
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [day, setDay] = useState(today);
  const [slip, setSlip] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const valueOf = (line: HeldLine): string =>
    typed[line.lineId] ?? String(line.qty);
  const sent = lines
    .map((line) => ({ lineId: line.lineId, qty: numberOf(valueOf(line)) }))
    .filter((line) => line.qty > 0);

  async function save(): Promise<void> {
    const path = `purchasing/receipts/${encodeURIComponent(recordId)}/returnToSupplier`;
    const json = {
      returnDate: day,
      ...(slip.trim() ? { slipNumber: slip.trim() } : {}),
      lines: sent,
    };
    setBusy(true);
    setFailure(undefined);
    try {
      const done = await submission.run({ path, json }, (key, signal) =>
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
      if (!done) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      };
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${found.reason ?? ''}`, {
              ...found.metadata,
              defaultValue: t('purchasingScreens.receipt.return.failed'),
            }),
      );
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${RECEIPT_KEY}`] });
    toaster.show({
      type: 'success',
      title: t('purchasingScreens.receipt.return.done', { number }),
    });
    onClose();
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='md'
      kind={t('purchasingScreens.receipt.return.subtitle', {
        supplier,
        number,
      })}
      title={t('purchasingScreens.receipt.return.title')}
      busy={busy}
      dirty={Object.keys(typed).length > 0 || Boolean(slip)}
      primary={{
        label: t('purchasingScreens.receipt.return.confirm'),
        onSelect: () => void save(),
        disabled: !sent.length,
      }}
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'>
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        <table className='w-full border-collapse text-13'>
          <thead>
            <tr className='border-b text-12 text-muted-foreground'>
              <th className='py-1.5 text-left font-medium'>
                {t('purchasingScreens.item')}
              </th>
              <th className='border-l px-2 py-1.5 text-right font-medium'>
                {t('purchasingScreens.receipt.return.holding')}
              </th>
              <th className='border-l py-1.5 pl-2 text-right font-medium'>
                {t('purchasingScreens.receipt.return.now')}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.lineId} className='border-b'>
                <td className='py-1.5 pr-2'>{line.name}</td>
                <td className='border-l px-2 py-1.5 text-right tabular-nums'>
                  {formatAmount(String(line.qty), i18n.language)} {line.unit}
                </td>
                <td className='border-l py-1.5 pl-2'>
                  <NumberCell
                    value={valueOf(line)}
                    onChange={(next) =>
                      setTyped((held) => ({ ...held, [line.lineId]: next }))
                    }
                    unit='number'
                    label={`${t('purchasingScreens.receipt.return.now')} ${line.name}`}
                    className='ml-auto w-24 pointer-coarse:h-11'
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className='grid gap-3 sm:grid-cols-2'>
          <DocField
            label={t('purchasingScreens.receipt.return.date')}
            required
            htmlFor='return-date'
          >
            <DatePicker
              id='return-date'
              label={t('purchasingScreens.receipt.return.date')}
              value={day}
              onChange={setDay}
              clearable={false}
              className='w-full'
            />
          </DocField>
          <DocField
            label={t('purchasingScreens.receipt.return.slip')}
            htmlFor='return-slip'
          >
            <Input
              id='return-slip'
              value={slip}
              maxLength={140}
              onChange={(event) => setSlip(event.target.value)}
              className='pointer-coarse:h-11'
            />
          </DocField>
        </div>
      </div>
    </DocDialog>
  );
}
