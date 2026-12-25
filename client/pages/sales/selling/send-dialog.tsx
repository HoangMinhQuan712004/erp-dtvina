import { createUuid, useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClockAlert, Download, Loader2, Mailbox, Send } from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { useMediaQuery } from '#components/list-detail/layout';
import { FormDialog } from '#components/overlay';
import { useOverlayClose } from '#components/overlay/overlay-context';
import { recordPath } from '#components/record-page/model';
import { initialsOf } from '#components/short-form/left';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { DialogTitle } from '#components/ui/dialog';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { QUOTATION_KEY } from './config.js';
import type { MailAgain } from './mail-reader.js';
import { addressList, isAddress, saveBlob, useSentFile, type SentFile } from './send-helpers.js';
import { FileRow, FileViewer, PreviewPane } from './send-preview.js';
import { AddressField } from './send-to.js';

/** What `GET /api/sales/quotations/:id/mail` answers. */
interface MailView {
  readonly customer: string;
  readonly customerId: string;
  readonly contact: string;
  readonly contactPhone: string;
  readonly customerEmail: string;
  /** The contact's email written on the quotation; empty when none. */
  readonly contactEmail: string;
  /** Where the customer last wrote from; empty before any answer. */
  readonly answeredFrom?: string;
  readonly subject: string;
  readonly message: string;
  readonly mail: 'notConfigured' | 'switchedOff' | null;
  readonly replyTo: string | null;
  readonly validTill: string | null;
  readonly expired: { readonly since: string; readonly days: number } | null;
  readonly canChangeValidTill: boolean;
  readonly canSaveEmail: boolean;
  readonly total: string | null;
  readonly items: number;
}

/** Two columns from here; narrower, the file is one row above the letter. */
const WIDE = '(min-width: 900px)';

const base = (id: string): string => `sales/quotations/${encodeURIComponent(id)}`;

interface DialogProps {
  readonly recordId: string;
  readonly number: string;
  readonly onClose: () => void;
  readonly onDone: () => void;
  /** "Gửi lại": the box opens filled with a letter already sent. */
  readonly again?: MailAgain;
}

/**
 * "Gửi khách" (mock `mau-gui-bao-gia`): on the left the PDF the customer receives, on the right the letter, every part of it
 * editable at once. The server checks each address, prints the PDF, sends it from the shared mailbox with the sender as
 * Reply-To and writes the trail. With no mailbox, or email switched off, the box says so and gives the PDF.
 */
export function SendQuotationDialog(props: DialogProps): ReactElement {
  const { t } = useTranslation();
  const wide = useMediaQuery(WIDE);
  const read = useListData<{ data: MailView }>(`${base(props.recordId)}/mail`, { keepPreviousData: true });
  const [version, setVersion] = useState(0);
  const file = useSentFile(`${base(props.recordId)}/pdf`, version);
  const [viewing, setViewing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const view = read.data?.data;
  const name = `${props.number}.pdf`;
  usePhoneKeyboard();

  return (
    <FormDialog
      open
      onClose={props.onClose}
      dirty={dirty}
      busy={busy}
      header={null}
      footer={null}
      // The cursor goes to the address field itself when there is none yet.
      initialFocus={false}
      bodyClassName='p-0 sm:px-0 gap-0 overflow-hidden'
      className={cn(
        'max-sm:bottom-[var(--send-keyboard,0px)] max-sm:h-[min(92dvh,var(--send-visible,92dvh))] max-sm:max-h-none max-sm:pt-3',
        'sm:h-[min(692px,calc(100dvh-2rem))] sm:max-h-none',
        wide ? 'sm:max-w-[min(1080px,calc(100vw-2rem))]' : 'sm:max-w-[min(38rem,calc(100vw-2rem))]',
      )}
    >
      <div
        data-slot='quotation-send'
        className={cn('grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)]', wide && 'grid-cols-[min(470px,45%)_minmax(0,1fr)]')}
      >
        {wide ? <PreviewPane file={file} name={name} onZoom={() => setViewing(true)} /> : null}
        {view ? (
          <Letter
            {...props}
            view={view}
            wide={wide}
            file={file}
            busy={busy}
            setBusy={setBusy}
            setDirty={setDirty}
            onView={() => setViewing(true)}
            onDateChanged={() => {
              read.reload();
              setVersion((n) => n + 1);
            }}
          />
        ) : (
          <div className='flex min-h-0 flex-col'>
            <Head />
            <div className='flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-13 text-muted-foreground'>
              {read.error ? (
                <>
                  <p role='alert'>{t('sales.screens.quotation.send.loadFailed')}</p>
                  <Button type='button' variant='outline' className='pointer-coarse:h-11' onClick={() => read.reload()}>
                    {t('sales.screens.quotation.send.retry')}
                  </Button>
                </>
              ) : (
                <Loader2 aria-hidden className='size-5 animate-spin' />
              )}
            </div>
          </div>
        )}
      </div>
      <FileViewer file={file} name={name} open={viewing} onClose={() => setViewing(false)} />
    </FormDialog>
  );
}

/** A phone's keyboard covers the bottom of the page: the sheet stands on top of it, so "Gửi email" stays in sight. */
function usePhoneKeyboard(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const root = document.documentElement.style;
    const read = (): void => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      // Less than this is a browser bar moving, not a keyboard.
      if (covered < 100) {
        root.removeProperty('--send-keyboard');
        root.removeProperty('--send-visible');
      } else {
        root.setProperty('--send-keyboard', `${covered}px`);
        root.setProperty('--send-visible', `${viewport.height - 8}px`);
      }
    };
    read();
    viewport.addEventListener('resize', read);
    viewport.addEventListener('scroll', read);
    return () => {
      viewport.removeEventListener('resize', read);
      viewport.removeEventListener('scroll', read);
      root.removeProperty('--send-keyboard');
      root.removeProperty('--send-visible');
    };
  }, []);
}

