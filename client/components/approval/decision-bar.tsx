import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  Check,
  ChevronsRight,
  MessageCircleQuestion,
  MoreHorizontal,
  Undo2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';

import {
  ConfirmDialog,
  DangerLead,
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { useListData } from '#hooks/use-list-data';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Label } from '#components/ui/label';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { Textarea } from '#components/ui/textarea';
import { cn } from '#lib/utils';

import { UserPicker } from '../../pages/settings/organization/user-picker.js';
import type { OrgPerson } from '../../pages/settings/organization/model.js';
import { ChoiceSelect } from './choice-select.js';
import { announceDecision } from './decided.js';
import { DecideRefusedStrip } from './decide-refused-strip.js';
import { decideRefusalText, setDecideRefused } from './decide-refused.js';
import { refusalOf, taskPath, type TaskDetail } from './model.js';

type PeopleAction = 'consult' | 'addAfter' | 'addWith' | 'transfer';

/**
 * What an approver does on a task (approval.md, "Thao tác của người duyệt"): an optional comment, then Duyệt and Từ chối
 * side by side, and the level's extra actions in a menu. A consultation only answers Đồng ý or Không đồng ý. Rejecting
 * asks for a reason, and for where it goes back when the level lets the approver choose. `sticky` pins the bar to the
 * bottom of the screen on touch and narrow screens, where the thumb reaches it. `variant="compact"` is the record page's
 * header from 640px (phase 11): the buttons alone, side by side; Duyệt, Đồng ý and Không đồng ý then open a dialog for
 * the optional comment, and Từ chối asks its reason as always. Từ chối and Không đồng ý use the destructive variant: the
 * theme draws every labelled outline button in Action Blue, which would make them read like Duyệt.
 */
