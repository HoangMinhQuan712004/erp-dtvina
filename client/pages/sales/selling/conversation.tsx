import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronDown,
  CircleAlert,
  CircleX,
  ClipboardList,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useMoney } from '../../purchasing/shared-hooks.js';
import { ORDER_KEY, QUOTATION_KEY } from './config.js';
import {
  base,
  type Conversation,
  type Letter,
  type MailContent,
  type LostWords,
} from './conversation-data.js';
import { MailAvatar } from './mail-avatar.js';
import { mailClock, mailDay, mailShortDay } from './mail-words.js';
import ReplyBox, { type PendingReply } from './reply-box.js';
import { saveBlob, useSentFile } from './send-helpers.js';
import type { MailAgain } from './mail-reader.js';

const FileViewer = lazy(async () => ({
  default: (await import('./send-preview.js')).FileViewer,
}));

export interface ConversationProps {
  readonly quotationId: string;
  readonly data: Conversation;
  readonly reload: () => void;
  /** The letter the person came for: opened besides the newest. */
  readonly asked?: string | undefined;
  readonly onOrder?: (() => void) | undefined;
  readonly onLost?: ((words: LostWords | null) => void) | undefined;
  /** "Báo giá lại"; absent when the person may not make a quotation. */
  readonly onRequote?: (() => void) | undefined;
  /** "Gửi lại" of a letter with the quotation's file; absent when the person may not send it again. */
  readonly onResend?: ((again: MailAgain) => void) | undefined;
  /** Shows the file of this letter beside the conversation; absent, it opens over the screen. */
  readonly onShowFile?: ((letterId: string) => void) | undefined;
  /** Above the first letter (the file's row of a phone). */
  readonly head?: ReactNode;
  /** Under the box to answer. */
  readonly foot?: ReactNode;
  readonly className?: string;
  readonly scrollClassName?: string;
  /** The band at the bottom: the box and `foot`. */
  readonly footClassName?: string;
}

const sizeText = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Past this many letters the middle ones fold into one line. */
const FOLD_OVER = 5;

