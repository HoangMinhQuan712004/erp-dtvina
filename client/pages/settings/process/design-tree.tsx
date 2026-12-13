import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangle,
  Check,
  CircleCheck,
  Clock,
  GripVertical,
  MoreVertical,
  Pencil,
  Plus,
  Undo2,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { AmountInput } from '#components/amount-input';
import { DatePicker } from '#components/date-picker';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { cn } from '#lib/utils';

import { useApproverEnv } from './approver-model.js';
import type { ApproverPreview, StepStats, ValueCounts } from './design-api.js';
import {
  laneThreshold,
  laneValues,
  type Draft,
  type Issue,
  type IssueFix,
  type Lane,
  type SplitMode,
} from './design-model.js';
import { AddStepPicker, StepEditor } from './design-step.js';
import {
  blankStep,
  roleStep,
  stepLabel,
  stepVisual,
} from './design-step-model.js';
import { isDateField, type FlowField, type FlowLevel } from './flow-model.js';
import { ConditionsEditor, type EditorContext } from './flow-parts.js';

type Env = ReturnType<typeof useApproverEnv>;

export interface LaneActions {
  readonly rename: (key: string, name: string) => void;
  readonly setConditions: (key: string, conditions: Lane['conditions']) => void;
  readonly setLevels: (key: string, levels: readonly FlowLevel[]) => void;
  readonly moveValue: (value: string, to: string) => void;
  readonly move: (key: string, by: -1 | 1) => void;
  readonly remove: (key: string) => void;
  readonly revert: (key: string) => void;
  readonly fix: (fix: IssueFix) => void;
}

export interface TreeProps {
  readonly draft: Draft;
  readonly mode: SplitMode | null;
  readonly field: FlowField | undefined;
  readonly env: Env;
  readonly typeKey: string;
  readonly endLabel: string;
  readonly label: (lane: Lane) => string;
  /** The condition of a lane in words. */
  readonly sentence: (lane: Lane) => string;
  /** Documents of the last 30 days per lane. */
  readonly counts: ReadonlyMap<string, number>;
  readonly total: number;
  readonly preview: ApproverPreview | undefined;
  readonly stats: StepStats | undefined;
  readonly view: 'one' | 'month';
  readonly issues: readonly Issue[];
  readonly changed: (lane: Lane) => boolean;
  readonly stepChanged: (lane: Lane, index: number) => boolean;
  readonly valueCounts: ValueCounts | undefined;
  readonly selected: string | null;
  readonly onSelect: (value: string | null) => void;
  readonly actions: LaneActions;
  readonly canEdit: boolean;
  readonly openStep: {
    readonly laneKey: string;
    readonly index: number;
  } | null;
  readonly onOpenStep: (
    open: { laneKey: string; index: number } | null,
  ) => void;
  readonly percent: (count: number) => string;
}

/** Drawn as a tree: who submits, what it splits by, then each lane's chips and its chain of steps. */
export function LaneTree(props: TreeProps): ReactElement {
  const { t } = useTranslation();
  const { draft, mode, preview, view } = props;
  const taken = preview?.flow?.key ?? null;
  return (
    <div className='grid gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-x-0'>
      <div className='flex min-w-0 items-center'>
        <div className='flex min-w-0 flex-1 flex-col gap-3 md:items-stretch md:gap-0'>
          <div className='flex min-h-11 items-center gap-2 rounded-lg border bg-card px-3 text-sm font-semibold whitespace-nowrap'>
            <SubmitIcon />
            {t('quyTrinh7.tree.start')}
          </div>
          {mode ? (
            <>
              <span aria-hidden className='h-3 w-px self-center bg-border' />
              <div className='flex min-h-11 items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1 text-sm font-semibold whitespace-nowrap text-primary'>
                {t('quyTrinh7.tree.splitBy', {
                  field: props.field
                    ? t(props.field.title, { defaultValue: props.field.name })
                    : '',
                })}
              </div>
            </>
          ) : null}
        </div>
        <span aria-hidden className='hidden h-px w-5 bg-border md:block' />
      </div>
      <ol className='relative grid min-w-0 gap-3 md:border-l md:pl-5'>
        {draft.lanes.map((lane, index) => (
          <LaneBlock
            key={lane.key}
            lane={lane}
            index={index}
            props={props}
            dim={Boolean(taken) && taken !== lane.key && view === 'one'}
            taken={taken === lane.key}
          />
        ))}
      </ol>
    </div>
  );
}

