import { cn } from 'cn';
import { CalendarClock, RotateCcw, TriangleAlert } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { DatePicker } from '#components/date-picker';
import { FormField } from '#components/overlay';
import { PendingButton } from '#components/pending-button';
import { TimeInput } from '#components/time-input';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { MaterialsShort } from '../order/materials-short.js';
import type { MaterialNeed } from '../order/model.js';
import { SCOPES } from '../order/use-order-next.js';
import {
  clockOf,
  momentOf,
  planOrder,
  type Operation,
  type PlanDetail,
  type PlanOrder,
} from './model.js';
import { PaperLink } from './refs.js';
import type { usePlanWrite } from './use-plan-write.js';
import { usePlanWords } from './words.js';

type Write = ReturnType<typeof usePlanWrite>;

/** The operation, its machine and its person: a third of the row each, until all five stand side by side. */
const WHAT = 'min-w-0 @2xl/plan:col-span-2 @5xl/plan:col-span-1';

/** A box of text written when the person leaves it, and only when it changed. Give it the stored text as its key. */
function TextBox({
  id,
  label,
  value,
  list,
  disabled,
  onSave,
}: {
  readonly id?: string;
  readonly label: string;
  readonly value: string;
  readonly list?: string;
  readonly disabled: boolean;
  readonly onSave: (value: string) => void;
}): ReactElement {
  const [typed, setTyped] = useState<string>();
  return (
    <Input
      id={id}
      aria-label={label}
      list={list}
      maxLength={140}
      className='pointer-coarse:h-11'
      disabled={disabled}
      value={typed ?? value}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={() => {
        if (typed === undefined || typed.trim() === value) setTyped(undefined);
        else onSave(typed.trim());
      }}
    />
  );
}

/** A day and an hour, written once both are there. */
function MomentBox({
  label,
  value,
  disabled,
  onSave,
}: {
  readonly label: string;
  readonly value: string | null;
  readonly disabled: boolean;
  readonly onSave: (moment: string) => void;
}): ReactElement {
  const { words } = usePlanWords();
  const { day, time } = clockOf(value);
  // Written on leaving the box: "8" is an hour already, on the way to "08:30".
  const [typed, setTyped] = useState<string>();
  return (
    <span
      className='flex gap-1.5'
      onBlur={() => {
        if (typed && typed !== time) onSave(momentOf(day, typed));
        setTyped(undefined);
      }}
    >
      <DatePicker
        className='w-36'
        label={label}
        value={day}
        clearable={false}
        disabled={disabled}
        onChange={(next) => {
          if (next && next !== day) onSave(momentOf(next, time));
        }}
      />
      <TimeInput
        label={words('timeOf', { name: label })}
        value={typed ?? time}
        disabled={disabled || !day}
        onChange={setTyped}
      />
    </span>
  );
}

