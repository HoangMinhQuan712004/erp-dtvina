import { useTranslation } from '@nocobase/i18n/client';
import { Factory, Trash2 } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import type { CatalogRefs, DescribedField } from '#components/document-list';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { textOf, type LineDraft } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useRecordReader } from '../../purchasing/shared-hooks.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { EDIT_SIZES, FlowCanvas } from './canvas.js';
import {
  addAfter,
  addBeside,
  durationText,
  figuresOfSteps,
  join,
  removeStep,
  rowsOfSteps,
  stepsOfRows,
  successorKeys,
  unjoin,
  type FlowStep,
} from './model.js';
import { useDurationWords } from './words.js';

/** A box not yet chosen: it stands in the drawing and is written once its operation is picked. */
interface Pending {
  readonly mode: 'after' | 'beside' | 'first';
  readonly key?: string;
}
const PENDING = 'pending';

const withPending = (
  steps: readonly FlowStep[],
  pending: Pending,
): FlowStep[] => {
  const box: FlowStep = { key: PENDING, values: {}, previous: [] };
  if (pending.mode === 'after' && pending.key)
    return addAfter(steps, pending.key, box);
  if (pending.mode === 'beside' && pending.key)
    return addBeside(steps, pending.key, box);
  return [...steps, box];
};

/** A time kept in minutes, typed in hours or minutes. */
function TimeBox({
  id,
  minutes,
  onChange,
  onEnter,
  label,
  invalid,
}: {
  readonly id: string;
  readonly minutes: string;
  readonly onChange: (minutes: string) => void;
  readonly onEnter: () => void;
  readonly label: string;
  readonly invalid: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const value = numberOf(minutes);
  const [unit, setUnit] = useState<'h' | 'm'>(() =>
    value > 0 && value % 60 !== 0 ? 'm' : 'h',
  );
  const shown = (in_: 'h' | 'm', total: number): string =>
    minutes === ''
      ? ''
      : String(
          Math.round((in_ === 'h' ? total / 60 : total) * 100) / 100,
        ).replace('.', ',');
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <span className='flex items-center gap-1.5'>
      <input
        id={id}
        inputMode='decimal'
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={typed ?? shown(unit, value)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => {
          const next = event.target.value;
          if (!/^\d*(?:[.,]\d*)?$/u.test(next)) return;
          setTyped(next);
          const figure = Number(next.replace(',', '.'));
          onChange(
            next === ''
              ? ''
              : String(
                  Math.round((unit === 'h' ? figure * 60 : figure) * 100) / 100,
                ),
          );
        }}
        onBlur={() => setTyped(null)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          setTyped(null);
          onEnter();
        }}
        className='h-7 w-[50px] rounded-md border bg-background px-2 text-right text-sm font-semibold tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 aria-invalid:border-destructive pointer-coarse:h-11 pointer-coarse:w-16'
      />
      <Select
        items={[
          { value: 'h', label: t('manufacturingShort.flow.hourUnit') },
          { value: 'm', label: t('manufacturingShort.flow.minuteUnit') },
        ]}
        value={unit}
        onValueChange={(value) => {
          setTyped(null);
          setUnit(value === 'm' ? 'm' : 'h');
        }}
      >
        <SelectTrigger
          aria-label={t('manufacturingShort.flow.unit')}
          className='gap-0.5 border-0 bg-transparent py-0 pr-0 pl-0.5 text-13 data-[size=default]:h-7 pointer-coarse:data-[size=default]:h-11 [&>svg]:size-3.5'
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent className='w-max min-w-(--anchor-width)'>
          <SelectItem value='h' className='pointer-coarse:min-h-11'>
            {t('manufacturingShort.flow.hourUnit')}
          </SelectItem>
          <SelectItem value='m' className='pointer-coarse:min-h-11'>
            {t('manufacturingShort.flow.minuteUnit')}
          </SelectItem>
        </SelectContent>
      </Select>
    </span>
  );
}

/** A picker inside a box: no frame, no padding, one line. */
const PICK =
  'min-w-0 [&_[role=combobox]]:!h-[22px] [&_[role=combobox]]:!min-h-0 [&_[role=combobox]]:!border-0 [&_[role=combobox]]:!py-0 [&_[role=combobox]]:!pl-0 [&_[role=combobox]]:!pr-5 [&_[role=combobox]]:!text-[length:inherit] [&_[role=combobox]]:!font-[inherit] [&_[role=combobox]>svg]:!top-1/2 [&_[role=combobox]>svg]:![transform:translateY(-50%)] [&_[role=combobox]>svg]:!right-0 [&_[role=combobox]>svg]:!opacity-100 pointer-coarse:[&_[role=combobox]]:!h-11';

/** Under a finger each picker of a card is 44px tall, and the card is as much taller. */
const TOUCH_SIZES = { ...EDIT_SIZES, height: 154 };

