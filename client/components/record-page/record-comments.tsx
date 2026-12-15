import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Popover as PopoverPrimitive } from '@base-ui/react/popover';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import { useSearchParams } from 'react-router';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { RowActions } from '#components/row-actions';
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
import { hoverReveal, SideSection } from './side-section.js';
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

/** Whether the main pointer is a finger: the mention list then opens upward, clear of the on-screen keyboard. */
function usesTouch(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * The "@" suggestions: a floating list anchored to the comment box, as wide as the box, below it with a mouse and above
 * it under touch, flipping when there is no room, never clipped by the column or the screen (components.md, rule 9).
 * The caret stays in the text box: the list takes no focus and `aria-activedescendant` names the active row.
 */
function MentionPopup({
  anchor,
  open,
  id,
  options,
  active,
  hidden,
  onPick,
}: {
  readonly anchor: RefObject<HTMLElement | null>;
  readonly open: boolean;
  readonly id: string;
  readonly options: readonly PersonRef[];
  readonly active: number;
  readonly hidden: boolean;
  readonly onPick: (person: PersonRef) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <PopoverPrimitive.Root open={open}>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          anchor={anchor}
          side={usesTouch() ? 'top' : 'bottom'}
          align='start'
          sideOffset={4}
          className='isolate z-50'
        >
          <PopoverPrimitive.Popup
            id={id}
            role='listbox'
            data-slot='record-mention-list'
            aria-label={t('recordPage.comments.mentionList')}
            initialFocus={false}
            finalFocus={false}
            className='z-50 max-h-64 w-(--anchor-width) min-w-60 overflow-y-auto rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden'
          >
            {options.map((person, index) => (
              <div
                key={person.id}
                id={`${id}-${index}`}
                role='option'
                aria-selected={index === active}
                className={cn(
                  'flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 pointer-coarse:min-h-11',
                  index === active && 'bg-accent',
                )}
                onMouseDown={(event) => {
                  event.preventDefault();
                  onPick(person);
                }}
              >
                <PersonAvatar
                  id={person.id}
                  name={person.name}
                  size={24}
                  decorative
                />
                <span className='min-w-0 break-words'>{person.name}</span>
              </div>
            ))}
            {hidden ? (
              <div
                role='option'
                aria-selected={false}
                aria-disabled
                className='flex min-h-9 items-center px-2 text-muted-foreground'
              >
                {t('recordPage.comments.mentionHidden')}
              </div>
            ) : null}
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/**
 * The box to write a comment, with "@" to name a person who then gets a notice. At rest it is one line; focused or
 * holding text it opens to three lines with the hint and Gửi (components.md, rule 6).
 */
function Composer({
  type,
  recordId,
  onPosted,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly onPosted: (comment: RecordComment) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [body, setBody] = useState('');
  const [focused, setFocused] = useState(false);
  const [picked, setPicked] = useState<PersonRef[]>([]);
  const [mention, setMention] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const [active, setActive] = useState(0);
  // One operation key per comment: a retried send after a lost answer posts it once (submission.md).
  const submission = useSubmission();
  const busy = submission.submitting;
  const expanded = focused || body !== '';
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
    // An empty box folds back to one line; the drawer around it keeps its own Esc for when nothing is focused here.
    if (event.key === 'Escape' && body === '') {
      event.stopPropagation();
      event.currentTarget.blur();
      return;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void post();
    }
  };
  const listId = `${id}-mentions`;
  return (
    <div className='mb-2 grid shrink-0 gap-2'>
      <label htmlFor={`${id}-body`} className='sr-only'>
        {t('recordPage.comments.label')}
      </label>
      <div ref={anchorRef} className='relative'>
        {/* One framed box. The disabled Gửi inside must not grey the whole box (the group dims itself on any disabled child). */}
        <InputGroup className='has-disabled:bg-transparent has-disabled:opacity-100 dark:has-disabled:bg-input/30'>
          <InputGroupTextarea
            ref={textRef}
            id={`${id}-body`}
            value={body}
            maxLength={MAX_LENGTH}
            rows={expanded ? 3 : 1}
            placeholder={t('recordPage.comments.placeholder')}
            role='combobox'
            aria-autocomplete='list'
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={open ? `${listId}-${active}` : undefined}
            aria-describedby={`${id}-hint`}
            className={
              expanded
                ? 'max-h-60 min-h-20'
                : 'max-h-8 min-h-8 pointer-coarse:max-h-11 pointer-coarse:min-h-11'
            }
            onChange={(event) => {
              setBody(event.target.value);
              track(
                event.target.value,
                event.target.selectionStart ?? event.target.value.length,
              );
            }}
            onFocus={() => setFocused(true)}
            onKeyDown={onKeyDown}
            onBlur={() => {
              setFocused(false);
              setTimeout(() => setMention(null), 150);
            }}
          />
          {/* The long sentence is for screen readers only; the visible hint is the short one. */}
          <p id={`${id}-hint`} className='sr-only'>
            {t('recordPage.comments.hint')}
          </p>
          {expanded ? (
            <InputGroupAddon
              align='block-end'
              className='justify-between gap-2'
            >
              <p
                aria-hidden
                className='text-xs font-normal text-muted-foreground pointer-coarse:invisible'
              >
                {t('recordPage.comments.hintShort')}
              </p>
              <Button
                size='sm'
                className='ms-auto'
                title='Ctrl+Enter'
                // Mouse down must not take the focus off the box before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => void post()}
                disabled={busy || !body.trim()}
              >
                {t('recordPage.comments.send')}
              </Button>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
        <MentionPopup
          anchor={anchorRef}
          open={open}
          id={listId}
          options={options}
          active={active}
          hidden={hidden}
          onPick={pick}
        />
      </div>
    </div>
  );
}

/** How long the tint of a linked comment stays before it fades (components.md, rule 8). */
const TARGET_TINT_MS = 2400;

function CommentItem({
  comment,
  onDelete,
  target = false,
}: {
  readonly comment: RecordComment;
  readonly onDelete: (comment: RecordComment) => void;
  /** The comment a notice links to (`?comment=<id>`): scrolled to, focused and tinted once it has loaded. */
  readonly target?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLLIElement>(null);
  const [faded, setFaded] = useState(false);
  useEffect(() => {
    if (!target || !ref.current) return;
    ref.current.scrollIntoView?.({ block: 'center' });
    ref.current.focus({ preventScroll: true });
    const timer = setTimeout(() => setFaded(true), TARGET_TINT_MS);
    return () => clearTimeout(timer);
  }, [target]);
  return (
    <li
      ref={ref}
      id={`comment-${comment.id}`}
      tabIndex={target ? -1 : undefined}
      data-target={target || undefined}
      data-faded={target && faded ? true : undefined}
      className={cn(
        'group/item min-w-0 py-2 outline-none',
        // The tint runs the full width of the block: the list's own padding is taken back, so it is never cut off.
        target &&
          '-mx-4 bg-accent px-4 transition-colors duration-700 motion-reduce:transition-none',
        target && faded && 'bg-transparent',
      )}
      data-slot='record-comment'
    >
      <div className='flex min-h-7 min-w-0 items-center gap-2'>
        <PersonAvatar
          id={comment.author.id}
          name={comment.author.name}
          size={24}
          decorative
        />
        <span className='min-w-0 truncate text-sm font-semibold'>
          {comment.author.name}
        </span>
        <time
          dateTime={comment.createdAt}
          title={new Date(comment.createdAt).toLocaleString(i18n.language)}
          className='shrink-0 text-xs text-muted-foreground'
        >
          {relativeTime(comment.createdAt, i18n.language)}
        </time>
        {comment.mine ? (
          <div className={cn('ms-auto', hoverReveal)}>
            <RowActions
              label={t('recordPage.comments.actions')}
              actions={[
                {
                  key: 'delete',
                  label: t('recordPage.comments.delete'),
                  destructive: true,
                  onClick: () => onDelete(comment),
                },
              ]}
            />
          </div>
        ) : null}
      </div>
      <p className='ps-8 text-sm leading-6 whitespace-pre-wrap break-words'>
        {commentParts(comment.body, comment.mentions).map((part) =>
          part.kind === 'text' ? (
            <span key={part.at}>{part.text}</span>
          ) : (
            <span key={part.at} className='font-medium text-primary'>
              @{part.person.name}
            </span>
          ),
        )}
      </p>
    </li>
  );
}

/**
 * "Bình luận" under every tab but Nhật ký (record-page.md): internal talk about the record, newest first, twenty at a
 * time. Anyone who may view the record may comment; "@" names a person, who gets an Inbox notice when they may view it.
 * In the side column the heading and the box stay put and only the list scrolls (`record-comments-list`).
 */
export function RecordComments({
  type,
  recordId,
  canComment,
  count,
  first,
  placement = 'main',
  onTotal,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly canComment: boolean;
  /** `'side'`: the last block of the wide page's side column; `'main'`: a block of the narrow page's main column. */
  readonly placement?: 'side' | 'main' | 'tab';
  /** The first page, read by `RecordPage` beside its bundle (`useFeedFirstPage`). */
  readonly first: FeedFirstPage<RecordComment>;
  /** The number the page bundle counted, for the heading before the list loads. */
  readonly count?: number;
  /** Told the number after every comment sent or deleted here, so the "Bình luận N" tab follows the block. */
  readonly onTotal?: (total: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [searchParams] = useSearchParams();
  const targetId = searchParams.get('comment');
  const side = placement === 'side';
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
  useEffect(() => {
    if (total !== undefined) onTotal?.(total);
  }, [total, onTotal]);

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
    <SideSection
      dataSlot='record-comments'
      placement={placement}
      title={t('recordPage.comments.title')}
      count={total}
      className={cn(side && 'flex min-h-0 flex-1 flex-col')}
    >
      {canComment ? (
        <Composer
          type={type}
          recordId={recordId}
          onPosted={(comment) => {
            feed.prepend(comment);
            setDelta((old) => old + 1);
          }}
        />
      ) : null}
      <div
        data-slot='record-comments-list'
        // The list's padding is the block's own, so a tinted comment can run to the column's edges.
        className={cn(side && '-mx-4 min-h-0 flex-1 overflow-y-auto px-4')}
      >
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
          <p className='text-sm text-muted-foreground'>
            {t('recordPage.comments.empty')}
          </p>
        ) : (
          <ul className='flex flex-col'>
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
            variant='ghost'
            size='sm'
            className='w-full'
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
      </div>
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
    </SideSection>
  );
}
