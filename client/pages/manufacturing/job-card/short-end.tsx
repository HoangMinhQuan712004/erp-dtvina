/**
 * The end of a job card that made less than asked, shared by the phone and the desktop: confirming the card, what becomes of the
 * rest ("later" keeps it on the card as pending, "no more" makes it loss and ends the operation, ERPNext `complete_job_card`), and
 * how much the operation before handed over.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Play } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import { StatusBadge } from '#components/status-badge';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { refusalData } from '#lib/refusal-metadata';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { settleSubmission } from '#hooks/use-submissions';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { stepsOfRows } from '../flow/model.js';
import { JOB_CARD_KEY, takesRuns } from './model.js';
import { progressOf, type Progress } from './progress.js';
import { useStartRun } from './use-start-run.js';

type Row = Readonly<Record<string, unknown>>;

/** The operation of a card on its order: what it has done and what the operations before have handed it. */
function useOperation(
  record: Row,
  active: boolean,
):
  | (Progress & { readonly capped: boolean; readonly running: boolean })
  | undefined {
  const orderId = textOf(record.workOrderId);
  const order = useListData<{
    data: {
      qty?: unknown;
      status?: unknown;
      lines?: { operations?: readonly Row[] };
    };
  }>(`documents/workOrder/records/${encodeURIComponent(orderId)}`, {
    active: active && orderId !== '',
    scopes: ['documents/jobCard'],
  }).data?.data;
  const rows = order?.lines?.operations ?? [];
  const rowId = textOf(record.workOrderOperationId);
  const step = stepsOfRows(
    rows.map((row) => ({
      key: textOf(row.id),
      values: {
        sequence: textOf(row.sequence),
        previousSteps: textOf(row.previousSteps),
        operationId: textOf(row.operationId),
      },
    })),
  ).find((one) => one.key === rowId);
  if (!step) return undefined;
  const byId = new Map(rows.map((row) => [textOf(row.id), row]));
  return {
    ...progressOf(
      step.previous.map((key) => byId.get(key)),
      byId.get(rowId),
      numberOf(order?.qty),
    ),
    capped: step.previous.length > 0,
    running: !['closed', 'cancelled', 'paused'].includes(textOf(order?.status)),
  };
}

/** What an open card can take now (less than its quantity while the operation before has made less), and whether more may come. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useCardTarget(record: Row): {
  readonly target: number;
  readonly waits: boolean;
} {
  const open = takesRuns(record);
  const operation = useOperation(record, open);
  const forQuantity = numberOf(record.forQuantity);
  if (!open || !operation?.capped) return { target: forQuantity, waits: false };
  return {
    target: Math.min(
      forQuantity,
      Math.max(
        operation.available,
        numberOf(record.totalCompletedQty) + numberOf(record.processLossQty),
      ),
    ),
    waits: operation.waits,
  };
}

/**
 * The card's figures once a run is written. What is not made stays "pending" (handed to a later card, ERPNext
 * `complete_job_card`) or is loss when nobody will make it; what the operation before never handed over goes the same way while
 * it may still come, and is dropped by the server at the confirmation once it cannot.
 */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function cardAfter(
  card: Row,
  write: {
    readonly good: number;
    readonly bad: number;
    /** Lacking of what the card can take now. */
    readonly rest: number;
    readonly giveUp: boolean;
    readonly waits: boolean;
  },
): { values: Record<string, unknown>; confirm: boolean } {
  const { good, bad, rest, giveUp, waits } = write;
  const made = numberOf(card.totalCompletedQty) + good;
  const before = numberOf(card.processLossQty);
  const lost = before + bad + (giveUp ? rest : 0);
  const keeps = waits || (rest > 0 && !giveUp);
  const pending = keeps
    ? Math.max(
        0,
        Math.round((numberOf(card.forQuantity) - made - lost) * 1e6) / 1e6,
      )
    : 0;
  return {
    values: {
      isPaused: false,
      pendingQty: pending,
      // With nothing good made yet the server only counts a loss it is told of.
      ...(lost > before ? { processLossQty: lost } : {}),
    },
    // Confirmed at once, so the next operation can work on what was made. A card with nothing written stays open.
    confirm: made + lost > 0 && (pending > 0 || giveUp || rest <= 0),
  };
}

