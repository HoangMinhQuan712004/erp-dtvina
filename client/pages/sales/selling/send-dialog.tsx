import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Download, Paperclip, TriangleAlert } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DocDialog, DocField } from '#components/document-form';
import { saveStream } from '#components/excel/model';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { QUOTATION_KEY } from './config.js';

/** What `GET /api/sales/quotations/:id/mail` answers. */
interface MailView {
  readonly number: string;
  readonly customer: string;
  readonly contact: string;
  readonly customerEmail: string;
  /** The contact's email written on the quotation; empty when none. */
  readonly contactEmail: string;
  readonly subject: string;
  readonly message: string;
  readonly mail: 'notConfigured' | 'switchedOff' | null;
  readonly replyTo: string | null;
}

const base = (id: string): string => `sales/quotations/${encodeURIComponent(id)}`;

/**
 * "Gửi khách" of an open quotation: whom (the customer's email and others written here), the subject and the words, filled in and
 * editable. The server checks every address, prints the PDF of the default template, sends it from the shared mailbox with the
 * sender as Reply-To and writes the trail. With the mail not set up or switched off the box says so and still gives the PDF.
 */
interface DialogProps {
  readonly recordId: string;
  readonly number: string;
  readonly onClose: () => void;
  readonly onDone: () => void;
}

export function SendQuotationDialog(props: DialogProps): ReactElement {
  const { t } = useTranslation();
  const read = useListData<{ data: MailView }>(`${base(props.recordId)}/mail`);
  const view = read.data?.data;
  // The form starts from what the server answered, so it is drawn once that is here.
  if (view) return <SendForm {...props} view={view} />;
  return (
    <DocDialog
      open
      onClose={props.onClose}
      size='md'
      title={t('sales.screens.quotation.send.title', { number: props.number })}
      primary={{ label: t('sales.screens.quotation.send.submit'), onSelect: () => undefined, disabled: true }}
    >
      <div className='px-4 py-6 text-sm text-muted-foreground sm:px-(--overlay-pad)'>
        {t('common.loading', { defaultValue: '…' })}
      </div>
    </DocDialog>
  );
}

function SendForm({
  recordId,
  number,
  view,
  onClose,
  onDone,
}: DialogProps & { readonly view: MailView }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [useCustomer, setUseCustomer] = useState(Boolean(view.customerEmail));
  // The contact's address is ticked too, unless it is the company's own (one line then, not two).
  const sameEmail =
    view.contactEmail !== '' &&
    view.contactEmail.toLowerCase() === view.customerEmail.trim().toLowerCase();
  const contactOwn = view.contactEmail !== '' && !sameEmail;
  const [useContact, setUseContact] = useState(contactOwn);
  const [other, setOther] = useState('');
  const [subject, setSubject] = useState(view.subject);
  const [message, setMessage] = useState(view.message);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();

  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.send.${key}`, options);
  const addresses = [
    ...(useContact && contactOwn ? [view.contactEmail] : []),
    ...(useCustomer && view.customerEmail ? [view.customerEmail] : []),
    ...other.split(/[,;\s]+/u).filter(Boolean),
  ];
  const locked = view.mail;

  const download = async (): Promise<void> => {
    try {
      await saveStream(
        await api.stream({ path: `${base(recordId)}/pdf` }),
        `${number}.pdf`,
      );
    } catch {
      toaster.show({ type: 'error', title: word('pdfFailed') });
    }
  };

  const send = async (): Promise<void> => {
    const path = `${base(recordId)}/send`;
    const json = {
      to: addresses,
      ...(subject.trim() ? { subject: subject.trim() } : {}),
      ...(message.trim() ? { message: message.trim() } : {}),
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
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${found?.reason ?? ''}`, {
              ...found?.metadata,
              defaultValue: word('failed'),
            }),
      );
      setBusy(false);
      return;
    }
    announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    toaster.show({ type: 'success', title: word('done', { number }) });
    onDone();
  };

  return (
    <DocDialog
      open
      onClose={onClose}
      size='md'
      title={word('title', { number })}
      busy={busy}
      dirty={other !== '' || subject !== view.subject || message !== view.message}
      note={
        <span className='flex items-center gap-1.5 text-13 text-muted-foreground'>
          <Paperclip aria-hidden className='size-3.5 shrink-0' />
          {word('attached', { name: number })}
        </span>
      }
      primary={
        locked
          ? { label: word('pdf'), onSelect: () => void download() }
          : {
              label: word('submit'),
              onSelect: () => void send(),
              disabled: addresses.length === 0,
            }
      }
    >
      <div className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)' data-slot='quotation-send'>
        <p className='text-sm text-muted-foreground'>{word('hint')}</p>
        {locked ? (
          <p
            role='alert'
            className='flex items-start gap-2 text-13 text-tone-amber-foreground'
          >
            <TriangleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
            {t(
              locked === 'switchedOff'
                ? 'docs.errors.SALES_MAIL_SWITCHED_OFF'
                : 'docs.errors.SALES_MAIL_NOT_CONFIGURED',
            )}
          </p>
        ) : null}
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        <fieldset className='grid gap-1'>
          <legend className='mb-1 text-13 font-medium'>{word('to')}</legend>
          {contactOwn ? (
            <label className='flex min-h-11 items-center gap-3 py-1 text-sm'>
              <Checkbox
                checked={useContact}
                onCheckedChange={(on) => setUseContact(on === true)}
              />
              <span className='min-w-0 flex-1'>
                <span className='block font-medium break-words'>
                  {view.contact || word('contactLabel')}
                </span>
                <span className='block text-13 break-all text-muted-foreground'>
                  {view.contactEmail}
                </span>
              </span>
            </label>
          ) : null}
          <label className='flex min-h-11 items-center gap-3 py-1 text-sm'>
            <Checkbox
              checked={useCustomer && Boolean(view.customerEmail)}
              disabled={!view.customerEmail}
              onCheckedChange={(on) => setUseCustomer(on === true)}
            />
            <span className='min-w-0 flex-1'>
              <span className='block font-medium break-words'>
                {view.customer}
              </span>
              <span className='block text-13 break-all text-muted-foreground'>
                {view.customerEmail || word('noCustomerEmail')}
              </span>
              {view.contact ? (
                <span className='block text-13 text-muted-foreground'>
                  {word('contactOf', { name: view.contact })}
                </span>
              ) : null}
            </span>
          </label>
        </fieldset>
        <DocField label={word('other')} htmlFor='quotation-send-other' hint={word('otherHint')}>
          <Input
            id='quotation-send-other'
            type='text'
            inputMode='email'
            autoComplete='off'
            maxLength={600}
            value={other}
            onChange={(event) => setOther(event.target.value)}
          />
        </DocField>
        <DocField label={word('subject')} htmlFor='quotation-send-subject'>
          <Input
            id='quotation-send-subject'
            maxLength={255}
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </DocField>
        <DocField label={word('message')} htmlFor='quotation-send-message'>
          <Textarea
            id='quotation-send-message'
            rows={5}
            maxLength={10_000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </DocField>
        <p className='text-13 text-muted-foreground'>
          {view.replyTo
            ? word('replyTo', { email: view.replyTo })
            : word('noReplyTo')}
        </p>
        {!locked ? (
          <div>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='-ml-2 pointer-coarse:h-11'
              onClick={() => void download()}
            >
              <Download data-icon='inline-start' />
              {word('pdf')}
            </Button>
          </div>
        ) : null}
      </div>
    </DocDialog>
  );
}