/** Letters oldest first, the box to answer under them. */
export default function ConversationView({
  quotationId,
  data,
  reload,
  asked,
  onOrder,
  onLost,
  onRequote,
  onResend,
  onShowFile,
  head,
  foot,
  className,
  scrollClassName,
  footClassName,
}: ConversationProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.chat.${key}`, options);
  const canOrder = useDocumentCan(ORDER_KEY, 'create').can;
  const orderingOff = useFeatureOff('salesOrdering');
  const { letters } = data;
  const last = letters[letters.length - 1];
  const answered = letters.findLast((one) => one.status === 'received');

  // Opened by the person: the newest letter is, and the one asked for, until a line is pressed.
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({});
  const isOpen = (letter: Letter): boolean =>
    toggled[letter.id] ?? (letter.id === last?.id || letter.id === asked);
  const [unfolded, setUnfolded] = useState(false);
  const folded = new Set(
    !unfolded && letters.length > FOLD_OVER
      ? letters
          .slice(1, -2)
          .filter((one) => one.id !== answered?.id && one.id !== asked)
          .map((one) => one.id)
      : [],
  );

  // Read by somebody for the first time: the quotation and the list stop showing it as new.
  const newest = letters.findLast((one) => one.unread)?.id;
  const marked = useRef<string>(undefined);
  useEffect(() => {
    if (!newest || marked.current === newest) return;
    marked.current = newest;
    void api
      .request({
        path: `${base(quotationId)}/mails/${encodeURIComponent(newest)}/read`,
        method: 'POST',
      })
      .then(() =>
        announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] }),
      )
      .catch(() => {
        marked.current = undefined;
      });
  }, [api, quotationId, newest]);

  // The answer on its way, shown until the read brings it.
  const [pending, setPending] = useState<
    (PendingReply & { readonly after: number }) | null
  >(null);
  const waiting = pending && letters.length <= pending.after ? pending : null;
  const [restore, setRestore] = useState<{ at: number; text: string } | null>(
    null,
  );

  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [last?.id, waiting?.text]);

  const [viewing, setViewing] = useState<string>();
  const showFile = onShowFile ?? setViewing;

  const actions =
    data.can.order && canOrder && !orderingOff && onOrder ? (
      <Button
        type='button'
        variant='outline'
        size='lg'
        className='!border-border !px-4 !text-foreground max-sm:!px-2.5 max-sm:!gap-1 pointer-coarse:h-11'
        onClick={onOrder}
      >
        <ClipboardList data-icon='inline-start' className='text-primary' />
        {t('sales.screens.quotation.makeOrder')}
      </Button>
    ) : null;
  const requote =
    data.can.requote && onRequote ? (
      <Button
        type='button'
        variant='outline'
        size='lg'
        className='!border-border !px-4 !text-foreground max-sm:!px-2.5 max-sm:!gap-1 pointer-coarse:h-11'
        onClick={onRequote}
      >
        <RefreshCw data-icon='inline-start' className='text-primary' />
        {t('sales.screens.quotation.requote.menu')}
      </Button>
    ) : null;
  const lose =
    data.can.lose && onLost ? (
      <Button
        type='button'
        variant='outline'
        size='lg'
        className='!border-border !px-4 !text-foreground max-sm:!px-2.5 max-sm:!gap-1 pointer-coarse:h-11'
        onClick={() =>
          onLost(
            answered?.line
              ? {
                  text: answered.line,
                  name: answered.name ?? answered.address,
                  at: answered.at,
                }
              : null,
          )
        }
      >
        <CircleX data-icon='inline-start' className='text-destructive' />
        {t('sales.screens.quotation.lost.menu')}
      </Button>
    ) : null;

  // How many letters a fold line stands for: each gap counts its own.
  const runFrom = (start: number): number => {
    let end = start;
    while (folded.has(letters[end]?.id ?? '')) end += 1;
    return end - start;
  };

  return (
    <div
      data-slot='quotation-conversation'
      className={cn('flex min-h-0 flex-1 flex-col gap-2.5', className)}
    >
      <div
        ref={scroller}
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto',
          scrollClassName,
        )}
      >
        {head}
        {letters.map((letter, index) => {
          if (folded.has(letter.id))
            return folded.has(letters[index - 1]?.id ?? '') ? null : (
              <button
                key={letter.id}
                type='button'
                className='min-h-9 shrink-0 cursor-pointer rounded-lg border border-dashed text-13 font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
                onClick={() => setUnfolded(true)}
              >
                {word('earlier', { count: runFrom(index) })}
              </button>
            );
          return (
            <div key={letter.id} className='flex shrink-0 flex-col gap-2'>
              <LetterCard
                quotationId={quotationId}
                data={data}
                letter={letter}
                open={isOpen(letter)}
                onToggle={() => {
                  setToggled((held) => ({
                    ...held,
                    [letter.id]: !isOpen(letter),
                  }));
                  if (letter.kind === 'quotation') onShowFile?.(letter.id);
                }}
                onShowFile={showFile}
                onResend={onResend}
                onAgain={(text) => setRestore({ at: Date.now(), text })}
              />
              {letter.id === answered?.id && (actions || requote || lose) ? (
                <div
                  data-slot='mail-actions'
                  className='flex flex-wrap gap-2 pb-0.5'
                >
                  {actions}
                  {requote}
                  {lose}
                </div>
              ) : null}
            </div>
          );
        })}
        {waiting ? (
          <div
            role='status'
            className='flex shrink-0 items-start gap-2.5 rounded-xl border px-3.5 py-2.5'
          >
            <Loader2
              aria-hidden
              className='mt-1 size-4 shrink-0 animate-spin'
            />
            <span className='min-w-0'>
              <b className='block text-13 font-semibold'>{word('sending')}</b>
              <span className='block break-words whitespace-pre-wrap'>
                {waiting.text}
              </span>
              {waiting.files ? (
                <span className='flex items-center gap-1 text-13 text-muted-foreground'>
                  <Paperclip aria-hidden className='size-3.5' />
                  {waiting.files}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
        {!data.priced ? (
          <p className='p-4 text-center text-13 text-muted-foreground'>
            {t('sales.screens.quotation.mail.noPrices')}
          </p>
        ) : null}
      </div>
      {data.can.reply || foot ? (
        <div className={cn('flex shrink-0 flex-col gap-2.5', footClassName)}>
          {data.can.reply ? (
            <ReplyBox
              quotationId={quotationId}
              viewer={data.viewer}
              name={answered?.name || last?.name || data.quotation.customer}
              restore={restore}
              onPending={(next) =>
                setPending(next ? { ...next, after: letters.length } : null)
              }
              onSent={reload}
            />
          ) : null}
          {foot}
        </div>
      ) : null}
      {viewing ? (
        <Viewer
          path={`${base(quotationId)}/mails/${encodeURIComponent(viewing)}/pdf`}
          name={`${data.quotation.number}.pdf`}
          onClose={() => setViewing(undefined)}
        />
      ) : null}
    </div>
  );
}

function Viewer({
  path,
  name,
  onClose,
}: {
  readonly path: string;
  readonly name: string;
  readonly onClose: () => void;
}): ReactElement {
  const file = useSentFile(path, 0);
  return (
    <Suspense fallback={null}>
      <FileViewer file={file} name={name} open onClose={onClose} />
    </Suspense>
  );
}

interface LetterProps {
  readonly quotationId: string;
  readonly data: Conversation;
  readonly letter: Letter;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onShowFile: (letterId: string) => void;
  readonly onResend?: ((again: MailAgain) => void) | undefined;
  readonly onAgain: (text: string) => void;
}

/** A letter of today is dated by its hour alone. */
const sentToday = (at: string): boolean =>
  new Date().toDateString() === new Date(at).toDateString();

function LetterCard(props: LetterProps): ReactElement {
  const { data, letter, open, onToggle } = props;
  const { t, i18n } = useTranslation();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.chat.${key}`, options);
  const money = useMoney(data.quotation.currency, data.quotation.base);
  const incoming = letter.direction === 'in';
  const name = letter.mine
    ? word('you')
    : (incoming ? letter.name || letter.address : letter.senderName) ||
      data.quotation.customer;
  const signed = incoming ? name : (letter.senderName ?? name);
  const items = data.items;
  const summary =
    letter.kind !== 'quotation'
      ? (letter.line ?? '')
      : !items
        ? word('sentPlain')
        : items.more
          ? word('sentMore', { name: items.name, count: items.more })
          : word('sentOne', {
              name: items.name,
              qty: `${items.qty.toLocaleString(i18n.language)} ${items.uom}`,
              rate: money(items.rate).replace(/\s*đ$/u, ''),
            });
  const today = sentToday(letter.at);
  const failed = letter.status === 'failed';

  if (!open)
    return (
      <button
        type='button'
        data-slot='letter'
        aria-expanded={false}
        className={cn(
          'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
          failed && 'border-destructive/35',
        )}
        onClick={onToggle}
      >
        <MailAvatar name={signed} customer={incoming} />
        <b className='shrink-0 text-13 font-semibold'>{name}</b>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-13 text-muted-foreground',
            failed && 'text-destructive',
          )}
        >
          {failed ? t('sales.screens.quotation.mail.notArrived') : summary}
        </span>
        {letter.files ? (
          <Paperclip
            aria-hidden
            className='size-3.5 shrink-0 text-muted-foreground'
          />
        ) : null}
        <span className='shrink-0 text-12 text-muted-foreground tabular-nums'>
          {today ? mailClock(letter.at) : mailShortDay(letter.at)}
        </span>
      </button>
    );
  return (
    <article
      data-slot='letter'
      className={cn(
        'rounded-xl border px-3.5 py-3',
        incoming && 'border-tone-blue-border bg-tone-blue-surface/50',
        failed && 'border-destructive/35',
      )}
    >
      <button
        type='button'
        aria-expanded
        className='flex w-full cursor-pointer items-center gap-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
        onClick={onToggle}
      >
        <MailAvatar name={signed} customer={incoming} large />
        {/* The address has the whole row under the name and the time: a phone never breaks it in a word. */}
        <span className='min-w-0 flex-1'>
          <span className='flex items-baseline gap-2.5'>
            <b className='min-w-0 flex-1 truncate text-13 font-semibold'>
              {name}
              {letter.status === 'auto' ? (
                <span className='ml-2 font-normal text-muted-foreground'>
                  {word('auto')}
                </span>
              ) : null}
            </b>
            <span className='shrink-0 text-12 text-muted-foreground tabular-nums'>
              {`${mailClock(letter.at)}, ${mailDay(letter.at)}`}
            </span>
          </span>
          {letter.address ? (
            <span className='block truncate text-12 text-muted-foreground'>
              {incoming
                ? letter.address
                : word('to', { email: letter.address })}
            </span>
          ) : null}
        </span>
      </button>
      {data.priced ? (
        // The words stand under the name, as in any mail; a phone keeps the whole width.
        <div className='sm:pl-11.5'>
          <LetterBody {...props} summary={summary} />
        </div>
      ) : null}
    </article>
  );
}

