import { useTranslation } from '@nocobase/i18n/client';
import { CheckIcon, CircleAlertIcon, LoaderCircleIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

import { WizardFrame } from './frame.js';

/** The parts of the setup the person sees, in the order the server applies them (the part `location` makes nothing yet). */
const VISIBLE_PARTS = ['declare', 'features', 'masters', 'choices'] as const;


/** The reasons a person can act on, in words of their own (`companySetup.loading.errorCodes`); any other shows the server's sentence. */
const KNOWN_ERRORS: readonly string[] = [
  'ACCOUNTING_COMPANY_VAT_DIRECT_NEEDS_TAX_GROUPS',
  'SETUP_VAT_DIRECT_UNAVAILABLE',
];

export interface PartView {
  readonly key: string;
  readonly state: 'done' | 'waiting' | 'failed';
  readonly error?: { readonly code: string; readonly message: string };
}

type RowState = 'ok' | 'run' | 'bad' | 'wait';

/**
 * The loading screen: a tick for each part that is done, a spinner on the one running, the reason on the one that failed and
 * "Nạp tiếp" to go on. What is done stays done.
 */
export function LoadingStep({
  parts,
  sending,
  regime,
  booksHidden = false,
  notice,
  onRetry,
  onEdit,
}: {
  readonly parts: readonly PartView[];
  readonly sending: boolean;
  /** `tt133` or `tt99`: named beside the part that loads the chart. */
  readonly regime: string | null;
  /** Kế toán is off: the first part is only the company's details. */
  readonly booksHidden?: boolean;
  readonly notice: string | undefined;
  readonly onRetry: () => void;
  /** Goes back to the answers to change them (a part stopped on one of them). */
  readonly onEdit?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const byKey = new Map(parts.map((part) => [part.key, part]));
  // The first part not done is the one running while a request is out.
  const runningKey = sending
    ? VISIBLE_PARTS.find((key) => byKey.get(key)?.state !== 'done')
    : undefined;
  const rows = VISIBLE_PARTS.map((key) => {
    const part = byKey.get(key);
    let state: RowState = 'wait';
    if (part?.state === 'done') state = 'ok';
    else if (part?.state === 'failed' && !sending) state = 'bad';
    else if (key === runningKey) state = 'run';
    return { key, state, error: part?.error };
  });
  const done = rows.filter((row) => row.state === 'ok').length;
  const failed = !sending && rows.some((row) => row.state !== 'ok');
  const left = rows.length - done;
  return (
    <WizardFrame at={3} labelledBy='company-setup-loading'>
      <div className='mx-auto grid max-w-[34rem] gap-4 pt-8'>
        <div>
          <h1
            id='company-setup-loading'
            className='font-heading text-xl font-semibold tracking-tight'
          >
            {failed
              ? t('companySetup.loading.failed', { count: left })
              : t('companySetup.loading.running')}
          </h1>
          <p className='mt-1 text-sm text-muted-foreground'>
            {failed
              ? t('companySetup.loading.failedHint')
              : t('companySetup.loading.runningHint')}
          </p>
        </div>
        <div
          role='progressbar'
          aria-valuemin={0}
          aria-valuemax={rows.length}
          aria-valuenow={done}
          className='h-1.5 overflow-hidden rounded-full bg-muted'
        >
          <div
            className='h-full bg-primary transition-[width]'
            style={{ width: `${(done / rows.length) * 100}%` }}
          />
        </div>
        <ul className='divide-y divide-border overflow-hidden rounded-xl border border-border bg-card'>
          {rows.map((row) => (
            <li
              key={row.key}
              data-state={row.state}
              className='flex min-h-10 items-center gap-3 px-4 py-2 text-13'
            >
              <span aria-hidden className='flex size-4 shrink-0 items-center justify-center'>
                {row.state === 'ok' ? (
                  <CheckIcon className='size-4 text-primary' />
                ) : row.state === 'run' ? (
                  <LoaderCircleIcon className='size-4 animate-spin text-primary' />
                ) : row.state === 'bad' ? (
                  <CircleAlertIcon className='size-4 text-destructive' />
                ) : null}
              </span>
              <span className={cn('flex-1', row.state === 'wait' && 'text-muted-foreground')}>
                {t(
                  `companySetup.loading.parts.${row.key === 'declare' && booksHidden ? 'declareNoBooks' : row.key}`,
                )}
              </span>
              <span
                className={cn(
                  'text-xs text-muted-foreground',
                  row.state === 'bad' && 'text-destructive',
                )}
              >
                {row.state === 'bad'
                  ? row.error && KNOWN_ERRORS.includes(row.error.code)
                    ? t(`companySetup.loading.errorCodes.${row.error.code}`)
                    : (row.error?.message ?? '')
                  : row.state === 'ok' && row.key === 'declare' && regime
                    ? t(`companySetup.loading.regimes.${regime === 'tt99' ? 'tt99' : 'tt133'}`)
                    : ''}
              </span>
            </li>
          ))}
        </ul>
        {notice ? (
          <p role='alert' className='text-13 text-destructive'>
            {notice}
          </p>
        ) : null}
        {failed ? (
          <div className='flex justify-end gap-2'>
            {onEdit ? (
              <Button type='button' variant='outline' disabled={sending} onClick={onEdit}>
                {t('companySetup.loading.edit')}
              </Button>
            ) : null}
            <PendingButton
              type='button'
              busy={sending}
              pendingLabel={t('companySetup.loading.running')}
              onClick={onRetry}
            >
              {t('companySetup.loading.retry')}
            </PendingButton>
          </div>
        ) : null}
      </div>
    </WizardFrame>
  );
}