function SubmitIcon(): ReactElement {
  return <Check aria-hidden className='size-4 text-muted-foreground' />;
}

function LaneBlock({
  lane,
  index,
  props,
  dim,
  taken,
}: {
  readonly lane: Lane;
  readonly index: number;
  readonly props: TreeProps;
  readonly dim: boolean;
  readonly taken: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { actions, draft, mode, issues, canEdit } = props;
  const count = props.counts.get(lane.key) ?? 0;
  const mine = issues.filter((issue) => issue.laneKey === lane.key);
  const changed = props.changed(lane);
  const target = props.selected !== null;
  return (
    <li
      className={cn(
        'relative grid min-w-0 gap-2 md:before:absolute md:before:top-5 md:before:-left-5 md:before:w-5 md:before:border-t',
      )}
      data-lane={lane.key}
    >
      <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5'>
        {!canEdit ||
        mode === 'generic' ||
        (mode === 'choice' && !lane.isDefault) ? null : (
          <GripVertical
            aria-hidden
            className='size-4 shrink-0 text-muted-foreground/50'
          />
        )}
        <LaneName lane={lane} props={props} />
        {mode === 'scale' &&
        !lane.isDefault &&
        draft.field &&
        props.field !== undefined &&
        isDateField(props.field) ? (
          <ThresholdInput lane={lane} props={props} />
        ) : null}
        {mode === 'generic' && !lane.isDefault ? (
          <ConditionPopover lane={lane} props={props} />
        ) : null}
        <span className='text-sm'>
          <b className='font-semibold tabular-nums'>
            {t('quyTrinh7.lane.count', { count })}
          </b>{' '}
          <span className='text-muted-foreground tabular-nums'>
            {props.percent(count)}
          </span>
          {lane.isDefault && draft.lanes.length > 1 ? (
            <span className='text-muted-foreground'>
              {' '}
              {t('quyTrinh7.lane.remainingNote')}
            </span>
          ) : null}
        </span>
        {taken ? (
          <span className='inline-flex items-center gap-1 text-sm font-semibold text-(--status-success)'>
            <Check aria-hidden className='size-4' />
            {t('quyTrinh7.lane.taken')}
          </span>
        ) : null}
        {changed && canEdit ? (
          <span className='inline-flex items-center gap-1 text-xs font-semibold text-primary'>
            {lane.id ? t('quyTrinh7.lane.changed') : t('quyTrinh7.lane.new')}
            {lane.id ? (
              <Button
                type='button'
                variant='ghost'
                size='xs'
                className='h-6 gap-1 px-1.5 pointer-coarse:min-h-11'
                onClick={() => actions.revert(lane.key)}
              >
                <Undo2 aria-hidden />
                {t('quyTrinh7.undo')}
              </Button>
            ) : null}
          </span>
        ) : null}
        <span className='ml-auto flex min-w-0 flex-1 basis-72 items-center justify-end gap-1.5'>
          {mine.map((issue) => (
            <IssueChip
              key={issue.id}
              issue={issue}
              onFix={actions.fix}
              canEdit={canEdit}
            />
          ))}
          {canEdit && draft.lanes.length > 1 ? (
            <LaneMenu lane={lane} index={index} props={props} />
          ) : null}
        </span>
      </div>
      {mode === 'choice' && draft.field ? (
        <ChoiceChips lane={lane} props={props} target={target} />
      ) : null}
      <div className={cn('min-w-0 transition-opacity', dim && 'opacity-60')}>
        <StepRow lane={lane} props={props} taken={taken} />
      </div>
    </li>
  );
}

function LaneName({
  lane,
  props,
}: {
  readonly lane: Lane;
  readonly props: TreeProps;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const name = props.label(lane);
  if (!props.canEdit)
    return (
      <span className='rounded-md bg-muted px-2 py-0.5 text-sm font-semibold'>
        {name}
      </span>
    );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setText(lane.name || name);
      }}
    >
      <PopoverTrigger
        render={
          <button
            type='button'
            aria-label={t('quyTrinh7.lane.rename', { lane: name })}
            className='inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-md bg-primary/10 px-2 py-0.5 text-sm font-semibold text-primary hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
          />
        }
      >
        <span className='min-w-0 truncate'>{name}</span>
        <Pencil aria-hidden className='size-3.5 shrink-0' />
      </PopoverTrigger>
      <PopoverContent align='start' className='w-72'>
        <label className='grid gap-1 text-sm font-medium'>
          {t('quyTrinh7.lane.name')}
          <Input
            autoFocus
            value={text}
            maxLength={120}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                props.actions.rename(lane.key, text.trim());
                setOpen(false);
              }
            }}
          />
        </label>
        <div className='flex justify-end gap-2'>
          <Button
            type='button'
            variant='outline'
            onClick={() => setOpen(false)}
          >
            {t('quyTrinh7.cancel')}
          </Button>
          <Button
            type='button'
            onClick={() => {
              props.actions.rename(lane.key, text.trim());
              setOpen(false);
            }}
          >
            {t('quyTrinh7.save')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function LaneMenu({
  lane,
  index,
  props,
}: {
  readonly lane: Lane;
  readonly index: number;
  readonly props: TreeProps;
}): ReactElement {
  const { t } = useTranslation();
  const cases = props.draft.lanes.filter((item) => !item.isDefault).length;
  const movable = props.mode === 'generic' && !lane.isDefault;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('quyTrinh7.lane.menu')}
            className='pointer-coarse:size-11'
          />
        }
      >
        <MoreVertical aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {movable && index > 0 ? (
          <DropdownMenuItem onClick={() => props.actions.move(lane.key, -1)}>
            {t('quyTrinh7.lane.up')}
          </DropdownMenuItem>
        ) : null}
        {movable && index < cases - 1 ? (
          <DropdownMenuItem onClick={() => props.actions.move(lane.key, 1)}>
            {t('quyTrinh7.lane.down')}
          </DropdownMenuItem>
        ) : null}
        {!lane.isDefault ? (
          <DropdownMenuItem
            className='text-destructive'
            onClick={() => props.actions.remove(lane.key)}
          >
            {t('quyTrinh7.lane.remove')}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Tổng thanh toán từ [500.000.000 ₫]": a threshold edited where it is read. */
function ThresholdInput({
  lane,
  props,
}: {
  readonly lane: Lane;
  readonly props: TreeProps;
}): ReactElement {
  const { t } = useTranslation();
  const field = props.draft.field!;
  const value = laneThreshold(lane, field);
  const date = props.field?.kind === 'date' || props.field?.kind === 'datetime';
  const title = props.field
    ? t(props.field.title, { defaultValue: props.field.name })
    : field;
  const set = (next: number | string) =>
    props.actions.setConditions(lane.key, [{ field, op: 'gte', value: next }]);
  return (
    <span className='inline-flex min-w-0 items-center gap-2 text-sm'>
      <span className='truncate'>
        {t('quyTrinh7.lane.from', { field: title })}
      </span>
      <span className='w-40 shrink-0'>
        {date ? (
          <DatePicker
            value={typeof value === 'string' ? value.slice(0, 10) : ''}
            label={title}
            clearable={false}
            onChange={(day) => day && set(day)}
          />
        ) : (
          <AmountInput
            value={
              typeof value === 'number'
                ? value
                : value === null
                  ? ''
                  : String(value)
            }
            onValue={(next) => set(next)}
            aria-label={title}
            disabled={!props.canEdit}
            className='h-8 text-right pointer-coarse:min-h-11'
          />
        )}
      </span>
    </span>
  );
}

/** A lane of unit, person or record: its condition as a sentence, opened in the condition editor. */
function ConditionPopover({
  lane,
  props,
}: {
  readonly lane: Lane;
  readonly props: TreeProps;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(
    !lane.conditions.length || lane.conditions.some((c) => c.value === ''),
  );
  const context: EditorContext = {
    fields: props.env.fields,
    roles: props.env.roles,
    names: props.env.names,
    typeKey: props.typeKey,
    readOnly: !props.canEdit,
    problem: () => undefined,
  };
  void i18n;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type='button'
            aria-label={t('quyTrinh7.lane.editCondition')}
            className='inline-flex min-h-7 items-center gap-1.5 rounded-md border bg-card px-2 py-0.5 text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
          />
        }
      >
        <span className='min-w-0 truncate'>{props.sentence(lane)}</span>
        <Pencil
          aria-hidden
          className='size-3.5 shrink-0 text-muted-foreground'
        />
      </PopoverTrigger>
      <PopoverContent align='start' className='w-[min(34rem,calc(100vw-2rem))]'>
        <ConditionsEditor
          conditions={lane.conditions}
          onChange={(next) => props.actions.setConditions(lane.key, next)}
          context={context}
          path='conditions'
          emptyText={t('quyTrinh5.case.pickCondition')}
          autoFocus
        />
        <div className='flex justify-end'>
          <Button type='button' onClick={() => setOpen(false)}>
            {t('quyTrinh7.done')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** The values of a choice field in the lane that takes them; drag one onto another lane, or tap it then the lane. */
function ChoiceChips({
  lane,
  props,
  target,
}: {
  readonly lane: Lane;
  readonly props: TreeProps;
  readonly target: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const field = props.draft.field!;
  const options = props.field?.options ?? [];
  const counts = new Map(
    (props.valueCounts?.values ?? []).map((item) => [item.value, item.count]),
  );
  const claimed = new Set(
    props.draft.lanes
      .filter((item) => !item.isDefault)
      .flatMap((item) => laneValues(item, field) ?? []),
  );
  const values = lane.isDefault
    ? [
        ...options
          .map((option) => option.value)
          .filter((value) => !claimed.has(value)),
        ...[...counts.keys()].filter(
          (value) =>
            !claimed.has(value) &&
            !options.some((option) => option.value === value),
        ),
      ]
    : (laneValues(lane, field) ?? []).filter(Boolean);
  const label = (value: string): string => {
    const option = options.find((item) => item.value === value);
    return option ? t(option.title, { defaultValue: value }) : value;
  };
  const nonEmpty = values
    .slice()
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-1.5 rounded-md',
        target &&
          !lane.isDefault &&
          'bg-primary/5 p-1 ring-1 ring-primary/30 ring-dashed',
      )}
      onDragOver={(event) => props.canEdit && event.preventDefault()}
      onDrop={(event) => {
        const value = event.dataTransfer.getData('text/plain');
        if (value && props.canEdit) props.actions.moveValue(value, lane.key);
      }}
    >
      {nonEmpty.map((value) => {
        const count = counts.get(value) ?? 0;
        const selected = props.selected === value;
        return (
          <button
            key={value}
            type='button'
            draggable={props.canEdit}
            aria-pressed={selected}
            disabled={!props.canEdit}
            onDragStart={(event) =>
              event.dataTransfer.setData('text/plain', value)
            }
            onClick={() => props.onSelect(selected ? null : value)}
            className={cn(
              'inline-flex min-h-7 items-center gap-1.5 rounded-md border border-dashed bg-card px-2 py-0.5 text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11',
              selected &&
                'border-solid border-primary bg-primary/10 text-primary',
              count === 0 && 'text-muted-foreground',
            )}
          >
            <GripVertical
              aria-hidden
              className='size-3 text-muted-foreground/60'
            />
            <span>{label(value)}</span>
            <b className='font-semibold tabular-nums'>{count}</b>
          </button>
        );
      })}
      {target && props.selected && !values.includes(props.selected) ? (
        <Button
          type='button'
          size='xs'
          variant='outline'
          className='h-7 pointer-coarse:min-h-11'
          onClick={() => {
            props.actions.moveValue(props.selected!, lane.key);
            props.onSelect(null);
          }}
        >
          <Plus aria-hidden />
          {t('quyTrinh7.lane.moveHere')}
        </Button>
      ) : null}
      {nonEmpty.length === 0 && !lane.isDefault ? (
        <span className='text-sm text-muted-foreground'>
          {t('quyTrinh7.lane.noValue')}
        </span>
      ) : null}
    </div>
  );
}

function IssueChip({
  issue,
  onFix,
  canEdit,
}: {
  readonly issue: Issue;
  readonly onFix: (fix: IssueFix) => void;
  readonly canEdit: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        'bg-(--status-warning-background) text-(--status-warning)',
      )}
    >
      <AlertTriangle aria-hidden className='size-3.5 shrink-0' />
      <span className='min-w-0'>{t(issue.text.key, issue.text.values)}</span>
      {issue.fix && canEdit ? (
        <Button
          type='button'
          variant='outline'
          size='xs'
          className='h-6 shrink-0 border-current bg-background px-1.5 text-current pointer-coarse:min-h-11'
          onClick={() => onFix(issue.fix!.fix)}
        >
          {t(issue.fix.label)}
        </Button>
      ) : null}
    </span>
  );
}

