import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, CircleStop, Pause, Play, Timer } from 'lucide-react';
import { useContext, useEffect, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';

import { DocDialog } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { ViewSlotsContext } from '#components/short-form/view-slots';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { useSubmissions } from '#hooks/use-submissions';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import {
  JOB_CARD_KEY,
  leftOf,
  logsBody,
  logsOf,
  durationText,
  minutesBetween,
  openLog,
  takesRuns,
} from './model.js';
import { newRun, useMyName } from './use-start-run.js';
import { useDurationWords } from '../flow/words.js';

/** The clock moment as `hh:mm` in the reader's language. */
const clock = (moment: string, language: string): string =>
  new Date(moment).toLocaleTimeString(language, {
    hour: '2-digit',
    minute: '2-digit',
  });

/** Writes the runs of a card and reads it again; a refusal is told where the person is. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useSaveRun(
  record: Readonly<Record<string, unknown>>,
  reload: () => void,
) {
  const { t } = useTranslation();
  const api = useApiClient();
  // One key per thing written: the same write tried again after a lost answer reuses its key, another takes a new one.
  const submissions = useSubmissions();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const save = async (
    values: Record<string, unknown>,
    logs: ReturnType<typeof logsBody>,
    /** Takes the failure instead of the toast: the screen says it itself. */
    onFail?: (refusal: string | undefined) => void,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const path = `documents/${JOB_CARD_KEY}/records/${encodeURIComponent(textOf(record.id))}`;
      const json = { values, lines: { timeLogs: logs } };
      // One operation key per click, reused by a retry (submission.md): the server refuses a write without it.
      const sent = await submissions.run(
        JSON.stringify(json),
        textOf(record.id),
        { path, json },
        (key, signal) =>
          api
            .request({
              path,
              method: 'PATCH',
              json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
      );
      if (!sent) return false;
      announceDataChange({ scopes: [`documents/${JOB_CARD_KEY}`] });
      reload();
      return true;
    } catch (error) {
      const found = error as {
        reason?: string;
        payload?: { error?: { metadata?: Record<string, unknown> } };
      } | null;
      const words = (defaultValue: string): string =>
        t(`docs.errors.${found?.reason ?? ''}`, {
          ...found?.payload?.error?.metadata,
          defaultValue,
        });
      // Without a reason the write did not get an answer at all.
      if (onFail) onFail(found?.reason ? words('') || undefined : undefined);
      else
        toaster.show({
          type: 'error',
          title: words(t('manufacturingScreens.jobCard.run.failed')),
        });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { save, busy };
}

/**
 * The start, pause and end of a run (mock cong-doan-chua-bat-dau, cong-doan-dang-chay, cong-doan-ket-thuc): a run is a time log; "Bắt
 * đầu lượt" adds one that has a start and no end, "Tạm dừng" and "Kết thúc lượt" close it. Ending asks only for the good count: the
 * loss and the quantity left for another card are typed (ERPNext `complete_job_card`: process loss and pending are linked, each worked out from the other, and the loss is prefilled). Every press saves the
 * logs of the card (`PATCH`), so a refusal (the previous operation has made nothing yet) is shown where the person is.
 */
export function JobCardRunPanel({
  page,
  wide = false,
}: {
  readonly page: RecordPageContextValue;
  /** The strip of the screen of short forms (`xem-phieu-cong-doan`): all the time worked, its bar, then the buttons. */
  readonly wide?: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const long = useDurationWords();
  const uoms = useCatalogRows('uom');
  const record = page.bundle.record;
  const open = openLog(record);
  const paused = record.isPaused === true;
  const [ending, setEnding] = useState(false);
  const [good, setGood] = useState('');
  const [loss, setLoss] = useState('');
  const [pending, setPending] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const foot = useContext(ViewSlotsContext)?.buttons;
  const me = useMyName();
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), wide ? 1000 : 20000);
    return () => clearInterval(timer);
  }, [open, wide]);
  const { save, busy } = useSaveRun(page.bundle.record, page.reload);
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
    Math.max(
      0,
      Math.round((forQty - madeBefore - numberOf(goodText)) * 1e6) / 1e6,
    );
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
  const stamp = (): string => new Date().toISOString();
  const start = (): Promise<boolean> =>
    save({ isPaused: false }, logsBody(record, undefined, [newRun(me)]));
  const pause = (): Promise<boolean> =>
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
  const count =
    (record.lines as Record<string, readonly unknown[]> | undefined)?.timeLogs
      ?.length ?? 0;

  const allDone = left <= 0 && numberOf(record.totalCompletedQty) > 0;
  const askEnd = (): void => {
    const first = plain(left);
    setGood(first);
    setLoss('0');
    setPending(plain(rest(first)));
    setEnding(true);
  };
  const endDialog = (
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
              time: durationText(
                minutes,
                (key, options) =>
                  t(`manufacturingScreens.workOrder.duration.${key}`, options),
                long,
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
  );
  if (wide) {
    const logs = logsOf(record);
    const before = logs.reduce(
      (sum, log) =>
        sum +
        (textOf(log.toTime)
          ? numberOf(log.timeInMins) ||
            minutesBetween(textOf(log.fromTime), textOf(log.toTime))
          : 0),
      0,
    );
    const seconds = Math.max(
      0,
      Math.floor(
        before * 60 + (from ? (now - new Date(from).getTime()) / 1000 : 0),
      ),
    );
    const two = (value: number): string => String(value).padStart(2, '0');
    const planned = numberOf(record.timeRequired);
    const worked = seconds / 60;
    const time = (value: number): string =>
      durationText(
        value,
        (key, options) =>
          t(`manufacturingScreens.workOrder.duration.${key}`, options),
        long,
      );
    const short = (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingShort.view.${key}`, options);
    const runButtons = (
      <>
        <Button
          type='button'
          variant='outline'
          className='h-12 px-5 max-sm:flex-1'
          disabled={busy}
          onClick={() => void pause()}
        >
          <Pause data-icon='inline-start' />
          {text('pause')}
        </Button>
        <Button
          type='button'
          className='h-12 bg-(--status-success) px-5 text-white hover:bg-(--status-success)/90 max-sm:flex-1'
          disabled={busy}
          onClick={askEnd}
        >
          <Check data-icon='inline-start' />
          {short('finish')}
        </Button>
      </>
    );
    return (
      <section
        data-slot='job-card-run'
        className='flex min-w-0 flex-wrap items-center gap-x-8 gap-y-3 rounded-[10px] border bg-card px-5 py-4'
      >
        <div>
          <p className='text-13 text-muted-foreground'>{short('worked')}</p>
          <p className='text-[2.25rem] leading-tight font-bold tabular-nums'>
            {`${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`}
          </p>
        </div>
        <div className='grid min-w-48 flex-1 gap-1.5'>
          <p className='flex justify-between gap-3 text-sm'>
            <b className={open ? 'text-(--status-warning)' : ''}>
              {allDone
                ? short('done')
                : open
                  ? short('running')
                  : paused
                    ? short('paused')
                    : short('notStarted')}
            </b>
            {planned > 0 ? (
              <span className='text-muted-foreground'>
                {planned > worked
                  ? short('planLeft', {
                      planned: time(planned),
                      left: time(planned - worked),
                    })
                  : short('planned', { planned: time(planned) })}
              </span>
            ) : null}
          </p>
          <span
            aria-hidden
            className='h-2 overflow-hidden rounded-full bg-muted'
          >
            <span
              className='block h-full bg-amber-500'
              style={{
                width: `${planned > 0 ? Math.min((worked / planned) * 100, 100) : 0}%`,
              }}
            />
          </span>
          {open ? (
            <p className='text-13 text-muted-foreground'>
              {text('since', {
                number: count,
                time: clock(from, i18n.language),
              })}
            </p>
          ) : null}
        </div>
        {allDone ? null : (
          <div className='flex gap-3 max-sm:w-full'>
            {open ? (
              // A phone has pause and finish as the screen's two buttons, at the foot.
              foot ? (
                createPortal(<>{runButtons}</>, foot)
              ) : (
                runButtons
              )
            ) : foot ? (
              // A phone has the start as the screen's main button, at the foot.
              createPortal(
                <Button
                  type='button'
                  disabled={busy}
                  onClick={() => void start()}
                >
                  <Play data-icon='inline-start' />
                  {paused ? text('resume') : text('start')}
                </Button>,
                foot,
              )
            ) : (
              <Button
                type='button'
                className='h-12 px-6 max-sm:flex-1'
                disabled={busy}
                onClick={() => void start()}
              >
                <Play data-icon='inline-start' />
                {paused ? text('resume') : text('start')}
              </Button>
            )}
          </div>
        )}
        {endDialog}
      </section>
    );
  }

  return (
    <section
      data-slot='job-card-run'
      className='grid min-w-0 gap-3 rounded-lg border bg-card p-3'
    >
      {open ? (
        <div className='flex min-w-0 items-center gap-3 rounded-lg border border-(--status-warning) bg-(--status-warning)/10 px-3 py-2'>
          <Timer
            className='size-6 shrink-0 text-(--status-warning)'
            aria-hidden
          />
          <div className='min-w-0'>
            <p className='text-xl font-semibold tabular-nums'>
              {durationText(
                minutes,
                (key, options) =>
                  t(`manufacturingScreens.workOrder.duration.${key}`, options),
                long,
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
              onClick={askEnd}
            >
              <CircleStop data-icon='inline-start' />
              {text('end')}
            </Button>
          </>
        ) : left <= 0 && numberOf(record.totalCompletedQty) > 0 ? (
          // Everything the card is for is made (or counted as loss or left for another card): there is nothing to start.
          <p
            className='text-13 text-muted-foreground'
            data-slot='job-card-run-done'
          >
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
      {endDialog}
    </section>
  );
}