function LetterBody({
  quotationId,
  data,
  letter,
  onShowFile,
  onResend,
  onAgain,
  summary,
}: LetterProps & { readonly summary: string }): ReactElement {
  const opened =
    data.opened?.id === letter.id ? (data.opened ?? undefined) : undefined;
  if (opened)
    return (
      <Words
        {...{ quotationId, letter, onShowFile, onResend, onAgain, summary }}
        content={opened}
      />
    );
  return (
    <Loaded
      {...{ quotationId, letter, onShowFile, onResend, onAgain, summary }}
    />
  );
}

type WordsProps = Pick<
  LetterProps,
  'quotationId' | 'letter' | 'onShowFile' | 'onResend' | 'onAgain'
> & { readonly summary: string };

function Loaded(props: WordsProps): ReactElement {
  const { t } = useTranslation();
  const read = useListData<{ data: MailContent }>(
    `${base(props.quotationId)}/mails/${encodeURIComponent(props.letter.id)}`,
  );
  if (read.data) return <Words {...props} content={read.data.data} />;
  return (
    <div className='flex justify-center py-4'>
      {read.error ? (
        <Button type='button' variant='outline' onClick={() => read.reload()}>
          {t('sales.screens.quotation.send.retry')}
        </Button>
      ) : (
        <Loader2 aria-hidden className='size-5 animate-spin' />
      )}
    </div>
  );
}

