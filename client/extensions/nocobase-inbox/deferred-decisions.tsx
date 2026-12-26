/**
 * Approving from the Inbox waits five seconds before it is sent (docs/design/inbox-redo.md, "Duyệt nhanh"): the row
 * turns to "Đã duyệt" at once and a toast offers "Hoàn tác", which only cancels the request that has not left yet.
 * Leaving the page (a link, a closed tab, a reload) sends what is waiting at once, with `keepalive`, so an action the
 * person saw as done is never lost. A request that fails puts its row back and says so.
 *
 * Only Duyệt waits. Từ chối asks its reason and goes at once; it has no undo.
 */
import { resolveAppUrl, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { operationKey } from '#lib/server-clock';
import { refusalOf, taskPath } from '#components/approval/model';
import { announceDecision } from '#components/approval/decided';
import {
  DeferredContext,
  UNDO_MS,
  type DeferredApi,
  type DeferredApproval,
} from './deferred-context.js';

/** Why one approval of a batch did not go through, and whether its task has left the list. */
interface Failure {
  readonly taskId: string;
  readonly title: string;
  readonly error: unknown;
}

/** What a run that ended says of its paper (`metadata.why` of `TASK_NOT_PENDING`). */
const ENDED = new Set([
  'withdrawn',
  'cancelled',
  'returned',
  'rejected',
  'approved',
]);

function failureLine(
  t: (key: string, values?: Record<string, unknown>) => string,
  failure: Failure,
): string {
  const refusal = refusalOf(failure.error);
  const metadata = (
    (failure.error as { payload?: unknown } | undefined)?.payload as
      { error?: { metadata?: Record<string, string> } } | undefined
  )?.error?.metadata;
  const title =
    failure.title.charAt(0).toLocaleUpperCase() + failure.title.slice(1);
  const why = metadata?.why ?? '';
  if (refusal.reason === 'TASK_NOT_PENDING') {
    if (why === 'decided')
      return t('inboxPage.decide.why.decided', {
        title,
        name: metadata?.decidedByName ?? '',
      });
    return t(`inboxPage.decide.why.${ENDED.has(why) ? why : 'changed'}`, {
      title,
    });
  }
  if (refusal.key)
    return t('inboxPage.decide.why.refused', { title, reason: t(refusal.key) });
  return t('inboxPage.decide.why.unsent', { title });
}

interface Group {
  readonly id: string;
  readonly items: readonly (DeferredApproval & { readonly key: string })[];
  timer: ReturnType<typeof setTimeout> | null;
  toast: string | null;
}

export function DeferredApprovalsProvider({
  children,
  onFailed,
}: {
  readonly children: ReactNode;
  /** The page's reaction to a failed request, such as selecting the failed rows again. */
  readonly onFailed?: (ids: readonly string[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const queryClient = useQueryClient();
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(new Set());
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const groups = useRef(new Map<string, Group>());
  const failedRef = useRef(onFailed);
  useEffect(() => {
    failedRef.current = onFailed;
  });

  const release = useCallback((ids: readonly string[]) => {
    setWaiting((current) => {
      const next = new Set(current);
      for (const id of ids) next.delete(id);
      return next;
    });
  }, []);

  const sendGroup = useCallback(
    async (group: Group, keepalive: boolean): Promise<void> => {
      groups.current.delete(group.id);
      if (group.timer) clearTimeout(group.timer);
      if (group.toast) toaster.close(group.toast);
      const failed: Failure[] = [];
      await Promise.all(
        group.items.map(async (item) => {
          const body = item.comment ? { comment: item.comment } : {};
          try {
            if (keepalive) {
              // The page is going away: only `fetch` can ask to outlive it.
              const response = await fetch(
                resolveAppUrl(`/api/${taskPath(item.taskId)}/approve`),
                {
                  method: 'POST',
                  keepalive: true,
                  credentials: 'same-origin',
                  headers: {
                    'Content-Type': 'application/json',
                    'Idempotency-Key': item.key,
                  },
                  body: JSON.stringify(body),
                },
              );
              if (!response.ok) failed.push({ ...item, error: undefined });
              return;
            }
            await api.request({
              path: `${taskPath(item.taskId)}/approve`,
              method: 'POST',
              json: body,
              headers: { 'Idempotency-Key': item.key },
            });
          } catch (error) {
            failed.push({ taskId: item.taskId, title: item.title, error });
          }
        }),
      );
      setSent((current) => {
        const refused = new Set(failed.map((failure) => failure.taskId));
        const next = new Set(current);
        for (const item of group.items)
          if (!refused.has(item.taskId)) next.add(item.taskId);
        return next;
      });
      release(group.items.map((item) => item.taskId));
      // An approval also sends work on and moves the number on "Công việc".
      if (!keepalive) announceDecision(queryClient);
      if (failed.length > 0 && !keepalive) {
        toaster.show({
          type: 'error',
          title:
            group.items.length === 1
              ? t('inboxPage.decide.failed', {
                  title: group.items[0].title,
                })
              : t('inboxPage.decide.failedSome', {
                  done: group.items.length - failed.length,
                  total: group.items.length,
                }),
          description: failed
            .map((failure) => failureLine(t, failure))
            .join(' '),
        });
        failedRef.current?.(failed.map((failure) => failure.taskId));
      }
    },
    [api, queryClient, release, t, toaster],
  );

  const defer = useCallback(
    (approvals: readonly DeferredApproval[]) => {
      const fresh = approvals.filter(
        (item) => !groups.current.has(`one:${item.taskId}`),
      );
      if (fresh.length === 0) return;
      const group: Group = {
        id: `g${Date.now()}.${Math.random().toString(36).slice(2)}`,
        items: fresh.map((item) => ({
          ...item,
          key: operationKey(),
        })),
        timer: null,
        toast: null,
      };
      for (const item of group.items)
        groups.current.set(`one:${item.taskId}`, group);
      groups.current.set(group.id, group);
      setWaiting(
        (current) => new Set([...current, ...fresh.map((item) => item.taskId)]),
      );
      group.timer = setTimeout(() => {
        for (const item of group.items)
          groups.current.delete(`one:${item.taskId}`);
        void sendGroup(group, false);
      }, UNDO_MS);
      const shownAt = Date.now();
      const show = (after: string | undefined): void => {
        group.toast = toaster.show({
          type: 'success',
          title:
            group.items.length === 1
              ? [
                  t('inboxPage.decide.approved', {
                    title: group.items[0].title,
                  }),
                  after,
                ]
                  .filter(Boolean)
                  .join('. ')
              : t('inboxPage.decide.approvedMany', {
                  count: group.items.length,
                }),
          duration: UNDO_MS - (Date.now() - shownAt),
          action: {
            label: t('inboxPage.decide.undo'),
            onClick: () => {
              if (!groups.current.has(group.id)) return;
              if (group.timer) clearTimeout(group.timer);
              groups.current.delete(group.id);
              for (const item of group.items)
                groups.current.delete(`one:${item.taskId}`);
              release(group.items.map((item) => item.taskId));
            },
          },
        });
      };
      const said = group.items[0].after;
      show(typeof said === 'string' ? said : undefined);
      if (group.items.length === 1 && said instanceof Promise)
        void said.then((after) => {
          // Undone or already sent: nothing to say again.
          if (!after || !groups.current.has(group.id) || !group.toast) return;
          toaster.close(group.toast);
          show(after);
        });
    },
    [release, sendGroup, t, toaster],
  );

  /** Sends everything still waiting, for a page that is going away. */
  const flush = useCallback(() => {
    const pending = new Set<Group>();
    for (const [key, group] of groups.current)
      if (key === group.id) pending.add(group);
    for (const group of pending) {
      for (const item of group.items)
        groups.current.delete(`one:${item.taskId}`);
      void sendGroup(group, true);
    }
  }, [sendGroup]);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    // Leaving the Inbox inside the application unmounts this provider.
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [flush]);

  const value = useMemo<DeferredApi>(
    () => ({
      waiting,
      sent,
      defer,
      onFailed: (ids) => failedRef.current?.(ids),
    }),
    [waiting, sent, defer],
  );
  return (
    <DeferredContext.Provider value={value}>
      {children}
    </DeferredContext.Provider>
  );
}
