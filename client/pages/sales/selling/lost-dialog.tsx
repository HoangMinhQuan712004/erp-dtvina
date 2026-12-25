import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';
import { CircleX } from 'lucide-react';

import { DocDialog, DocField } from '#components/document-form';
import { Checkbox } from '#components/ui/checkbox';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { LOST_REASONS, QUOTATION_KEY } from './config.js';
import type { LostWords } from './conversation-data.js';
import { MailAvatar } from './mail-avatar.js';
import { mailClock } from './mail-words.js';
import { refusalText } from './refusal-text.js';

/**
 * "Báo mất" of an open quotation (`POST /api/sales/quotations/:id/markLost`): at least one of five reasons and a free
 * note, under what the customer last wrote. The quotation stays approved; the list and the chip say "Mất".
 */
export function LostDialog({
  recordId,
  number,
  words,
  onClose,
  onDone,
}: {
  readonly recordId: string;
  readonly number: string;
  /** The customer's latest words, when they wrote. */
  readonly words?: LostWords | null;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();

  async function save(): Promise<void> {
    const path = `sales/quotations/${encodeURIComponent(recordId)}/markLost`;
    const json = {
      reasons: picked,
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    setBusy(true);
    setFailure(undefined);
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
      setFailure(
        refusalText(error, t, t('sales.screens.quotation.lost.failed')),
      );
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    toaster.show({
      type: 'success',
      title: t('sales.screens.quotation.lost.done', { number }),
    });
    onDone();
  }

  return (
    <DocDialog
      open
      onClose={onClose}
      size='md'
      title={t('sales.screens.quotation.lost.title', { number })}
      busy={busy}
      dirty={picked.length > 0 || Boolean(note)}
      cancelLabel={t('sales.screens.quotation.lost.cancel')}
      primary={{
        label: (
          <>
            <CircleX data-icon='inline-start' />
            {t('sales.screens.quotation.lost.confirm')}
          </>
        ),
        onSelect: () => void save(),
        disabled: picked.length === 0,
        destructive: true,
      }}
    >
      <div className='grid gap-3'>
        {words ? (
          <div
            data-slot='lost-words'
            className='flex items-center gap-3 rounded-xl border border-tone-blue-border bg-tone-blue-surface/50 px-3.5 py-2.5'
          >
            <MailAvatar name={words.name} customer />
            <p className='line-clamp-3 min-w-0 flex-1 text-base break-words'>
              {words.text}
            </p>
            <span className='shrink-0 text-12 text-muted-foreground tabular-nums'>
              {mailClock(words.at)}
            </span>
          </div>
        ) : null}
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        <fieldset>
          <legend className='mb-1.5 text-13 font-medium'>
            {t('sales.screens.quotation.lost.reasons')}
          </legend>
          <div className='grid grid-cols-2 gap-2'>
            {LOST_REASONS.map((reason) => (
              <label
                key={reason}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm font-medium',
                  picked.includes(reason) && 'border-primary bg-primary/8',
                )}
              >
                <Checkbox
                  checked={picked.includes(reason)}
                  onCheckedChange={(on) =>
                    setPicked((held) =>
                      on
                        ? [...held, reason]
                        : held.filter((one) => one !== reason),
                    )
                  }
                />
                {t(`sales.screens.quotation.lost.reason.${reason}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <DocField
          label={t('sales.screens.quotation.lost.note')}
          htmlFor='lost-note'
        >
          <Textarea
            id='lost-note'
            rows={2}
            value={note}
            maxLength={500}
            placeholder={t('sales.screens.quotation.lost.notePlaceholder')}
            onChange={(event) => setNote(event.target.value)}
          />
        </DocField>
      </div>
    </DocDialog>
  );
}
