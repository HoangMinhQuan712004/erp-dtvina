import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleStop, Pause, Play, Timer } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { DocDialog } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import {
  JOB_CARD_KEY,
  leftOf,
  logsBody,
  durationText,
  minutesBetween,
  openLog,
  takesRuns,
} from './model.js';

/** The clock moment as `hh:mm` in the reader's language. */
const clock = (moment: string, language: string): string =>
  new Date(moment).toLocaleTimeString(language, {
    hour: '2-digit',
    minute: '2-digit',
  });

/**
 * The start, pause and end of a run (mock cong-doan-chua-bat-dau, cong-doan-dang-chay, cong-doan-ket-thuc): a run is a time log; "Bắt
 * đầu lượt" adds one that has a start and no end, "Tạm dừng" and "Kết thúc lượt" close it. Ending asks only for the good count: the
 * loss and the quantity left for another card are typed (ERPNext `complete_job_card`: process loss and pending are linked, each worked out from the other, and the loss is prefilled). Every press saves the
 * logs of the card (`PATCH`), so a refusal (the previous operation has made nothing yet) is shown where the person is.
 */
export function JobCardRunPanel({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const uoms = useCatalogRows('uom');
  const record = page.bundle.record;
  const open = openLog(record);
  const paused = record.isPaused === true;
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [good, setGood] = useState('');
  const [loss, setLoss] = useState('');
  const [pending, setPending] = useState('');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(timer);
  }, [open]);
  if (!takesRuns(record)) return null;

  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.jobCard.run.${key}`, options);
  // The name comes from the record's own references first: the catalog read by `useCatalogRows` holds only its first 200 units.
  const unit =
    textOf(page.bundle.refs?.catalogs?.uom?.[textOf(record.uomId)]?.name) ||
    uoms.name(textOf(record.uomId));
  const forQty = numberOf(record.forQuantity);
  // What was made on the card counting this run; the loss and the quantity left for another card are the two halves of what is
  // neither made nor kept for this card, and each is worked out from the other (ERPNext `complete_job_card` dialog, job_card.js).
  const madeBefore = numberOf(record.totalCompletedQty);
  const rest = (goodText: string): number =>
    Math.max(0, Math.round((forQty - madeBefore - numberOf(goodText)) * 1e6) / 1e6);
  // ERPNext `complete_job_card` (job_card.js:490-512): changing the quantity made moves what is left of the cycle into "pending" (left for
  // another card or a later cycle); the loss stays what the person typed. Nothing is written off as loss unless it is typed.
  const changeGood = (next: string): void => {
    setGood(next);
    setPending(plain(Math.max(0, rest(next) - numberOf(loss))));
  };
  const changeLoss = (next: string): void => {
    setLoss(next);
    setPending(plain(Math.max(0, rest(good) - numberOf(next))));
  };
  const changePending = (next: string): void => {
    setPending(next);
    setLoss(plain(Math.max(0, rest(good) - numberOf(next))));
  };
  const left = leftOf(record);
  const save = async (
    values: Record<string, unknown>,
    logs: ReturnType<typeof logsBody>,
  ): Promise<void> => {
    setBusy(true);
    try {
      const path = `documents/${JOB_CARD_KEY}/records/${encodeURIComponent(textOf(record.id))}`;
      const json = { values, lines: { timeLogs: logs } };
      // One operation key per click, reused by a retry (submission.md): the server refuses a write without it.
      const sent = await submission.run({ path, json }, (key, signal) =>
        api
          .request({ path, method: 'PATCH', json, headers: { 'Idempotency-Key': key }, signal })
          .then(() => true),
      );
      if (!sent) return;
      announceDataChange({ scopes: [`documents/${JOB_CARD_KEY}`] });
      page.reload();
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as { reason?: string; metadata?: Record<string, unknown> } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, {
          ...found?.metadata,
          defaultValue: text('failed'),
        }),
      });
    } finally {
      setBusy(false);
    }
  };
  const stamp = (): string => new Date().toISOString();
  const start = (): Promise<void> =>
    save(
      { isPaused: false },
      logsBody(record, undefined, [
        { employeeName: null, fromTime: stamp(), toTime: null, completedQty: 0 },
      ]),
    );
  const pause = (): Promise<void> =>
    save(
      { isPaused: true },
      logsBody(record, (log) => ({ ...log, toTime: stamp() })),
    );
  const end = async (): Promise<void> => {
    await save(
      { isPaused: false, pendingQty: numberOf(pending) },
      logsBody(record, (log) => ({
        ...log,
        toTime: stamp(),
        completedQty: numberOf(good),
      })),
    );
    setEnding(false);
  };
  const from = open ? textOf(open.fromTime) : '';
  const minutes = from ? minutesBetween(from, new Date(now).toISOString()) : 0;
  const count = (record.lines as Record<string, readonly unknown[]> | undefined)
    ?.timeLogs?.length ?? 0;

  return (
    <section
      data-slot='job-card-run'
      className='grid min-w-0 gap-3 rounded-lg border bg-card p-3'
    >
      {open ? (
        <div className='flex min-w-0 items-center gap-3 rounded-lg border border-(--status-warning) bg-(--status-warning)/10 px-3 py-2'>
          <Timer className='size-6 shrink-0 text-(--status-warning)' aria-hidden />
          <div className='min-w-0'>
            <p className='text-xl font-semibold tabular-nums'>
              {durationText(minutes, (key, options) =>
                t(`manufacturingScreens.workOrder.duration.${key}`, options),
              )}
            </p>
            <p className='text-13 text-muted-foreground'>
              {text('since', {
                number: count,
                time: clock(from, i18n.language),
              })}
            </p>
          </div>
        </div>
      ) : left <= 0 && numberOf(record.totalCompletedQty) > 0 ? null : (
        <p className='text-13 text-muted-foreground'>
          {paused ? text('pausedHint') : text('startHint')}
        </p>
      )}
      <div className='flex flex-wrap gap-2'>
        {open ? (
          <>
            <Button
              type='button'
              variant='outline'
              className='pointer-coarse:min-h-11 flex-1'
              disabled={busy}
              onClick={() => void pause()}
            >
              <Pause data-icon='inline-start' />
              {text('pause')}
            </Button>
            <Button
              type='button'
              className='pointer-coarse:min-h-11 flex-[2]'
              disabled={busy}
              onClick={() => {
                const first = plain(left);
                setGood(first);
                setLoss('0');
                setPending(plain(rest(first)));
                setEnding(true);
              }}
            >
              <CircleStop data-icon='inline-start' />
              {text('end')}
            </Button>
          </>
        ) : left <= 0 && numberOf(record.totalCompletedQty) > 0 ? (
          // Everything the card is for is made (or counted as loss or left for another card): there is nothing to start.
          <p className='text-13 text-muted-foreground' data-slot='job-card-run-done'>
            {text('allDone')}
          </p>
        ) : (
          <Button
            type='button'
            className='pointer-coarse:min-h-11 w-full'
            disabled={busy}
            onClick={() => void start()}
          >
            <Play data-icon='inline-start' />
            {paused ? text('resume') : text('start')}
          </Button>
        )}
      </div>
      <DocDialog
        open={ending}
        onClose={() => setEnding(false)}
        size='sm'
        title={text('endTitle', { number: count })}
        note={
          open
            ? text('endNote', {
                from: clock(from, i18n.language),
                to: clock(new Date(now).toISOString(), i18n.language),
                time: durationText(minutes, (key, options) =>
                  t(`manufacturingScreens.workOrder.duration.${key}`, options),
                ),
              })
            : undefined
        }
        busy={busy}
        primary={{
          label: text('record'),
          onSelect: () => void end(),
          disabled: busy,
        }}
      >
        <div className='grid gap-2'>
          <label htmlFor='job-card-good' className='text-sm font-medium'>
            {text('good')}
          </label>
          <span className='flex items-center gap-2'>
            <NumberCell
              id='job-card-good'
              value={good}
              onChange={changeGood}
              unit='number'
              label={text('good')}
              className='w-full min-w-0 text-lg pointer-coarse:h-14'
            />
            <span className='shrink-0 text-sm text-muted-foreground'>{unit}</span>
          </span>
          <label htmlFor='job-card-loss' className='text-sm font-medium'>
            {text('loss')}
          </label>
          <span className='flex items-center gap-2'>
            <NumberCell
              id='job-card-loss'
              value={loss}
              onChange={changeLoss}
              unit='number'
              label={text('loss')}
              className='w-full min-w-0 pointer-coarse:h-12'
            />
            <span className='shrink-0 text-sm text-muted-foreground'>{unit}</span>
          </span>
          <label htmlFor='job-card-pending' className='text-sm font-medium'>
            {text('pending')}
          </label>
          <span className='flex items-center gap-2'>
            <NumberCell
              id='job-card-pending'
              value={pending}
              onChange={changePending}
              unit='number'
              label={text('pending')}
              className='w-full min-w-0 pointer-coarse:h-12'
            />
            <span className='shrink-0 text-sm text-muted-foreground'>{unit}</span>
          </span>
          <p className='text-13 text-muted-foreground'>
            {text('afterRun', {
              left: formatAmount(plain(numberOf(pending)), i18n.language),
              qty: formatAmount(plain(forQty), i18n.language),
              uom: unit,
            })}
          </p>
        </div>
      </DocDialog>
    </section>
  );
}
