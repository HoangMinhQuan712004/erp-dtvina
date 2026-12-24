import { cssZoom } from '#lib/css-zoom';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { UploadCloud } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import { useSearchParams } from 'react-router';

import { ConfirmDialog } from '#components/overlay';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { FilePreviewDialog } from '#extensions/nocobase-file-component-ui/index';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import {
  CommentComposer,
  type ComposerHandle,
  type ReplyTarget,
} from './comment-composer.js';
import { CommentItem, FileCard, MediaTile } from './comment-item.js';
import { stamp } from './comment-time.js';
import { useCommentThread } from './comment-thread.js';
import { CommentViewer, type ViewedFile } from './comment-viewer.js';
import { FeedChips } from './feed-chips.js';
import {
  previewRecord,
  recordPath,
  type CommentFile,
  type ListedCommentFile,
  type RecordComment,
} from './model.js';
import { useFillHeight } from './use-fill-height.js';
import type { FeedFirstPage } from './use-paged-feed.js';

type Filter = 'all' | 'media' | 'files';

/** The nearest ancestor that scrolls, or the page. */
function scrollerOf(node: HTMLElement): Element {
  for (let at = node.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      at.scrollHeight > at.clientHeight
    )
      return at;
  }
  return document.scrollingElement ?? document.documentElement;
}

const viewed = (comment: RecordComment): ViewedFile[] =>
  comment.files
    .filter((file) => file.kind !== 'file')
    .map((file) => ({
      ...file,
      author: comment.author.name,
      createdAt: comment.createdAt,
    }));

/** The pane is too narrow for the column of who and when (under `@2xl`): each comment is a bubble with its own menu. */
function useCompact(ref: RefObject<HTMLElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const width = node.clientWidth;
      const rem =
        parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      // A hidden tab measures 0: keep what it was.
      if (width) setCompact(width < 42 * rem);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return compact;
}