function OperationRow({
  order,
  step,
  detail,
  people,
  write,
}: {
  readonly order: PlanOrder;
  readonly step: Operation;
  readonly detail: PlanDetail;
  readonly people: string;
  readonly write: Write;
}): ReactElement {
  const { words, time } = usePlanWords();
  const done = step.status === 'completed';
  const locked = !order.canEdit || done || write.busy !== '';
  const save = (body: object): void =>
    void write.step(order.id, step.place, body);
  return (
    <li
      data-step={step.place}
      // By the room the row has, not by the window: under it the two hours stand on a line of their own.
      className='grid gap-3 border-t py-3 first:border-0 first:pt-0 @2xl/plan:grid-cols-6 @5xl/plan:grid-cols-[minmax(9rem,1fr)_11rem_10rem_auto_auto]'
    >
      <span className={cn(WHAT, 'text-sm')}>
        <b className='block break-words'>
          {step.place + 1}. {step.operationName}
        </b>
        <span className='text-13 text-muted-foreground'>
          {time(step.minutes)}
          {step.status === 'pending'
            ? ''
            : `, ${words(`states.${step.status}`)}`}
        </span>
      </span>
      <span className={WHAT}>
        <ChoiceCombobox
          label={words('fields.station')}
          value={step.stationId}
          options={detail.stations.map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
          placeholder={words('fields.stationNone')}
          disabled={locked}
          className='w-full pointer-coarse:h-11'
          onChange={(stationId) => {
            if (stationId !== step.stationId)
              save({ stationId: stationId || null });
          }}
        />
      </span>
      <span className={WHAT}>
        <TextBox
          key={step.person ?? ''}
          label={words('fields.person')}
          value={step.person ?? ''}
          list={people}
          disabled={locked}
          onSave={(person) => save({ person: person || null })}
        />
      </span>
      {(
        [
          ['startsAt', 'from'],
          ['endsAt', 'to'],
        ] as const
      ).map(([field, name]) => (
        <span
          key={field}
          className='grid content-start gap-1 @2xl/plan:col-span-3 @5xl/plan:col-span-1'
        >
          <span className='text-13 text-muted-foreground @5xl/plan:sr-only'>
            {words(`fields.${name}`)}
          </span>
          <MomentBox
            label={words(`fields.${name}`)}
            value={step[field]}
            // It ends by its standard time once it has a start.
            disabled={locked || (field === 'endsAt' && !step.startsAt)}
            onSave={(moment) => save({ [field]: moment })}
          />
        </span>
      ))}
      {step.typed && !done ? (
        <span className='flex flex-wrap items-center gap-x-3 text-13 text-muted-foreground @2xl/plan:col-span-full'>
          {words('typed')}
          {order.canEdit ? (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='pointer-coarse:min-h-11'
              disabled={write.busy !== ''}
              onClick={() => save({ startsAt: null })}
            >
              <RotateCcw data-icon='inline-start' />
              {words('untype')}
            </Button>
          ) : null}
        </span>
      ) : null}
      {step.routedName ? (
        <span className='text-13 text-pretty text-muted-foreground @2xl/plan:col-span-full'>
          {words('routed', { station: step.routedName })}
        </span>
      ) : null}
      {step.clashes.length ? (
        <span
          role='alert'
          className='flex items-start gap-1.5 text-13 text-destructive @2xl/plan:col-span-full'
        >
          <TriangleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
          <span>
            {words('clash', { station: step.stationName ?? '' })}{' '}
            {step.clashes.map((clash, index) => (
              <span key={`${clash.id ?? ''}:${clash.operationName}`}>
                {index ? ', ' : ''}
                <PaperLink
                  to={
                    clash.id
                      ? `${WORK_ORDER_PATH}/${encodeURIComponent(clash.id)}`
                      : undefined
                  }
                >
                  {clash.number ?? words('lines.someWork')}
                </PaperLink>{' '}
                ({clash.operationName})
              </span>
            ))}
          </span>
        </span>
      ) : null}
    </li>
  );
}

/** The materials nothing is said of below: all there, and for this order. */
function Materials({
  materials,
  released,
}: {
  readonly materials: readonly MaterialNeed[];
  readonly released: boolean;
}): ReactElement | null {
  const { words, figure } = usePlanWords();
  if (!materials.length)
    return (
      <p className='text-sm text-muted-foreground'>
        {words(released ? 'material.issued' : 'material.none')}
      </p>
    );
  const plenty = materials.filter((row) => row.unserved <= 0);
  if (!plenty.length) return null;
  return (
    <ul className='divide-y rounded-lg border text-sm'>
      {plenty.map((row) => (
        <li
          key={row.itemId}
          className='flex flex-wrap items-baseline gap-x-4 gap-y-0.5 px-3 py-2'
        >
          <b className='min-w-0 flex-1 basis-48 break-words'>{row.itemName}</b>
          <span className='tabular-nums'>
            {words('needHave', {
              need: figure(row.need),
              onHand: figure(row.onHand),
              uom: row.uom.toLocaleLowerCase(),
            })}
          </span>
          <span className='text-tone-green-foreground'>
            {words('material.enough')}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** One work order of the plan opened: who answers for it, its operations with their machines and hours, and its material. */
export function OrderDetail({
  order,
  write,
}: {
  readonly order: PlanOrder;
  readonly write: Write;
}): ReactElement {
  const { t, words } = usePlanWords();
  const id = useId();
  const read = useListData<{ data: PlanDetail }>(planOrder(order.id), {
    keepPreviousData: true,
    scopes: SCOPES,
  });
  const detail = read.data?.data;
  if (!detail)
    return read.error ? (
      <p role='alert' className='text-sm text-destructive'>
        {words('readFailed')}
      </p>
    ) : (
      <Skeleton className='h-32 w-full' />
    );
  const people = `${id}-people`;
  const open = detail.operations.filter(({ status }) => status === 'pending');
  return (
    <div
      data-slot='dtv-plan-order'
      className='@container/plan grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5'
    >
      <datalist id={people}>
        {detail.people.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className='grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)]'>
        <FormField id={`${id}-who`} label={words('fields.assignee')}>
          <TextBox
            key={order.assignee ?? ''}
            id={`${id}-who`}
            label={words('fields.assignee')}
            value={order.assignee ?? ''}
            list={people}
            disabled={!order.canEdit || write.busy !== ''}
            onSave={(assignee) =>
              void write.change(order.id, { assignee: assignee || null })
            }
          />
        </FormField>
        <FormField id={`${id}-note`} label={words('fields.note')}>
          <TextBox
            key={order.note ?? ''}
            id={`${id}-note`}
            label={words('fields.note')}
            value={order.note ?? ''}
            disabled={!order.canEdit || write.busy !== ''}
            onSave={(note) =>
              void write.change(order.id, { note: note || null })
            }
          />
        </FormField>
      </div>
      <section className='grid gap-3'>
        <div className='flex flex-wrap items-center gap-3'>
          <h3 className='text-sm font-semibold'>{words('operations')}</h3>
          <p className='min-w-0 flex-1 basis-64 text-13 text-pretty text-muted-foreground'>
            {detail.operations.length ? words('rule') : words('noOperations')}
          </p>
          {order.canEdit && open.length ? (
            <PendingButton
              type='button'
              size='sm'
              variant='outline'
              className='pointer-coarse:min-h-11'
              busy={write.busy === `${order.id}:schedule`}
              onClick={() => void write.schedule(order.id)}
            >
              <CalendarClock data-icon='inline-start' />
              {words('schedule')}
            </PendingButton>
          ) : null}
        </div>
        {detail.operations.length ? (
          <ol>
            {detail.operations.map((step) => (
              <OperationRow
                key={step.place}
                order={order}
                step={step}
                detail={detail}
                people={people}
                write={write}
              />
            ))}
          </ol>
        ) : null}
      </section>
      <section className='grid gap-3'>
        <h3 className='text-sm font-semibold'>{words('materials')}</h3>
        <Materials materials={detail.materials} released={order.released} />
        <MaterialsShort
          materials={detail.materials}
          of={`dtv/workOrders/${encodeURIComponent(order.id)}`}
          ask={{}}
        />
      </section>
      <p>
        <PaperLink to={`${WORK_ORDER_PATH}/${encodeURIComponent(order.id)}`}>
          {t('dtvOrder.openWork')} {order.number ?? ''}
        </PaperLink>
      </p>
    </div>
  );
}
