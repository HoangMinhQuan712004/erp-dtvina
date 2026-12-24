/**
 * One job on a phone (mock `sx-moi-dt-cong-nhan`, frames 2 and 3): the clock in its ring, who and where, the big buttons one per
 * row, and "Làm được bao nhiêu?" with its own number pad. The worker's screen of a work order and the job card opened on a phone
 * both draw it.
 */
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

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { durationText } from '../flow/model.js';
import { useDurationWords } from '../flow/words.js';
import {
  leftOf,
  logsBody,
  logsOf,
  minutesBetween,
  openLog,
  takesRuns,
} from './model.js';
import { useSaveRun } from './run-panel.js';
import {
  RestOfCard,
  ShortChoice,
  cardAfter,
  useCardTarget,
  useConfirmCard,
} from './short-end.js';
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

const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];

/** "Làm được bao nhiêu?": how many are good and how many bad, typed on the screen's own pad (the machine's keyboard stays shut). */
function ResultPad({
  record,
  target,
  name,
  orderNumber,
  uom,
  busy,
  failed,
  onBack,
  onRecord,
}: {
  readonly record: Row;
  /** What the card is for in fact (the operation before may have made less). */
  readonly target: number;
  readonly name: string;
  readonly orderNumber: string;
  readonly uom: string;
  readonly busy: boolean;
  /** Why the last press was not written: the figures stay, the same press writes them once. */
  readonly failed: string;
  readonly onBack: () => void;
  readonly onRecord: (
    good: number,
    bad: number,
    rest: number,
    giveUp: boolean,
  ) => void;
}): ReactElement {
  const { text, language } = useWorkerWords();
  // What is left is filled in until a key is pressed. It follows the target,
  // which may still be on its way when the pad opens.
  const [typed, setTyped] = useState<string>();
  const good =
    typed ??
    plain(
      Math.max(
        0,
        Math.round(
          (target -
            numberOf(record.totalCompletedQty) -
            numberOf(record.processLossQty)) *
            1e6,
        ) / 1e6,
      ),
    );
  const [giveUp, setGiveUp] = useState(false);
  const [bad, setBad] = useState('0');
  /** The box the pad types into; its first key replaces what was filled in. */
  const [typing, setTyping] = useState<'good' | 'bad'>('good');
  const [fresh, setFresh] = useState(true);
  const press = (key: string): void => {
    const [value, set] = typing === 'good' ? [good, setTyped] : [bad, setBad];
    const before = fresh || value === '0' ? '' : value;
    setFresh(false);
    if (key === 'del') set((fresh ? '' : value).slice(0, -1) || '0');
    else if (key === '.')
      set(before.includes('.') ? before : `${before || '0'}.`);
    else set(`${before}${key}`);
  };
  const rest =
    Math.round(
      (target -
        numberOf(record.totalCompletedQty) -
        numberOf(record.processLossQty) -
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
        {rest > 0 ? (
          <ShortChoice
            lacking={text('lacking', { qty: figure(rest), uom })}
            giveUp={giveUp}
            onChange={setGiveUp}
          />
        ) : (
          <p
            role='status'
            className={cn(
              'text-center text-sm',
              rest < 0 ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {rest >= 0
              ? text('full')
              : target < numberOf(record.forQuantity)
                ? text('handed', { qty: figure(target), uom })
                : text('tooMany', { qty: figure(-rest) })}
          </p>
        )}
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
          onClick={() =>
            onRecord(numberOf(good), numberOf(bad), rest, rest > 0 && giveUp)
          }
        >
          {text(rest > 0 ? (giveUp ? 'recordEnd' : 'recordLater') : 'record')}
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
  /** Goes to the next operation, given only when it can be opened. */
  readonly onNext?: () => void;
  /** The card that takes the rest of a confirmed one has begun. */
  readonly onStarted?: (cardId: string) => void;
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
  onNext,
  onStarted,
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
  const made = numberOf(record.totalCompletedQty);
  const lost = numberOf(record.processLossQty);
  const { target, waits } = useCardTarget(record);
  const left = open
    ? Math.max(0, Math.round((target - made - lost) * 1e6) / 1e6)
    : leftOf(record);
  // Made, not confirmed: nothing left to make, or what is left was handed to a later card and the confirmation did not go.
  const allWritten =
    !run && made + lost > 0 && (left <= 0 || numberOf(record.pendingQty) > 0);
  /** Good made and confirmed or waiting, of what was asked. */
  const figure = (value: number): string =>
    formatAmount(plain(value), language);
  const figures = {
    done: figure(made),
    qty: figure(open ? target : numberOf(record.forQuantity)),
    loss: figure(lost),
    uom,
  };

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
  const finish = async (
    good: number,
    bad: number,
    rest: number,
    giveUp: boolean,
  ): Promise<void> => {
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
    const after = cardAfter(base, { good, bad, rest, giveUp, waits });
    const saved = await save(after.values, logs, (refusal) =>
      setFailed(refusal ?? text('notSaved')),
    );
    if (!saved) return;
    attempt.current = null;
    setEnding(false);
    if (after.confirm) await confirm();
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
    <div className='flex w-full flex-col gap-2'>
      <p role='status' className='text-center text-muted-foreground'>
        {numberOf(record.pendingQty) > 0 ? null : text('finished')}
        {made + lost > 0 ? (
          <b className='block text-base text-foreground'>
            {text(lost > 0 ? 'madeLost' : 'madeOf', figures)}
          </b>
        ) : null}
      </p>
      <RestOfCard
        record={record}
        uom={uom}
        onStarted={(cardId) => onStarted?.(cardId)}
        onChanged={reload}
      />
      {onNext ? (
        <Button
          type='button'
          variant='outline'
          className='h-14 text-base'
          onClick={onNext}
        >
          <ArrowRight data-icon='inline-start' />
          {text('goNext', { name: nextName })}
        </Button>
      ) : null}
    </div>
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
      {open && target < numberOf(record.forQuantity) ? (
        <p className='shrink-0 text-center text-sm text-muted-foreground'>
          {text('handed', figures)}
        </p>
      ) : null}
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
                : text(open ? (paused ? 'paused' : 'unfinished') : 'done'),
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
          target={target}
          name={name}
          orderNumber={orderNumber}
          uom={uom}
          busy={busy}
          failed={failed}
          onBack={closePad}
          onRecord={(good, bad, rest, giveUp) =>
            void finish(good, bad, rest, giveUp)
          }
        />
      ) : null}
    </>
  );
}
