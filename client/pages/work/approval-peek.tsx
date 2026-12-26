/**
 * A document waiting for the viewer, opened on "Công việc" itself (#249): the Inbox's own drawer over the tab, so the
 * sidebar stays on "Công việc" and closing, Esc or Back leave the person where they were. `?approvalTask=` names it.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import type { TaskItem } from '#components/approval/model';
import { useDeferredApprovals } from '#extensions/nocobase-inbox/deferred-context';
import { InboxDrawer } from '#extensions/nocobase-inbox/inbox-drawer';
import { buildRows, type InboxRow } from '#extensions/nocobase-inbox/rows';

export function ApprovalPeek({
  taskId,
  tasks,
  spoken,
}: {
  readonly taskId: string;
  /** The waiting tasks in the order the tab lists them, the ones inside their undo window included. */
  readonly tasks: readonly TaskItem[];
  /** What the undo toast calls a document. */
  readonly spoken: (task: TaskItem) => string;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const deferred = useDeferredApprovals();

  // A task just decided leaves the list while its drawer is still open: the last one seen keeps the drawer's words.
  const found = tasks.find((task) => task.taskId === taskId);
  const [seen, setSeen] = useState(found);
  if (found && found !== seen) setSeen(found);
  const task = found ?? (seen?.taskId === taskId ? seen : undefined);

  const built = task
    ? buildRows({
        items: [],
        tasks: [task],
        work: [],
        handled: [],
        doneWork: [],
        sent: [],
        t,
      })[0]
    : undefined;
  // A link to a task that is not in the list: the drawer reads it by its id.
  const row: InboxRow = built ?? {
    key: `task:${taskId}`,
    kind: 'approval',
    selection: { kind: 'task', id: taskId },
    at: '',
    title: t('inboxPage.drawer.untitled'),
    sentence: null,
    needsAction: false,
    unread: false,
    itemIds: [],
    count: 1,
    amount: null,
    dueAt: null,
    overdue: false,
    sender: null,
    link: null,
    href: null,
    doc: null,
    statusKey: null,
  };

  const listed = tasks.filter(
    (one) => one.taskId === taskId || !deferred.waiting.has(one.taskId),
  );
  const at = listed.findIndex((one) => one.taskId === taskId);
  const approvable = (one: TaskItem) =>
    one.taskId !== taskId &&
    one.kind !== 'consult' &&
    !deferred.waiting.has(one.taskId);

  const without = new URLSearchParams(params);
  without.delete('approvalTask');
  const closeTo = `${location.pathname}?${without}`;
  // The entry is replaced and keeps where it came from, so × still returns to the tab as it was left.
  const open = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('approvalTask', id);
    void navigate(
      { search: `?${next}` },
      { replace: true, state: location.state as unknown },
    );
  };

  return (
    <InboxDrawer
      row={row}
      closeTo={closeTo}
      hasPrevious={at > 0}
      hasNext={at !== -1 && at < listed.length - 1}
      position={at + 1}
      total={listed.length}
      onStep={(by) => {
        const target = listed[at + by];
        if (target) open(target.taskId);
      }}
      approved={deferred.waiting.has(taskId) || deferred.sent.has(taskId)}
      canGoNext={listed.some(approvable)}
      onNext={() => {
        const order = tasks.findIndex((one) => one.taskId === taskId);
        const next =
          tasks.slice(order + 1).find(approvable) ??
          tasks.filter(approvable).at(-1);
        if (next) open(next.taskId);
      }}
      onClose={() => void navigate(closeTo, { replace: true })}
      onApprove={(comment, andNext, after) => {
        if (!task) return;
        const order = tasks.findIndex((one) => one.taskId === taskId);
        const next = andNext
          ? (tasks.slice(order + 1).find(approvable) ??
            tasks.filter(approvable).at(-1))
          : undefined;
        deferred.defer([
          {
            taskId,
            title: spoken(task),
            number: task.number ?? undefined,
            comment,
            ...(after ? { after } : {}),
          },
        ]);
        if (andNext) {
          if (next) open(next.taskId);
          else void navigate(closeTo, { replace: true });
        }
      }}
      // A task opened here has no message of its own to mark or delete.
      onRead={() => undefined}
      onDelete={() => undefined}
    />
  );
}
