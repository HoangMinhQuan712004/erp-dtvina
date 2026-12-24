/**
 * One job on a phone (mock `sx-moi-dt-cong-nhan`, frames 2 and 3): the clock in its ring, who and where, the big buttons one per
 * row, and "Làm được bao nhiêu?" with its own number pad. The worker's screen of a work order and the job card opened on a phone
 * both draw it.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Delete,
  Factory,
  Pause,
  Play,
  User,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '#components/ui/dialog';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { durationText } from '../flow/model.js';
import { useDurationWords } from '../flow/words.js';
import {
  JOB_CARD_KEY,
  leftOf,
  logsBody,
  logsOf,
  minutesBetween,
  openLog,
  takesRuns,
} from './model.js';
import { useSaveRun } from './run-panel.js';
import { newRun, useMyName } from './use-start-run.js';

type Row = Readonly<Record<string, unknown>>;

// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useWorkerWords() {
  const { t, i18n } = useTranslation();
  const durationWords = useDurationWords();
  return {
    language: i18n.language,
    text: (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingShort.worker.${key}`, options),
    time: (minutes: number): string => durationText(minutes, durationWords),
    /** Hours and minutes only: a ring has no room for the days. */
    hours: (minutes: number): string =>
      durationText(minutes, { ...durationWords, days: undefined }),
  };
}

/** `h:mm` of so many minutes. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export const clockText = (minutes: number): string =>
  `${Math.floor(minutes / 60)}:${String(Math.floor(minutes) % 60).padStart(2, '0')}`;

/** The minutes worked on a card: the runs that ended, and the one going on. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function workedMinutes(record: Row, now: number): number {
  return logsOf(record).reduce((sum, log) => {
    const from = textOf(log.fromTime);
    if (!from) return sum;
    const to = textOf(log.toTime);
    return (
      sum +
      (to
        ? numberOf(log.timeInMins) || minutesBetween(from, to)
        : minutesBetween(from, new Date(now).toISOString()))
    );
  }, 0);
}

/** A moment that moves on while a run is open; only the part that shows it draws again. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

/**
 * A card with nothing left to make is confirmed with its result: the operation is done only then, and what waits for it may start.
 * Who may not confirm leaves the card for someone who may.
 */
function useConfirmCard(cardId: string, onConfirmed: () => void) {
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const { text } = useWorkerWords();
  return async (): Promise<void> => {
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
      ) {
        toaster.show({ type: 'info', title: text('waitsConfirm') });
        return;
      }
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
      announceDataChange({ scopes: [`documents/${JOB_CARD_KEY}`] });
      onConfirmed();
    } catch (error) {
      settleSubmission(submission, error);
      toaster.show({ type: 'info', title: text('waitsConfirm') });
    }
  };
}

const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];

