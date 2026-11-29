import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { DocDialog, DocField } from '#components/document-form';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { Textarea } from '#components/ui/textarea';

/** The two letters a person can send from a B13 document: the dunning (`sendLetter`) and the payment request (`sendEmail`). */
export type LetterKind = 'dunning' | 'paymentRequest';

interface Preview {
  readonly recipients: readonly string[];
  readonly subject: string;
  readonly message: string;
  readonly refused: 'notConfigured' | 'switchedOff' | null;
}

const PATHS: Record<LetterKind, { root: string; preview: string; send: string }> =
  {
    dunning: {
      root: 'accounting/dunnings',
      preview: 'letterPreview',
      send: 'sendLetter',
    },
    paymentRequest: {
      root: 'accounting/paymentRequests',
      preview: 'emailPreview',
      send: 'sendEmail',
    },
  };

/**
 * "Gửi thư" of a dunning and "Gửi lại email" of a payment request: the Email dialog of ERPNext (the address, the subject, the
 * message), opened on what the server would send. The preview is the letter itself, written out: the person reads it, changes
 * it if they want, and sends. Nothing leaves until the button is pressed; no channel, or the notice switched off in System
 * settings, is said here and the button stays off.
 */
function LetterDialogBody({
  open,
  onClose,
  kind,
  id,
  number,
  onSent,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly kind: LetterKind;
  readonly id: string;
  /** The document's number, for the dialog's head. */
  readonly number: string;
  readonly onSent?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const paths = PATHS[kind];
  const [state, setState] = useState<
    | { readonly phase: 'loading' }
    | { readonly phase: 'failed'; readonly reason: string }
    | { readonly phase: 'ready'; readonly preview: Preview }
  >({ phase: 'loading' });
  const [recipients, setRecipients] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    void api
      .request<{ data: Preview }>({
        path: `${paths.root}/${encodeURIComponent(id)}/${paths.preview}`,
      })
      .then(({ data }) => {
        if (!live) return;
        setRecipients(data.recipients.join(', '));
        setSubject(data.subject);
        setMessage(data.message);
        setState({ phase: 'ready', preview: data });
      })
      .catch((error: unknown) => {
        if (live)
          setState({
            phase: 'failed',
            reason: (error as { reason?: string } | null)?.reason ?? '',
          });
      });
    return () => {
      live = false;
    };
  }, [api, id, open, paths.preview, paths.root]);

  const preview = state.phase === 'ready' ? state.preview : undefined;
  const refused = preview?.refused ?? null;

  async function send(): Promise<void> {
    setBusy(true);
    setProblem('');
    try {
      const sent = await api.request<{ data: { queued: string[] } }>({
        path: `${paths.root}/${encodeURIComponent(id)}/${paths.send}`,
        method: 'POST',
        json: { recipients, subject, message },
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      toaster.show({
        type: 'success',
        title: t('accounting.letterDialog.sent', {
          count: sent.data.queued.length,
          to: sent.data.queued.join(', '),
        }),
      });
      onSent?.();
      onClose();
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      setProblem(
        t(`docs.errors.${reason}`, {
          defaultValue: t('accounting.letterDialog.failed'),
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='lg'
      kind={t(`accounting.letterDialog.${kind}.kind`, { number })}
      title={t(`accounting.letterDialog.${kind}.title`)}
      note={t('accounting.letterDialog.note')}
      busy={busy}
      dirty={false}
      primary={{
        label: t('accounting.letterDialog.send'),
        onSelect: () => void send(),
        disabled:
          state.phase !== 'ready' || refused !== null || busy || !recipients.trim(),
      }}
    >
      <div className='grid gap-4' data-slot='letter-dialog'>
        {state.phase === 'loading' ? (
          <Skeleton className='h-48 w-full' />
        ) : null}
        {state.phase === 'failed' ? (
          <Alert variant='destructive'>
            <CircleAlert />
            <AlertDescription>
              {t(`docs.errors.${state.reason}`, {
                defaultValue: t('accounting.letterDialog.previewFailed'),
              })}
            </AlertDescription>
          </Alert>
        ) : null}
        {refused ? (
          <Alert data-slot='letter-refused'>
            <CircleAlert />
            <AlertDescription>
              {t(`accounting.letterDialog.refused.${refused}`)}
            </AlertDescription>
          </Alert>
        ) : null}
        {preview ? (
          <>
            <DocField
              name='recipients'
              label={t('accounting.letterDialog.to')}
              required
              htmlFor='letter-to'
              hint={t('accounting.letterDialog.toHint')}
            >
              <Input
                id='letter-to'
                autoComplete='off'
                inputMode='email'
                value={recipients}
                onChange={(event) => setRecipients(event.target.value)}
              />
            </DocField>
            <DocField
              name='subject'
              label={t('accounting.letterDialog.subject')}
              htmlFor='letter-subject'
            >
              <Input
                id='letter-subject'
                autoComplete='off'
                maxLength={255}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              />
            </DocField>
            <DocField
              name='message'
              label={t('accounting.letterDialog.message')}
              htmlFor='letter-message'
              hint={t('accounting.letterDialog.messageHint')}
            >
              <Textarea
                id='letter-message'
                rows={10}
                maxLength={5000}
                className='min-h-48 text-[13px] leading-relaxed'
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </DocField>
          </>
        ) : null}
        {problem ? (
          <Alert variant='destructive' data-slot='letter-problem'>
            <CircleAlert />
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}

/** Mounted only while open, so every opening starts from the loading state with nothing typed. */
export function LetterDialog(
  props: Parameters<typeof LetterDialogBody>[0],
): ReactElement | null {
  return props.open ? <LetterDialogBody {...props} /> : null;
}
