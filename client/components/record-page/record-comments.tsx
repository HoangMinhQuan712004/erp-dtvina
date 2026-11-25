import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { MessageSquare, Send, Trash2 } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { useSearchParams } from 'react-router';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { ConfirmDialog } from '#components/overlay';
import { Skeleton } from '#components/ui/skeleton';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from '#components/ui/input-group';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import {
  commentParts,
  keptMentions,
  mentionQuery,
  recordPath,
  type PersonRef,
  type RecordComment,
} from './model.js';
import { usePagedFeed, type FeedFirstPage } from './use-paged-feed.js';

const MAX_LENGTH = 4000;
const SEARCH_DELAY_MS = 250;

/**
 * People to mention on this record: only those who may view it (the server judges each one by the check that sends
 * the notice). `hidden` is true when someone matched the typed name but cannot view the record.
 */
function useMentionOptions(
  type: string,
  recordId: string,
  query: string | null,
): { readonly people: readonly PersonRef[]; readonly hidden: boolean } {
  const api = useApiClient();
  const [found, setFound] = useState<{
    people: readonly PersonRef[];
    hidden: boolean;
  }>({ people: [], hidden: false });
  useEffect(() => {
    if (query === null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api
        .request<{ data: { people: PersonRef[]; hiddenMatches: boolean } }>({
          path: `${recordPath(type, recordId)}/mentionOptions`,
          query: query ? { search: query } : {},
          signal: controller.signal,
        })
        .then(
          (response) =>
            setFound({
              people: response.data.people.slice(0, 8),
              hidden: response.data.hiddenMatches === true,
            }),
          () => {
            if (!controller.signal.aborted)
              setFound({ people: [], hidden: false });
          },
        );
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, type, recordId, query]);
  return query === null ? { people: [], hidden: false } : found;
}

/** The box to write a comment, with "@" to name a person who then gets a notice. */
function Composer({
  type,
  recordId,
  onPosted,
  side = false,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly onPosted: (comment: RecordComment) => void;
  /** In the narrow side column the long hint is read out, not shown; Gửi keeps the row. */
  readonly side?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState<PersonRef[]>([]);
  const [mention, setMention] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const [active, setActive] = useState(0);
  // One operation key per comment: a retried send after a lost answer posts it once (submission.md).
  const submission = useSubmission();
  const busy = submission.submitting;
  const { people: options, hidden } = useMentionOptions(
    type,
    recordId,
    mention?.query ?? null,
  );
  const open = mention !== null && (options.length > 0 || hidden);

  const track = (text: string, caret: number) => {
    const next = mentionQuery(text, caret);
    setMention(next);
    setActive(0);
  };
  const pick = (person: PersonRef) => {
    const node = textRef.current;
    if (!mention || !node) return;
    const caret = node.selectionStart ?? body.length;
    const inserted = `@${person.name} `;
    const next = body.slice(0, mention.start) + inserted + body.slice(caret);
    setBody(next);
    setPicked((old) =>
      old.some((item) => item.id === person.id) ? old : [...old, person],
    );
    setMention(null);
    const at = mention.start + inserted.length;
    requestAnimationFrame(() => {
      node.focus();
      node.setSelectionRange(at, at);
    });
  };
  async function post(): Promise<void> {
    const text = body.trim();
    if (!text || busy) return;
    const input = {
      body: text,
      mentions: keptMentions(text, picked).map((person) => person.id),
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
      setPicked([]);
      setMention(null);
      onPosted(comment);
    } catch {
      toaster.show({ type: 'error', title: t('recordPage.comments.failed') });
    }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open && options.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive((old) => (old + step + options.length) % options.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const person = options[active];
        if (person) pick(person);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setMention(null);
        return;
      }
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void post();
    }
  };
  const listId = `${id}-mentions`;
  return (
    <div className='grid gap-2'>
      <label htmlFor={`${id}-body`} className='sr-only'>
        {t('recordPage.comments.label')}
      </label>
      <div className='relative'>
        {/* One framed box: the text grows with what is typed, the hint and Gửi sit inside its bottom edge. */}
        {/* The disabled Gửi inside must not grey the whole box (the group dims itself on any disabled child). */}
        <InputGroup className='has-disabled:bg-transparent has-disabled:opacity-100 dark:has-disabled:bg-input/30'>
          <InputGroupTextarea
            ref={textRef}
            id={`${id}-body`}
            value={body}
            maxLength={MAX_LENGTH}
            rows={2}
            placeholder={t('recordPage.comments.placeholder')}
            role='combobox'
            aria-autocomplete='list'
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={open ? `${listId}-${active}` : undefined}
            aria-describedby={`${id}-hint`}
            className='max-h-60 min-h-12'
            onChange={(event) => {
              setBody(event.target.value);
              track(
                event.target.value,
                event.target.selectionStart ?? event.target.value.length,
              );
            }}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => setMention(null), 150)}
          />
          <InputGroupAddon
            align='block-end'
            className={cn(
              'flex-wrap gap-2',
              side ? 'justify-end' : 'justify-between',
            )}
          >
            <p
              id={`${id}-hint`}
              className={cn(
                'text-xs font-normal text-muted-foreground',
                side && 'sr-only',
              )}
            >
              {t('recordPage.comments.hint')}
            </p>
            <Button
              size='sm'
              className='ms-auto'
              onClick={() => void post()}
              disabled={busy || !body.trim()}
            >
              <Send aria-hidden />
              {t('recordPage.comments.send')}
            </Button>
          </InputGroupAddon>
        </InputGroup>
        {open ? (
          <ul
            id={listId}
            role='listbox'
            aria-label={t('recordPage.comments.mentionList')}
            className='absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground'
          >
            {options.map((person, index) => (
              <li
                key={person.id}
                id={`${listId}-${index}`}
                role='option'
                aria-selected={index === active}
                className={cn(
                  'flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm pointer-coarse:min-h-11',
                  index === active && 'bg-muted',
                )}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(person);
                }}
              >
                <PersonAvatar
                  id={person.id}
                  name={person.name}
                  size={24}
                  decorative
                />
                <span className='min-w-0 break-words'>{person.name}</span>
              </li>
            ))}
            {hidden ? (
              <li
                role='option'
                aria-selected={false}
                aria-disabled
                className='flex min-h-9 items-center px-2 text-sm text-muted-foreground'
              >
                {t('recordPage.comments.mentionHidden')}
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function CommentItem({
  comment,
  onDelete,
  target = false,
}: {
  readonly comment: RecordComment;
  readonly onDelete: (comment: RecordComment) => void;
  /** The comment a notice links to (`?comment=<id>`): scrolled to, focused and marked once it has loaded. */
  readonly target?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!target || !ref.current) return;
    ref.current.scrollIntoView?.({ block: 'center' });
    ref.current.focus({ preventScroll: true });
  }, [target]);
  return (
    <li
      ref={ref}
      id={`comment-${comment.id}`}
      tabIndex={target ? -1 : undefined}
      data-target={target || undefined}
      className={cn(
        'flex min-w-0 gap-3 rounded-lg outline-none',
        target && '-mx-2 bg-primary/5 p-2 ring-2 ring-primary/30',
      )}
      data-slot='record-comment'
    >
      <PersonAvatar
        id={comment.author.id}
        name={comment.author.name}
        size={32}
        decorative
      />
      <div className='grid min-w-0 flex-1 gap-1'>
        <div className='flex min-w-0 flex-wrap items-baseline gap-x-2'>
          <span className='text-sm font-medium break-words'>
            {comment.author.name}
          </span>
          <time
            dateTime={comment.createdAt}
            title={new Date(comment.createdAt).toLocaleString(i18n.language)}
            className='text-xs text-muted-foreground'
          >
            {relativeTime(comment.createdAt, i18n.language)}
          </time>
          {comment.mine ? (
            <Button
              variant='ghost'
              size='icon-sm'
              className='ms-auto text-muted-foreground'
              aria-label={t('recordPage.comments.delete')}
              title={t('recordPage.comments.delete')}
              onClick={() => onDelete(comment)}
            >
              <Trash2 />
            </Button>
          ) : null}
        </div>
        <p className='text-sm leading-6 whitespace-pre-wrap break-words'>
          {commentParts(comment.body, comment.mentions).map((part) =>
            part.kind === 'text' ? (
              <span key={part.at}>{part.text}</span>
            ) : (
              <span
                key={part.at}
                className='rounded-sm bg-primary/10 px-0.5 font-medium text-primary'
              >
                @{part.person.name}
              </span>
            ),
          )}
        </p>
      </div>
    </li>
  );
}

/**
 * "Bình luận" under every tab (record-page.md): internal talk about the record, newest first, twenty at a time.
 * Anyone who may view the record may comment; "@" names a person, who gets an Inbox notice when they may view it.
 */
export function RecordComments({
  type,
  recordId,
  canComment,
  count,
  first,
  side = false,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly canComment: boolean;
  /** Drawn as a block of the side column (owner, 2026-11-25: comments sit on the right, beside the fields). */
  readonly side?: boolean;
  /** The first page, read by `RecordPage` beside its bundle (`useFeedFirstPage`). */
  readonly first: FeedFirstPage<RecordComment>;
  /** The number the page bundle counted, for the heading before the list loads. */
  readonly count?: number;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const headingId = useId();
  const [searchParams] = useSearchParams();
  const targetId = searchParams.get('comment');
  const feed = usePagedFeed<RecordComment>(
    `${recordPath(type, recordId)}/comments`,
    first,
  );
  const { items, next, loading } = feed;
  const [doomed, setDoomed] = useState<RecordComment | null>(null);
  // Comments sent or deleted here since the page bundle counted; a new count from the bundle starts again.
  const [delta, setDelta] = useState(0);
  const [counted, setCounted] = useState(count);
  if (counted !== count) {
    setCounted(count);
    setDelta(0);
  }
  const total = count === undefined ? undefined : count + delta;

  async function remove(comment: RecordComment): Promise<void> {
    try {
      await api.request({
        path: `${recordPath(type, recordId)}/comments/${encodeURIComponent(comment.id)}`,
        method: 'DELETE',
      });
      feed.remove(comment.id);
      setDelta((old) => old - 1);
      toaster.show({
        type: 'success',
        title: t('recordPage.comments.deleted'),
      });
    } catch {
      toaster.show({
        type: 'error',
        title: t('recordPage.comments.deleteFailed'),
      });
    } finally {
      setDoomed(null);
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      data-slot='record-comments'
      className={cn(
        'grid min-w-0',
        side ? 'gap-2 border-t px-4 py-3' : 'gap-4',
      )}
    >
      <h2
        id={headingId}
        className={
          side
            ? 'flex min-h-7 items-center text-sm font-medium text-muted-foreground'
            : 'font-heading text-base font-semibold'
        }
      >
        {t('recordPage.comments.title')}
        {total ? (
          <span className='ms-2 text-sm font-normal text-muted-foreground tabular-nums'>
            {total}
          </span>
        ) : null}
      </h2>
      {canComment ? (
        <Composer
          side={side}
          type={type}
          recordId={recordId}
          onPosted={(comment) => {
            feed.prepend(comment);
            setDelta((old) => old + 1);
          }}
        />
      ) : null}
      {items === null ? (
        feed.failed ? (
          <div
            role='alert'
            className='flex flex-wrap items-center gap-3 text-sm'
          >
            <span className='text-muted-foreground'>
              {t('recordPage.comments.loadFailed')}
            </span>
            <Button variant='outline' size='sm' onClick={feed.retry}>
              {t('recordPage.retry')}
            </Button>
          </div>
        ) : (
          <div className='grid gap-3' aria-busy='true'>
            <Skeleton className='h-12 w-full' />
            <Skeleton className='h-12 w-full' />
          </div>
        )
      ) : items.length === 0 ? (
        <p className='flex items-center gap-2 text-sm text-muted-foreground'>
          <MessageSquare className='size-4' aria-hidden />
          {t('recordPage.comments.empty')}
        </p>
      ) : (
        <ul className='grid gap-4'>
          {items.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              onDelete={setDoomed}
              target={comment.id === targetId}
            />
          ))}
        </ul>
      )}
      {next ? (
        <Button
          variant='outline'
          size='sm'
          className='justify-self-start'
          disabled={loading}
          onClick={() => void feed.loadMore()}
        >
          {t('recordPage.comments.more')}
        </Button>
      ) : null}
      {feed.moreFailed ? (
        <p role='alert' className='text-sm text-muted-foreground'>
          {t('recordPage.comments.loadFailed')}
        </p>
      ) : null}
      <ConfirmDialog
        open={doomed !== null}
        onClose={() => setDoomed(null)}
        eyebrow={t('recordPage.comments.title')}
        title={t('recordPage.comments.deleteTitle')}
        description={t('recordPage.comments.deleteDescription')}
        cancelLabel={t('recordPage.cancel')}
        confirmLabel={t('recordPage.comments.delete')}
        onConfirm={() => doomed && void remove(doomed)}
      />
    </section>
  );
}
