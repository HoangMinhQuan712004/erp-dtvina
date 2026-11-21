import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  EllipsisVertical,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useId, type ReactElement } from 'react';

import { ChoiceSelect } from '#components/approval/choice-select';
import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Switch } from '#components/ui/switch';
import { cn } from '#lib/utils';

import {
  ConditionsEditor,
  FieldRow,
  OptionalNumber,
  SourceEditor,
  type EditorContext,
} from './flow-parts.js';
import {
  FLOW_LIMITS,
  MODES,
  newGroup,
  newSource,
  OVERDUE,
  removeAt,
  replaceAt,
  RESUBMIT,
  RETURN_TARGETS,
  type FlowGroup,
  type FlowLevel,
} from './flow-model.js';

/**
 * One level of the flow as a card in the vertical list (approval.md, "Cấu hình một cấp duyệt"): its number and title
 * on the header with a summary while closed; opened, every setting of the level in the order the design lists them.
 * Moving and removing sit in the header's menu, so nothing needs a drag.
 */
export function LevelCard({
  level,
  index,
  count,
  open,
  onToggle,
  onChange,
  onMove,
  onRemove,
  context,
  summary,
}: {
  readonly level: FlowLevel;
  readonly index: number;
  readonly count: number;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly onChange: (level: FlowLevel) => void;
  readonly onMove: (by: -1 | 1) => void;
  readonly onRemove: () => void;
  readonly context: EditorContext;
  readonly summary: string;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const path = `levels.${index}`;
  const { readOnly, problem } = context;
  const set = <K extends keyof FlowLevel>(key: K, value: FlowLevel[K]) =>
    onChange({ ...level, [key]: value });
  const hasProblem =
    context.problem(path) !== undefined ||
    Boolean(context.problem(`${path}.*`));
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-flow-level={index}
      className={cn(
        'rounded-lg border bg-card',
        open && 'border-ring',
        hasProblem && 'border-destructive',
      )}
    >
      <div className='flex min-w-0 items-start gap-3 p-3'>
        <span
          aria-hidden
          className='grid size-8 shrink-0 place-items-center rounded-md bg-tone-lime-surface text-sm font-semibold text-tone-lime-foreground tabular-nums'
        >
          {index + 1}
        </span>
        <button
          type='button'
          className='grid min-h-11 min-w-0 flex-1 cursor-pointer gap-0.5 text-left focus-visible:outline-2 focus-visible:outline-ring'
          aria-expanded={open}
          aria-controls={`${id}-body`}
          onClick={onToggle}
        >
          <span
            id={`${id}-title`}
            className='flex min-w-0 items-center gap-2 text-sm font-semibold'
          >
            <span className='min-w-0 break-words'>
              {level.title ||
                t('process.admin.flow.level.untitled', { index: index + 1 })}
            </span>
            <ChevronDown
              aria-hidden
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform',
                open && 'rotate-180',
              )}
            />
          </span>
          {open ? null : (
            <span className='text-sm break-words text-muted-foreground'>
              {summary}
            </span>
          )}
        </button>
        {readOnly ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type='button'
                  variant='ghost'
                  size='icon'
                  className='pointer-coarse:size-11'
                  aria-label={t('process.admin.flow.level.menu', {
                    index: index + 1,
                  })}
                />
              }
            >
              <EllipsisVertical aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem
                disabled={index === 0}
                onClick={() => onMove(-1)}
              >
                <ArrowUp aria-hidden />
                {t('process.admin.flows.up')}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={index >= count - 1}
                onClick={() => onMove(1)}
              >
                <ArrowDown aria-hidden />
                {t('process.admin.flows.down')}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant='destructive' onClick={onRemove}>
                <Trash2 aria-hidden />
                {t('process.admin.flow.level.remove')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {open ? (
        <div id={`${id}-body`} className='grid gap-5 border-t p-3 sm:p-4'>
          <FieldRow
            label={t('process.admin.flow.level.title')}
            htmlFor={`${id}-name`}
            error={problem(`${path}.title`)}
          >
            <Input
              id={`${id}-name`}
              value={level.title}
              disabled={readOnly}
              maxLength={200}
              aria-invalid={Boolean(problem(`${path}.title`)) || undefined}
              data-flow-path={`${path}.title`}
              onChange={(event) => set('title', event.target.value)}
              className='pointer-coarse:min-h-11'
            />
          </FieldRow>

          <Part title={t('process.admin.flow.level.enterWhen')}>
            <ConditionsEditor
              conditions={level.conditions}
              onChange={(conditions) => set('conditions', conditions)}
              context={context}
              path={`${path}.conditions`}
              emptyText={t('process.admin.flow.level.always')}
            />
          </Part>

          <Part
            title={t('process.admin.flow.level.groups')}
            hint={t('process.admin.flow.level.groupsHint')}
          >
            <div className='grid gap-3'>
              {level.groups.map((group, groupIndex) => (
                <GroupEditor
                  // Groups have no id of their own and the editor keeps no state: the index is safe.
                  // eslint-disable-next-line @eslint-react/no-array-index-key
                  key={groupIndex}
                  group={group}
                  index={groupIndex}
                  path={`${path}.groups.${groupIndex}`}
                  removable={level.groups.length > 1}
                  context={context}
                  onChange={(next) =>
                    set('groups', replaceAt(level.groups, groupIndex, next))
                  }
                  onRemove={() =>
                    set('groups', removeAt(level.groups, groupIndex))
                  }
                />
              ))}
              {!readOnly && level.groups.length < FLOW_LIMITS.groups ? (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='justify-self-start pointer-coarse:min-h-11'
                  onClick={() => set('groups', [...level.groups, newGroup()])}
                >
                  <Plus aria-hidden />
                  {t('process.admin.flow.group.add')}
                </Button>
              ) : null}
            </div>
          </Part>

          <Part title={t('process.admin.flow.level.onReject')}>
            <div className='grid gap-3 sm:grid-cols-2'>
              <FieldRow
                label={t('process.admin.flow.level.returnTo')}
                htmlFor={`${id}-return`}
              >
                <ChoiceSelect
                  id={`${id}-return`}
                  value={level.returnTo}
                  disabled={readOnly}
                  path={`${path}.returnTo`}
                  onChange={(value) =>
                    set('returnTo', value as FlowLevel['returnTo'])
                  }
                  options={RETURN_TARGETS.map((value) => ({
                    value,
                    label: t(`process.admin.flow.level.returnTargets.${value}`),
                  }))}
                />
              </FieldRow>
              <FieldRow
                label={t('process.admin.flow.level.resubmit')}
                htmlFor={`${id}-resubmit`}
              >
                <ChoiceSelect
                  id={`${id}-resubmit`}
                  value={level.resubmit}
                  disabled={readOnly}
                  path={`${path}.resubmit`}
                  onChange={(value) =>
                    set('resubmit', value as FlowLevel['resubmit'])
                  }
                  options={RESUBMIT.map((value) => ({
                    value,
                    label: t(`process.admin.flow.level.resubmitModes.${value}`),
                  }))}
                />
              </FieldRow>
            </div>
          </Part>

          <Part title={t('process.admin.flow.level.people')}>
            <div className='grid gap-1'>
              <SwitchRow
                label={t('process.admin.flow.level.allowAdd')}
                checked={level.allowAdd}
                disabled={readOnly}
                onChange={(value) => set('allowAdd', value)}
              />
              <SwitchRow
                label={t('process.admin.flow.level.allowTransfer')}
                checked={level.allowTransfer}
                disabled={readOnly}
                onChange={(value) => set('allowTransfer', value)}
              />
            </div>
          </Part>

          <Part title={t('process.admin.flow.level.timing')}>
            <div className='grid gap-3 sm:grid-cols-3'>
              <FieldRow
                label={t('process.admin.flow.level.remindAfter')}
                htmlFor={`${id}-remind`}
                hint={t('process.admin.flow.level.hoursHint')}
                error={problem(`${path}.remindAfterHours`)}
              >
                <OptionalNumber
                  id={`${id}-remind`}
                  value={level.remindAfterHours}
                  disabled={readOnly}
                  path={`${path}.remindAfterHours`}
                  invalid={Boolean(problem(`${path}.remindAfterHours`))}
                  placeholder={t('process.admin.flow.level.never')}
                  onChange={(value) => set('remindAfterHours', value)}
                />
              </FieldRow>
              <FieldRow
                label={t('process.admin.flow.level.dueAfter')}
                htmlFor={`${id}-due`}
                hint={t('process.admin.flow.level.hoursHint')}
                error={problem(`${path}.dueAfterHours`)}
              >
                <OptionalNumber
                  id={`${id}-due`}
                  value={level.dueAfterHours}
                  disabled={readOnly}
                  path={`${path}.dueAfterHours`}
                  invalid={Boolean(problem(`${path}.dueAfterHours`))}
                  placeholder={t('process.admin.flow.level.never')}
                  onChange={(value) =>
                    onChange({
                      ...level,
                      dueAfterHours: value,
                      ...(value === null ? { onOverdue: 'none' as const } : {}),
                    })
                  }
                />
              </FieldRow>
              <FieldRow
                label={t('process.admin.flow.level.onOverdue')}
                htmlFor={`${id}-overdue`}
              >
                <ChoiceSelect
                  id={`${id}-overdue`}
                  value={level.onOverdue}
                  disabled={readOnly || level.dueAfterHours === null}
                  path={`${path}.onOverdue`}
                  onChange={(value) =>
                    set('onOverdue', value as FlowLevel['onOverdue'])
                  }
                  options={OVERDUE.map((value) => ({
                    value,
                    label: t(`process.admin.flow.level.overdue.${value}`),
                  }))}
                />
              </FieldRow>
            </div>
          </Part>

          <Part title={t('process.admin.flow.level.whenEmpty')}>
            <ChoiceSelect
              ariaLabel={t('process.admin.flow.level.whenEmpty')}
              value={level.whenEmpty}
              disabled={readOnly}
              path={`${path}.whenEmpty`}
              className='sm:max-w-md'
              onChange={(value) =>
                set('whenEmpty', value as FlowLevel['whenEmpty'])
              }
              options={[
                {
                  value: 'error',
                  label: t('process.admin.flow.level.empty.error'),
                },
                {
                  value: 'skip',
                  label: t('process.admin.flow.level.empty.skip'),
                },
              ]}
            />
          </Part>
        </div>
      ) : null}
    </section>
  );
}

