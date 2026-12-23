/**
 * A started work order on a phone, for who works at the machines (`sx-moi-dt-cong-nhan`): what is running, what may start now and what
 * comes next; one job opens full screen with its clock, and ending it asks only how many are good and how many are bad. No diagram
 * here — the whole route is the second tab.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Clock,
  Delete,
  Factory,
  Pause,
  Play,
  User,
} from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '#components/ui/dialog';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import { durationText, type FlowStep } from '../flow/model.js';
import {
  JOB_CARD_KEY,
  leftOf,
  logsBody,
  logsOf,
  minutesBetween,
  openLog,
  takesRuns,
} from '../job-card/model.js';
import { useSaveRun } from '../job-card/run-panel.js';
import { newRun, useMyName, useStartRun } from '../job-card/use-start-run.js';
import { useDurationWords } from '../flow/words.js';

type Row = Readonly<Record<string, unknown>>;

export interface WorkerNames {
  readonly operation: (id: unknown) => string;
  readonly station: (id: unknown) => string;
  readonly uom: (id: unknown) => string;
}

function useWorkerWords() {
  const { t, i18n } = useTranslation();
  const durationWords = useDurationWords();
  return {
    language: i18n.language,
    text: (key: string, options?: Record<string, unknown>): string =>
      t(`manufacturingShort.worker.${key}`, options),
    time: (minutes: number): string =>
      durationText(minutes, durationWords),
  };
}

/** `h:mm` of so many minutes. */
const clockText = (minutes: number): string =>
  `${Math.floor(minutes / 60)}:${String(Math.floor(minutes) % 60).padStart(2, '0')}`;

