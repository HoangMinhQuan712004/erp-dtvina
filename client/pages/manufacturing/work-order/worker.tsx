/**
 * A started work order on a phone, for who works at the machines (`sx-moi-dt-cong-nhan`): what is running, what may start now and what
 * comes next; one job opens full screen with its clock, and ending it asks only how many are good and how many are bad. No diagram
 * here — the whole route is the second tab.
 */
import { ChevronLeft, Clock, Play } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '#components/ui/dialog';
import { useListData } from '#hooks/use-list-data';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, plain } from '../../purchasing/model.js';
import type { FlowStep } from '../flow/model.js';
import { JOB_CARD_KEY, leftOf, logsOf, openLog } from '../job-card/model.js';
import {
  JobRun,
  clockText,
  useNow,
  useWorkerWords,
  workedMinutes,
} from '../job-card/run-screen.js';
import { progressOf, type Progress } from '../job-card/progress.js';
import { RestButtons, useCardTarget } from '../job-card/short-end.js';
import { useMyName, useStartRun } from '../job-card/use-start-run.js';

type Row = Readonly<Record<string, unknown>>;

export interface WorkerNames {
  readonly operation: (id: unknown) => string;
  readonly station: (id: unknown) => string;
  readonly uom: (id: unknown) => string;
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
  uom,
  onOpen,
}: {
  readonly cardId: string;
  readonly name: string;
  readonly station: string;
  readonly planned: number;
  readonly uom: string;
  readonly onOpen: () => void;
}): ReactElement {
  const { text, time, language } = useWorkerWords();
  const record = useCard(cardId);
  const me = useMyName();
  const running = record ? openLog(record) !== undefined : false;
  const mine = record
    ? textOf(logsOf(record).at(-1)?.employeeName) === me && me !== ''
    : false;
  const now = useNow(running);
  const worked = record ? workedMinutes(record, now) : 0;
  const made = numberOf(record?.totalCompletedQty);
  const { target } = useCardTarget(record ?? {});
  const state = running
    ? 'running'
    : !record || record.isPaused === true
      ? 'paused'
      : made > 0 && (leftOf(record) <= 0 || made >= target)
        ? 'toConfirm'
        : logsOf(record).length === 0
          ? 'notStarted'
          : 'unfinished';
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
        <span>{record ? text(state) : null}</span>
        <span className='truncate'>{station}</span>
      </p>
      <b className='text-xl'>{name}</b>
      {record && made > 0 ? (
        <p className='text-sm font-semibold'>
          {text('madeOf', {
            done: formatAmount(plain(made), language),
            qty: formatAmount(plain(target), language),
            uom,
          })}
        </p>
      ) : null}
      <p className='flex items-baseline gap-2'>
        <b className='text-3xl tabular-nums'>{clockText(worked)}</b>
        {planned > 0 ? (
          <span className='text-sm opacity-80'>
            {text('of', { time: time(planned) })}
          </span>
        ) : null}
      </p>
      <span
        aria-hidden
        className='h-1.5 overflow-hidden rounded-full bg-primary-foreground/30'
      >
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

/** An operation short of its quantity with no card being worked: what it has made, and what becomes of the rest. */
function ShortStep({
  orderId,
  rowId,
  name,
  station,
  progress,
  running,
  waitsFor,
  uom,
  onStarted,
  onChanged,
}: {
  readonly orderId: string;
  readonly rowId: string;
  readonly name: string;
  readonly station: string;
  readonly progress: Progress;
  readonly running: boolean;
  readonly waitsFor: string;
  readonly uom: string;
  readonly onStarted: (cardId: string) => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { text, language } = useWorkerWords();
  const figure = (value: number): string =>
    formatAmount(plain(value), language);
  return (
    <section
      data-worker-rest
      className='grid gap-2 rounded-2xl border-2 border-primary bg-card p-4'
    >
      <p className='flex justify-between gap-3 text-13 font-semibold text-muted-foreground'>
        <span>{text('restQty', { qty: figure(progress.remaining), uom })}</span>
        <span className='truncate'>{station}</span>
      </p>
      <b className='text-xl'>{name}</b>
      <p className='text-base font-semibold'>
        {text('madeOf', {
          done: figure(progress.done),
          qty: figure(progress.total),
          uom,
        })}
      </p>
      <RestButtons
        orderId={orderId}
        rowId={rowId}
        progress={progress}
        running={running}
        waitsFor={waitsFor}
        uom={uom}
        onStarted={onStarted}
        onChanged={onChanged}
      />
    </section>
  );
}

function JobScreen({
  cardId,
  orderNumber,
  name,
  station,
  nextName,
  planned,
  uom,
  onNext,
  onStarted,
  onClose,
  onChanged,
}: {
  readonly onNext?: () => void;
  readonly onStarted: (cardId: string) => void;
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
  const { text } = useWorkerWords();
  const record = useCard(cardId);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        data-worker-job
        className='top-0 left-0 flex h-dvh max-h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-4 overflow-y-auto rounded-none p-4 sm:max-w-full'
      >
        <div className='flex items-center gap-2'>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='size-11'
            aria-label={text('back')}
            onClick={onClose}
          >
            <ChevronLeft />
          </Button>
          <span className='min-w-0'>
            <DialogTitle className='truncate text-lg font-bold'>
              {name}
            </DialogTitle>
            <span className='block truncate text-13 text-muted-foreground'>
              {orderNumber}
            </span>
          </span>
        </div>
        {record ? (
          <JobRun
            record={record}
            reload={onChanged}
            onConfirmed={onChanged}
            name={name}
            orderNumber={orderNumber}
            station={station}
            nextName={nextName}
            planned={planned}
            uom={uom}
            onNext={onNext}
            onStarted={onStarted}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function WorkerView({
  orderId,
  orderQty,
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
  readonly orderId: string;
  readonly orderQty: number;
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
  const begin = (cardId: string): void =>
    void starter.start(cardId).then((started) => started && onChanged());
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
    return card &&
      !['open', 'completed', 'cancelled', ''].includes(textOf(card.workStatus))
      ? 'inProgress'
      : state;
  };
  const progress = (step: FlowStep): Progress =>
    progressOf(
      step.previous.map((key) => rows.get(key)),
      rows.get(step.key),
      orderQty,
    );
  /** The operations before that have not finished. */
  const waitingFor = (step: FlowStep): string[] =>
    step.previous.filter((key) => stateOf(key) !== 'completed');
  /** Under way: a card being worked, or some confirmed and not all. */
  const underWayNow = (step: FlowStep): boolean => {
    const { done, lost } = progress(step);
    return (
      stateOf(step.key) !== 'completed' &&
      (stateOf(step.key) === 'inProgress' || done + lost > 0)
    );
  };
  /** May start: what is before it has handed something over, or there is nothing before it. */
  const startable = (step: FlowStep): boolean =>
    waitingFor(step).length === 0 || progress(step).available > 0;
  const going = steps.filter(underWayNow);
  const ready = steps.filter(
    (step) =>
      running &&
      stateOf(step.key) !== 'completed' &&
      !underWayNow(step) &&
      startable(step),
  );
  const readyKeys = new Set(ready.map((step) => step.key));
  const goingKeys = new Set(going.map((step) => step.key));
  const soon = steps.filter((step) => {
    const waiting = waitingFor(step);
    return (
      stateOf(step.key) !== 'completed' &&
      !underWayNow(step) &&
      !startable(step) &&
      waiting.every((key) => readyKeys.has(key) || goingKeys.has(key))
    );
  });
  const nameOf = (step: FlowStep): string =>
    names.operation(step.values.operationId);
  const noteOf = (step: FlowStep): string => {
    const planned = numberOf(rows.get(step.key)?.timeInMins);
    return [
      names.station(step.values.workstationId),
      planned > 0 ? time(planned) : '',
    ]
      .filter(Boolean)
      .join(', ');
  };
  const current = job ? steps.find((step) => step.key === job.key) : undefined;
  const after = job
    ? steps.find((step) => step.previous.includes(job.key))
    : undefined;

  const opens = (step: FlowStep | undefined): (() => void) | undefined => {
    const card = step ? cardOf(step.key) : undefined;
    return step &&
      card &&
      card.workStatus !== 'completed' &&
      running &&
      stateOf(step.key) !== 'completed' &&
      startable(step)
      ? () => setJob({ key: step.key, card: textOf(card.id) })
      : undefined;
  };

  /** A step under way: the card being worked, or what is left of it when none is. */
  const underWay = (step: FlowStep): ReactElement | null => {
    if (!cards) return null;
    const card = cardOf(step.key);
    // A card with a run (or on hold) is the one being worked; else the operation says what it lacks.
    if (!card || ['open', 'completed'].includes(textOf(card.workStatus)))
      return (
        <ShortStep
          key={step.key}
          orderId={orderId}
          rowId={step.key}
          name={nameOf(step)}
          station={names.station(step.values.workstationId)}
          progress={progress(step)}
          running={running}
          waitsFor={waitingFor(step)
            .map((key) => names.operation(rows.get(key)?.operationId))
            .join(', ')}
          uom={orderUom}
          onStarted={(cardId) => setJob({ key: step.key, card: cardId })}
          onChanged={onChanged}
        />
      );
    return (
      <RunningCard
        key={step.key}
        cardId={textOf(card.id)}
        name={nameOf(step)}
        station={names.station(step.values.workstationId)}
        planned={numberOf(rows.get(step.key)?.timeInMins)}
        uom={orderUom}
        onOpen={() => setJob({ key: step.key, card: textOf(card.id) })}
      />
    );
  };

  const list = (title: string, entries: ReactElement[]): ReactElement | null =>
    entries.length ? (
      <section className='grid gap-2'>
        <h3 className='text-13 font-semibold text-muted-foreground'>{title}</h3>
        <ul className='divide-y rounded-2xl border bg-card'>{entries}</ul>
      </section>
    ) : null;

  return (
    <div data-slot='view-main' className='grid min-w-0 content-start gap-4'>
      <div
        role='tablist'
        className='grid grid-cols-2 gap-1 rounded-xl bg-muted p-1'
      >
        {(['todo', 'all'] as const).map((value) => (
          <button
            key={value}
            type='button'
            role='tab'
            aria-selected={tab === value}
            className={cn(
              'min-h-11 rounded-lg text-sm font-semibold',
              tab === value
                ? 'bg-background shadow-xs'
                : 'text-muted-foreground',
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
          <div
            className={cn(
              'flex flex-col gap-4',
              going.length === 0 && 'hidden',
            )}
          >
            {going.map(underWay)}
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
                      onClick={() => begin(textOf(card.id))}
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
                        .map((key) =>
                          names.operation(rows.get(key)?.operationId),
                        )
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
          onNext={opens(after)}
          onStarted={(cardId) => setJob({ key: job.key, card: cardId })}
          onClose={() => setJob(undefined)}
          onChanged={onChanged}
        />
      ) : null}
    </div>
  );
}
