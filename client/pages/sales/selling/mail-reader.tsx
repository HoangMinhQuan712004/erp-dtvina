import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ClipboardList,
  CircleAlert,
  CircleCheck,
  Loader2,
  Mail,
  Paperclip,
  Reply,
  Send,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { useMediaQuery } from '#components/list-detail/layout';
import { FormDialog } from '#components/overlay';
import { useOverlayClose } from '#components/overlay/overlay-context';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

import { QUOTATION_KEY } from './config.js';
import { MailSign } from './mail-card.js';
import {
  mailClock,
  mailDay,
  mailShortDay,
  type QuotationMail,
} from './mail-words.js';
import { saveBlob, useSentFile } from './send-helpers.js';
import { FileRow, FileViewer, PreviewPane } from './send-preview.js';

/** What `GET /api/sales/quotations/:id/mails/:mailId` answers. */
interface MailContent {
  readonly priced: boolean;
  readonly subject: string | null;
  readonly body: string | null;
  /** The whole letter of an answer, when `body` cut the earlier one or the signature. */
  readonly full?: string | null;
  readonly fileName: string | null;
  readonly attachments: readonly {
    readonly index: number;
    readonly name: string;
    readonly size: number;
    readonly kept: boolean;
  }[];
}

/** What "Gửi lại" hands to the box that sends. */
export interface MailAgain {
  readonly to: readonly string[];
  readonly subject: string | null;
  readonly message: string | null;
  /** The letter did not arrive: the cursor goes to the address. */
  readonly focusTo: boolean;
}

/** The same frame as the box that sends ("Gửi khách"): two columns from here. */
const WIDE = '(min-width: 900px)';

export interface MailReaderProps {
  readonly recordId: string;
  readonly number: string;
  readonly mails: readonly QuotationMail[];
  readonly selected: string;
  readonly onSelect: (id: string) => void;
  readonly onClose: () => void;
  /** Absent: the person may not send it again (no right, expired, lost). */
  readonly onResend?: (again: MailAgain) => void;
  /** Absent: the quotation is not ordered from, or the person may not. */
  readonly onOrder?: () => void;
  /** Whether the person is sent prices: without them there is no file and no words. */
  readonly priced: boolean;
  /** "42.103.800 đ, 3 mặt hàng", under the file's name on a phone. */
  readonly summary: string;
}

export default function MailReader(
  props: MailReaderProps,
): ReactElement | null {
  const { mails, selected, priced } = props;
  const wide = useMediaQuery(WIDE);
  const mail = mails.find((one) => one.id === selected) ?? mails[0];
  const file = useSentFileOf(props.recordId, mail, priced);
  const [viewing, setViewing] = useState(false);
  if (!mail) return null;
  const name = `${props.number}.pdf`;
  return (
    <FormDialog
      open
      onClose={props.onClose}
      header={null}
      footer={null}
      initialFocus={false}
      bodyClassName='p-0 sm:px-0 gap-0 overflow-hidden'
      className={cn(
        'max-sm:h-[92dvh] max-sm:max-h-none max-sm:pt-3',
        'sm:h-[min(692px,calc(100dvh-2rem))] sm:max-h-none',
        wide && priced
          ? 'sm:max-w-[min(1080px,calc(100vw-2rem))]'
          : 'sm:max-w-[min(38rem,calc(100vw-2rem))]',
      )}
    >
      <div
        data-slot='quotation-mail-reader'
        className={cn(
          'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)]',
          wide && priced && 'grid-cols-[min(470px,45%)_minmax(0,1fr)]',
        )}
      >
        {wide && priced ? (
          <PreviewPane
            file={file}
            name={name}
            onZoom={() => setViewing(true)}
          />
        ) : null}
        <Letter
          {...props}
          mail={mail}
          wide={wide}
          file={file}
          onView={() => setViewing(true)}
        />
      </div>
      <FileViewer
        file={file}
        name={name}
        open={viewing}
        onClose={() => setViewing(false)}
      />
    </FormDialog>
  );
}

/** The very file the customer received with this letter; none without prices. */
function useSentFileOf(
  recordId: string,
  mail: QuotationMail | undefined,
  priced: boolean,
) {
  const path = `sales/quotations/${encodeURIComponent(recordId)}/mails/${encodeURIComponent(mail?.id ?? '')}/pdf`;
  return useSentFile(priced && mail ? path : undefined, 0);
}

function Row({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='flex min-h-9 shrink-0 items-center gap-2.5 border-b px-3.5 py-1.5'>
      <span className='w-[66px] shrink-0 text-13 text-muted-foreground max-sm:text-14'>
        {label}
      </span>
      <div className='min-w-0 flex-1 break-words'>{children}</div>
    </div>
  );
}