export interface OperationEditorProps {
  readonly docType: string;
  readonly lineFields: readonly DescribedField[];
  readonly rows: readonly LineDraft[];
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  readonly refs?: CatalogRefs;
  readonly problems: Readonly<Record<string, string>>;
  readonly idPrefix: string;
  /** Beside the heading: the routing picker of a BOM. */
  readonly tools?: ReactNode;
  readonly heading?: string;
  /** A word on a box, by row key ("Bận tới 24/12" on a new work order). */
  readonly notes?: Readonly<Record<string, { text: string; busy: boolean }>>;
}

/**
 * "Công đoạn" of a short form: the operations as joined boxes, changed in place. No pop-up, no dragging: the boxes take
 * their places by themselves; "+" after a box adds one after it or beside it, or joins it to one that is there.
 */
export function OperationEditor({
  docType,
  lineFields,
  rows,
  onChange,
  refs,
  problems,
  idPrefix,
  tools,
  heading,
  notes,
}: OperationEditorProps): ReactElement {
  const { t } = useTranslation();
  const text = (key: string, values?: Record<string, unknown>): string =>
    t(`manufacturingShort.flow.${key}`, values);
  const record = useRecordReader();
  const operations = useCatalogRows('operation');
  const workstations = useCatalogRows('workstation');
  const steps = useMemo(() => stepsOfRows(rows), [rows]);
  const stepsRef = useRef(steps);
  useEffect(() => {
    stepsRef.current = steps;
  });
  const [pending, setPending] = useState<Pending | null>(null);
  // Nothing yet: a first box waits to be chosen.
  const live = Boolean(onChange);
  const waiting: Pending | null =
    pending ?? (live && !rows.length ? { mode: 'first' } : null);
  const shown = useMemo(
    () => (waiting ? withPending(steps, waiting) : steps),
    [steps, waiting?.mode, waiting?.key], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const commit = (next: readonly FlowStep[]): void => {
    stepsRef.current = [...next];
    onChange?.(rowsOfSteps(next));
  };
  const patch = (key: string, values: Record<string, string>): void =>
    commit(
      stepsRef.current.map((step) =>
        step.key === key
          ? { ...step, values: { ...step.values, ...values } }
          : step,
      ),
    );
  const focusLater = (id: string): void => {
    requestAnimationFrame(() => {
      const found = document.getElementById(id);
      found?.focus();
      found?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  };
  const idOf = (key: string, name: string): string =>
    `${idPrefix}-operation-${key}-${name}`;

  /** Choosing an operation brings its default station, if the box has none yet. */
  const pick = (step: FlowStep, id: string): void => {
    if (step.key === PENDING) {
      if (!id) return;
      // eslint-disable-next-line react/purity -- runs when a box is added, not while drawing
      const stamp = Date.now();
      const made = {
        ...step,
        key: `op-${stamp}`,
        values: { operationId: id },
      };
      commit(
        shown.map((item) => ({
          ...(item.key === PENDING ? made : item),
          previous: (item.key === PENDING ? made : item).previous.map((key) =>
            key === PENDING ? made.key : key,
          ),
        })),
      );
      setPending(null);
      station(made.key, id);
      focusLater(idOf(made.key, 'time'));
      return;
    }
    patch(step.key, { operationId: id });
    station(step.key, id);
  };
  const station = (key: string, operationId: string): void => {
    if (!operationId) return;
    void record('operation', operationId).then((found) => {
      const workstationId = found ? textOf(found.defaultWorkstationId) : '';
      if (!workstationId) return;
      const held = stepsRef.current.find((item) => item.key === key);
      if (held?.values.operationId !== operationId || held.values.workstationId)
        return;
      patch(key, { workstationId });
    });
  };
  const ask = (next: Pending): void => {
    setPending(next);
    focusLater(idOf(PENDING, 'operation'));
  };

  const nameOf = (step: FlowStep): string =>
    operations.name(step.values.operationId) || text('choose');
  const fieldOf = (name: string): DescribedField | undefined =>
    lineFields.find((field) => field.name === name);
  const indexOf = (key: string): number => rows.findIndex((r) => r.key === key);
  const errorOf = (key: string, name: string): string | undefined =>
    problems[`lines.operations.${indexOf(key)}.${name}`];
  const rowErrors = Object.entries(problems).flatMap(([path, message]) => {
    const found = /^lines\.operations\.(\d+)\./u.exec(path);
    const row = found ? steps[Number(found[1])] : undefined;
    return row ? [`${nameOf(row)}: ${message}`] : [];
  });

  const figures = figuresOfSteps(steps);
  const words = useDurationWords();

  const picker = (
    step: FlowStep,
    name: 'operationId' | 'workstationId',
    placeholder: string,
    onPick: (id: string) => void,
    className: string,
  ): ReactNode => {
    const field = fieldOf(name);
    if (!field) return null;
    return (
      <div className={cn(PICK, className)}>
        <DocControl
          docType={docType}
          field={field}
          line='operations'
          id={idOf(step.key, name === 'operationId' ? 'operation' : 'station')}
          label={t(field.title)}
          value={step.values[name] ?? ''}
          onChange={onPick}
          head={step.values}
          refs={refs}
          invalid={Boolean(errorOf(step.key, name))}
          clearable={false}
          clamp={1}
          bare
          placeholder={placeholder}
          className='w-full min-w-0'
        />
      </div>
    );
  };

  const card = (step: FlowStep): ReactNode => {
    const invalid =
      indexOf(step.key) >= 0 &&
      ['operationId', 'workstationId', 'timeInMins', 'previousSteps'].some(
        (name) => errorOf(step.key, name),
      );
    return (
      <div
        data-flow-card
        className={cn(
          'flex h-full flex-col rounded-[10px] border bg-background shadow-xs',
          invalid && 'border-destructive',
          step.key === PENDING && 'border-dashed',
        )}
      >
        <div className='px-[11px] pt-2 pb-1.5'>
          {live ? (
            <>
              {picker(
                step,
                'operationId',
                text('choose'),
                (id) => pick(step, id),
                'text-sm !font-semibold [&_[role=combobox]]:!font-semibold',
              )}
              <div className='flex items-center gap-1.5 text-13 text-muted-foreground'>
                <Factory className='size-3.5 shrink-0' aria-hidden />
                {step.key === PENDING ? (
                  <span className='h-[22px] truncate leading-[22px]'>
                    {text('station')}
                  </span>
                ) : (
                  picker(
                    step,
                    'workstationId',
                    text('station'),
                    (id) => patch(step.key, { workstationId: id }),
                    'flex-1',
                  )
                )}
              </div>
            </>
          ) : (
            <>
              <b className='block truncate text-sm' title={nameOf(step)}>
                {nameOf(step)}
              </b>
              <span className='flex items-center gap-1.5 text-13 text-muted-foreground'>
                <Factory className='size-3.5 shrink-0' aria-hidden />
                <span className='truncate'>
                  {workstations.name(step.values.workstationId)}
                </span>
              </span>
            </>
          )}
        </div>
        <div className='mt-auto flex items-center border-t px-[11px] py-1.5'>
          {step.key === PENDING ? (
            <span className='flex h-7 flex-1 items-center text-13 text-muted-foreground'>
              {text('chooseFirst')}
            </span>
          ) : live ? (
            <span className='flex-1'>
              <TimeBox
                id={idOf(step.key, 'time')}
                minutes={step.values.timeInMins ?? ''}
                onChange={(next) => patch(step.key, { timeInMins: next })}
                onEnter={() =>
                  ask(
                    successorKeys(stepsRef.current, step.key).length
                      ? { mode: 'beside', key: step.key }
                      : { mode: 'after', key: step.key },
                  )
                }
                label={text('timeOf', { operation: nameOf(step) })}
                invalid={Boolean(errorOf(step.key, 'timeInMins'))}
              />
            </span>
          ) : (
            <span className='flex-1 text-13 tabular-nums'>
              {durationText(numberOf(step.values.timeInMins), words)}
            </span>
          )}
          {notes?.[step.key] ? (
            <span
              className={`shrink-0 text-12 font-medium ${notes[step.key].busy ? 'text-(--status-warning)' : 'text-(--status-success)'}`}
            >
              {notes[step.key].text}
            </span>
          ) : null}
          {live && !(step.key === PENDING && !rows.length) ? (
            <button
              type='button'
              aria-label={text('remove', { operation: nameOf(step) })}
              className='grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive pointer-coarse:size-11'
              onClick={() => {
                if (step.key === PENDING) setPending(null);
                else commit(removeStep(stepsRef.current, step.key));
              }}
            >
              <Trash2 className='size-3.5' aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <section data-slot='operations-flow' className='min-w-0'>
      <div className='mb-3 flex flex-wrap items-center gap-x-5 gap-y-2'>
        <h3 className='text-16 font-bold'>{heading ?? text('title')}</h3>
        {tools}
        <div className='ml-auto flex flex-wrap items-center justify-end gap-x-[18px] gap-y-1 text-13 text-muted-foreground'>
          {!figures.straight ? (
            <span className='flex items-center gap-2'>
              <i aria-hidden className='h-[3px] w-[26px] rounded bg-primary' />
              {text('critical')}
            </span>
          ) : null}
          {rows.length ? (
            <>
              <span>
                {text('machineHours')}{' '}
                <b className='text-15 text-foreground'>
                  {durationText(figures.total, words)}
                </b>
              </span>
              <span>
                {text('fastest')}{' '}
                <b className='text-15 text-foreground'>
                  {durationText(figures.minutes, words)}
                </b>
              </span>
            </>
          ) : null}
        </div>
      </div>
      <FlowCanvas
        sizes={
          matchMedia('(pointer: coarse)').matches ? TOUCH_SIZES : undefined
        }
        steps={shown}
        renderCard={card}
        critical={figures.straight ? undefined : figures.edges}
        nameOf={nameOf}
        label={heading ?? text('title')}
        actions={
          live
            ? {
                onAfter: (key) => ask({ mode: 'after', key }),
                onBeside: (key) => ask({ mode: 'beside', key }),
                onJoin: (from, to) => commit(join(stepsRef.current, from, to)),
                onUnjoin: (from, to) =>
                  commit(unjoin(stepsRef.current, from, to)),
              }
            : undefined
        }
      />
      {rowErrors.length ? (
        <ul className='mt-2 grid gap-1 text-13 text-destructive' role='alert'>
          {rowErrors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
