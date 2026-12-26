import { shownMark } from '#lib/content-mark';
import { resendNote } from '#components/approval/resend-note';
import {
  approverOf,
  sendWording,
  waitsForSomeone,
} from '#components/approval/send-preview';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Send, Undo2 } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { showQueuedToast } from '#components/submission-queue/toast';
import { unlockActionOf } from '#components/submission-queue/lock';

import {
  BudgetExcessLine,
  excessOf,
} from '#components/accounting-document/budget-notice';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { useOneRun } from '#hooks/use-one-run';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  useSubmissions,
} from '#hooks/use-submissions';
import { cn } from '#lib/utils';

import { refusalData } from '#lib/refusal-metadata';
import { failureOf } from '../../pages/accounting/reports/use-report.js';
import { setSendRefused } from './send-refused.js';

/** What a step says to the person who pressed it and does not keep (a budget set to `Warn`: ERPNext's msgprint). */
interface StepNotice {
  readonly kind: string;
  readonly data: Record<string, unknown>;
}

interface ProcessTransition {
  readonly name: string;
  readonly allowed: boolean;
  readonly permitted: boolean;
  readonly blockers: readonly {
    readonly code: string;
    readonly message: string;
  }[];
}

interface ProcessView {
  readonly status: string;
  readonly version: number;
  readonly submitLabel: 'submit' | 'confirm';
  readonly transitions: readonly ProcessTransition[];
}

/**
 * What a type does around the submit step: ask first ("Ghi sổ …?" for an accounting document), and show a refusal where it
 * belongs (the cell a rule named) instead of in a toast.
 */
export interface SubmitGate {
  /**
   * Called instead of sending the step; `go` sends it, and resolves once the step is done or has failed. `ask` is false
   * when somebody still has to approve: pressing only sends, so "Duyệt vĩnh viễn?" must not be asked.
   */
  readonly before?: (
    go: () => Promise<void>,
    ask: boolean,
  ) => Promise<void> | void;
  /** Gets the refusal first; true when it showed it, so no toast is made. */
  /** `fromNew`: the refusal of the save that made this draft, handed over by the new form. */
  readonly onError?: (error: unknown, fromNew?: boolean) => boolean;
  /** Other words for the submit button, drawn as a choice not recommended ("Vẫn trả tiền mặt"). */
  readonly warningLabel?: string;
  /** Drawn as an outline: the screen has another main step first (a job card with no run yet: "Bắt đầu lượt"). */
  readonly quiet?: boolean;
}

function reasonOf(error: unknown): string | undefined {
  return (error as { reason?: string } | null)?.reason ?? undefined;
}

/**
 * Gửi duyệt and Rút lại for a record page (approval.md, "Giao diện: chi tiết"): the primary button reads "Gửi duyệt",
 * or "Xác nhận" when no active flow of the type has a level; Rút lại shows while nobody has decided. What the
 * document's process allows the viewer decides which show (`GET …/process`); the server checks again.
 */
/** What the submit step of a record offers right now, and how to send it; null while it is read or when nothing is offered. */
export interface SubmitStep {
  readonly busy: boolean;
  readonly canSubmit: boolean;
  readonly canWithdraw: boolean;
  /** The submit step is allowed (not only shown to bring the server's refusal). */
  readonly allowed: boolean;
  readonly label: string;
  readonly send: () => void;
  readonly withdraw: () => void;
  /** Sends what has just been saved: the version is read again first. */
  readonly sendSaved: () => Promise<void>;
}

/** Who Gửi duyệt asks first, so the button names the person; read once per version of a sendable document. */
function useFirstApprover(
  type: string,
  id: string,
  version: number | undefined,
): string | null {
  const api = useApiClient();
  const [found, setFound] = useState<{ key: string; name: string | null }>();
  const key = version === undefined ? '' : `${type}:${id}:${version}`;
  useEffect(() => {
    if (!key) return;
    const request = new AbortController();
    void approverOf(api, type, id, request.signal).then((name) => {
      if (!request.signal.aborted) setFound({ key, name });
    });
    return () => request.abort();
  }, [api, key, type, id]);
  return found && found.key === key ? found.name : null;
}

