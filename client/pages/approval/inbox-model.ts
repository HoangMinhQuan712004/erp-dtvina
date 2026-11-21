/**
 * What the approval parts of the Inbox share (client/pages/approval/inbox.tsx, inbox-registry.tsx): the query keys,
 * the three views and the `approvalItem` selection a notice links to.
 */
import { useQueryClient } from '@tanstack/react-query';

/** The query keys the approval parts share, so a decision refreshes the waiting list and the count. */
export const APPROVAL_QUERY = ['erp2', 'approval'] as const;
export const VIEWS = ['pending', 'handled', 'submitted'] as const;
export type View = (typeof VIEWS)[number];

/** `approvalItem`: `task:<taskId>`, or `run:<type>:<recordId>:<runId>` for a round I sent (notices link to both). */
export type Selection =
  | { readonly kind: 'task'; readonly taskId: string }
  | {
      readonly kind: 'run';
      readonly type: string;
      readonly recordId: string;
      readonly runId: string;
    };

export function readSelection(value: string | null): Selection | null {
  if (!value) return null;
  const [kind, ...rest] = value.split(':');
  if (kind === 'task' && rest[0])
    return { kind: 'task', taskId: rest.join(':') };
  if (kind === 'run' && rest.length === 3 && rest.every(Boolean))
    return { kind: 'run', type: rest[0], recordId: rest[1], runId: rest[2] };
  return null;
}

/** Refreshes every approval list and count after a decision. */
export function useRefreshApprovals(): () => void {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: APPROVAL_QUERY });
}