function Letter({
  recordId,
  number,
  mails,
  mail,
  onSelect,
  onResend,
  onOrder,
  priced,
  summary,
  wide,
  file,
  onView,
}: MailReaderProps & {
  readonly mail: QuotationMail;
  readonly wide: boolean;
  readonly file: ReturnType<typeof useSentFile>;
  readonly onView: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const { requestClose } = useOverlayClose();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.mail.${key}`, options);
  const base = `sales/quotations/${encodeURIComponent(recordId)}/mails/${encodeURIComponent(mail.id)}`;
  const read = useListData<{ data: MailContent }>(base);
  const content = read.data?.data;
  // The letter shown whole, by its id: another letter starts short again.
  const [wholeOf, setWholeOf] = useState<string | null>(null);
  const whole = wholeOf === mail.id;
  const incoming = mail.direction === 'in';
  // Read by somebody for the first time: the card and the list stop showing it as new.
  const marked = useRef(new Set<string>());
  useEffect(() => {
    if (!mail.unread || marked.current.has(mail.id)) return;
    marked.current.add(mail.id);
    void api
      .request({ path: `${base}/read`, method: 'POST' })
      .then(() =>
        announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] }),
      )
      .catch(() => marked.current.delete(mail.id));
  }, [api, base, mail.id, mail.unread]);

  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabs.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [mail.id]);

  const bothWays = mails.some((one) => one.direction === 'in');
  const sentMoment = { time: mailClock(mail.at), day: mailDay(mail.at) };
  const reason =
    mail.error && mail.address
      ? word(`errors.${mail.error}`, { email: mail.address })
      : '';
  const person = (
    <>
      {mail.name ? <b className='mr-2 font-semibold'>{mail.name}</b> : null}
      <span
        className={cn(
          'break-all text-muted-foreground max-sm:block',
          !mail.name && 'text-foreground',
        )}
      >
        {mail.address}
      </span>
    </>
  );
  const resend =
    !incoming && onResend && mail.address && mail.status !== 'sending' ? (
      <Button
        type='button'
        variant={mail.status === 'failed' ? 'default' : 'outline'}
        className={cn(
          'h-[38px] px-4 max-sm:h-[50px] max-sm:flex-1 max-sm:rounded-xl max-sm:text-base pointer-coarse:min-h-11',
          mail.status !== 'failed' && 'text-primary',
        )}
        disabled={priced && !content}
        onClick={() =>
          onResend({
            to: [mail.address],
            subject: content?.subject ?? null,
            message: content?.body ?? null,
            focusTo: mail.status === 'failed',
          })
        }
      >
        <Send data-icon='inline-start' />
        {word('again')}
      </Button>
    ) : null;
  const order =
    incoming && mail.status !== 'auto' && onOrder ? (
      <Button
        type='button'
        className='h-[38px] px-4 max-sm:h-[50px] max-sm:flex-1 max-sm:rounded-xl max-sm:text-base pointer-coarse:min-h-11'
        onClick={onOrder}
      >
        <ClipboardList data-icon='inline-start' />
        {t('sales.screens.quotation.makeOrder')}
      </Button>
    ) : null;
  const foot = !priced
    ? ''
    : incoming
      ? mail.senderName && mail.replyTo
        ? word('alsoInEmail', { name: mail.senderName })
        : ''
      : mail.replyTo
        ? word('replyTo', { email: mail.replyTo })
        : word('replyCompany');

  return (
    <div className='flex min-h-0 min-w-0 flex-col'>
      <div className='flex h-14 shrink-0 items-center pr-14 pl-4 sm:pl-[22px] sm:pointer-coarse:h-[72px]'>
        <DialogTitle className='text-[17px] font-semibold tracking-tight max-sm:text-[19px]'>
          {word(bothWays ? 'titleBoth' : 'title')}
        </DialogTitle>
      </div>
      {mails.length > 1 ? (
        <div
          ref={tabs}
          role='tablist'
          className='mx-4 flex shrink-0 gap-5 overflow-x-auto overflow-y-hidden border-b max-sm:gap-3.5 sm:mx-[22px]'
        >
          {mails.map((one) => (
            <button
              key={one.id}
              type='button'
              role='tab'
              aria-selected={one.id === mail.id}
              className={cn(
                'flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 border-transparent px-px pt-1.5 pb-2 text-13 font-medium whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11',
                one.id === mail.id &&
                  'border-primary font-semibold text-foreground',
                one.unread && 'font-semibold text-foreground',
              )}
              onClick={() => onSelect(one.id)}
            >
              <MailSign mail={one} className='size-3.5 shrink-0' />
              {one.direction === 'in'
                ? word(one.status === 'auto' ? 'autoReplied' : 'replied', {
                    moment: `${mailClock(one.at)}, ${mailShortDay(one.at)}`,
                  })
                : `${mailClock(one.at)}, ${mailShortDay(one.at)}`}
            </button>
          ))}
        </div>
      ) : null}
      <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3 pb-3.5 sm:px-[22px]'>
        {incoming ? null : mail.status === 'failed' ? (
          <div
            role='alert'
            className='flex shrink-0 items-center gap-2.5 rounded-lg border border-destructive/35 bg-destructive/8 px-3 py-2 text-destructive'
          >
            <CircleAlert aria-hidden className='size-[18px] shrink-0' />
            <span className='min-w-0'>
              <b className='block font-semibold'>{word('notArrived')}</b>
              <small className='block text-13 break-words'>{reason}</small>
            </span>
          </div>
        ) : mail.status === 'sending' ? (
          <div
            role='status'
            className='flex shrink-0 items-center gap-2.5 rounded-lg border bg-muted px-3 py-2'
          >
            <Loader2
              aria-hidden
              className='size-[18px] shrink-0 animate-spin'
            />
            <b className='font-semibold'>{word('sending')}</b>
          </div>
        ) : (
          <div
            role='status'
            className='flex shrink-0 items-center gap-2.5 rounded-lg border border-tone-green-border bg-tone-green-surface px-3 py-2 text-tone-green-foreground'
          >
            <CircleCheck aria-hidden className='size-[18px] shrink-0' />
            <b className='font-semibold'>{word('sentOn', sentMoment)}</b>
          </div>
        )}
        {!wide && priced ? (
          <FileRow
            file={file}
            name={`${number}.pdf`}
            summary={summary}
            onView={onView}
          />
        ) : null}
        <div className='flex min-h-72 flex-1 flex-col overflow-hidden rounded-xl border max-sm:min-h-0 max-sm:shrink-0 max-sm:flex-none'>
          {!priced ? null : incoming ? (
            <>
              <Row label={word('from')}>{person}</Row>
              <Row label={word('when')}>
                <b className='font-semibold'>{`${mailClock(mail.at)}, ${mailDay(mail.at)}`}</b>
              </Row>
            </>
          ) : (
            <>
              <Row label={word('sender')}>
                <b className='font-semibold'>{mail.senderName}</b>
              </Row>
              <Row label={t('sales.screens.quotation.send.to')}>{person}</Row>
              {content?.subject ? (
                <Row label={t('sales.screens.quotation.send.subject')}>
                  <b className='font-semibold'>{content.subject}</b>
                </Row>
              ) : null}
            </>
          )}
          {!content ? (
            <div className='flex flex-1 items-center justify-center p-6 text-13 text-muted-foreground'>
              {read.error ? (
                <Button
                  type='button'
                  variant='outline'
                  onClick={() => read.reload()}
                >
                  {t('sales.screens.quotation.send.retry')}
                </Button>
              ) : (
                <Loader2 aria-hidden className='size-5 animate-spin' />
              )}
            </div>
          ) : content.priced ? (
            <>
              <div
                data-slot='mail-body'
                lang={i18n.language}
                className='min-h-0 flex-1 overflow-y-auto px-3.5 py-3 leading-normal break-words whitespace-pre-wrap max-sm:overflow-visible'
              >
                {whole ? content.full : content.body}
                {content.full && !whole ? (
                  <button
                    type='button'
                    className='mt-3 block cursor-pointer text-13 font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
                    onClick={() => setWholeOf(mail.id)}
                  >
                    {word('whole')}
                  </button>
                ) : null}
              </div>
              {content.attachments.length ? (
                <ul className='flex shrink-0 flex-wrap gap-2 px-3.5 pb-3.5'>
                  {content.attachments.map((one) => (
                    <li key={one.index}>
                      {one.kept ? (
                        <button
                          type='button'
                          className='flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-13 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
                          onClick={() => {
                            void api
                              .stream({ path: `${base}/files/${one.index}` })
                              .then((stream) => new Response(stream).blob())
                              .then((blob) => saveBlob(blob, one.name));
                          }}
                        >
                          <Paperclip aria-hidden className='size-3.5' />
                          <span className='max-w-56 truncate'>{one.name}</span>
                          <small className='font-normal text-muted-foreground'>
                            {sizeText(one.size)}
                          </small>
                        </button>
                      ) : (
                        <span className='flex min-h-9 items-center gap-2 rounded-lg border border-dashed px-3 text-13 text-muted-foreground'>
                          <Paperclip aria-hidden className='size-3.5' />
                          <span className='max-w-56 truncate'>{one.name}</span>
                          <small>{word('seeInEmail')}</small>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className='p-6 text-center text-13 text-muted-foreground'>
              {word('noPrices')}
            </p>
          )}
        </div>
      </div>
      <div className='flex shrink-0 items-center gap-2 border-t px-4 py-3 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-[18px]'>
        <p className='flex min-w-0 flex-1 items-center gap-1.5 pl-1 text-[12.5px] text-muted-foreground max-sm:hidden'>
          {foot ? (
            <>
              {incoming ? (
                <Mail aria-hidden className='size-3.5 shrink-0' />
              ) : (
                <Reply aria-hidden className='size-3.5 shrink-0' />
              )}
              <span className='min-w-0 break-words'>{foot}</span>
            </>
          ) : null}
        </p>
        <Button
          type='button'
          variant={order || resend ? 'ghost' : 'outline'}
          className={cn(
            'h-[38px] px-4 text-muted-foreground pointer-coarse:h-11',
            (order || resend) && 'max-sm:hidden',
            !(order || resend) &&
              'max-sm:h-[50px] max-sm:flex-1 max-sm:rounded-xl',
          )}
          onClick={requestClose}
        >
          {t('actions.close')}
        </Button>
        {resend}
        {order}
      </div>
    </div>
  );
}

const sizeText = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
