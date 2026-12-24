import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Ellipsis, FileText, Play, Reply, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Textarea } from '#components/ui/textarea';
import { cn } from '#lib/utils';

import { MentionPopup } from './comment-mention.js';
import { clock, fileSize, stamp } from './comment-time.js';
import {
  commentParts,
  keptMentions,
  recordPath,
  type CommentFile,
  type RecordComment,
} from './model.js';
import { useMentionInput } from './use-mention-input.js';

/** A picture or video, small, at a fixed size so nothing moves while it loads. */
export function MediaTile({
  file,
  onOpen,
  className,
}: {
  readonly file: CommentFile;
  readonly onOpen: () => void;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type='button'
      data-slot='comment-media'
      data-kind={file.kind}
      aria-label={t('recordPage.comments.open', { name: file.filename })}
      onClick={onOpen}
      className={cn(
        'relative aspect-[10/7] w-full overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-[126px] sm:w-[180px]',
        className,
      )}
    >
      {file.thumbUrl || file.kind === 'image' ? (
        <img
          src={file.thumbUrl ?? file.url}
          alt={file.filename}
          width={180}
          height={126}
          loading='lazy'
          decoding='async'
          className='size-full object-cover'
        />
      ) : null}
      {file.kind === 'video' ? (
        <>
          <span className='absolute top-1/2 left-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-foreground/65 text-background'>
            <Play className='size-5' aria-hidden />
          </span>
          {file.duration ? (
            <span className='absolute right-1.5 bottom-1.5 rounded bg-foreground/75 px-1.5 text-xs font-medium text-background tabular-nums'>
              {clock(file.duration)}
            </span>
          ) : null}
        </>
      ) : null}
    </button>
  );
}

export function FileCard({
  file,
  onOpen,
}: {
  readonly file: CommentFile;
  readonly onOpen: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <button
      type='button'
      data-slot='comment-file'
      aria-label={t('recordPage.comments.open', { name: file.filename })}
      onClick={onOpen}
      className='flex min-h-11 max-w-full items-center gap-2 rounded-lg border bg-background px-2 py-1.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50'
    >
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-md text-xs font-bold uppercase',
          file.ext === 'pdf'
            ? 'bg-destructive/10 text-destructive'
            : 'bg-primary/10 text-primary',
        )}
      >
        {file.ext.length <= 4 ? (
          file.ext
        ) : (
          <FileText className='size-4' aria-hidden />
        )}
      </span>
      <span className='grid min-w-0'>
        <span className='truncate text-sm font-semibold'>{file.filename}</span>
        <span className='text-xs text-muted-foreground'>
          {fileSize(file.size, i18n.language)}
        </span>
      </span>
    </button>
  );
}

