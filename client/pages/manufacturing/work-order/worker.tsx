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

import { textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import type { FlowStep } from '../flow/model.js';
import { JOB_CARD_KEY, logsOf, openLog } from '../job-card/model.js';
import {
  JobRun,
  clockText,
  useNow,
  useWorkerWords,
  workedMinutes,
} from '../job-card/run-screen.js';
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
            name={name}
            orderNumber={orderNumber}
            station={station}
            nextName={nextName}
            planned={planned}
            uom={uom}
            onConfirmed={onClose}
          />
        ) : null}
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
    return card &&
      !['open', 'completed', 'cancelled', ''].includes(textOf(card.workStatus))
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
      waiting.every(
        (key) => readyKeys.has(key) || stateOf(key) === 'inProgress',
      )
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
          onClose={() => setJob(undefined)}
          onChanged={onChanged}
        />
      ) : null}
    </div>
  );
}
