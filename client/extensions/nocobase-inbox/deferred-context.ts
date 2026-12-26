/** What the Hộp thư's deferred approvals share: the window, the shapes and the hook (the provider is `deferred-decisions.tsx`). */
import { createContext, useContext } from 'react';

/** How long an approval waits before it is sent. */
export const UNDO_MS = 5000;

export interface DeferredApproval {
  readonly taskId: string;
  readonly title: string;
  /** The paper's number, for the sentences that name several. */
  readonly number?: string;
  readonly comment: string;
  /** What this approval sends on, said in the undo toast (dv-r6). */
  /** A promise when the road was not loaded yet at the click: the toast is said again once it arrives. */
  readonly after?: string | Promise<string | undefined>;
}

export interface DeferredApi {
  /** The tasks approved and not yet sent or confirmed: their rows already read "Đã duyệt". */
  readonly waiting: ReadonlySet<string>;
  /** The tasks whose approval the server has taken since the page opened: they are decided, whatever was read before. */
  readonly sent: ReadonlySet<string>;
  /** Approves one or several tasks after the undo window; one toast, one undo. */
  readonly defer: (approvals: readonly DeferredApproval[]) => void;
  /** Called with the ids of tasks whose request failed, after their rows returned. */
  readonly onFailed: (ids: readonly string[]) => void;
}

export const DeferredContext = createContext<DeferredApi | null>(null);

export function useDeferredApprovals(): DeferredApi {
  const value = useContext(DeferredContext);
  if (!value)
    throw new Error('useDeferredApprovals needs a DeferredApprovalsProvider.');
  return value;
}