/** The words and the files of a comment being changed, with "@" as when writing. */
function Editor({
  type,
  recordId,
  comment,
  onDone,
  onCancel,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly comment: RecordComment;
  readonly onDone: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // After the box has its focus and its height, so the buttons under it are on screen too. A phone has the composer
  // over its foot, so there the editor goes to the middle.
  useEffect(() => {
    const timer = setTimeout(() => {
      const phone = window.matchMedia?.('(max-width: 639px)').matches;
      rootRef.current?.scrollIntoView?.({
        block: phone ? 'center' : 'nearest',
      });
    }, 150);
    return () => clearTimeout(timer);
  }, []);
  const [body, setBody] = useState(comment.body);
  const [kept, setKept] = useState(comment.files);
  const [busy, setBusy] = useState(false);
  const mention = useMentionInput({
    type,
    recordId,
    textRef,
    body,
    setBody,
    initial: comment.mentions,
  });
  const empty = !body.trim() && !kept.length;
  async function save(): Promise<void> {
    if (empty || busy) return;
    setBusy(true);
    const text = body.trim();
    try {
      await api.request({
        path: `${recordPath(type, recordId)}/comments/${encodeURIComponent(comment.id)}`,
        method: 'PATCH',
        json: {
          body: text,
          mentions: keptMentions(text, mention.picked).map(
            (person) => person.id,
          ),
          keepFileIds: kept.map((file) => file.id),
        },
      });
      onDone();
    } catch {
      toaster.show({
        type: 'error',
        title: t('recordPage.comments.editFailed'),
      });
      setBusy(false);
    }
  }
  return (
    <div
      ref={rootRef}
      data-slot='comment-editor'
      className='grid gap-2'
    >
      <div ref={anchorRef}>
        <Textarea
          ref={textRef}
          autoFocus
          value={body}
          maxLength={4000}
          aria-label={t('recordPage.comments.edit')}
          className='field-sizing-content max-h-60 min-h-20 resize-none bg-background'
          {...mention.inputProps}
          onChange={(event) => {
            setBody(event.target.value);
            mention.track(
              event.target.value,
              event.target.selectionStart ?? event.target.value.length,
            );
          }}
          onBlur={mention.onBlur}
          onKeyDown={(event) => {
            if (mention.onKeyDown(event)) return;
            if (event.key === 'Escape') {
              event.stopPropagation();
              onCancel();
            }
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void save();
            }
          }}
        />
        <MentionPopup anchor={anchorRef} {...mention.popupProps} />
      </div>
      {kept.length ? (
        <ul className='flex flex-wrap gap-2'>
          {kept.map((file) => (
            <li
              key={file.id}
              className='flex min-h-11 max-w-full items-center gap-1 rounded-lg border bg-background pl-2 text-sm'
            >
              {file.thumbUrl ? (
                <img
                  src={file.thumbUrl}
                  alt=''
                  className='size-8 rounded object-cover'
                />
              ) : null}
              <span className='min-w-0 truncate'>{file.filename}</span>
              <button
                type='button'
                aria-label={t('recordPage.comments.upload.remove', {
                  name: file.filename,
                })}
                className='grid size-11 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-ring'
                onClick={() =>
                  setKept(kept.filter((item) => item.id !== file.id))
                }
              >
                <X className='size-4' aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className='flex gap-2'>
        <Button
          disabled={empty || busy}
          onClick={() => void save()}
          className='min-h-11 sm:min-h-9'
        >
          {t('recordPage.comments.save')}
        </Button>
        <Button
          variant='ghost'
          onClick={onCancel}
          className='min-h-11 sm:min-h-9'
        >
          {t('recordPage.cancel')}
        </Button>
      </div>
    </div>
  );
}

/**
 * One comment: who and when, what was said and sent. Wide: "Trả lời" beside it and "⋯" on one's own. In a narrow pane
 * (a phone) everything is in one "⋯" at the top right of the bubble, so no row of buttons stands under each message.
 */
export function CommentItem({
  type,
  recordId,
  comment,
  canComment,
  compact,
  target,
  onReply,
  onDelete,
  onEdited,
  onQuote,
  onOpenMedia,
  onOpenFile,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly comment: RecordComment;
  readonly canComment: boolean;
  readonly compact: boolean;
  /** Gone back to from a quote, a notice or a file: tinted. */
  readonly target: boolean;
  readonly onReply: () => void;
  readonly onDelete: () => void;
  readonly onEdited: () => void;
  readonly onQuote: (commentId: string) => void;
  readonly onOpenMedia: (fileId: string) => void;
  readonly onOpenFile: (file: CommentFile) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  const media = comment.files.filter((file) => file.kind !== 'file');
  const documents = comment.files.filter((file) => file.kind === 'file');
  const replyInMenu = compact && canComment;
  const menu =
    replyInMenu || comment.mine ? (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant='ghost'
              size='icon-sm'
              className={cn(
                'pointer-coarse:size-11',
                compact && 'absolute top-0 right-0',
              )}
              aria-label={t('recordPage.comments.actions')}
            />
          }
        >
          <Ellipsis aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-auto min-w-40'>
          {replyInMenu ? (
            <DropdownMenuItem onClick={onReply}>
              {t('recordPage.comments.reply.action')}
            </DropdownMenuItem>
          ) : null}
          {comment.mine ? (
            <>
              <DropdownMenuItem onClick={() => setEditing(true)}>
                {t('recordPage.comments.edit')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant='destructive' onClick={onDelete}>
                {t('recordPage.comments.delete')}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;
  return (
    <li
      id={`comment-${comment.id}`}
      tabIndex={-1}
      data-slot='record-comment'
      data-mine={comment.mine || undefined}
      data-target={target || undefined}
      className={cn(
        'flex min-w-0 gap-2 outline-none transition-colors duration-700 @2xl:gap-0 @2xl:border-b @2xl:px-4 @2xl:py-3 @2xl:last:border-b-0',
        comment.mine && '@2xl:bg-primary/3 dark:@2xl:bg-primary/10',
        // A linked or quoted comment: a tint over the whole row that fades.
        target && 'bg-accent',
      )}
    >
      {/* Narrow: the avatar beside a bubble. Wide: a column of who and when. */}
      <span className='shrink-0 @2xl:hidden'>
        <PersonAvatar
          id={comment.author.id}
          name={comment.author.name}
          size={32}
          decorative
        />
      </span>
      <div className='flex min-w-0 flex-1 flex-col gap-1 @2xl:flex-row @2xl:gap-3'>
        <div
          className={cn(
            'relative flex min-w-0 flex-col gap-1 rounded-2xl bg-muted/60 p-3 @2xl:contents',
            comment.mine && 'bg-primary/8',
            target && 'bg-transparent',
          )}
        >
          <div
            className={cn(
              'flex min-w-0 flex-wrap items-baseline gap-x-2 @2xl:w-60 @2xl:shrink-0 @2xl:flex-nowrap @2xl:items-start @2xl:gap-3',
              compact && menu && 'pr-10',
            )}
          >
            <span className='hidden shrink-0 @2xl:block'>
              <PersonAvatar
                id={comment.author.id}
                name={comment.author.name}
                size={40}
                decorative
              />
            </span>
            <span className='contents @2xl:grid @2xl:min-w-0'>
              <span className='min-w-0 truncate text-sm font-semibold'>
                {comment.author.name}
              </span>
              <span className='text-xs text-muted-foreground'>
                <time
                  dateTime={comment.createdAt}
                  title={new Date(comment.createdAt).toLocaleString(
                    i18n.language,
                  )}
                >
                  {stamp(comment.createdAt, t, i18n.language)}
                </time>
                {comment.editedAt ? (
                  <span>{t('recordPage.comments.edited')}</span>
                ) : null}
              </span>
            </span>
          </div>
          <div className='flex min-w-0 flex-1 flex-col items-start gap-2'>
            {comment.replyTo ? (
              <button
                type='button'
                data-slot='comment-quote'
                disabled={comment.replyTo.deleted}
                onClick={() => onQuote(comment.replyTo!.id)}
                className='flex min-h-8 max-w-full items-center gap-2 rounded-[8px] bg-background px-3 text-sm text-muted-foreground outline-none enabled:hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 @2xl:bg-muted'
              >
                <Reply className='size-3.5 shrink-0' aria-hidden />
                {comment.replyTo.deleted ? (
                  <span className='italic'>
                    {t('recordPage.comments.reply.gone')}
                  </span>
                ) : (
                  <>
                    <span className='shrink-0 font-medium'>
                      {comment.replyTo.author}
                    </span>
                    <span className='min-w-0 truncate'>
                      {comment.replyTo.excerpt}
                    </span>
                  </>
                )}
              </button>
            ) : null}
            {editing ? (
              <div className='w-full'>
                <Editor
                  type={type}
                  recordId={recordId}
                  comment={comment}
                  onCancel={() => setEditing(false)}
                  onDone={() => {
                    setEditing(false);
                    onEdited();
                  }}
                />
              </div>
            ) : (
              <>
                {comment.body ? (
                  <p className='text-sm leading-6 break-words whitespace-pre-wrap'>
                    {commentParts(comment.body, comment.mentions).map((part) =>
                      part.kind === 'text' ? (
                        <span key={part.at}>{part.text}</span>
                      ) : (
                        <span
                          key={part.at}
                          className='rounded bg-primary/10 px-1 font-semibold text-primary'
                        >
                          {part.person.name}
                        </span>
                      ),
                    )}
                  </p>
                ) : null}
                {media.length ? (
                  <div className='grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap'>
                    {media.map((file) => (
                      <MediaTile
                        key={file.id}
                        file={file}
                        onOpen={() => onOpenMedia(file.id)}
                      />
                    ))}
                  </div>
                ) : null}
                {documents.length ? (
                  <div className='flex max-w-full flex-wrap gap-2'>
                    {documents.map((file) => (
                      <FileCard
                        key={file.id}
                        file={file}
                        onOpen={() => onOpenFile(file)}
                      />
                    ))}
                  </div>
                ) : null}
              </>
            )}
          </div>
          {compact ? menu : null}
        </div>
        {compact ? null : (
          <div className='flex shrink-0 items-start justify-end gap-1'>
            {canComment ? (
              <Button
                variant='ghost'
                size='icon-sm'
                className='pointer-coarse:size-11'
                aria-label={t('recordPage.comments.reply.action')}
                title={t('recordPage.comments.reply.action')}
                onClick={onReply}
              >
                <Reply aria-hidden />
              </Button>
            ) : null}
            {menu}
          </div>
        )}
      </div>
    </li>
  );
}
