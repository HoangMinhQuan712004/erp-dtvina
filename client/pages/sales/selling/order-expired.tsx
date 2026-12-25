import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { DocDialog, DocField } from '#components/document-form';
import { recordPath } from '#components/record-page/model';
import { settleSubmission } from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { announceDataChange } from '#hooks/use-data-changes';

import { today } from '../../accounting/invoices/draft.js';

import { QUOTATION_KEY } from './config.js';
import { refusalText } from './refusal-text.js';

/**
 * "Đặt đơn bán" on a quotation past its last day (the server refuses the order only at "Xác nhận"): who may edit the
 * quotation moves the day here and goes on to the order; anybody else is told who has to.
 */
export function ExpiredOrderDialog({
  recordId,
  number,
  since,
  canChange,
  onClose,
  onDone,
}: {
  readonly recordId: string;
  readonly number: string;
  readonly since: string;
  readonly canChange: boolean;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const dating = useSubmission();
  const [validTill, setValidTill] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.expiredOrder.${key}`, options);
  const early = validTill !== '' && validTill < today();

  async function save(): Promise<void> {
    const path = recordPath(QUOTATION_KEY, recordId);
    const json = { values: { validTill }, mark: 'keep' };
    setBusy(true);
    setFailure(undefined);
    try {
      const sent = await dating.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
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
      settleSubmission(dating, error);
      setFailure(refusalText(error, t, word('failed')));
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    onDone();
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='md'
      title={word('title', { number })}
      busy={busy}
      dirty={validTill !== ''}
      primary={
        canChange
          ? {
              label: word('confirm'),
              onSelect: () => void save(),
              disabled: validTill === '' || early,
            }
          : { label: word('close'), onSelect: onClose }
      }
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'>
        <p className='text-sm text-muted-foreground'>
          {word(canChange ? 'text' : 'ask', { date: dayText(since) })}
        </p>
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        {canChange ? (
          <DocField label={word('newDate')}>
            <DatePicker
              label={word('newDate')}
              value={validTill}
              disabled={busy}
              onChange={setValidTill}
            />
            {early ? (
              <p className='text-13 text-destructive'>{word('early')}</p>
            ) : null}
          </DocField>
        ) : null}
      </div>
    </DocDialog>
  );
}