/** "Làm được bao nhiêu?": how many are good and how many bad, typed on the screen's own pad (the machine's keyboard stays shut). */
function ResultPad({
  record,
  name,
  orderNumber,
  uom,
  busy,
  failed,
  onBack,
  onRecord,
}: {
  readonly record: Row;
  readonly name: string;
  readonly orderNumber: string;
  readonly uom: string;
  readonly busy: boolean;
  /** Why the last press was not written: the figures stay, the same press writes them once. */
  readonly failed: string;
  readonly onBack: () => void;
  readonly onRecord: (good: number, rest: number) => void;
}): ReactElement {
  const { text, language } = useWorkerWords();
  const [good, setGood] = useState(() => plain(leftOf(record)));
  const [bad, setBad] = useState('0');
  /** The box the pad types into; its first key replaces what was filled in. */
  const [typing, setTyping] = useState<'good' | 'bad'>('good');
  const [fresh, setFresh] = useState(true);
  const press = (key: string): void => {
    const [value, set] = typing === 'good' ? [good, setGood] : [bad, setBad];
    const before = fresh || value === '0' ? '' : value;
    setFresh(false);
    if (key === 'del') set((fresh ? '' : value).slice(0, -1) || '0');
    else if (key === '.')
      set(before.includes('.') ? before : `${before || '0'}.`);
    else set(`${before}${key}`);
  };
  const rest =
    Math.round(
      (numberOf(record.forQuantity) -
        numberOf(record.totalCompletedQty) -
        numberOf(good) -
        numberOf(bad)) *
        1e6,
    ) / 1e6;
  const figure = (value: number): string =>
    formatAmount(plain(value), language);
  const field = (
    key: 'good' | 'bad',
    value: string,
    tone: string,
  ): ReactElement => (
    <button
      type='button'
      data-worker-field={key}
      aria-pressed={typing === key}
      className={cn(
        'flex shrink-0 rounded-2xl border-2 px-4 py-3 text-left',
        key === 'good'
          ? 'flex-wrap items-baseline gap-x-3'
          : 'items-center gap-3',
        typing === key ? tone : 'border-border',
      )}
      onClick={() => {
        setTyping(key);
        setFresh(true);
      }}
    >
      <b
        className={cn(
          'shrink-0 text-sm',
          key === 'good'
            ? 'basis-full text-(--status-success)'
            : 'text-destructive',
        )}
      >
        {text(key)}
      </b>
      <b
        className={cn(
          'min-w-0 flex-1 tabular-nums',
          key === 'good' ? 'text-6xl' : 'text-right text-3xl',
        )}
      >
        {value.replace('.', ',')}
      </b>
      <span className='shrink-0 text-muted-foreground'>{uom}</span>
    </button>
  );
  return (
    <Dialog open onOpenChange={(next) => !next && onBack()}>
      <DialogContent
        showCloseButton={false}
        data-worker-pad
        // The keys of a real keyboard type into the chosen box too.
        onKeyDown={(event) => {
          if (/^\d$/.test(event.key)) press(event.key);
          else if (event.key === ',' || event.key === '.') press('.');
          else if (event.key === 'Backspace') press('del');
        }}
        className='top-0 left-0 flex h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-3 overflow-y-auto rounded-none p-4 sm:max-w-full'
      >
        <div className='flex items-center gap-2'>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='size-11'
            aria-label={text('back')}
            onClick={onBack}
          >
            <ChevronLeft />
          </Button>
          <span className='min-w-0'>
            <DialogTitle className='truncate text-lg font-bold'>
              {text('howMany')}
            </DialogTitle>
            <span className='block truncate text-13 text-muted-foreground'>
              {orderNumber
                ? text('howManyOf', { name, order: orderNumber })
                : name}
            </span>
          </span>
        </div>
        {field('good', good, 'border-(--status-success)')}
        {field('bad', bad, 'border-destructive')}
        <p
          role='status'
          className={cn(
            'text-center text-sm',
            rest < 0 ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {rest < 0
            ? text('tooMany', { qty: figure(-rest) })
            : rest === 0
              ? text('full')
              : text('rest', { qty: figure(rest), uom })}
        </p>
        <div className='grid shrink-0 grid-cols-3 gap-2.5'>
          {PAD.map((key) => (
            <button
              key={key}
              type='button'
              data-worker-key={key}
              aria-label={key === 'del' ? text('erase') : undefined}
              className='grid h-16 place-items-center rounded-xl bg-muted text-2xl font-semibold active:bg-muted/60 [@media(max-height:44rem)]:h-12'
              onClick={() => press(key)}
            >
              {key === 'del' ? (
                <Delete className='size-6' aria-hidden />
              ) : key === '.' ? (
                ','
              ) : (
                key
              )}
            </button>
          ))}
        </div>
        {failed ? (
          <p
            role='alert'
            className='mt-auto rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-2 text-center text-sm text-destructive'
          >
            {failed}
          </p>
        ) : null}
        <Button
          type='button'
          className={cn(
            'h-16 shrink-0 bg-(--status-success) text-lg text-white hover:bg-(--status-success)/90',
            !failed && 'mt-auto',
          )}
          disabled={busy || rest < 0}
          onClick={() => onRecord(numberOf(good), rest)}
        >
          {text('record')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export interface JobRunProps {
  readonly record: Row;
  readonly reload: () => void;
  readonly name: string;
  readonly orderNumber: string;
  readonly station: string;
  readonly nextName: string;
  readonly planned: number;
  readonly uom: string;
  /** The card was confirmed: nothing is left to do here. */
  readonly onConfirmed?: () => void;
  /** Where the buttons stand: the foot of the page. Without it they end this block. */
  readonly foot?: HTMLElement | null;
}

export function JobRun({
  record,
  reload,
  name,
  orderNumber,
  station,
  nextName,
  planned,
  uom,
  onConfirmed,
  foot,
}: JobRunProps): ReactElement {
  const { text, hours, language } = useWorkerWords();
  const { save, busy } = useSaveRun(record, reload);
  const confirm = useConfirmCard(textOf(record.id), () => {
    reload();
    onConfirmed?.();
  });
  const [ending, setEnding] = useState(false);
  const run = openLog(record);
  const paused = record.isPaused === true;
  const now = useNow(run !== undefined);
  const worked = workedMinutes(record, now);
  const share = planned > 0 ? Math.min(worked / planned, 1) : 0;
  const me = useMyName();
  const stamp = (): string => new Date().toISOString();
  const from = run ? new Date(textOf(run.fromTime)) : undefined;
  const last = logsOf(record).at(-1);
  const who = textOf((run ?? last)?.employeeName);
  const open = takesRuns(record);
  const allWritten =
    !run && numberOf(record.totalCompletedQty) > 0 && leftOf(record) <= 0;

  // The card and the moment of the first press: a press again after a lost answer sends the very same write.
  const attempt = useRef<{ readonly base: Row; readonly at: string }>(null);
  const [failed, setFailed] = useState('');
  const closePad = (): void => {
    // The answer may have been lost after the write: read the card again before anything else is done with it.
    if (failed) reload();
    attempt.current = null;
    setFailed('');
    setEnding(false);
  };
  const finish = async (good: number, rest: number): Promise<void> => {
    attempt.current ??= { base: record, at: stamp() };
    const { base, at } = attempt.current;
    // A paused card has no run open: what was made is written on the last one.
    const logs = logsBody(base, (log) => ({
      ...log,
      toTime: at,
      completedQty: good,
    }));
    const tail = logs.at(-1);
    if (!openLog(base) && tail)
      tail.values.completedQty = numberOf(tail.values.completedQty) + good;
    setFailed('');
    const saved = await save(
      { isPaused: false, pendingQty: Math.max(0, rest) },
      logs,
      (refusal) => setFailed(refusal ?? text('notSaved')),
    );
    if (!saved) return;
    attempt.current = null;
    setEnding(false);
    if (rest <= 0) await confirm();
  };
  const pause = (): void =>
    void save(
      { isPaused: true },
      logsBody(record, (log) => ({ ...log, toTime: stamp() })),
    );
  const begin = (): void =>
    void save({ isPaused: false }, logsBody(record, undefined, [newRun(me)]));

  const row = (icon: ReactNode, title: string, note: string): ReactElement => (
    <div className='flex items-center gap-3 px-4 py-3'>
      <span className='grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground'>
        {icon}
      </span>
      <span className='min-w-0'>
        <b className='block truncate text-sm'>{title}</b>
        <span className='block text-13 text-muted-foreground'>{note}</span>
      </span>
    </div>
  );

  const green =
    'h-16 bg-(--status-success) text-lg text-white hover:bg-(--status-success)/90';
  const buttons = !open ? (
    <p role='status' className='w-full text-center text-muted-foreground'>
      {text('finished')}
    </p>
  ) : (
    <div data-worker-buttons className='flex w-full flex-col gap-2'>
      {allWritten ? (
        // Everything is made and written: what is left is to confirm the card.
        <Button
          type='button'
          className={green}
          disabled={busy}
          onClick={() => void confirm()}
        >
          <Check data-icon='inline-start' />
          {text('confirm')}
        </Button>
      ) : run ? (
        <>
          <Button
            type='button'
            className={green}
            disabled={busy}
            onClick={() => setEnding(true)}
          >
            <Check data-icon='inline-start' />
            {text('finish')}
          </Button>
          <Button
            type='button'
            variant='outline'
            className='h-14 text-base'
            disabled={busy}
            onClick={pause}
          >
            <Pause data-icon='inline-start' />
            {text('pause')}
          </Button>
        </>
      ) : (
        <>
          <Button
            type='button'
            className='h-16 text-lg'
            disabled={busy}
            onClick={begin}
          >
            <Play data-icon='inline-start' />
            {paused ? text('resume') : text('start')}
          </Button>
          {paused ? (
            <Button
              type='button'
              variant='outline'
              className='h-14 text-base'
              disabled={busy}
              onClick={() => setEnding(true)}
            >
              <Check data-icon='inline-start' />
              {text('finish')}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <>
      <div className='relative mx-auto grid size-56 shrink-0 place-items-center'>
        <svg
          viewBox='0 0 100 100'
          aria-hidden
          className='absolute inset-0 -rotate-90'
        >
          <circle
            cx='50'
            cy='50'
            r='45'
            fill='none'
            strokeWidth='7'
            className='stroke-muted'
          />
          <circle
            cx='50'
            cy='50'
            r='45'
            fill='none'
            strokeWidth={share > 0 ? 7 : 0}
            strokeLinecap='round'
            pathLength={1}
            strokeDasharray={`${share} 1`}
            className={share >= 1 ? 'stroke-destructive' : 'stroke-primary'}
          />
        </svg>
        <span className='text-center'>
          {/* From 100 hours on the clock has more figures than the ring holds in the large size. */}
          <b
            className={cn(
              'block tabular-nums',
              clockText(worked).length > 5 ? 'text-4xl' : 'text-5xl',
            )}
          >
            {clockText(worked)}
          </b>
          <span
            className={cn(
              'text-sm',
              planned > 0 && worked > planned
                ? 'text-destructive'
                : 'text-muted-foreground',
            )}
          >
            {planned > 0
              ? worked > planned
                ? text('over', { time: hours(worked - planned) })
                : text('of', { time: hours(planned) })
              : null}
          </span>
        </span>
      </div>
      <div className='shrink-0 divide-y rounded-2xl border bg-card'>
        {row(<Factory className='size-5' />, station, text('station'))}
        {last
          ? row(
              <User className='size-5' />,
              who || text('noName'),
              from
                ? text('since', {
                    time: from.toLocaleTimeString(language, {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  })
                : text('paused'),
            )
          : null}
        {nextName
          ? row(<ArrowRight className='size-5' />, nextName, text('nextAfter'))
          : null}
      </div>
      {foot ? (
        createPortal(buttons, foot)
      ) : (
        <div className='mt-auto shrink-0'>{buttons}</div>
      )}
      {ending ? (
        <ResultPad
          record={record}
          name={name}
          orderNumber={orderNumber}
          uom={uom}
          busy={busy}
          failed={failed}
          onBack={closePad}
          onRecord={(good, rest) => void finish(good, rest)}
        />
      ) : null}
    </>
  );
}