/**
 * The two buttons of an operation short of its quantity with no card being worked: carry on with the rest (the server makes the
 * card, or gives the one that already waits) and, once nothing more can come from before, give it up.
 */
export function RestButtons({
  orderId,
  rowId,
  progress,
  running,
  waitsFor,
  uom,
  onStarted,
  onChanged,
}: {
  readonly orderId: string;
  readonly rowId: string;
  readonly progress: Progress;
  /** Whether the order takes work now. */
  readonly running: boolean;
  /** The operations it waits for, named. */
  readonly waitsFor: string;
  readonly uom: string;
  /** The card of the rest has a run: open it. */
  readonly onStarted: (cardId: string) => void;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const starter = useStartRun();
  const may = useDocumentCan(JOB_CARD_KEY, 'create').can;
  const [busy, setBusy] = useState(false);
  const figure = (value: number): string =>
    formatAmount(plain(value), i18n.language);
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingShort.worker.${key}`, options);
  const carry = Math.min(progress.available, progress.remaining);
  if (progress.remaining <= 0 || !running) return null;

  const take = async (giveUp: boolean): Promise<void> => {
    setBusy(true);
    const path = `manufacturing/workOrders/${encodeURIComponent(orderId)}/operations/${encodeURIComponent(rowId)}/rest`;
    const json = { giveUp };
    try {
      let cardId: string | null = null;
      await submission.run({ path, json }, (key, signal) =>
        api
          .request<{ data: { cardId: string | null } }>({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => {
            cardId = data.cardId;
            return true;
          }),
      );
      const card = cardId as string | null;
      const started = !giveUp && card ? await starter.start(card) : false;
      announceDataChange({
        scopes: [`documents/${JOB_CARD_KEY}`, 'documents/workOrder'],
      });
      onChanged();
      if (started && card) onStarted(card);
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason ?? ''}`, { ...refusalData(error),
          defaultValue: t('manufacturingScreens.jobCard.run.failed'),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const rest = { qty: figure(carry), uom };
  if (!may && carry > 0)
    return (
      <p role='status' className='text-sm'>
        {text('waitsCard', { qty: figure(progress.remaining), uom })}
      </p>
    );
  return (
    <div data-rest-buttons className='grid gap-1.5'>
      {carry > 0 ? (
        <Button
          type='button'
          className='h-14 text-base'
          disabled={busy}
          onClick={() => void take(false)}
        >
          <Play data-icon='inline-start' />
          {text('carryOnQty', rest)}
        </Button>
      ) : (
        <p role='status' className='text-center text-sm font-semibold'>
          {text('waitsBefore', {
            qty: figure(progress.remaining),
            uom,
            operation: waitsFor,
          })}
        </p>
      )}
      {progress.waits || !may ? null : (
        <GiveUpButton
          done={figure(progress.done)}
          left={figure(progress.remaining)}
          uom={uom}
          busy={busy}
          onConfirm={() => void take(true)}
        />
      )}
    </div>
  );
}

/** The head of a confirmed card whose rest is not settled yet says what is left, not "Hoàn thành"; the stored state is as it was. */
export function RestChip({
  record,
  uom,
  children,
}: {
  readonly record: Row;
  readonly uom: string;
  /** The card's own state, shown once nothing is left. */
  readonly children: ReactElement;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const left =
    textOf(record.status) === 'approved' && numberOf(record.pendingQty) > 0;
  const operation = useOperation(record, left);
  if (!left) return children;
  if (!operation) return null;
  if (operation.remaining <= 0) return children;
  const qty = Math.min(numberOf(record.pendingQty), operation.remaining);
  return (
    <StatusBadge size='sm' tone='warning'>
      {t('manufacturingShort.worker.leftChip', {
        qty: formatAmount(plain(qty), i18n.language),
        uom,
      })}
    </StatusBadge>
  );
}

/** The same under a confirmed card that left some: its own screen and its own page. */
export function RestOfCard({
  record,
  uom,
  onStarted,
  onChanged,
}: {
  readonly record: Row;
  readonly uom: string;
  readonly onStarted: (cardId: string) => void;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const left =
    textOf(record.status) === 'approved' && numberOf(record.pendingQty) > 0;
  const operation = useOperation(record, left);
  if (!left || !operation) return null;
  return (
    <RestButtons
      orderId={textOf(record.workOrderId)}
      rowId={textOf(record.workOrderOperationId)}
      progress={operation}
      running={operation.running}
      waitsFor={t('manufacturingShort.worker.before')}
      uom={uom}
      onStarted={onStarted}
      onChanged={onChanged}
    />
  );
}

/**
 * A card with nothing left to make is confirmed with its result: the operation is done only then, and what waits for it may start.
 * Who may not confirm leaves the card for someone who may.
 */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useConfirmCard(
  cardId: string,
  onConfirmed: () => void,
): () => Promise<void> {
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const { t } = useTranslation();
  const waits = (): void => {
    toaster.show({
      type: 'info',
      title: t('manufacturingShort.worker.waitsConfirm'),
    });
  };
  return async () => {
    const base = `documents/${JOB_CARD_KEY}/records/${encodeURIComponent(cardId)}`;
    try {
      const view = await api.request<{
        data: {
          version: number;
          transitions: readonly { name: string; allowed: boolean }[];
        };
      }>({ path: `${base}/process` });
      if (
        !view.data.transitions.some(
          (one) => one.name === 'submit' && one.allowed,
        )
      )
        return waits();
      const path = `${base}/transitions/submit`;
      const json = { expectVersion: view.data.version };
      await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({
        scopes: [`documents/${JOB_CARD_KEY}`, 'documents/workOrder'],
      });
      onConfirmed();
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      if (!reason) return waits();
      toaster.show({
        type: 'info',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t('manufacturingShort.worker.waitsConfirm'),
        }),
      });
    }
  };
}

/** "Còn thiếu 20 L" and what becomes of it, one tap. */
export function ShortChoice({
  lacking,
  giveUp,
  onChange,
}: {
  /** The words of what lacks, figure and unit. */
  readonly lacking: string;
  readonly giveUp: boolean;
  readonly onChange: (giveUp: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const choice = (value: boolean, label: string): ReactNode => (
    <button
      type='button'
      role='radio'
      aria-checked={giveUp === value}
      className={cn(
        'min-h-11 rounded-lg px-2 text-sm font-semibold whitespace-nowrap',
        giveUp === value
          ? 'bg-background text-primary shadow-xs ring-1 ring-primary'
          : 'text-muted-foreground',
      )}
      onClick={() => onChange(value)}
    >
      {label}
    </button>
  );
  return (
    // Not `data-short-choice`: the short forms style that name as a choice card.
    <div data-job-lack className='grid shrink-0 gap-1.5'>
      <p role='status' className='text-center text-sm font-bold'>
        {lacking}
      </p>
      <div
        role='radiogroup'
        aria-label={lacking}
        className='grid grid-cols-2 gap-1 rounded-xl bg-muted p-1'
      >
        {choice(false, t('manufacturingShort.worker.later'))}
        {choice(true, t('manufacturingShort.worker.giveUp'))}
      </div>
    </div>
  );
}

/** Ends a card that waits with some still to make, without another figure: the rest is loss. Asked once, it cannot be taken back. */
export function GiveUpButton({
  done,
  left,
  uom,
  busy,
  onConfirm,
}: {
  readonly done: string;
  readonly left: string;
  readonly uom: string;
  readonly busy: boolean;
  readonly onConfirm: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const text = (key: string, qty: string): string =>
    t(`manufacturingShort.worker.${key}`, { qty, done: qty, uom });
  return (
    <>
      <Button
        type='button'
        variant='ghost'
        className='h-11 text-muted-foreground'
        disabled={busy}
        onClick={() => setAsking(true)}
      >
        {text('giveUpRest', left)}
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{text('giveUpTitle', done)}</AlertDialogTitle>
            <AlertDialogDescription>
              {text('giveUpNote', left)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className='pointer-coarse:min-h-11'>
              {t('manufacturingShort.worker.back')}
            </AlertDialogCancel>
            <AlertDialogAction
              className='pointer-coarse:min-h-11'
              onClick={() => {
                setAsking(false);
                onConfirm();
              }}
            >
              {text('giveUpYes', done)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