function StepRow({
  lane,
  props,
  taken,
}: {
  readonly lane: Lane;
  readonly props: TreeProps;
  readonly taken: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const levels = lane.levels;
  const add = (at: number, level: FlowLevel) =>
    props.actions.setLevels(lane.key, [
      ...levels.slice(0, at),
      level,
      ...levels.slice(at),
    ]);
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col items-stretch gap-1 rounded-lg p-1 md:flex-row md:flex-wrap md:items-center',
        taken && 'bg-primary/5 ring-1 ring-primary/40',
      )}
    >
      {levels.map((level, index) => (
        <div key={level.key} className='contents'>
          <StepCard
            lane={lane}
            index={index}
            level={level}
            props={props}
            taken={taken}
          />
          <AddAt
            lane={lane}
            at={index + 1}
            previous={level}
            props={props}
            onAdd={add}
          />
        </div>
      ))}
      {levels.length === 0 ? (
        <>
          <AddAt
            lane={lane}
            at={0}
            previous={null}
            props={props}
            onAdd={add}
            first
          />
          <span className='px-1 text-sm text-muted-foreground'>
            {t('quyTrinh7.lane.noSteps')}
          </span>
        </>
      ) : null}
      <span className='inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-(--status-success)/40 bg-(--status-success-background) px-3 text-sm font-semibold text-(--status-success) md:min-h-10'>
        <Check aria-hidden className='size-4' />
        {props.endLabel}
      </span>
    </div>
  );
}