/** An earlier letter quoted under an answer reads faded, without its ">" marks. */
function Quoted({ text }: { readonly text: string }): ReactElement {
  return (
    <span className='text-muted-foreground'>
      {text.replace(/^[ \t]*(?:>[ \t]?)+/gmu, '')}
    </span>
  );
}

function Words({
  quotationId,
  letter,
  onShowFile,
  onResend,
  onAgain,
  content,
  summary,
}: WordsProps & { readonly content: MailContent }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.chat.${key}`, options);
  const [whole, setWhole] = useState(false);
  const mail = `${base(quotationId)}/mails/${encodeURIComponent(letter.id)}`;
  const body = content.body ?? '';
  const full = content.full?.trim() ?? '';
  const download = useCallback(
    (index: number, name: string): void => {
      void api
        .stream({ path: `${mail}/files/${index}` })
        .then((stream) => new Response(stream).blob())
        .then((blob) => saveBlob(blob, name));
    },
    [api, mail],
  );
  const reason =
    letter.error && letter.address
      ? t(`sales.screens.quotation.mail.errors.${letter.error}`, {
          email: letter.address,
        })
      : '';
  const again =
    letter.direction === 'out' && letter.status !== 'sending' && letter.address
      ? letter.kind === 'reply'
        ? letter.status === 'failed'
          ? () => onAgain(body)
          : undefined
        : // A letter of a replaced quotation is not sent again: its words are about the old one.
          onResend && !letter.number
          ? () =>
              onResend({
                to: [letter.address],
                subject: content.subject,
                message: content.body,
                focusTo: letter.status === 'failed',
              })
          : undefined
      : undefined;

  return (
    <>
      {letter.status === 'failed' ? (
        <div
          role='alert'
          className='mt-2 flex items-start gap-2 rounded-lg bg-destructive/8 px-3 py-2 text-destructive'
        >
          <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
          <span className='min-w-0 text-13 break-words'>
            <b className='block font-semibold'>
              {t('sales.screens.quotation.mail.notArrived')}
            </b>
            {reason}
          </span>
        </div>
      ) : letter.status === 'sending' ? (
        <p role='status' className='mt-2 flex items-center gap-2 text-13'>
          <Loader2 aria-hidden className='size-4 animate-spin' />
          {t('sales.screens.quotation.mail.sending')}
        </p>
      ) : null}
      {letter.kind === 'quotation' ? (
        <p className='mt-2 text-13 font-semibold break-words'>{summary}</p>
      ) : null}
      <div
        data-slot='mail-body'
        lang={i18n.language}
        className='mt-2 text-[16px] leading-normal break-words whitespace-pre-wrap'
      >
        {!whole || !full ? (
          body
        ) : full.startsWith(body) ? (
          <>
            {body}
            <Quoted text={full.slice(body.length)} />
          </>
        ) : (
          <Quoted text={full} />
        )}
      </div>
      {full ? (
        <button
          type='button'
          className='mt-1.5 flex min-h-8 cursor-pointer items-center gap-1.5 text-13 font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
          onClick={() => setWhole(!whole)}
        >
          <ChevronDown
            aria-hidden
            className={cn('size-4', whole && 'rotate-180')}
          />
          {word(whole ? 'less' : 'whole')}
        </button>
      ) : null}
      {letter.kind === 'quotation' || content.attachments.length ? (
        <ul className='mt-2 flex flex-wrap gap-2'>
          {letter.kind === 'quotation' && content.fileName ? (
            <li>
              <Chip
                name={content.fileName}
                onClick={() => onShowFile(letter.id)}
              />
            </li>
          ) : null}
          {content.attachments.map((file) => (
            <li key={file.index}>
              {file.kept ? (
                <Chip
                  name={file.name}
                  size={sizeText(file.size)}
                  onClick={() => download(file.index, file.name)}
                />
              ) : (
                <span className='flex min-h-9 items-center gap-2 rounded-lg border border-dashed bg-card px-3 text-13 text-muted-foreground'>
                  <Paperclip aria-hidden className='size-3.5' />
                  <span className='max-w-56 truncate'>{file.name}</span>
                  <small>{t('sales.screens.quotation.mail.seeInEmail')}</small>
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {again ? (
        <Button
          type='button'
          variant={letter.status === 'failed' ? 'default' : 'outline'}
          className='mt-2.5 pointer-coarse:h-11'
          onClick={again}
        >
          <Send data-icon='inline-start' />
          {t('sales.screens.quotation.mail.again')}
        </Button>
      ) : null}
    </>
  );
}

function Chip({
  name,
  size,
  onClick,
}: {
  readonly name: string;
  readonly size?: string;
  readonly onClick: () => void;
}): ReactElement {
  return (
    <button
      type='button'
      className='flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 text-13 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
      onClick={onClick}
    >
      <Paperclip aria-hidden className='size-3.5' />
      <span className='max-w-56 truncate'>{name}</span>
      {size ? (
        <small className='text-12 font-normal text-muted-foreground'>
          {size}
        </small>
      ) : null}
    </button>
  );
}