/** The send and withdraw steps of a record, for a button that is not the head's (a phone's form bar). */
// eslint-disable-next-line react-refresh/only-export-components
export function useSubmitStep({
  type,
  recordId,
  onChanged,
  gate,
  active = true,
}: {
  readonly type: string;
  readonly recordId: string;
  /** After a step: read the document again. */
  readonly onChanged?: () => void;
  readonly gate?: SubmitGate;
  /** False reads nothing: a catalog record has no process to ask for. */
  readonly active?: boolean;
}): SubmitStep | null {
  const { t } = useTranslation();
  // The list behind the drawer shows the new state at once (a record sent, withdrawn, approved), not at its next visit.
  const changed = () => {
    announceDataChange({ scopes: [`documents/${type}`] });
    onChanged?.();
  };
  const api = useApiClient();
  const toaster = useToaster();
  const once = useOneRun();
  const navigate = useNavigate();
  const process = useListData<{ data: ProcessView }>(
    `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/process`,
    { active },
  );
  const [busy, setBusy] = useState<string | null>(null);
  // One operation key per click, reused by its retries, so a retried request changes nothing the second time; the
  // server takes it as the step's request id (submission.md; documents.md, "Submission keys"). A new process version
  // (the record moved on) starts a new controller: the earlier step's outcome is known then.
  const submissions = useSubmissions();
  const view = process.data?.data;
  const firstApprover = useFirstApprover(
    type,
    recordId,
    view?.submitLabel === 'submit' &&
      view.transitions.some((item) => item.name === 'submit' && item.allowed)
      ? view.version
      : undefined,
  );
  if (!view) return null;
  // A type with a gate (an accounting document) keeps the button while a rule blocks the step: pressing it brings the
  // server's refusal to the cell it names, which is how the person learns what to fix (ERPNext does the same on Submit).
  const submit = view.transitions.find(
    (item) =>
      item.name === 'submit' &&
      (item.allowed ||
        (gate !== undefined && item.permitted && item.blockers.length > 0)),
  );
  const withdraw = view.transitions.find(
    (item) => item.name === 'withdraw' && item.allowed,
  );
  if (!submit && !withdraw) return null;

  async function fire(name: string, version = view?.version): Promise<void> {
    if (!view || version === undefined) return;
    setBusy(name);
    try {
      const path = `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/transitions/${name}`;
      const note = name === 'submit' ? resendNote.get(recordId) : '';
      const json = {
        expectVersion: version,
        mark: shownMark(type, recordId),
        ...(note ? { reason: note.slice(0, 500) } : {}),
      };
      const sent = await submissions.run(
        'transition',
        String(version),
        { path, json },
        (key, signal) =>
          api
            .request<{
              data?: {
                notices?: StepNotice[];
                queued?: {
                  id: string;
                  action?: 'submit' | 'cancel';
                  alreadyQueued?: boolean;
                };
              };
            }>({
              path,
              method: 'POST',
              json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then((answer) => ({
              notices: answer.data?.notices ?? [],
              queued: answer.data?.queued,
            })),
      );
      if (!sent) return;
      // A document of more than 100 lines is submitted by a background job (`queue_submission`): the person is told now that it is queued,
      // and in the Inbox when it ends, by a success or by the reason it failed.
      if (sent.queued) {
        showQueuedToast(toaster, t, (to) => void navigate(to), sent.queued);
        process.reload();
        changed();
        return;
      }
      toaster.show({
        type: 'success',
        title:
          name === 'withdraw'
            ? t('approval.submit.withdrawn')
            : sendWording(t, view.submitLabel, undefined, firstApprover).sent,
      });
      // A budget set to `Warn` lets the step through and tells the person who pressed it, once (ERPNext's msgprint); nothing is kept.
      for (const [index, notice] of sent.notices.entries()) {
        const found =
          notice.kind === 'budget' ? excessOf(notice.data) : undefined;
        if (found)
          toaster.show({
            id: `budget-notice-${recordId}-${index}`,
            type: 'warning',
            title: t('accounting.budgetNotice.warningTitle'),
            description: <BudgetExcessLine data={found} note />,
            duration: 0,
          });
      }
      process.reload();
      changed();
    } catch (error) {
      if (gate?.onError?.(error)) {
        if (name === 'submit')
          setSendRefused(view.submitLabel === 'submit' ? 'submit' : 'confirm');
        process.reload();
        return;
      }
      const reason = reasonOf(error);
      // A budget set to `Stop` is a throw in ERPNext (budget_controller.py:293-297): the refusal names the budget and by how much, once.
      const budget =
        reason === 'ACCOUNTING_BUDGET_EXCEEDED'
          ? excessOf(failureOf(error).metadata)
          : undefined;
      if (budget) {
        toaster.show({
          type: 'error',
          title: t('accounting.budgetNotice.blockedTitle'),
          description: <BudgetExcessLine data={budget} />,
          duration: 0,
        });
        process.reload();
        return;
      }
      toaster.show({
        type: 'error',
        id: `document-locked:${recordId}`,
        // After thirty minutes a locked document's refusal carries Frappe's "Force Unlock" (`check_if_locked`).
        action: unlockActionOf(error, {
          api,
          type,
          recordId,
          label: t('accounting.submissionQueue.lock.unlock'),
          onUnlocked: () => {
            toaster.close(`document-locked:${recordId}`);
            toaster.show({
              type: 'success',
              title: t('accounting.submissionQueue.lock.unlocked'),
            });
            process.reload();
          },
          onFailed: () =>
            toaster.show({
              type: 'error',
              title: t('accounting.submissionQueue.lock.unlockFailed'),
            }),
        }),
        // The document refusals are worded in `docs.errors.*` (APPROVERS_NOT_FOUND, APPROVAL_DECIDED, CONFLICT…).
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : reason
            ? t(`docs.errors.${reason}`, {
                ...refusalData(error),
                defaultValue: t('approval.submit.failed'),
              })
            : t('approval.submit.failed'),
      });
      process.reload();
    } finally {
      setBusy(null);
    }
  }

  const label =
    gate?.warningLabel ??
    sendWording(t, view.submitLabel, undefined, firstApprover).label;
  return {
    busy: busy !== null || once.running,
    canSubmit: Boolean(submit),
    canWithdraw: Boolean(withdraw),
    allowed: Boolean(submit?.allowed),
    label,
    send: () =>
      // A blocked step is sent as it is: asking "Ghi sổ?" would only be followed by the refusal.
      void once.run(async () => {
        if (!gate?.before || !submit?.allowed) return fire('submit');
        const waits =
          view.submitLabel === 'submit' &&
          (await waitsForSomeone(api, type, recordId));
        await gate.before(() => fire('submit'), !waits);
      }),
    withdraw: () => void fire('withdraw'),
    sendSaved: async () => {
      const now = await api.request<{ data: ProcessView }>({
        path: `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/process`,
      });
      await fire('submit', now.data.version);
    },
  };
}

export function ApprovalSubmitActions({
  type,
  recordId,
  onChanged,
  className,
  gate,
}: {
  readonly type: string;
  readonly recordId: string;
  /** After a step: read the document again. */
  readonly onChanged?: () => void;
  readonly className?: string;
  readonly gate?: SubmitGate;
}): ReactElement | null {
  const { t } = useTranslation();
  const step = useSubmitStep({ type, recordId, onChanged, gate });
  if (!step) return null;
  return (
    <div
      data-slot='approval-submit'
      className={cn('flex flex-wrap items-center gap-2', className)}
    >
      {step.canWithdraw ? (
        <Button
          variant='outline'
          className='pointer-coarse:min-h-11'
          disabled={step.busy}
          onClick={step.withdraw}
        >
          <Undo2 aria-hidden />
          {t('approval.submit.withdraw')}
        </Button>
      ) : null}
      {step.canSubmit ? (
        <Button
          variant={gate?.warningLabel || gate?.quiet ? 'outline' : 'default'}
          className='pointer-coarse:min-h-11'
          disabled={step.busy}
          onClick={step.send}
        >
          <Send aria-hidden />
          {step.label}
        </Button>
      ) : null}
    </div>
  );
}