function AddAt({
  lane,
  at,
  previous,
  props,
  onAdd,
  first,
}: {
  readonly lane: Lane;
  readonly at: number;
  readonly previous: FlowLevel | null;
  readonly props: TreeProps;
  readonly onAdd: (at: number, level: FlowLevel) => void;
  readonly first?: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!props.canEdit) return null;
  const source = previous?.groups[0]?.sources[0];
  const afterRole = source?.kind === 'role' ? source.role : null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type='button'
            aria-label={t('quyTrinh7.add.aria')}
            className={cn(
              'inline-flex size-7 shrink-0 items-center justify-center self-center rounded-full border border-dashed bg-card text-muted-foreground hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-11',
              first && 'self-start',
            )}
          />
        }
      >
        <Plus aria-hidden className='size-3.5' />
      </PopoverTrigger>
      <PopoverContent align='start' className='w-[min(24rem,calc(100vw-2rem))]'>
        <AddStepPicker
          typeKey={props.typeKey}
          afterRole={afterRole}
          afterTitle={previous ? stepLabel(previous, props.env, t) : null}
          env={props.env}
          onPick={(role) =>
            onAdd(at, roleStep(at, role, props.env.sentenceNames.role(role)))
          }
          onOther={() => {
            onAdd(at, blankStep(at, t('quyTrinh5.approver.head1')));
            props.onOpenStep({ laneKey: lane.key, index: at });
          }}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