function Part({
  title,
  hint,
  children,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly children: React.ReactNode;
}): ReactElement {
  return (
    <fieldset className='grid min-w-0 gap-2'>
      <legend className='mb-1 text-sm font-semibold'>{title}</legend>
      {hint ? <p className='text-sm text-muted-foreground'>{hint}</p> : null}
      {children}
    </fieldset>
  );
}

function SwitchRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onChange: (value: boolean) => void;
}): ReactElement {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className='flex min-h-11 items-center justify-between gap-3 text-sm'
    >
      <span className='min-w-0 break-words'>{label}</span>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </label>
  );
}

function GroupEditor({
  group,
  index,
  path,
  removable,
  context,
  onChange,
  onRemove,
}: {
  readonly group: FlowGroup;
  readonly index: number;
  readonly path: string;
  readonly removable: boolean;
  readonly context: EditorContext;
  readonly onChange: (group: FlowGroup) => void;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const { readOnly, problem } = context;
  const chain = group.sources.some((source) => source.kind === 'headChain');
  return (
    <div className='grid gap-3 rounded-md border bg-muted/40 p-3'>
      <div className='flex min-w-0 items-center gap-2'>
        <IconTile icon={Users} tone='lime' size={24} />
        <span className='min-w-0 flex-1 text-sm font-medium'>
          {t('approval.progress.groupN', { index: index + 1 })}
        </span>
        {readOnly || !removable ? null : (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-destructive pointer-coarse:min-h-11'
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
            {t('process.admin.flow.group.remove')}
          </Button>
        )}
      </div>
      <FieldRow
        label={t('process.admin.flow.group.title')}
        htmlFor={`${id}-title`}
        hint={t('process.admin.flow.group.titleHint')}
      >
        <Input
          id={`${id}-title`}
          value={group.title ?? ''}
          disabled={readOnly}
          maxLength={200}
          onChange={(event) =>
            onChange({ ...group, title: event.target.value })
          }
          className='pointer-coarse:min-h-11'
        />
      </FieldRow>
      <div className='grid gap-2'>
        <p className='text-sm font-medium'>
          {t('process.admin.flow.group.sources')}
        </p>
        {problem(`${path}.sources`) ? (
          <p className='text-sm text-destructive'>
            {t(problem(`${path}.sources`)!)}
          </p>
        ) : null}
        {group.sources.map((source, sourceIndex) => (
          <SourceEditor
            // Sources have no id of their own and the editor keeps no state: the index is safe.
            // eslint-disable-next-line @eslint-react/no-array-index-key
            key={sourceIndex}
            source={source}
            path={`${path}.sources.${sourceIndex}`}
            removable={group.sources.length > 1}
            context={context}
            onChange={(next) => {
              const sources = replaceAt(group.sources, sourceIndex, next);
              // The chain of heads stands alone and always goes one after another (flow.ts).
              onChange(
                next.kind === 'headChain'
                  ? { ...group, sources: [next], mode: 'sequential' }
                  : { ...group, sources },
              );
            }}
            onRemove={() =>
              onChange({
                ...group,
                sources: removeAt(group.sources, sourceIndex),
              })
            }
          />
        ))}
        {!readOnly && !chain && group.sources.length < FLOW_LIMITS.sources ? (
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='justify-self-start pointer-coarse:min-h-11'
            onClick={() =>
              onChange({
                ...group,
                sources: [...group.sources, newSource('role')],
              })
            }
          >
            <Plus aria-hidden />
            {t('process.admin.flow.source.add')}
          </Button>
        ) : null}
      </div>
      <div className='grid gap-3 sm:grid-cols-2'>
        <FieldRow
          label={t('process.admin.flow.group.mode')}
          htmlFor={`${id}-mode`}
          hint={
            chain
              ? t('process.admin.flow.group.chainMode')
              : t(`process.admin.flow.mode.hint.${group.mode}`)
          }
        >
          <ChoiceSelect
            id={`${id}-mode`}
            value={group.mode}
            disabled={readOnly || chain}
            path={`${path}.mode`}
            onChange={(mode) =>
              onChange({
                ...group,
                mode: mode as FlowGroup['mode'],
                ...(mode === 'quorum' ? { quorum: group.quorum ?? 2 } : {}),
              })
            }
            options={MODES.map((mode) => ({
              value: mode,
              label: t(`process.admin.flow.mode.${mode}`),
            }))}
          />
        </FieldRow>
        {group.mode === 'quorum' ? (
          <FieldRow
            label={t('process.admin.flow.group.quorum')}
            htmlFor={`${id}-quorum`}
            error={problem(`${path}.quorum`)}
          >
            <OptionalNumber
              id={`${id}-quorum`}
              value={group.quorum ?? null}
              disabled={readOnly}
              path={`${path}.quorum`}
              invalid={Boolean(problem(`${path}.quorum`))}
              onChange={(quorum) =>
                onChange({ ...group, quorum: quorum ?? undefined })
              }
            />
          </FieldRow>
        ) : null}
        <FieldRow
          label={t('process.admin.flow.group.whenEmpty')}
          htmlFor={`${id}-empty`}
        >
          <ChoiceSelect
            id={`${id}-empty`}
            value={group.whenEmpty}
            disabled={readOnly}
            path={`${path}.whenEmpty`}
            onChange={(value) =>
              onChange({ ...group, whenEmpty: value as FlowGroup['whenEmpty'] })
            }
            options={[
              {
                value: 'skip',
                label: t('process.admin.flow.group.empty.skip'),
              },
              {
                value: 'error',
                label: t('process.admin.flow.group.empty.error'),
              },
            ]}
          />
        </FieldRow>
      </div>
    </div>
  );
}
