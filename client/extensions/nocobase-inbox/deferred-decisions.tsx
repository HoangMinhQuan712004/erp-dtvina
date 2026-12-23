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
import { taskPath } from '#components/approval/model';
import { WORK_QUERY } from '#components/assignment/model';
import { APPROVAL_QUERY } from '../../pages/approval/inbox-model.js';
import {
  DeferredContext,
  UNDO_MS,
  type DeferredApi,
  type DeferredApproval,
} from './deferred-context.js';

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
      const failed: string[] = [];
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
              if (!response.ok) failed.push(item.taskId);
              return;
            }
            await api.request({
              path: `${taskPath(item.taskId)}/approve`,
              method: 'POST',
              json: body,
              headers: { 'Idempotency-Key': item.key },
            });
          } catch {
            failed.push(item.taskId);
          }
        }),
      );
      release(group.items.map((item) => item.taskId));
      if (!keepalive) {
        void queryClient.invalidateQueries({ queryKey: APPROVAL_QUERY });
        // An approval sends work on and moves the number on "Công việc".
        void queryClient.invalidateQueries({ queryKey: WORK_QUERY });
      }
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
                  failed: failed.length,
                }),
        });
        failedRef.current?.(failed);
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
      defer,
      onFailed: (ids) => failedRef.current?.(ids),
    }),
    [waiting, defer],
  );
  return (
    <DeferredContext.Provider value={value}>
      {children}
    </DeferredContext.Provider>
  );
}