/** The minutes worked on a card: the runs that ended, and the one going on. */
function workedMinutes(record: Row, now: number): number {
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
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

const useCard = (cardId: string): Row | undefined =>
  useListData<{ data: Row }>(
    `documents/${JOB_CARD_KEY}/records/${encodeURIComponent(cardId)}`,
    { active: cardId !== '', scopes: [`documents/${JOB_CARD_KEY}`] },
  ).data?.data;

function RunningCard({
  cardId,
  name,
  station,
  planned,
  onOpen,
}: {
  readonly cardId: string;
  readonly name: string;
  readonly station: string;
  readonly planned: number;
  readonly onOpen: () => void;
}): ReactElement {
  const { text, time } = useWorkerWords();
  const record = useCard(cardId);
  const me = useMyName();
  const running = record ? openLog(record) !== undefined : false;
  const mine = record
    ? textOf(logsOf(record).at(-1)?.employeeName) === me && me !== ''
    : false;
  const now = useNow(running);
  const worked = record ? workedMinutes(record, now) : 0;
  return (
    <section
      data-worker-running
      data-mine={mine || undefined}
      className={cn(
        'grid gap-2 rounded-2xl bg-primary p-4 text-primary-foreground',
        mine && '-order-1',
      )}
    >
      <p className='flex justify-between gap-3 text-13 font-semibold opacity-80'>
        <span>{running ? text('running') : text('paused')}</span>
        <span className='truncate'>{station}</span>
      </p>
      <b className='text-xl'>{name}</b>
      <p className='flex items-baseline gap-2'>
        <b className='text-3xl tabular-nums'>{clockText(worked)}</b>
        {planned > 0 ? (
          <span className='text-sm opacity-80'>
            {text('of', { time: time(planned) })}
          </span>
        ) : null}
      </p>
      <span aria-hidden className='h-1.5 overflow-hidden rounded-full bg-primary-foreground/30'>
        <span
          className='block h-full bg-primary-foreground'
          style={{
            width: `${planned > 0 ? Math.min((worked / planned) * 100, 100) : 0}%`,
          }}
        />
      </span>
      <Button
        type='button'
        variant='secondary'
        className='mt-1 h-12 bg-background text-base text-primary hover:bg-background/90'
        onClick={onOpen}
      >
        {text('openJob')}
      </Button>
    </section>
  );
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
      if (!view.data.transitions.some((one) => one.name === 'submit' && one.allowed)) {
        toaster.show({ type: 'info', title: text('waitsConfirm') });
        return;
      }
      const path = `${base}/transitions/submit`;
      const json = { expectVersion: view.data.version };
      await submission.run({ path, json }, (key, signal) =>
        api
          .request({ path, method: 'POST', json, headers: { 'Idempotency-Key': key }, signal })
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

function JobScreen({
  cardId,
  orderNumber,
  name,
  station,
  nextName,
  planned,
  uom,
  onClose,
  onChanged,
}: {
  readonly cardId: string;
  readonly orderNumber: string;
  readonly name: string;
  readonly station: string;
  readonly nextName: string;
  readonly planned: number;
  readonly uom: string;
  readonly onClose: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { text, time, language } = useWorkerWords();
  const record = useCard(cardId);
  const { save, busy } = useSaveRun(record ?? {}, onChanged);
  const confirm = useConfirmCard(cardId, onChanged);
  const [ending, setEnding] = useState(false);
  const [good, setGood] = useState('');
  const [bad, setBad] = useState('0');
  const run = record ? openLog(record) : undefined;
  const now = useNow(run !== undefined);
  const worked = record ? workedMinutes(record, now) : 0;
  const share = planned > 0 ? Math.min(worked / planned, 1) : 0;
  const me = useMyName();
  const stamp = (): string => new Date().toISOString();
  const begin = (): void => {
    if (!record) return;
    void save(
      { isPaused: false },
      logsBody(record, undefined, [newRun(me)]),
    );
  };
  /** The box the pad types into; its first key replaces what was filled in. */
  const [typing, setTyping] = useState<'good' | 'bad'>('good');
  const [fresh, setFresh] = useState(true);
  const press = (key: string): void => {
    const [value, set] =
      typing === 'good' ? [good, setGood] : [bad, setBad];
    const before = fresh || value === '0' ? '' : value;
    setFresh(false);
    if (key === 'del') set((fresh ? '' : value).slice(0, -1) || '0');
    else if (key === '.') set(before.includes('.') ? before : `${before || '0'}.`);
    else set(`${before}${key}`);
  };
  const forQty = numberOf(record?.forQuantity);
  const made = numberOf(record?.totalCompletedQty);
  const rest = Math.round((forQty - made - numberOf(good) - numberOf(bad)) * 1e6) / 1e6;
  const figure = (value: number): string => formatAmount(plain(value), language);
  const finish = (): void => {
    if (!record) return;
    void save(
      { isPaused: false, pendingQty: Math.max(0, rest) },
      logsBody(record, (log) => ({
        ...log,
        toTime: stamp(),
        completedQty: numberOf(good),
      })),
    ).then(async (saved) => {
      if (!saved) return;
      setEnding(false);
      if (rest > 0) return;
      await confirm();
      onClose();
    });
  };
  const askEnd = (): void => {
    setGood(plain(record ? leftOf(record) : 0));
    setBad('0');
    setTyping('good');
    setFresh(true);
    setEnding(true);
  };
  const from = run ? new Date(textOf(run.fromTime)) : undefined;
  const who = textOf((run ?? (record ? logsOf(record).at(-1) : undefined))?.employeeName);
  const open = record ? takesRuns(record) : false;
  const paused = record?.isPaused === true;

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
  const field = (
    key: 'good' | 'bad',
    label: string,
    value: string,
    tone: string,
  ): ReactElement => (
    <button
      type='button'
      data-worker-field={key}
      aria-pressed={typing === key}
      className={cn(
        'flex items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left',
        typing === key ? tone : 'border-border',
      )}
      onClick={() => {
        setTyping(key);
        setFresh(true);
      }}
    >
      <b className='shrink-0 text-sm'>{label}</b>
      <b className='min-w-0 flex-1 text-right text-4xl tabular-nums'>
        {value.replace('.', ',')}
      </b>
      <span className='shrink-0 text-muted-foreground'>{uom}</span>
    </button>
  );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        data-worker-job
        // The keys of a real keyboard type into the chosen box too.
        onKeyDown={(event) => {
          if (!ending) return;
          if (/^\d$/.test(event.key)) press(event.key);
          else if (event.key === ',' || event.key === '.') press('.');
          else if (event.key === 'Backspace') press('del');
        }}
        className='top-0 left-0 flex h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-4 rounded-none p-4 sm:max-w-full'
      >
        <div className='flex items-center gap-2'>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='size-11'
            aria-label={text('back')}
            onClick={() => (ending ? setEnding(false) : onClose())}
          >
            <ChevronLeft />
          </Button>
          <span className='min-w-0'>
            <DialogTitle className='truncate text-lg font-bold'>
              {ending ? text('howMany') : name}
            </DialogTitle>
            <span className='block truncate text-13 text-muted-foreground'>
              {ending ? `${name}, ${orderNumber}` : orderNumber}
            </span>
          </span>
        </div>
        {ending ? (
          <>
            {field('good', text('good'), good, 'border-(--status-success)')}
            {field('bad', text('bad'), bad, 'border-destructive')}
            <p role='status' className={cn('text-center text-sm', rest < 0 ? 'text-destructive' : 'text-muted-foreground')}>
              {rest < 0
                ? text('tooMany', { qty: figure(-rest), uom })
                : rest === 0
                  ? text('full')
                  : text('rest', { qty: figure(rest), uom })}
            </p>
            <div className='grid shrink-0 grid-cols-3 gap-2.5'>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map(
                (key) => (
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
                ),
              )}
            </div>
            <Button
              type='button'
              className='mt-auto h-16 shrink-0 bg-(--status-success) text-lg text-white hover:bg-(--status-success)/90'
              disabled={busy || rest < 0}
              onClick={finish}
            >
              {text('record')}
            </Button>
          </>
        ) : (
          <>
            <div className='relative mx-auto grid size-56 shrink-0 place-items-center'>
              <svg viewBox='0 0 100 100' aria-hidden className='absolute inset-0 -rotate-90'>
                <circle cx='50' cy='50' r='45' fill='none' strokeWidth='7' className='stroke-muted' />
                <circle
                  cx='50'
                  cy='50'
                  r='45'
                  fill='none'
                  strokeWidth='7'
                  strokeLinecap='round'
                  pathLength={1}
                  strokeDasharray={`${share} 1`}
                  className={share >= 1 ? 'stroke-destructive' : 'stroke-primary'}
                />
              </svg>
              <span className='text-center'>
                <b className='block text-5xl tabular-nums'>{clockText(worked)}</b>
                <span className={cn('text-sm', planned > 0 && worked > planned ? 'text-destructive' : 'text-muted-foreground')}>
                  {planned > 0
                    ? worked > planned
                      ? text('over', { time: time(worked - planned) })
                      : text('of', { time: time(planned) })
                    : null}
                </span>
              </span>
            </div>
            <div className='min-h-0 shrink divide-y overflow-y-auto rounded-2xl border'>
              {row(<Factory className='size-5' />, station, text('station'))}
              {from
                ? row(
                    <User className='size-5' />,
                    who || text('noName'),
                    text('since', {
                      time: from.toLocaleTimeString(language, {
                        hour: '2-digit',
                        minute: '2-digit',
                      }),
                    }),
                  )
                : null}
              {nextName ? row(<ArrowRight className='size-5' />, nextName, text('nextAfter')) : null}
            </div>
            {open && !run && record && made > 0 && leftOf(record) <= 0 ? (
              // Everything is made and written: what is left is to confirm the card.
              <Button
                type='button'
                className='mt-auto h-16 bg-(--status-success) text-lg text-white hover:bg-(--status-success)/90'
                disabled={busy}
                onClick={() => void confirm().then(onClose)}
              >
                <Check data-icon='inline-start' />
                {text('confirm')}
              </Button>
            ) : open ? (
              <div className='mt-auto grid gap-2'>
                {run || paused ? (
                  <Button
                    type='button'
                    className='h-16 bg-(--status-success) text-lg text-white hover:bg-(--status-success)/90'
                    disabled={busy || !run}
                    onClick={askEnd}
                  >
                    <Check data-icon='inline-start' />
                    {text('finish')}
                  </Button>
                ) : null}
                {run ? (
                  <Button
                    type='button'
                    variant='outline'
                    className='h-14 text-base'
                    disabled={busy}
                    onClick={() =>
                      record &&
                      void save({ isPaused: true }, logsBody(record, (log) => ({ ...log, toTime: stamp() })))
                    }
                  >
                    <Pause data-icon='inline-start' />
                    {text('pause')}
                  </Button>
                ) : (
                  <Button type='button' className='h-14 text-base' disabled={busy} onClick={begin}>
                    <Play data-icon='inline-start' />
                    {paused ? text('resume') : text('start')}
                  </Button>
                )}
              </div>
            ) : (
              <p role='status' className='mt-auto text-center text-muted-foreground'>
                {text('finished')}
              </p>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function WorkerView({
  orderNumber,
  orderUom,
  steps,
  rows,
  cards,
  names,
  running,
  whole,
  onChanged,
}: {
  readonly orderNumber: string;
  readonly orderUom: string;
  readonly steps: readonly FlowStep[];
  readonly rows: ReadonlyMap<string, Row>;
  readonly cards: readonly Row[] | undefined;
  readonly names: WorkerNames;
  /** Whether the order takes work now (not stopped). */
  readonly running: boolean;
  /** "Cả quy trình": the diagram and the materials. */
  readonly whole: ReactNode;
  readonly onChanged: () => void;
}): ReactElement {
  const { text, time } = useWorkerWords();
  const [tab, setTab] = useState<'todo' | 'all'>('todo');
  const [job, setJob] = useState<{ key: string; card: string }>();
  const starter = useStartRun();
  const cardOf = (key: string): Row | undefined => {
    const mine = (cards ?? []).filter(
      (one) => one.workOrderOperationId === key && one.status !== 'cancelled',
    );
    return mine.find((one) => one.workStatus !== 'completed') ?? mine[0];
  };
  // The operation says "in progress" only once a run has ended; a card with a run open or paused says it at once.
  const stateOf = (key: string): string => {
    const state = textOf(rows.get(key)?.status);
    if (state === 'completed') return state;
    const card = cardOf(key);
    return card && !['open', 'completed', 'cancelled', ''].includes(textOf(card.workStatus))
      ? 'inProgress'
      : state;
  };
  const waitingFor = (step: FlowStep): string[] =>
    step.previous.filter((key) => stateOf(key) !== 'completed');
  const going = steps.filter((step) => stateOf(step.key) === 'inProgress');
  const ready = steps.filter(
    (step) =>
      running &&
      stateOf(step.key) !== 'completed' &&
      stateOf(step.key) !== 'inProgress' &&
      waitingFor(step).length === 0,
  );
  const readyKeys = new Set(ready.map((step) => step.key));
  const soon = steps.filter((step) => {
    const waiting = waitingFor(step);
    return (
      stateOf(step.key) !== 'completed' &&
      stateOf(step.key) !== 'inProgress' &&
      waiting.length > 0 &&
      waiting.every((key) => readyKeys.has(key) || stateOf(key) === 'inProgress')
    );
  });
  const nameOf = (step: FlowStep): string => names.operation(step.values.operationId);
  const noteOf = (step: FlowStep): string => {
    const planned = numberOf(rows.get(step.key)?.timeInMins);
    return [names.station(step.values.workstationId), planned > 0 ? time(planned) : '']
      .filter(Boolean)
      .join(', ');
  };
  const current = job ? steps.find((step) => step.key === job.key) : undefined;
  const after = job ? steps.find((step) => step.previous.includes(job.key)) : undefined;

  const list = (title: string, entries: ReactElement[]): ReactElement | null =>
    entries.length ? (
      <section className='grid gap-2'>
        <h3 className='text-13 font-semibold text-muted-foreground'>{title}</h3>
        <ul className='divide-y rounded-2xl border bg-card'>{entries}</ul>
      </section>
    ) : null;

  return (
    <div data-slot='view-main' className='grid min-w-0 content-start gap-4'>
      <div role='tablist' className='grid grid-cols-2 gap-1 rounded-xl bg-muted p-1'>
        {(['todo', 'all'] as const).map((value) => (
          <button
            key={value}
            type='button'
            role='tab'
            aria-selected={tab === value}
            className={cn(
              'min-h-11 rounded-lg text-sm font-semibold',
              tab === value ? 'bg-background shadow-xs' : 'text-muted-foreground',
            )}
            onClick={() => setTab(value)}
          >
            {text(value)}
          </button>
        ))}
      </div>
      {tab === 'all' ? (
        whole
      ) : (
        <>
          <div className={cn('flex flex-col gap-4', going.length === 0 && 'hidden')}>
          {going.map((step) => (
            <RunningCard
              key={step.key}
              cardId={textOf(cardOf(step.key)?.id)}
              name={nameOf(step)}
              station={names.station(step.values.workstationId)}
              planned={numberOf(rows.get(step.key)?.timeInMins)}
              onOpen={() =>
                setJob({ key: step.key, card: textOf(cardOf(step.key)?.id) })
              }
            />
          ))}
          </div>
          {list(
            text('now'),
            ready.map((step) => {
              const card = cardOf(step.key);
              return (
                <li key={step.key} className='flex items-center gap-3 p-3'>
                  <span className='grid size-10 shrink-0 place-items-center rounded-lg bg-(--status-success)/15 text-(--status-success)'>
                    <Play className='size-5' aria-hidden />
                  </span>
                  <span className='min-w-0 flex-1'>
                    <b className='block text-sm'>{nameOf(step)}</b>
                    <span className='block text-13 text-muted-foreground'>
                      {card ? noteOf(step) : text('noCard')}
                    </span>
                  </span>
                  {card ? (
                    <Button
                      type='button'
                      className='h-11 bg-(--status-success) px-4 text-white hover:bg-(--status-success)/90'
                      disabled={starter.busy !== ''}
                      onClick={() =>
                        void starter
                          .start(textOf(card.id))
                          .then((started) => started && onChanged())
                      }
                    >
                      {text('start')}
                    </Button>
                  ) : null}
                </li>
              );
            }),
          )}
          {list(
            text('next'),
            soon.map((step) => (
              <li key={step.key} className='flex items-center gap-3 p-3'>
                <span className='grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground'>
                  <Clock className='size-5' aria-hidden />
                </span>
                <span className='min-w-0'>
                  <b className='block text-sm'>{nameOf(step)}</b>
                  <span className='block text-13 text-muted-foreground'>
                    {text('waits', {
                      operation: waitingFor(step)
                        .map((key) => names.operation(rows.get(key)?.operationId))
                        .join(', '),
                    })}
                  </span>
                </span>
              </li>
            )),
          )}
          {going.length || ready.length ? null : (
            <p role='status' className='py-6 text-center text-muted-foreground'>
              {running ? text('nothing') : text('stopped')}
            </p>
          )}
        </>
      )}
      {job && current && job.card ? (
        <JobScreen
          key={job.card}
          cardId={job.card}
          orderNumber={orderNumber}
          name={nameOf(current)}
          station={names.station(current.values.workstationId)}
          nextName={after ? nameOf(after) : ''}
          planned={numberOf(rows.get(job.key)?.timeInMins)}
          uom={orderUom}
          onClose={() => setJob(undefined)}
          onChanged={onChanged}
        />
      ) : null}
    </div>
  );
}