export function ApprovalDecisionBar({
  task,
  onDecided,
  sticky = false,
  variant = 'block',
  className,
  direct = false,
  deferApprove,
  hasNext = false,
  approved = false,
  leading,
}: {
  readonly task: TaskDetail;
  /**
   * Application change (docs/design/inbox-redo.md, "Duyệt nhanh"): the Inbox approves after a five-second undo window,
   * so it takes Duyệt over: the bar hands it the comment instead of sending, and with `hasNext` offers "Duyệt và
   * sang việc kế tiếp" as the main button. `approved` shows the task as approved while the window is open.
   */
  readonly deferApprove?: (comment: string, andNext: boolean) => void;
  readonly hasNext?: boolean;
  readonly approved?: boolean;
  /** Stands at the start of the buttons ("Mở đơn" in the Inbox pane), even when there is nothing to decide. */
  readonly leading?: ReactNode;
  /** After a decision (or after finding someone decided first): read the task and the progress again. */
  readonly onDecided: () => void;
  readonly sticky?: boolean;
  /**
   * `foot`: the two buttons stand as children of the foot of a record's page on a phone (dv-q4), so they share its row.
   */
  readonly variant?: 'block' | 'compact' | 'foot';
  /** Duyệt is one click: no dialog for a comment (ban-cuoi.md Q1; a comment goes with Trả lại or in Bình luận). */
  readonly direct?: boolean;
  readonly className?: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const queryClient = useQueryClient();
  const commentId = useId();
  const [comment, setComment] = useState('');
  // One decision at a time, under one operation key that a retry of the same click reuses (submission.md). The bar
  // is mounted per task (`key={task.taskId}` where it is placed), so a lost answer on one task never holds back another.
  const submission = useSubmission();
  // Once a decision is taken the buttons stay locked until the task is read again: a second press would only be refused.
  const [answered, setAnswered] = useState(false);
  const busy = submission.submitting || answered;
  const [rejecting, setRejecting] = useState(false);
  const [overAsking, setOverAsking] = useState(false);
  const [people, setPeople] = useState<PeopleAction | null>(null);
  const [confirming, setConfirming] = useState<CommentAction | null>(null);
  const foot = variant === 'foot';
  const compact = variant === 'compact' || foot;
  const { actions } = task;
  // "Trả lại" sends the document back; "Từ chối" is only the step that ends it (`returnTo: end`).
  const ends = task.level?.returnTo === 'end';
  const consult = actions.answer;
  const decides = actions.approve || actions.reject || consult;
  const extras = (
    ['consult', 'addAfter', 'addWith', 'transfer'] as const
  ).filter((name) => actions[name]);
  if (!decides && !extras.length && !leading) return null;

  async function send(
    action: string,
    json: Record<string, unknown>,
    done: string,
  ): Promise<boolean> {
    try {
      const sent = await submission.run(
        { taskId: task.taskId, action, json },
        (key, signal) =>
          api
            .request({
              path: `${taskPath(task.taskId)}/${action}`,
              method: 'POST',
              json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
      );
      // Another entry point holds the lock.
      if (!sent) return false;
      setDecideRefused(task.taskId);
      if (action === 'approve' || action === 'reject' || action === 'answer')
        setAnswered(true);
      toaster.show({ type: 'success', title: t(done) });
      setComment('');
      announceDecision(queryClient, task.type);
      onDecided();
      return true;
    } catch (error) {
      settleSubmission(submission, error);
      const refusal = refusalOf(error);
      // A rule's refusal of "Duyệt" stays on the paper (#316); the rest is a passing word.
      if (action === 'approve' && refusal.reason && !isPendingSubmission(error))
        setDecideRefused(
          task.taskId,
          decideRefusalText(error, t, i18n.language),
        );
      else
        toaster.show({
          type: 'error',
          title: isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(refusal.key ?? 'approval.decide.failed'),
        });
      // Someone decided first, or the task moved on: show what it is now.
      if (refusal.reason === 'TASK_NOT_PENDING') {
        announceDecision(queryClient, task.type);
        onDecided();
      }
      return false;
    }
  }

  const trimmed = comment.trim();
  /** Block: send at once with the comment typed in the bar. Compact: ask for the comment first. */
  function decide(action: CommentAction): void {
    // Over the credit limit: asked in the words of "Xác nhận" before it is sent.
    if (action === 'approve' && task.overCredit) {
      setOverAsking(true);
      return;
    }
    proceed(action);
  }
  function proceed(action: CommentAction): void {
    if (action === 'approve' && deferApprove) {
      deferApprove(trimmed, false);
      setComment('');
      return;
    }
    if (compact && !(direct && action !== 'disagree')) setConfirming(action);
    else void send(...COMMENT_ACTIONS[action](trimmed));
  }
  return (
    <div
      className={cn(
        foot
          ? 'contents'
          : compact
            ? 'flex flex-wrap items-center gap-2'
            : 'grid gap-2 border-t bg-background p-3',
        !compact &&
          sticky &&
          'sticky bottom-0 z-10 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-1px_0_var(--border)]',
        className,
      )}
      role='group'
      aria-label={t('approval.decide.label')}
    >
      {compact ? null : <DecideRefusedStrip taskId={task.taskId} />}
      {overAsking && task.overCredit ? (
        <ConfirmDialog
          tone='neutral'
          onClose={() => setOverAsking(false)}
          title={t('approval.decide.overCreditTitle')}
          description={t('approval.decide.overCredit', {
            outstanding: new Intl.NumberFormat(i18n.language).format(
              task.overCredit.outstanding,
            ),
            limit: new Intl.NumberFormat(i18n.language).format(
              task.overCredit.limit,
            ),
          })}
          confirmLabel={t('approval.decide.overCreditConfirm')}
          onConfirm={() => {
            setOverAsking(false);
            proceed('approve');
          }}
        />
      ) : null}
      {decides && !compact ? (
        <>
          <Label htmlFor={commentId} className='sr-only'>
            {t('approval.decide.comment')}
          </Label>
          <Textarea
            id={commentId}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder={t('approval.decide.commentPlaceholder')}
            maxLength={2000}
            rows={2}
            className='min-h-11'
            disabled={busy}
          />
        </>
      ) : null}
      <div
        className={cn(
          foot
            ? 'flex w-full min-w-0 items-center gap-2.5 [&>button]:min-h-12 [&>button:not([data-more])]:flex-1'
            : 'flex flex-wrap items-center gap-2',
          foot ? null : compact ? 'justify-start' : 'justify-end',
        )}
      >
        {leading ? <span className='me-auto'>{leading}</span> : null}
        {extras.length ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='outline'
                  size={foot ? 'icon' : 'default'}
                  data-more={foot || undefined}
                  aria-label={foot ? t('approval.decide.more') : undefined}
                  className={cn(
                    'pointer-coarse:min-h-11',
                    foot && 'w-12',
                    !compact && !leading && 'me-auto',
                  )}
                  disabled={busy}
                />
              }
            >
              <MoreHorizontal aria-hidden />
              {foot ? null : t('approval.decide.more')}
            </DropdownMenuTrigger>
            <DropdownMenuContent align='start' className='w-auto min-w-56'>
              {extras.map((name) => (
                <DropdownMenuItem
                  key={name}
                  className='pointer-coarse:min-h-11'
                  onClick={() => setPeople(name)}
                >
                  <ExtraIcon name={name} />
                  {t(`approval.decide.${name}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {consult ? (
          <>
            <Button
              variant='destructive'
              className='pointer-coarse:min-h-11'
              disabled={busy}
              onClick={() => decide('disagree')}
            >
              <X aria-hidden />
              {t('approval.decide.disagree')}
            </Button>
            <Button
              className='min-w-28 pointer-coarse:min-h-11'
              disabled={busy}
              onClick={() => decide('agree')}
            >
              <Check aria-hidden />
              {t('approval.decide.agree')}
            </Button>
          </>
        ) : null}
        {actions.reject ? (
          <Button
            variant='destructive'
            className='pointer-coarse:min-h-11'
            disabled={busy}
            onClick={() => setRejecting(true)}
          >
            {ends ? <X aria-hidden /> : <Undo2 aria-hidden />}
            {t(ends ? 'approval.decide.reject' : 'approval.decide.sendBack')}
          </Button>
        ) : null}
        {actions.approve && approved ? (
          <span
            role='status'
            className='text-sm font-medium text-muted-foreground'
          >
            {t('inboxPage.decide.approvedHint')}
          </span>
        ) : null}
        {actions.approve && !approved ? (
          <Button
            variant={deferApprove && hasNext ? 'outline' : 'default'}
            className='min-w-28 pointer-coarse:min-h-11'
            disabled={busy}
            data-action='approve'
            onClick={() => decide('approve')}
          >
            <Check aria-hidden />
            {t('approval.decide.approve')}
          </Button>
        ) : null}
        {actions.approve && !approved && deferApprove && hasNext ? (
          <Button
            className='pointer-coarse:min-h-11'
            disabled={busy}
            data-action='approve-next'
            onClick={() => {
              deferApprove(trimmed, true);
              setComment('');
            }}
          >
            <ChevronsRight aria-hidden />
            {t('inboxPage.decide.approveNext')}
          </Button>
        ) : null}
      </div>
      <RejectDialog
        open={rejecting}
        task={task}
        initialReason={trimmed}
        busy={busy}
        onOpenChange={setRejecting}
        onReject={async (json) => {
          if (
            await send(
              'reject',
              json,
              ends ? 'approval.decide.rejected' : 'approval.decide.sentBack',
            )
          )
            setRejecting(false);
        }}
      />
      <CommentDialog
        action={confirming}
        busy={busy}
        onOpenChange={(open) => !open && setConfirming(null)}
        onSend={async (action, text) => {
          if (await send(...COMMENT_ACTIONS[action](text))) setConfirming(null);
        }}
      />
      <PeopleDialog
        action={people}
        busy={busy}
        onOpenChange={(open) => !open && setPeople(null)}
        onSend={async (action, json) => {
          if (await send(action, json, `approval.decide.${action}Done`))
            setPeople(null);
        }}
      />
    </div>
  );
}

type CommentAction = 'approve' | 'agree' | 'disagree';

/** The call each decision makes, with an optional comment: path segment, body, success message. */
const COMMENT_ACTIONS: Record<
  CommentAction,
  (comment: string) => [string, Record<string, unknown>, string]
> = {
  approve: (comment) => [
    'approve',
    comment ? { comment } : {},
    'approval.decide.approved',
  ],
  agree: (comment) => [
    'answer',
    { agree: true, ...(comment ? { comment } : {}) },
    'approval.decide.answered',
  ],
  disagree: (comment) => [
    'answer',
    { agree: false, ...(comment ? { comment } : {}) },
    'approval.decide.answered',
  ],
};

/** The compact bar's step before Duyệt, Đồng ý or Không đồng ý: an optional comment, then the decision itself. */
function CommentDialog({
  action,
  busy,
  onOpenChange,
  onSend,
}: {
  readonly action: CommentAction | null;
  readonly busy: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSend: (action: CommentAction, comment: string) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const commentId = useId();
  const [comment, setComment] = useState('');
  const [shown, setShown] = useState<CommentAction | null>(action);
  // A new decision starts with an empty comment; the last one stays while the dialog closes.
  if (action && action !== shown) {
    setShown(action);
    setComment('');
  }
  const current = action ?? shown ?? 'approve';
  return (
    <FormDialog
      open={action !== null}
      onClose={() => onOpenChange(false)}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={
            current === 'disagree' ? (
              <DangerLead />
            ) : (
              <TileLead icon={Check} tone='green' />
            )
          }
          title={t(`approval.decide.${current}Title`)}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('approval.decide.commentHint')}
          primary={{
            label: t(`approval.decide.${current}`),
            form: `${commentId}-form`,
            destructive: current === 'disagree',
            busy,
          }}
        />
      }
    >
      <form
        id={`${commentId}-form`}
        className='grid gap-2'
        onSubmit={(event) => {
          event.preventDefault();
          void onSend(current, comment.trim());
        }}
      >
        <Label htmlFor={commentId}>{t('approval.decide.comment')}</Label>
        <Textarea
          id={commentId}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder={t('approval.decide.commentPlaceholder')}
          maxLength={2000}
          rows={3}
          autoFocus
        />
      </form>
    </FormDialog>
  );
}

function ExtraIcon({ name }: { readonly name: PeopleAction }): ReactElement {
  const Icon =
    name === 'consult'
      ? MessageCircleQuestion
      : name === 'addAfter'
        ? UserPlus
        : name === 'addWith'
          ? Users
          : ArrowRightLeft;
  return <Icon aria-hidden />;
}

/** Which lines to fix: a tick per line of the document, none needed. */
function ReturnLines({
  task,
  chosen,
  onChange,
}: {
  readonly task: TaskDetail;
  readonly chosen: readonly string[];
  readonly onChange: (ids: readonly string[]) => void;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const record = useListData<{
    data: {
      lines?: { items?: readonly Record<string, unknown>[] };
    };
  }>(
    `documents/${encodeURIComponent(task.type)}/records/${encodeURIComponent(task.recordId)}`,
  );
  const lines = record.data?.data.lines?.items ?? [];
  if (!lines.length) return null;
  return (
    <fieldset className='grid gap-2'>
      <legend className='mb-1 text-sm font-medium'>
        {t('docRoad.linesToFix')}
      </legend>
      <ul className='grid max-h-60 gap-2 overflow-y-auto'>
        {lines.map((line, index) => {
          const id = String(line.id);
          const name =
            (typeof line.itemName === 'string' && line.itemName) ||
            (typeof line.description === 'string' && line.description) ||
            '';
          return (
            <li key={id}>
              {/* A card to tap, rose once chosen (mockup dv-13). */}
              <label
                className={cn(
                  'flex min-h-11 items-center gap-2.5 rounded-lg border px-3 py-2 text-sm',
                  chosen.includes(id) &&
                    'border-tone-rose-border bg-tone-rose-surface/50',
                )}
              >
                <Checkbox
                  checked={chosen.includes(id)}
                  onCheckedChange={(value) =>
                    onChange(
                      value === true
                        ? [...chosen, id]
                        : chosen.filter((other) => other !== id),
                    )
                  }
                />
                <span className='tabular-nums text-muted-foreground'>
                  {index + 1}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block truncate font-medium'>{name}</span>
                  {line.qty === null || line.qty === undefined ? null : (
                    <span className='block text-xs text-muted-foreground tabular-nums'>
                      {Number(line.qty).toLocaleString(i18n.language)}
                      {line.rate === null || line.rate === undefined
                        ? ''
                        : ` x ${Number(line.rate).toLocaleString(i18n.language)}`}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

function RejectDialog({
  open,
  task,
  initialReason,
  busy,
  onOpenChange,
  onReject,
}: {
  readonly open: boolean;
  readonly task: TaskDetail;
  readonly initialReason: string;
  readonly busy: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onReject: (json: Record<string, unknown>) => Promise<void>;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const reasonId = useId();
  const targetId = useId();
  const [reason, setReason] = useState(initialReason);
  const [target, setTarget] = useState('submitter');
  const [tried, setTried] = useState(false);
  const choose = task.returnTargets.length > 0;
  // The lines the sender should fix; the server keeps them with the round and the sender sees them marked.
  const [lineIds, setLineIds] = useState<readonly string[]>([]);
  const missing = !reason.trim();
  // A new opening starts from the carried reason, not from what the last one left.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason(initialReason);
      setTarget('submitter');
      setTried(false);
      setLineIds([]);
    }
  }
  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<DangerLead />}
          title={
            task.level?.returnTo === 'end'
              ? t('approval.decide.rejectTitle')
              : t('approval.decide.sendBackDocTitle', {
                  type: t(task.typeTitle, {
                    defaultValue: task.typeTitle,
                  }).toLocaleLowerCase(i18n.language),
                })
          }
        />
      }
      footer={
        <OverlayFooter
          cleanText={t(
            `approval.decide.returnTo.${task.level?.returnTo ?? 'submitter'}`,
            { defaultValue: t('approval.decide.returnTo.submitter') },
          )}
          primary={{
            label:
              task.level?.returnTo === 'end'
                ? t('approval.decide.reject')
                : target === 'submitter' && task.submitter?.name
                  ? t('approval.decide.sendBackName', {
                      name: task.submitter.name,
                    })
                  : t('approval.decide.sendBack'),
            form: `${reasonId}-form`,
            destructive: true,
            busy,
          }}
        />
      }
    >
      <form
        id={`${reasonId}-form`}
        className='grid gap-4'
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (missing) return;
          void onReject({
            reason: reason.trim(),
            ...(lineIds.length ? { lineIds } : {}),
            ...(choose
              ? {
                  returnTo:
                    target === 'submitter' ? 'submitter' : Number(target),
                }
              : {}),
          });
        }}
      >
        {/* The lines first, then why (mockup dv-13). */}
        {open && task.level?.returnTo !== 'end' ? (
          <ReturnLines task={task} chosen={lineIds} onChange={setLineIds} />
        ) : null}
        <div className='grid gap-2'>
          <Label htmlFor={reasonId}>{t('approval.decide.reason')}</Label>
          <Textarea
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={2000}
            rows={4}
            aria-invalid={tried && missing}
            aria-describedby={
              tried && missing ? `${reasonId}-error` : undefined
            }
            autoFocus
          />
          {tried && missing ? (
            <p id={`${reasonId}-error`} className='text-sm text-destructive'>
              {t('approval.errors.REASON_REQUIRED')}
            </p>
          ) : null}
        </div>
        {choose ? (
          <div className='grid gap-2'>
            <Label htmlFor={targetId}>{t('approval.decide.sendBackTo')}</Label>
            <ChoiceSelect
              id={targetId}
              value={target}
              onChange={setTarget}
              options={[
                {
                  value: 'submitter',
                  label: t('approval.decide.toSubmitter'),
                },
                ...task.returnTargets.map((level) => ({
                  value: String(level.index),
                  label: t('approval.decide.toLevel', {
                    index: level.index + 1,
                    title: level.title,
                  }),
                })),
              ]}
            />
          </div>
        ) : null}
      </form>
    </FormDialog>
  );
}

function PeopleDialog({
  action,
  busy,
  onOpenChange,
  onSend,
}: {
  readonly action: PeopleAction | null;
  readonly busy: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSend: (
    action: PeopleAction,
    json: Record<string, unknown>,
  ) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const noteId = useId();
  const [chosen, setChosen] = useState<OrgPerson[]>([]);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [shown, setShown] = useState<PeopleAction | null>(action);
  // Keep the last action while the dialog closes, so its words do not change mid-animation.
  if (action && action !== shown) {
    setShown(action);
    setChosen([]);
    setNote('');
    setTried(false);
  }
  const current = action ?? shown ?? 'consult';
  const single = current === 'addAfter' || current === 'transfer';
  const needsNote = current === 'transfer';
  const takesNote = current === 'consult' || current === 'transfer';
  const missingPeople = chosen.length === 0;
  const missingNote = needsNote && !note.trim();
  return (
    <FormDialog
      open={action !== null}
      onClose={() => onOpenChange(false)}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={Users} tone='blue' />}
          title={t(`approval.decide.${current}`)}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t(`approval.decide.${current}Hint`)}
          primary={{
            label: t(`approval.decide.${current}Submit`),
            form: `${noteId}-form`,
            destructive: false,
            busy,
          }}
        />
      }
    >
      <form
        id={`${noteId}-form`}
        className='grid gap-4'
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (missingPeople || missingNote) return;
          const trimmed = note.trim();
          const json: Record<string, unknown> =
            current === 'consult'
              ? {
                  userIds: chosen.map((person) => person.id),
                  ...(trimmed ? { comment: trimmed } : {}),
                }
              : current === 'addWith'
                ? { userIds: chosen.map((person) => person.id) }
                : current === 'addAfter'
                  ? { userId: chosen[0].id }
                  : { userId: chosen[0].id, reason: trimmed };
          void onSend(current, json);
        }}
      >
        <div className='grid gap-2'>
          <UserPicker
            label={t(
              single ? 'approval.decide.person' : 'approval.decide.people',
            )}
            multiple={!single}
            value={chosen}
            onChange={(next) => setChosen(single ? next.slice(-1) : next)}
            source='approvals/userOptions'
            invalid={tried && missingPeople}
          />
          {tried && missingPeople ? (
            <p className='text-sm text-destructive'>
              {t('approval.decide.pickSomeone')}
            </p>
          ) : null}
        </div>
        {takesNote ? (
          <div className='grid gap-2'>
            <Label htmlFor={noteId}>
              {t(
                needsNote
                  ? 'approval.decide.reason'
                  : 'approval.decide.question',
              )}
            </Label>
            <Textarea
              id={noteId}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              rows={3}
              aria-invalid={tried && missingNote}
            />
            {tried && missingNote ? (
              <p className='text-sm text-destructive'>
                {t('approval.errors.REASON_REQUIRED')}
              </p>
            ) : null}
          </div>
        ) : null}
      </form>
    </FormDialog>
  );
}