function Head(): ReactElement {
  const { t } = useTranslation();
  return (
    // On a touch screen the × is larger and lower: the title stands level with it.
    <div className='flex h-14 shrink-0 items-center pr-14 pl-4 sm:pl-[22px] sm:pointer-coarse:h-[72px]'>
      <DialogTitle className='text-[17px] font-semibold tracking-tight max-sm:text-[19px]'>
        {t('sales.screens.quotation.send.title')}
      </DialogTitle>
    </div>
  );
}

function SaveTick({ checked, onChange, label }: { readonly checked: boolean; readonly onChange: (on: boolean) => void; readonly label: ReactNode }): ReactElement {
  return (
    <label className='flex min-h-7 cursor-pointer items-center gap-2 text-13 whitespace-nowrap pointer-coarse:min-h-11'>
      <Checkbox checked={checked} onCheckedChange={(on) => onChange(on === true)} />
      {label}
    </label>
  );
}

function Letter({
  recordId,
  number,
  view,
  wide,
  file,
  busy,
  setBusy,
  setDirty,
  onView,
  onDateChanged,
  onDone,
  again,
}: DialogProps & {
  readonly view: MailView;
  readonly wide: boolean;
  readonly file: SentFile;
  readonly busy: boolean;
  readonly setBusy: (busy: boolean) => void;
  readonly setDirty: (dirty: boolean) => void;
  readonly onView: () => void;
  readonly onDateChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const dating = useSubmission();
  const admin = useCan({ resource: { type: 'settings', id: 'notification.settings' }, action: 'read' }).can;
  const { requestClose } = useOverlayClose();
  const first = useMemo(
    () =>
      again
        ? addressList(...again.to)
        : view.answeredFrom
          ? addressList(view.answeredFrom)
          : addressList(view.contactEmail, view.customerEmail),
    [again, view.answeredFrom, view.contactEmail, view.customerEmail],
  );
  const [to, setTo] = useState<string[]>(first);
  const [typed, setTyped] = useState('');
  // `null`: untouched, so a new last day brings the new words.
  const [subject, setSubject] = useState<string | null>(again?.subject ?? null);
  const [message, setMessage] = useState<string | null>(again?.message ?? null);
  const [keep, setKeep] = useState<boolean>();
  const [picking, setPicking] = useState(false);
  const [failure, setFailure] = useState<string>();

  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.send.${key}`, options);
  const addresses = addressList(...to, typed);
  const profile = addressList(view.customerEmail);
  const known = new Set(profile.map((one) => one.toLowerCase()));
  const fresh = addresses.filter((one) => isAddress(one) && !known.has(one.toLowerCase()));
  const offerKeep = view.canSaveEmail && fresh.length > 0;
  // Ticked by itself only for a customer with no address yet; an address it has is never written over.
  const keeping = offerKeep && (keep ?? profile.length === 0);
  const locked = view.mail;
  const ready = !view.expired && addresses.length > 0 && addresses.every(isAddress);

  const dirty =
    typed !== '' ||
    to.join() !== first.join() ||
    (subject !== null && subject !== (again?.subject ?? view.subject)) ||
    (message !== null && message !== (again?.message ?? view.message));
  useEffect(() => setDirty(dirty), [dirty, setDirty]);

  const reasonOf = (error: unknown, fallback: string): string => {
    const found = error as { reason?: string; metadata?: Record<string, unknown> } | null;
    return isPendingSubmission(error)
      ? t(PENDING_SUBMISSION_MESSAGE)
      : t(`docs.errors.${found?.reason ?? ''}`, { ...found?.metadata, defaultValue: fallback });
  };

  const changeDate = async (validTill: string): Promise<void> => {
    if (!validTill) return;
    const path = recordPath(QUOTATION_KEY, recordId);
    const json = { values: { validTill }, mark: 'keep' };
    setBusy(true);
    setFailure(undefined);
    try {
      const done = await dating.run({ path, json }, (key, signal) =>
        api.request({ path, method: 'PATCH', json, headers: { 'Idempotency-Key': key }, signal }).then(() => true),
      );
      if (done) {
        announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
        setPicking(false);
        onDateChanged();
      }
    } catch (error) {
      settleSubmission(dating, error);
      setFailure(reasonOf(error, word('dateFailed')));
    }
    setBusy(false);
  };

  /** Keeps the new address on the customer, after the letter left, on the customer's own road (rights and trail). */
  const keepAddress = async (): Promise<void> => {
    try {
      await api.request({
        path: recordPath('customer', view.customerId),
        method: 'PATCH',
        json: {
          values: { email: [...profile, ...fresh].join(', ') },
          mark: 'keep',
        },
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      announceDataChange({ scopes: ['documents/customer'] });
    } catch {
      toaster.show({ type: 'error', title: word('saveFailed') });
    }
  };

  const send = async (): Promise<void> => {
    const path = `${base(recordId)}/send`;
    const words = (subject ?? view.subject).replace(/\s+/gu, ' ').trim();
    const text = (message ?? view.message).trim();
    const json = {
      to: addresses,
      ...(words ? { subject: words } : {}),
      ...(text ? { message: text } : {}),
    };
    setBusy(true);
    setFailure(undefined);
    try {
      const sent = await submission.run({ path, json }, (key, signal) =>
        api.request({ path, method: 'POST', json, headers: { 'Idempotency-Key': key }, signal }).then(() => true),
      );
      if (!sent) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      setFailure(reasonOf(error, word('failed')));
      setBusy(false);
      return;
    }
    if (keeping) await keepAddress();
    announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    toaster.show({ type: 'success', title: word('done', { number }) });
    setBusy(false);
    onDone();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!locked && ready && !busy) void send();
  };

  // Vietnamese writes a day and month "08/12"; the browser's own answer for those two alone is "08-12".
  const day = (value: string): string =>
    i18n.language.startsWith('vi')
      ? `${value.slice(8, 10)}/${value.slice(5, 7)}`
      : new Intl.DateTimeFormat(i18n.language, { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(
          new Date(`${value}T00:00:00Z`),
        );
  const late = view.expired ? (
    <div
      data-slot='send-expired'
      role='status'
      className='flex shrink-0 items-center gap-2 rounded-lg border border-tone-amber-border bg-tone-amber-surface px-3 py-2 text-13 font-medium text-tone-amber-foreground max-sm:order-2'
    >
      <ClockAlert aria-hidden className='size-4 shrink-0' />
      <span className='min-w-0 flex-1'>{word('expired', { date: day(view.expired.since), count: view.expired.days })}</span>
      {view.canChangeValidTill ? (
        picking ? (
          <DatePicker
            label={word('newDate')}
            value=''
            clearable={false}
            disabled={busy}
            className='w-36 shrink-0 text-foreground'
            onChange={(value) => void changeDate(value)}
          />
        ) : (
          <button
            type='button'
            className='shrink-0 cursor-pointer font-semibold underline underline-offset-4 pointer-coarse:min-h-11 pointer-coarse:min-w-11'
            onClick={() => setPicking(true)}
          >
            {word('changeDate')}
          </button>
        )
      ) : null}
    </div>
  ) : null;

  const contact = [view.contact, view.contactPhone].filter(Boolean).join(', ');

  return (
    <div className='flex min-h-0 min-w-0 flex-col' onKeyDown={onKeyDown}>
      <Head />
      <div data-slot='send-body' className='flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-0.5 pb-3.5 sm:px-[22px]'>
        {late}
        <div className='flex shrink-0 items-center gap-3 max-sm:order-1'>
          <span aria-hidden className='grid size-10 shrink-0 place-items-center rounded-xl bg-tone-green-surface text-13 font-bold text-tone-green-foreground'>
            {initialsOf(view.customer)}
          </span>
          <div className='min-w-0'>
            <b className='block text-[14.5px] font-semibold break-words max-sm:text-base'>{view.customer}</b>
            {contact ? <small className='block text-13 text-muted-foreground'>{contact}</small> : null}
          </div>
        </div>
        {/* Below the card and the date line on a phone, whose order is 1 and 2. */}
        {wide ? null : (
          <div className='shrink-0 max-sm:order-3'>
            <FileRow
              file={file}
              name={`${number}.pdf`}
              summary={[view.total, word('items', { count: view.items })].filter(Boolean).join(', ')}
              onView={onView}
            />
          </div>
        )}
        {failure ? (
          <p role='alert' className='shrink-0 text-13 text-destructive max-sm:order-3'>
            {failure}
          </p>
        ) : null}
        {locked ? (
          <div className='flex flex-1 shrink-0 flex-col items-center justify-center gap-2 px-6 pb-5 text-center max-sm:order-4 max-sm:py-6'>
            <span className='mb-1.5 grid size-14 place-items-center rounded-2xl bg-muted text-muted-foreground'>
              <Mailbox aria-hidden className='size-6' />
            </span>
            <b className='text-[15px] font-semibold'>{word(locked === 'switchedOff' ? 'offTitle' : 'noMailTitle')}</b>
            <p className='text-13 text-muted-foreground'>{word(locked === 'switchedOff' ? 'offText' : 'noMailText')}</p>
            {locked === 'notConfigured' && admin ? (
              <p className='text-13 text-muted-foreground'>{word('noMailWhere')}</p>
            ) : null}
          </div>
        ) : (
          <div
            data-slot='send-letter'
            className='flex min-h-72 flex-1 flex-col overflow-hidden rounded-xl border max-sm:order-4 max-sm:h-80 max-sm:flex-none'
          >
            <AddressField
              addresses={to}
              typed={typed}
              onChange={setTo}
              onTyping={setTyped}
              focus={first.length === 0 || again?.focusTo === true}
              placeholder={word(profile.length ? 'toPlaceholder' : 'noCustomerEmail')}
            >
              {offerKeep && wide ? <SaveTick checked={keeping} onChange={setKeep} label={word('save')} /> : null}
            </AddressField>
            <div className='flex min-h-[42px] shrink-0 items-center gap-2.5 border-b px-3.5 py-1'>
              <label htmlFor='quotation-send-subject' className='w-[54px] shrink-0 text-13 text-muted-foreground'>
                {word('subject')}
              </label>
              <textarea
                id='quotation-send-subject'
                rows={1}
                maxLength={255}
                value={subject ?? view.subject}
                className='field-sizing-content min-w-0 flex-1 resize-none bg-transparent py-1 leading-snug font-semibold outline-none'
                onChange={(event) => setSubject(event.target.value.replace(/\n/gu, ' '))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) event.preventDefault();
                }}
              />
            </div>
            <textarea
              aria-label={word('message')}
              maxLength={10_000}
              value={message ?? view.message}
              className='min-h-0 w-full flex-1 resize-none bg-transparent px-3.5 py-3 leading-normal outline-none'
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
        )}
        {!locked && offerKeep && !wide ? (
          <div className='shrink-0 max-sm:order-5'>
            <SaveTick checked={keeping} onChange={setKeep} label={word('saveLong')} />
          </div>
        ) : null}
      </div>
      <div
        data-slot='send-foot'
        className='flex shrink-0 items-center gap-2 border-t px-4 py-3 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-[18px]'
      >
        <p className='min-w-0 flex-1 pl-1 text-[12.5px] text-muted-foreground max-sm:hidden'>
          {locked ? null : word(view.replyTo ? 'replyYours' : 'replyCompany')}
        </p>
        <Button type='button' variant='ghost' className='h-[38px] px-4 text-muted-foreground max-sm:hidden pointer-coarse:h-11' disabled={busy} onClick={requestClose}>
          {word('cancel')}
        </Button>
        <Button
          type='button'
          className='h-[38px] px-4 max-sm:h-[50px] max-sm:flex-1 max-sm:rounded-xl max-sm:text-base pointer-coarse:min-h-11'
          disabled={busy || (locked ? !file.blob : !ready)}
          onClick={() => {
            if (!locked) void send();
            else if (file.blob) saveBlob(file.blob, `${number}.pdf`);
          }}
        >
          {busy ? (
            <Loader2 data-icon='inline-start' className='animate-spin' />
          ) : locked ? (
            <Download data-icon='inline-start' />
          ) : (
            <Send data-icon='inline-start' />
          )}
          {locked ? word('download') : word('submit')}
        </Button>
      </div>
    </div>
  );
}
