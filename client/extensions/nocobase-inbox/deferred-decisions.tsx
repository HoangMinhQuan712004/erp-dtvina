/**
 * Approving from the Inbox waits five seconds before it is sent (docs/design/inbox-redo.md, "Duyệt nhanh"): the row
 * turns to "Đã duyệt" at once and a toast offers "Hoàn tác", which only cancels the request that has not left yet.
 * Leaving the page (a link, a closed tab, a reload) sends what is waiting at once, so an action the person saw as done is
 * never lost: a closing page asks with `keepalive`, signing out waits for the answers, and what the page never heard back
 * about is sent again at the next visit (`PendingDecisionsRecovery`, #295). A request that fails puts its row back and
 * says so.
 *
 * Only Duyệt waits. Từ chối asks its reason and goes at once; it has no undo.
 */
import { resolveAppUrl, useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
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
import {
  dropDecisions,
  paperList,
  unbroken,
  registerSender,
  storedDecisions,
  storeDecisions,
  trackDecisions,
} from '#lib/pending-decisions';
import {
  decideRefusalText,
  setDecideRefused,
} from '#components/approval/decide-refused';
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
  readonly number?: string;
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
  language: string,
): string {
  const refusal = refusalOf(failure.error);
  const metadata = (
    (failure.error as { payload?: unknown } | undefined)?.payload as
      { error?: { metadata?: Record<string, string> } } | undefined
  )?.error?.metadata;
  const title = unbroken(
    failure.title.charAt(0).toLocaleUpperCase() + failure.title.slice(1),
  );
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
  if (refusal.reason)
    return t('inboxPage.decide.why.refused', {
      title,
      reason: decideRefusalText(failure.error, t, language),
    });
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
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const queryClient = useQueryClient();
  const userId = useAuthentication().session?.user.id;
  // The page itself is being closed or reloaded: nobody will read what comes back.
  const leaving = useRef(false);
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
    async (group: Group, keepalive: boolean): Promise<readonly string[]> => {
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
              else dropDecisions([item.taskId]);
              return;
            }
            await api.request({
              path: `${taskPath(item.taskId)}/approve`,
              method: 'POST',
              json: body,
              headers: { 'Idempotency-Key': item.key },
            });
            dropDecisions([item.taskId]);
            setDecideRefused(item.taskId);
          } catch (error) {
            const reason = refusalOf(error).reason;
            // The paper goes back to the list with why it was refused (#316); "decided already" is not its state.
            if (reason && reason !== 'TASK_NOT_PENDING')
              setDecideRefused(
                item.taskId,
                decideRefusalText(error, t, i18n.language),
              );
            failed.push({
              taskId: item.taskId,
              title: item.title,
              number: item.number,
              error,
            });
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
      if (!leaving.current) announceDecision(queryClient);
      if (failed.length > 0 && !leaving.current) {
        // Said to the person, so it is theirs to do again; an ended session keeps it for the next sign-in.
        dropDecisions(
          failed
            .filter(
              (failure) =>
                (failure.error as { status?: number } | undefined)?.status !==
                401,
            )
            .map((failure) => failure.taskId),
        );
        // One approval refused by a rule is said by the red strip on the paper and on its row (#316): no toast over it.
        const held = refusalOf(failed[0].error).reason;
        if (group.items.length > 1 || !held || held === 'TASK_NOT_PENDING')
          toaster.show({
            type: 'error',
            title:
              group.items.length === 1
                ? t('inboxPage.decide.failed', {
                    title: unbroken(group.items[0].title),
                  })
                : t('inboxPage.decide.failedSome', {
                    done: group.items.length - failed.length,
                    total: group.items.length,
                  }),
            description: [
              ...failed
                .slice(0, 3)
                .map((failure) => failureLine(t, failure, i18n.language)),
              ...(failed.length > 3
                ? [t('inboxPage.decide.andMore', { count: failed.length - 3 })]
                : []),
            ].join(' '),
          });
        failedRef.current?.(failed.map((failure) => failure.taskId));
      }
      return failed.map((failure) => failure.number ?? failure.title);
    },
    [api, i18n, queryClient, release, t, toaster],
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
      if (userId)
        storeDecisions(
          group.items.map(({ taskId, title, number, comment, key }) => ({
            taskId,
            title,
            number,
            comment,
            key,
            userId,
            at: Date.now(),
          })),
        );
      group.timer = setTimeout(() => {
        for (const item of group.items)
          groups.current.delete(`one:${item.taskId}`);
        trackDecisions(sendGroup(group, false));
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
          description:
            group.items.length > 1
              ? paperList(
                  group.items.map((item) => item.number ?? item.title),
                  (count) => t('inboxPage.decide.andMore', { count }),
                )
              : undefined,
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
              dropDecisions(group.items.map((item) => item.taskId));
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
    [release, sendGroup, t, toaster, userId],
  );

  /** Sends everything still waiting, for a page or a session that is going away. */
  const flush = useCallback(
    (keepalive: boolean) => {
      const pending = new Set<Group>();
      for (const [key, group] of groups.current)
        if (key === group.id) pending.add(group);
      for (const group of pending) {
        for (const item of group.items)
          groups.current.delete(`one:${item.taskId}`);
        trackDecisions(sendGroup(group, keepalive));
      }
    },
    [sendGroup],
  );

  useEffect(() => registerSender(() => flush(false)), [flush]);

  useEffect(() => {
    const unload = (event: BeforeUnloadEvent): void => {
      const open = [...groups.current.keys()].length > 0;
      // With no network nothing can be sent: the browser asks before the page goes.
      if (!navigator.onLine) {
        if (open) event.preventDefault();
        return;
      }
      flush(true);
    };
    const hide = (): void => {
      leaving.current = true;
      flush(true);
    };
    const show = (): void => {
      leaving.current = false;
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    window.addEventListener('beforeunload', unload);
    // Leaving the Inbox inside the application unmounts this provider.
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      window.removeEventListener('beforeunload', unload);
      flush(false);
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

/**
 * Approvals an earlier page never heard back about (a closed tab, no network, an ended session) are sent again with
 * their own operation keys, and the person is told how each ended. Mounted once, in the application's frame.
 */
export function PendingDecisionsRecovery(): null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const queryClient = useQueryClient();
  const userId = useAuthentication().session?.user.id;
  useEffect(() => {
    // One just made may still be waiting out its undo window in another tab.
    const settled = UNDO_MS + 3000;
    const mine = storedDecisions().filter((item) => item.userId === userId);
    if (!mine.length) return;
    const age = Date.now() - Math.max(...mine.map((item) => item.at));
    const timer = setTimeout(
      () => {
        const held = new Set(storedDecisions().map((item) => item.taskId));
        for (const item of mine) {
          if (!held.has(item.taskId)) continue;
          const done = (): void => {
            dropDecisions([item.taskId]);
            announceDecision(queryClient);
          };
          api
            .request({
              path: `${taskPath(item.taskId)}/approve`,
              method: 'POST',
              json: item.comment ? { comment: item.comment } : {},
              headers: { 'Idempotency-Key': item.key },
            })
            .then(
              () => {
                done();
                toaster.show({
                  type: 'success',
                  title: t('inboxPage.decide.recovered', { title: item.title }),
                });
              },
              (error: unknown) => {
                const why = (
                  error as {
                    payload?: { error?: { metadata?: { why?: string } } };
                  }
                ).payload?.error?.metadata?.why;
                done();
                // It went through before the page closed.
                if (why === 'decided' || why === 'approved') return;
                toaster.show({
                  type: 'error',
                  title: t('inboxPage.decide.failed', { title: item.title }),
                  description: failureLine(
                    t,
                    { ...item, error },
                    i18n.language,
                  ),
                  duration: 0,
                });
              },
            );
        }
      },
      Math.max(0, settled - age),
    );
    return () => clearTimeout(timer);
  }, [api, i18n, queryClient, t, toaster, userId]);
  return null;
}
