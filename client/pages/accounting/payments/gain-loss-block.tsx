import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useState, type ReactElement } from 'react';

import { RecordRefLink } from '#components/record-ref-link';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';

import { JOURNAL_ROUTE_PATH, filterOf } from './gain-loss-model.js';

interface Journal {
  readonly id: string;
  readonly number: string;
}

/**
 * B17: the exchange gain or loss of an approved foreign currency payment is booked as journals of their own (`exchange-gain-loss.ts`,
 * made right after the approval). This block, on the payment's view, names them as links; when a row has a difference and no journal was
 * made (the server logged a warning), it says so and offers "Chạy lại" (`POST .../exchangeGainLoss`), the call the server keeps for it.
 * A payment with no difference on any row shows nothing.
 */
export function GainLossBlock({
  paymentId,
  number,
  pending,
  canRetry,
  onBooked,
}: {
  readonly paymentId: string;
  readonly number: string;
  /** Reference rows with an exchange difference (`exchangeGainLoss` not zero). */
  readonly pending: number;
  readonly canRetry: boolean;
  readonly onBooked?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const [journals, setJournals] = useState<readonly Journal[]>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();

  const read = useCallback(async () => {
    const answer = await api
      .request<{ data: readonly Record<string, unknown>[] }>({
        path: `documents/journalEntry/records?filter=${encodeURIComponent(filterOf())}&sort=-createdAt&limit=200`,
      })
      .then((got) => got.data)
      .catch(() => []);
    return answer
      .filter(
        (row) =>
          row.status !== 'cancelled' &&
          typeof row.remark === 'string' &&
          row.remark.includes(number),
      )
      .map((row) => ({ id: String(row.id), number: typeof row.number === 'string' ? row.number : '' }));
  }, [api, number]);

  useEffect(() => {
    if (!pending || !number) return undefined;
    let live = true;
    void read().then((found) => {
      if (live) setJournals(found);
    });
    return () => {
      live = false;
    };
  }, [pending, number, read]);

  if (!pending) return null;
  const run = async (): Promise<void> => {
    setBusy(true);
    setFailure(undefined);
    try {
      await api.request({
        path: `accounting/paymentEntries/${paymentId}/exchangeGainLoss`,
        method: 'POST',
      });
      setJournals(await read());
      onBooked?.();
    } catch (error) {
      const code = (
        error as { response?: { data?: { error?: { code?: string } } } }
      ).response?.data?.error?.code;
      setFailure(
        code && t(`docs.errors.${code}`) !== `docs.errors.${code}`
          ? t(`docs.errors.${code}`)
          : t('accounting.payFx.retryFailed'),
      );
    } finally {
      setBusy(false);
    }
  };
  if (journals === undefined) return null;
  return (
    <div data-slot='gain-loss-block' className='grid gap-2'>
      {journals.length ? (
        <p className='text-sm'>
          <span className='text-muted-foreground'>
            {t('accounting.payFx.journals')}{' '}
          </span>
          {journals.map((journal, index) => (
            <span key={journal.id}>
              {index ? ', ' : ''}
              <RecordRefLink
                to={`${JOURNAL_ROUTE_PATH}/${journal.id}`}
                number={journal.number}
                fallback={t('accountingDocument.journal.title')}
              />
            </span>
          ))}
        </p>
      ) : (
        <Alert variant='destructive'>
          <AlertTitle>{t('accounting.payFx.notBooked')}</AlertTitle>
        </Alert>
      )}
      {failure ? (
        <Alert variant='destructive'>
          <AlertTitle>{failure}</AlertTitle>
        </Alert>
      ) : null}
      {canRetry && journals.length < pending ? (
        <div>
          <Button
            type='button'
            variant='outline'
            className='pointer-coarse:min-h-11'
            disabled={busy}
            onClick={() => void run()}
          >
            {t('accounting.payFx.retry')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
