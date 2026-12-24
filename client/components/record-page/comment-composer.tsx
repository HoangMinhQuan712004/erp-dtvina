import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Camera,
  FileText,
  ImageIcon,
  Images,
  Paperclip,
  Play,
  Plus,
  Reply,
  SendHorizontal,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactElement,
  type Ref,
} from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';
import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';
import { Textarea } from '#components/ui/textarea';
import { cn } from '#lib/utils';

import { MentionPopup } from './comment-mention.js';
import {
  FILE_ACCEPT,
  MAX_ITEMS,
  MEDIA_ACCEPT,
  useCommentUploads,
  type UploadItem,
} from './comment-upload.js';
import {
  keptMentions,
  recordPath,
  type CommentFile,
  type PersonRef,
  type RecordComment,
} from './model.js';
import { useMentionInput } from './use-mention-input.js';

const MAX_LENGTH = 4000;

export interface ReplyTarget {
  readonly id: string;
  readonly author: string;
  readonly excerpt: string;
}

export interface ComposerHandle {
  /** Files dropped on the tab. */
  add(files: readonly File[]): void;
  focus(): void;
}

interface Draft {
  readonly body: string;
  readonly picked: readonly PersonRef[];
  readonly reply: ReplyTarget | null;
  readonly files: readonly CommentFile[];
}

function readDraft(key: string): Draft {
  const empty: Draft = { body: '', picked: [], reply: null, files: [] };
  try {
    const found = JSON.parse(
      localStorage.getItem(key) ?? 'null',
    ) as Partial<Draft> | null;
    return found ? { ...empty, ...found } : empty;
  } catch {
    return empty;
  }
}

function writeDraft(key: string, draft: Draft): void {
  try {
    if (!draft.body && !draft.reply && !draft.files.length)
      localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // A full or blocked storage keeps no draft.
  }
}