function StepCard({
  lane,
  index,
  level,
  props,
  taken,
}: {
  readonly lane: Lane;
  readonly index: number;
  readonly level: FlowLevel;
  readonly props: TreeProps;
  readonly taken: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const visual = stepVisual(level);
  const resolved = taken ? props.preview?.levels[index] : undefined;
  const people = resolved?.groups.flatMap((group) => group.members) ?? [];
  const skipped = resolved?.status === 'skipped';
  const open =
    props.openStep?.laneKey === lane.key && props.openStep.index === index;
  const rows = props.stats?.steps.filter(
    (row) =>
      row.flowId === lane.id &&
      row.level === index &&
      row.averageSeconds !== null,
  );
  const sample = rows?.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const average = sample
    ? (rows ?? []).reduce(
        (sum, row) => sum + (row.averageSeconds ?? 0) * row.count,
        0,
      ) / sample
    : null;
  const due = level.dueAfterHours ? Math.round(level.dueAfterHours / 24) : null;
  const number = (value: number) =>
    value.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
  const changed = props.stepChanged(lane, index);
  const name = stepLabel(level, props.env, t);
  const card = (
    <span
      className={cn(
        'grid min-w-0 gap-1 rounded-lg border bg-card px-2.5 py-1.5 text-left md:min-w-44',
        changed && props.canEdit && lane.id && 'border-primary/50',
        skipped && 'opacity-50',
      )}
    >
      <span className='flex min-w-0 items-center gap-2'>
        <IconTile icon={visual.icon} tone={visual.tone} size={24} />
        <span className='min-w-0 flex-1 truncate text-sm font-semibold'>
          {name}
        </span>
        {changed && props.canEdit && lane.id ? (
          <span className='shrink-0 text-xs font-semibold text-primary'>
            {t('quyTrinh7.lane.changed')}
          </span>
        ) : null}
      </span>
      <span className='flex min-w-0 items-center justify-between gap-2 text-xs text-muted-foreground'>
        {people.length ? (
          <span className='flex min-w-0 items-center gap-1.5'>
            <PersonAvatar
              id={people[0].id}
              name={people[0].name}
              size={24}
              decorative
            />
            <span className='truncate text-foreground'>
              {people[0].name}
              {people.length > 1 ? ` +${people.length - 1}` : ''}
            </span>
          </span>
        ) : resolved?.status === 'error' ? (
          <span className='truncate text-muted-foreground/70'>
            {t('quyTrinh7.step.nobodyYet')}
          </span>
        ) : (
          <span />
        )}
        {props.view === 'month' && average !== null ? (
          <span className='inline-flex shrink-0 items-center gap-1 tabular-nums'>
            <Clock aria-hidden className='size-3' />
            {due
              ? t('quyTrinh7.step.actualOf', {
                  actual: number(average / 86_400),
                  due,
                })
              : t('quyTrinh7.step.actual', {
                  actual: number(average / 86_400),
                })}
          </span>
        ) : due ? (
          <span className='inline-flex shrink-0 items-center gap-1 tabular-nums'>
            <Clock aria-hidden className='size-3' />
            {t('quyTrinh7.step.dueDays', { count: due })}
          </span>
        ) : null}
      </span>
    </span>
  );
  if (!props.canEdit) return card;
  return (
    <Popover
      open={open}
      onOpenChange={(next) =>
        props.onOpenStep(next ? { laneKey: lane.key, index } : null)
      }
    >
      <PopoverTrigger
        render={
          <button
            type='button'
            aria-label={t('quyTrinh7.step.edit', { step: name })}
            className='min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-ring'
          />
        }
      >
        {card}
      </PopoverTrigger>
      <PopoverContent align='start' className='w-[min(26rem,calc(100vw-2rem))]'>
        <StepEditor
          level={level}
          isNew={false}
          env={props.env}
          typeKey={props.typeKey}
          today={taken && resolved ? people : null}
          onSave={(next) =>
            props.actions.setLevels(
              lane.key,
              lane.levels.map((item, i) => (i === index ? next : item)),
            )
          }
          onRemove={() =>
            props.actions.setLevels(
              lane.key,
              lane.levels.filter((_, i) => i !== index),
            )
          }
          onClose={() => props.onOpenStep(null)}
        />
      </PopoverContent>
    </Popover>
  );
}

export { CircleCheck };
