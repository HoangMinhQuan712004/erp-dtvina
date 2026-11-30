import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Send, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import {
  BudgetExcessLine,
  excessOf,
} from '#components/accounting-document/budget-notice';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  useSubmissions,
} from '#hooks/use-submissions';
import { cn } from '#lib/utils';

import { failureOf } from '../../pages/accounting/reports/use-report.js';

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
  /** Called instead of sending the step; `go` sends it, and resolves once the step is done or has failed. */
  readonly before?: (go: () => Promise<void>) => void;
  /** Gets the refusal first; true when it showed it, so no toast is made. */
  readonly onError?: (error: unknown) => boolean;
  /**
   * Starts the submit step on its own, once, as soon as it is allowed ("Lưu và duyệt": the form saved the draft and came here
   * to approve it). It goes through `before` like a click, so the questions and cautions still come first.
   */
  readonly autoStart?: boolean;
  /** The auto start happened (or the step is not allowed): the page drops what asked for it. */
  readonly onAutoStarted?: () => void;
}

function reasonOf(error: unknown): string | undefined {
  return (error as { reason?: string } | null)?.reason ?? undefined;
}

/**
 * Gửi duyệt and Rút lại for a record page (approval.md, "Giao diện: chi tiết"): the primary button reads "Gửi duyệt",
 * or "Xác nhận" when no active flow of the type has a level; Rút lại shows while nobody has decided. What the
 * document's process allows the viewer decides which show (`GET …/process`); the server checks again.
 */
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
  const api = useApiClient();
  const toaster = useToaster();
  const process = useListData<{ data: ProcessView }>(
    `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/process`,
  );
  const [busy, setBusy] = useState<string | null>(null);
  // One operation key per click, reused by its retries, so a retried request changes nothing the second time; the
  // server takes it as the step's request id (submission.md; documents.md, "Submission keys"). A new process version
  // (the record moved on) starts a new controller: the earlier step's outcome is known then.
  const submissions = useSubmissions();
  const view = process.data?.data;
  const startedRef = useRef(false);
  useEffect(() => {
    if (!gate?.autoStart || startedRef.current || !view) return;
    startedRef.current = true;
    const allowed = view.transitions.some(
      (item) => item.name === 'submit' && item.allowed,
    );
    if (allowed)
      // `fire` is declared below (a function, so it is already here): the same call a click makes.
      if (gate.before) gate.before(() => fire('submit'));
      else void fire('submit');
    gate.onAutoStarted?.();
  });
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

  async function fire(name: string): Promise<void> {
    if (!view) return;
    setBusy(name);
    try {
      const path = `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/transitions/${name}`;
      const json = { expectVersion: view.version };
      const sent = await submissions.run(
        'transition',
        String(view.version),
        { path, json },
        (key, signal) =>
          api
            .request<{ data?: { notices?: StepNotice[] } }>({
              path,
              method: 'POST',
              json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then((answer) => answer.data?.notices ?? []),
      );
      if (!sent) return;
      toaster.show({
        type: 'success',
        title: t(
          name === 'withdraw'
            ? 'approval.submit.withdrawn'
            : view.submitLabel === 'confirm'
              ? 'approval.submit.confirmed'
              : 'approval.submit.submitted',
        ),
      });
      // A budget set to `Warn` lets the step through and tells the person who pressed it, once (ERPNext's msgprint); nothing is kept.
      for (const [index, notice] of sent.entries()) {
        const found = notice.kind === 'budget' ? excessOf(notice.data) : undefined;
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
      onChanged?.();
    } catch (error) {
      if (gate?.onError?.(error)) {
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
        // The document refusals are worded in `docs.errors.*` (APPROVERS_NOT_FOUND, APPROVAL_DECIDED, CONFLICT…).
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : reason
            ? t(`docs.errors.${reason}`, {
                defaultValue: t('approval.submit.failed'),
              })
            : t('approval.submit.failed'),
      });
      process.reload();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      {withdraw ? (
        <Button
          variant='outline'
          className='pointer-coarse:min-h-11'
          disabled={busy !== null}
          onClick={() => void fire('withdraw')}
        >
          <Undo2 aria-hidden />
          {t('approval.submit.withdraw')}
        </Button>
      ) : null}
      {submit ? (
        <Button
          className='pointer-coarse:min-h-11'
          disabled={busy !== null}
          onClick={() =>
            // A blocked step is sent as it is: asking "Ghi sổ?" would only be followed by the refusal.
            gate?.before && submit.allowed
              ? gate.before(() => fire('submit'))
              : void fire('submit')
          }
        >
          <Send aria-hidden />
          {t(
            view.submitLabel === 'confirm'
              ? 'approval.submit.confirm'
              : 'approval.submit.submit',
          )}
        </Button>
      ) : null}
    </div>
  );
}
