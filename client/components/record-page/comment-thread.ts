import { useApiClient, useRealtimeTopic } from '@nocobase/app-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { commentTopic } from './comment-topic.js';
import {
  recordPath,
  type CommentCounts,
  type CommentPage,
  type RecordComment,
} from './model.js';
import type { FeedFirstPage } from './use-paged-feed.js';

interface Thread {
  /** Newest first, as the server answers them. */
  readonly items: readonly RecordComment[];
  readonly next: string | null;
  readonly counts: CommentCounts;
}

const NO_COUNTS: CommentCounts = { all: 0, media: 0, files: 0 };

/**
 * A record's comments: the page read beside the bundle, older ones on scrolling up, and the whole loaded stretch read
 * again when the server says something changed (another person wrote, edited or deleted).
 */
export function useCommentThread(
  type: string,
  recordId: string,
  first: FeedFirstPage<RecordComment>,
) {
  const api = useApiClient();
  const path = `${recordPath(type, recordId)}/comments`;
  const base: CommentPage | undefined = first.data?.data;
  const [own, setOwn] = useState<{ base: unknown; thread: Thread } | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const thread: Thread | null =
    own && own.base === base
      ? own.thread
      : base
        ? {
            items: base.items,
            next: base.nextCursor,
            counts: base.counts ?? NO_COUNTS,
          }
        : null;
  const ref = useRef(thread);
  useEffect(() => {
    ref.current = thread;
  });
  const baseRef = useRef<unknown>(base);
  useEffect(() => {
    baseRef.current = base;
  });

  const put = useCallback((value: Thread) => {
    ref.current = value;
    setOwn({ base: baseRef.current, thread: value });
  }, []);

  /** Newest down to `through` in one answer. */
  const readThrough = useCallback(
    async (through: string | undefined): Promise<CommentPage> =>
      (
        await api.request<{ data: CommentPage }>({
          path,
          query: through ? { through, limit: 20 } : { limit: 20 },
        })
      ).data,
    [api, path],
  );

  const request = useRef(0);
  const refresh = useCallback(
    async (through?: string): Promise<void> => {
      const turn = ++request.current;
      const current = ref.current;
      // As far back as is on screen; with one page only, the newest page.
      const oldest =
        through ??
        (current && current.items.length > 20
          ? current.items.at(-1)?.id
          : undefined);
      try {
        const page = await readThrough(oldest);
        if (turn !== request.current) return;
        put({
          items: page.items,
          next: page.nextCursor,
          counts: page.counts ?? NO_COUNTS,
        });
      } catch {
        // What is shown stays; the next change or visit reads it again.
      }
    },
    [put, readThrough],
  );

  const loadMore = useCallback(async (): Promise<void> => {
    const current = ref.current;
    if (!current?.next || loading) return;
    setLoading(true);
    try {
      const { data } = await api.request<{ data: CommentPage }>({
        path,
        query: { limit: 20, cursor: current.next },
      });
      const latest = ref.current ?? current;
      const known = new Set(latest.items.map((item) => item.id));
      put({
        ...latest,
        items: [
          ...latest.items,
          ...data.items.filter((item) => !known.has(item.id)),
        ],
        next: data.nextCursor,
      });
      setMoreFailed(false);
    } catch {
      setMoreFailed(true);
    } finally {
      setLoading(false);
    }
  }, [api, loading, path, put]);

  const topic = commentTopic(type, recordId);
  useRealtimeTopic(
    topic,
    () => {
      void refresh();
    },
    { enabled: topic !== null },
  );

  return {
    items: thread?.items ?? null,
    next: thread?.next ?? null,
    counts: thread?.counts ?? null,
    failed: Boolean(first.error) && !base,
    retry: first.reload,
    loading,
    moreFailed,
    loadMore,
    refresh,
  };
}