/** "Ảnh, video" and "Tệp": every file of the record's comments, with who sent it; a press goes to the message. */
function FilesView({
  type,
  recordId,
  kind,
  refreshKey,
  onGo,
  onOpen,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly kind: 'media' | 'file';
  readonly refreshKey: unknown;
  readonly onGo: (commentId: string) => void;
  readonly onOpen: (
    files: readonly ListedCommentFile[],
    file: ListedCommentFile,
  ) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const path = `${recordPath(type, recordId)}/commentFiles`;
  const list = useListData<{
    data: { items: ListedCommentFile[]; nextCursor: string | null };
  }>(`${path}?kind=${kind}&limit=40`, { keepPreviousData: true });
  const { reload } = list;
  const seen = useRef(refreshKey);
  useEffect(() => {
    if (seen.current === refreshKey) return;
    seen.current = refreshKey;
    reload();
  }, [refreshKey, reload]);
  const [more, setMore] = useState<{
    base: unknown;
    items: ListedCommentFile[];
    next: string | null;
  } | null>(null);
  const base = list.data?.data;
  const own = more && more.base === base ? more : null;
  const items = base ? [...base.items, ...(own?.items ?? [])] : null;
  const next = own ? own.next : (base?.nextCursor ?? null);
  if (!items)
    return list.error ? (
      <p role='alert' className='text-sm text-muted-foreground'>
        {t('recordPage.comments.loadFailed')}{' '}
        <Button variant='outline' size='sm' onClick={reload}>
          {t('recordPage.retry')}
        </Button>
      </p>
    ) : (
      <Skeleton className='h-32 w-full' />
    );
  const meta = (file: ListedCommentFile) => (
    <button
      type='button'
      className='min-h-8 min-w-0 truncate text-left text-xs text-muted-foreground underline-offset-2 outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
      onClick={() => onGo(file.commentId)}
    >
      {t('recordPage.comments.sentBy', {
        author: file.author.name,
        time: stamp(file.createdAt, t, i18n.language),
      })}
    </button>
  );
  return (
    <div className='grid gap-3' data-slot={`comment-${kind}-view`}>
      {!items.length ? (
        <p className='text-sm text-muted-foreground'>
          {t('recordPage.comments.noFiles')}
        </p>
      ) : kind === 'media' ? (
        <ul className='grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,180px)]'>
          {items.map((file) => (
            <li key={file.id} className='grid min-w-0'>
              <MediaTile file={file} onOpen={() => onOpen(items, file)} />
              {meta(file)}
            </li>
          ))}
        </ul>
      ) : (
        <ul className='divide-y rounded-xl border'>
          {items.map((file) => (
            <li
              key={file.id}
              className='flex min-w-0 flex-wrap items-center justify-between gap-2 p-2'
            >
              <FileCard file={file} onOpen={() => onOpen(items, file)} />
              {meta(file)}
            </li>
          ))}
        </ul>
      )}
      {next ? (
        <Button
          variant='ghost'
          className='justify-self-center'
          onClick={() => {
            void api
              .request<{
                data: { items: ListedCommentFile[]; nextCursor: string | null };
              }>({ path, query: { kind, limit: 40, cursor: next } })
              .then(({ data }) =>
                setMore({
                  base,
                  items: [...(own?.items ?? []), ...data.items],
                  next: data.nextCursor,
                }),
              )
              .catch(() => undefined);
          }}
        >
          {t('recordPage.comments.more')}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * "Bình luận" of a record (de-bai-binh-luan-nhat-ky.md, owner 2026-12-22): the talk about it, oldest above and newest
 * below, with pictures, videos and files; the box to write at the bottom. Anyone who may view the record may read and
 * write. Older messages load on scrolling up, and others' appear as they are written.
 */
export function RecordComments({
  type,
  recordId,
  canComment,
  first,
  open,
  onTotal,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly canComment: boolean;
  /** The first page, read by `RecordPage` beside its bundle (`useFeedFirstPage`). */
  readonly first: FeedFirstPage<RecordComment>;
  /** The tab is the one shown. */
  readonly open: boolean;
  /** Told the number of comments, for the tab's count. */
  readonly onTotal?: (total: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [searchParams] = useSearchParams();
  const linked = searchParams.get('comment');
  const thread = useCommentThread(type, recordId, first);
  const { items, next, counts, refresh, loadMore } = thread;
  const [filter, setFilter] = useState<Filter>('all');
  const [reply, setReply] = useState<ReplyTarget | null>(null);
  const [doomed, setDoomed] = useState<RecordComment | null>(null);
  const [target, setTarget] = useState<string | null>(linked);
  const [dragging, setDragging] = useState(false);
  const [viewing, setViewing] = useState<{
    files: readonly ViewedFile[];
    index: number | null;
  }>({ files: [], index: null });
  const [preview, setPreview] = useState<CommentFile | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const rootRef = useRef<HTMLElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // The list that scrolls, with the box to write under it at the foot of the pane.
  const boxRef = useRef<HTMLDivElement>(null);
  const height = useFillHeight(rootRef, open);
  const compact = useCompact(rootRef);
  const atEnd = useRef(true);
  const placed = useRef(false);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const toEnd = useCallback(() => {
    requestAnimationFrame(() => {
      const box = boxRef.current;
      if (box) box.scrollTop = box.scrollHeight;
      // Under a tall band above the tabs the pane itself has to move for the foot to show.
      rootRef.current?.scrollIntoView?.({ block: 'nearest' });
    });
  }, []);

  const total = counts?.all;
  useEffect(() => {
    if (total !== undefined) onTotal?.(total);
  }, [total, onTotal]);

  // A linked, quoted or filed comment: read down to it when it is not loaded, then bring it into view.
  useEffect(() => {
    if (!open || !target || !items || filter !== 'all') return;
    if (!items.some((item) => item.id === target)) {
      void refresh(target);
      return;
    }
    const node = document.getElementById(`comment-${target}`);
    node?.scrollIntoView?.({ block: 'center' });
    node?.focus({ preventScroll: true });
    placed.current = true;
    const timer = setTimeout(() => setTarget(null), 2400);
    return () => clearTimeout(timer);
  }, [open, target, items, filter, refresh]);

  // The tab opens at the end, and stays there when a new message comes while the person is at the end.
  const newest = items?.[0]?.id;
  useEffect(() => {
    if (!open || newest === undefined || target || filter !== 'all') return;
    if (!placed.current || atEnd.current) {
      placed.current = true;
      toEnd();
    }
  }, [open, newest, filter, target, toEnd]);
  useEffect(() => {
    if (height && placed.current && atEnd.current) toEnd();
  }, [height, toEnd]);

  // Scrolling up reads older ones, and what was on screen stays where it was.
  useEffect(() => {
    const top = topRef.current;
    if (!open || !next || !top || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || !placed.current) return;
        const eldest = rootRef.current?.querySelector<HTMLElement>(
          '[data-slot=record-comment]',
        );
        if (eldest)
          anchor.current = {
            id: eldest.id,
            top: eldest.getBoundingClientRect().top,
          };
        void loadMore();
      },
      { root: boxRef.current, rootMargin: '100px 0px 0px 0px' },
    );
    observer.observe(top);
    return () => observer.disconnect();
  }, [open, next, loadMore]);
  useLayoutEffect(() => {
    const kept = anchor.current;
    if (!kept || !rootRef.current) return;
    const node = document.getElementById(kept.id);
    if (!node) return;
    const delta = node.getBoundingClientRect().top - kept.top;
    if (delta) scrollerOf(node).scrollTop += delta / cssZoom(node);
    anchor.current = null;
  }, [items?.length]);
  useEffect(() => {
    const end = endRef.current;
    if (!end || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        atEnd.current = Boolean(entries[0]?.isIntersecting);
      },
      { root: boxRef.current },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, []);

  const goTo = (commentId: string) => {
    setFilter('all');
    setTarget(commentId);
  };
  const openMedia = (fileId: string) => {
    const files = [...(items ?? [])].reverse().flatMap(viewed);
    const index = files.findIndex((file) => file.id === fileId);
    if (index >= 0) setViewing({ files, index });
  };
  const openListed = (
    files: readonly ListedCommentFile[],
    file: ListedCommentFile,
  ) => {
    if (file.kind === 'file') return setPreview(file);
    const media = files.map((item) => ({ ...item, author: item.author.name }));
    setViewing({
      files: media,
      index: media.findIndex((item) => item.id === file.id),
    });
  };

  async function remove(comment: RecordComment): Promise<void> {
    try {
      await api.request({
        path: `${recordPath(type, recordId)}/comments/${encodeURIComponent(comment.id)}`,
        method: 'DELETE',
      });
      await refresh();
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

  const dropping = canComment && filter === 'all';
  const drop = dropping
    ? {
        onDragOver: (event: DragEvent) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setDragging(true);
        },
        onDragLeave: (event: DragEvent<HTMLElement>) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragging(false);
        },
        onDrop: (event: DragEvent) => {
          setDragging(false);
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          composer.current?.add([...event.dataTransfer.files]);
        },
      }
    : {};
  const chips: readonly [Filter, number | undefined][] = [
    ['all', counts?.all],
    ['media', counts?.media],
    ['files', counts?.files],
  ];

  return (
    <section
      ref={rootRef}
      data-slot='record-comments'
      aria-label={t('recordPage.comments.title')}
      className='@container relative flex min-h-96 min-w-0 flex-col gap-3'
      style={height ? { height, minHeight: 0 } : undefined}
      {...drop}
    >
      <FeedChips
        label={t('recordPage.comments.filter')}
        value={filter}
        chips={chips.map(([key, count]) => ({
          key,
          label: t(`recordPage.comments.filters.${key}`),
          count,
        }))}
        onChange={setFilter}
      />

      <div
        ref={boxRef}
        data-slot='comment-list'
        className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto @2xl:rounded-xl @2xl:border'
      >
        {filter !== 'all' ? (
          <FilesView
            type={type}
            recordId={recordId}
            kind={filter === 'media' ? 'media' : 'file'}
            refreshKey={`${counts?.media}:${counts?.files}`}
            onGo={goTo}
            onOpen={openListed}
          />
        ) : items === null ? (
          thread.failed ? (
            <div
              role='alert'
              className='flex flex-wrap items-center gap-3 text-sm'
            >
              <span className='text-muted-foreground'>
                {t('recordPage.comments.loadFailed')}
              </span>
              <Button variant='outline' size='sm' onClick={thread.retry}>
                {t('recordPage.retry')}
              </Button>
            </div>
          ) : (
            <div className='grid gap-3' aria-busy='true'>
              <Skeleton className='h-16 w-full' />
              <Skeleton className='h-16 w-full' />
            </div>
          )
        ) : (
          <>
            <div ref={topRef} className='-mb-3' />
            {next ? (
              <Button
                variant='ghost'
                size='sm'
                className='self-center'
                disabled={thread.loading}
                onClick={() => void loadMore()}
              >
                {t('recordPage.comments.older')}
              </Button>
            ) : null}
            {thread.moreFailed ? (
              <p role='alert' className='text-sm text-muted-foreground'>
                {t('recordPage.comments.loadFailed')}
              </p>
            ) : null}
            {items.length === 0 ? (
              <p className='m-auto px-4 py-8 text-center text-sm text-muted-foreground'>
                {t('recordPage.comments.empty')}
              </p>
            ) : (
              <ul className='flex shrink-0 flex-col gap-3 @2xl:gap-0'>
                {[...items].reverse().map((comment) => (
                  <CommentItem
                    key={comment.id}
                    type={type}
                    recordId={recordId}
                    comment={comment}
                    canComment={canComment}
                    compact={compact}
                    target={comment.id === target}
                    onReply={() => {
                      setReply({
                        id: comment.id,
                        author: comment.author.name,
                        excerpt:
                          comment.body || (comment.files[0]?.filename ?? ''),
                      });
                      composer.current?.focus();
                    }}
                    onDelete={() => setDoomed(comment)}
                    onEdited={() => void refresh()}
                    onQuote={goTo}
                    onOpenMedia={openMedia}
                    onOpenFile={setPreview}
                  />
                ))}
              </ul>
            )}
          </>
        )}
        <div ref={endRef} className='shrink-0' />
      </div>

      {canComment ? (
        <div className={cn('shrink-0', filter !== 'all' && 'hidden')}>
          <CommentComposer
            ref={composer}
            type={type}
            recordId={recordId}
            reply={reply}
            onCancelReply={() => setReply(null)}
            onRestoreReply={setReply}
            onPosted={() => {
              atEnd.current = true;
              void refresh().then(toEnd);
            }}
          />
        </div>
      ) : null}

      {dragging ? (
        <div
          data-slot='comment-drop'
          className='pointer-events-none absolute inset-0 z-20 grid place-content-center justify-items-center gap-2 rounded-xl border-2 border-dashed border-primary bg-card/95 px-4 text-center'
        >
          <UploadCloud className='size-8 text-primary' aria-hidden />
          <p className='font-semibold'>{t('recordPage.comments.drop.title')}</p>
          <p className='text-sm text-muted-foreground'>
            {t('recordPage.comments.drop.hint')}
          </p>
        </div>
      ) : null}

      <CommentViewer
        files={viewing.files}
        index={viewing.index}
        onIndex={(index) => setViewing((old) => ({ ...old, index }))}
      />
      <FilePreviewDialog
        files={preview ? [previewRecord(preview)] : []}
        open={preview !== null}
        onOpenChange={(value) => {
          if (!value) setPreview(null);
        }}
      />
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