/** One picture, video or file waiting to go: its progress, "Gửi lại" when it failed, × to take it back. */
function Waiting({
  item,
  onRemove,
  onRetry,
}: {
  readonly item: UploadItem;
  readonly onRemove: () => void;
  readonly onRetry: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const failed = item.state === 'failed';
  return (
    <li
      data-slot='comment-upload'
      data-state={item.state}
      className={cn(
        'relative h-24 shrink-0 overflow-hidden rounded-lg border bg-muted',
        item.kind === 'file' ? 'w-48' : 'w-32',
      )}
      title={item.name}
    >
      {item.kind === 'image' && item.preview ? (
        <img
          src={item.preview}
          alt={item.name}
          className='size-full object-cover'
        />
      ) : item.kind === 'video' && item.preview ? (
        <>
          <video src={item.preview} muted className='size-full object-cover' />
          <Play
            className='absolute top-1/2 left-1/2 size-7 -translate-x-1/2 -translate-y-1/2 text-background drop-shadow'
            aria-hidden
          />
        </>
      ) : (
        <span className='flex size-full items-center gap-2 p-2'>
          <FileText
            className='size-6 shrink-0 text-muted-foreground'
            aria-hidden
          />
          <span className='line-clamp-2 min-w-0 pr-6 text-xs break-all'>
            {item.name}
          </span>
        </span>
      )}
      {item.state === 'sending' ? (
        <span
          role='progressbar'
          aria-label={item.name}
          aria-valuenow={item.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className='absolute inset-0 grid content-center justify-items-center gap-1 bg-foreground/60 px-2 text-xs font-medium text-background'
        >
          {t('recordPage.comments.upload.sending', { percent: item.percent })}
          <span className='h-1 w-full overflow-hidden rounded-full bg-background/40'>
            <span
              className='block h-full bg-background'
              style={{ width: `${item.percent}%` }}
            />
          </span>
        </span>
      ) : null}
      {failed ? (
        <span
          role='alert'
          className='absolute inset-0 grid content-center justify-items-center bg-destructive/85 px-1 text-center text-xs font-medium text-white'
        >
          {t(`recordPage.comments.upload.errors.${item.error ?? 'FAILED'}`, {
            size: item.limit,
          })}
          {item.error === 'FAILED' || item.error === 'TOO_MANY_PENDING' ? (
            <button
              type='button'
              className='min-h-11 px-2 underline outline-none focus-visible:ring-2 focus-visible:ring-ring'
              onClick={onRetry}
            >
              {t('recordPage.comments.upload.retry')}
            </button>
          ) : null}
        </span>
      ) : null}
      <button
        type='button'
        aria-label={t('recordPage.comments.upload.remove', { name: item.name })}
        onClick={onRemove}
        className='absolute top-0 right-0 grid size-11 place-items-start justify-items-end p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring'
      >
        <span className='grid size-6 place-items-center rounded-full bg-foreground/80 text-background'>
          <X className='size-3.5' aria-hidden />
        </span>
      </button>
    </li>
  );
}

/** Where the phone's "+" leads: camera, video, library, files. */
const SOURCES: readonly {
  readonly key: 'photo' | 'video' | 'library' | 'file';
  readonly icon: LucideIcon;
  readonly accept: string;
  readonly capture?: 'environment';
}[] = [
  { key: 'photo', icon: Camera, accept: 'image/*', capture: 'environment' },
  {
    key: 'video',
    icon: Video,
    accept: 'video/mp4,video/quicktime,video/webm',
    capture: 'environment',
  },
  { key: 'library', icon: Images, accept: MEDIA_ACCEPT },
  { key: 'file', icon: FileText, accept: FILE_ACCEPT },
];

/**
 * The box at the bottom of "Bình luận": text that grows to six lines (Ctrl+Enter sends, Enter starts a line), "@" to
 * name a person, pictures, videos and files by paste, the buttons or a drop on the tab, and the quote being answered.
 * What is typed is kept in this browser until it is sent.
 */
export function CommentComposer({
  type,
  recordId,
  reply,
  onCancelReply,
  onRestoreReply,
  onPosted,
  ref,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly reply: ReplyTarget | null;
  readonly onCancelReply: () => void;
  /** A kept draft was answering a comment. */
  readonly onRestoreReply: (reply: ReplyTarget) => void;
  readonly onPosted: (comment: RecordComment) => void;
  readonly ref?: Ref<ComposerHandle>;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const id = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  const key = `erp2.commentDraft.${session?.user.id ?? ''}.${type}.${recordId}`;
  const [initial] = useState(() => readDraft(key));
  const [body, setBody] = useState(initial.body);
  const uploads = useCommentUploads(type, recordId, () => initial.files);
  const mention = useMentionInput({
    type,
    recordId,
    textRef,
    body,
    setBody,
    initial: initial.picked,
  });
  const picked = mention.picked;
  const [sheet, setSheet] = useState(false);
  // One operation key per comment: a retried send after a lost answer posts it once (submission.md).
  const submission = useSubmission();
  const busy = submission.submitting;
  const waiting = uploads.items.some((item) => item.state !== 'done');
  const empty = !body.trim() && !uploads.items.length;

  useEffect(() => {
    if (initial.reply) onRestoreReply(initial.reply);
    // The draft is read once, when the box appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    writeDraft(key, {
      body,
      picked,
      reply,
      files: uploads.items.flatMap((item) => (item.file ? [item.file] : [])),
    });
  }, [key, body, picked, reply, uploads.items]);

  const add = (files: readonly File[]) => {
    if (!files.length) return;
    if (uploads.add(files) > 0)
      toaster.show({
        type: 'error',
        title: t('recordPage.comments.upload.tooMany', { count: MAX_ITEMS }),
      });
  };
  useImperativeHandle(ref, () => ({
    add,
    focus: () => textRef.current?.focus(),
  }));
  const choose = (accept: string, capture?: string) => {
    const input = pickerRef.current;
    if (!input) return;
    input.accept = accept;
    if (capture) input.setAttribute('capture', capture);
    else input.removeAttribute('capture');
    setSheet(false);
    input.click();
  };

  async function send(): Promise<void> {
    if (empty || waiting || busy) return;
    const text = body.trim();
    const input = {
      body: text,
      mentions: keptMentions(text, picked).map((person) => person.id),
      fileIds: uploads.items.flatMap((item) =>
        item.file ? [item.file.id] : [],
      ),
      ...(reply ? { replyToId: reply.id } : {}),
    };
    try {
      const comment = await submission.run(
        { type, recordId, input },
        (idempotencyKey) =>
          api
            .request<{ data: RecordComment }>({
              path: `${recordPath(type, recordId)}/comments`,
              method: 'POST',
              headers: { 'Idempotency-Key': idempotencyKey },
              json: input,
            })
            .then(({ data }) => data),
      );
      if (!comment) return;
      setBody('');
      mention.reset();
      uploads.clear();
      onCancelReply();
      onPosted(comment);
    } catch {
      toaster.show({ type: 'error', title: t('recordPage.comments.failed') });
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention.onKeyDown(event)) return;
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void send();
    }
  };
  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files];
    if (!files.length) return;
    event.preventDefault();
    add(files);
  };
  return (
    <div
      data-slot='comment-composer'
      className='flex min-w-0 items-end gap-2 sm:rounded-xl sm:border sm:bg-card sm:p-2'
    >
      {phone ? (
        <Button
          variant='outline'
          size='icon'
          className='size-11 shrink-0'
          aria-label={t('recordPage.comments.attach.more')}
          onClick={() => setSheet(true)}
        >
          <Plus aria-hidden />
        </Button>
      ) : session ? (
        <span className='mb-1.5 hidden shrink-0 sm:block'>
          <PersonAvatar
            id={session.user.id}
            name={session.user.name}
            size={32}
            decorative
          />
        </span>
      ) : null}
      <div
        ref={anchorRef}
        className='grid min-w-0 flex-1 rounded-lg border bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50'
      >
        {reply ? (
          <div
            data-slot='comment-reply'
            className='flex min-w-0 items-center gap-2 px-2 pt-1 text-sm text-muted-foreground'
          >
            <Reply className='size-4 shrink-0' aria-hidden />
            <span className='shrink-0 font-medium text-foreground'>
              {reply.author}
            </span>
            <span className='min-w-0 flex-1 truncate'>{reply.excerpt}</span>
            <button
              type='button'
              className='min-h-11 shrink-0 px-2 underline outline-none focus-visible:ring-2 focus-visible:ring-ring'
              onClick={onCancelReply}
            >
              {t('recordPage.comments.reply.cancel')}
            </button>
          </div>
        ) : null}
        {uploads.items.length ? (
          // A phone keeps them in one row that scrolls sideways, so the list above stays in sight.
          <ul className='flex min-w-0 flex-wrap gap-2 p-2 pb-0 max-sm:flex-nowrap max-sm:overflow-x-auto'>
            {uploads.items.map((item) => (
              <Waiting
                key={item.key}
                item={item}
                onRemove={() => uploads.remove(item.key)}
                onRetry={() => void uploads.retry(item.key)}
              />
            ))}
          </ul>
        ) : null}
        <div className='flex min-w-0 items-end'>
          <label htmlFor={`${id}-body`} className='sr-only'>
            {t('recordPage.comments.label')}
          </label>
          <Textarea
            ref={textRef}
            id={`${id}-body`}
            value={body}
            rows={1}
            maxLength={MAX_LENGTH}
            placeholder={t(
              phone
                ? 'recordPage.comments.placeholderShort'
                : 'recordPage.comments.placeholder',
            )}
            {...mention.inputProps}
            className='field-sizing-content max-h-[calc(6lh+1.25rem)] min-h-11 flex-1 resize-none border-0 bg-transparent py-2.5 leading-6 shadow-none focus-visible:ring-0 focus-visible:shadow-none! dark:bg-transparent'
            onChange={(event) => {
              setBody(event.target.value);
              mention.track(
                event.target.value,
                event.target.selectionStart ?? event.target.value.length,
              );
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onBlur={mention.onBlur}
          />
          {phone ? null : (
            <>
              <Button
                variant='ghost'
                size='icon'
                className='size-11 shrink-0'
                aria-label={t('recordPage.comments.attach.media')}
                title={t('recordPage.comments.attach.media')}
                onClick={() => choose(MEDIA_ACCEPT)}
              >
                <ImageIcon aria-hidden />
              </Button>
              <Button
                variant='ghost'
                size='icon'
                className='size-11 shrink-0'
                aria-label={t('recordPage.comments.attach.file')}
                title={t('recordPage.comments.attach.file')}
                onClick={() => choose(FILE_ACCEPT)}
              >
                <Paperclip aria-hidden />
              </Button>
            </>
          )}
        </div>
        <MentionPopup anchor={anchorRef} {...mention.popupProps} />
      </div>
      <Button
        className={cn('shrink-0', phone ? 'size-11' : 'h-11')}
        size={phone ? 'icon' : 'default'}
        aria-label={t('recordPage.comments.send')}
        title='Ctrl+Enter'
        onClick={() => void send()}
        disabled={busy || empty || waiting}
      >
        <SendHorizontal aria-hidden />
        {phone ? null : t('recordPage.comments.send')}
      </Button>
      <input
        ref={pickerRef}
        type='file'
        multiple
        hidden
        data-testid='comment-files-input'
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          add(files);
        }}
      />
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent
          side='bottom'
          data-slot='comment-sources'
          className='gap-1 rounded-t-2xl p-3'
        >
          <SheetTitle className='sr-only'>
            {t('recordPage.comments.attach.more')}
          </SheetTitle>
          {SOURCES.map((source) => (
            <Button
              key={source.key}
              variant='ghost'
              className='min-h-14 justify-start gap-3 text-base'
              onClick={() => choose(source.accept, source.capture)}
            >
              <span className='grid size-10 place-items-center rounded-lg bg-muted'>
                <source.icon className='size-5' aria-hidden />
              </span>
              {t(`recordPage.comments.attach.${source.key}`)}
            </Button>
          ))}
        </SheetContent>
      </Sheet>
    </div>
  );
}
