import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Trash2 } from 'lucide-react';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';

import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { cn } from '#lib/utils';

import { UserPicker } from '../organization/user-picker.js';
import {
  groupTyped,
  marksFor,
  parseTyped,
  showNumber,
} from './grouped-number.js';
import {
  FLOW_LIMITS,
  isDateField,
  isNumberField,
  newSource,
  opsFor,
  removeAt,
  replaceAt,
  SOURCE_KINDS,
  type FlowCondition,
  type FlowField,
  type FlowSource,
  type SourceKind,
} from './flow-model.js';

/** What the editor knows by id and keeps learning as pickers choose, so sentences and triggers read names. */
export interface EditorNames {
  readonly users: Readonly<Record<string, string>>;
  readonly units: Readonly<Record<string, string>>;
  readonly learnUsers: (
    people: readonly { readonly id: string; readonly name: string }[],
  ) => void;
  readonly learnUnit: (id: string, title: string) => void;
}

export interface EditorContext {
  readonly fields: readonly FlowField[];
  readonly roles: readonly Choice[];
  readonly names: EditorNames;
  readonly readOnly: boolean;
  /** The problem at a path, as a translation key, once a save was tried. */
  readonly problem: (path: string) => string | undefined;
}

/** A labelled control with its error under it. */
export function FieldRow({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
}: {
  readonly label: string;
  readonly htmlFor?: string;
  readonly error?: string;
  readonly hint?: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className={cn('grid min-w-0 content-start gap-1.5', className)}>
      <Label htmlFor={htmlFor} className='break-words'>
        {label}
      </Label>
      {children}
      {error ? (
        <p className='text-sm text-destructive'>{t(error)}</p>
      ) : hint ? (
        <p className='text-sm text-muted-foreground'>{hint}</p>
      ) : null}
    </div>
  );
}

/** A number box that may be left empty (null), such as "nhắc sau N giờ". */
export function OptionalNumber({
  id,
  value,
  onChange,
  invalid,
  disabled,
  path,
  placeholder,
}: {
  readonly id: string;
  readonly value: number | null | undefined;
  readonly onChange: (value: number | null) => void;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly path?: string;
  readonly placeholder?: string;
}): ReactElement {
  return (
    <Input
      id={id}
      inputMode='numeric'
      value={value ?? ''}
      placeholder={placeholder}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      data-flow-path={path}
      onChange={(event) => {
        const text = event.target.value.replace(/[^\d]/gu, '');
        onChange(text === '' ? null : Number(text));
      }}
      className='pointer-coarse:min-h-11'
    />
  );
}

/**
 * The conditions of a flow or a level: each row a field, a test and a value; all must hold. The value control follows
 * the field: a unit picker, a person picker, yes or no, a number, a date, or a comma list for "một trong".
 */
export function ConditionsEditor({
  conditions,
  onChange,
  context,
  path,
  emptyText,
}: {
  readonly conditions: readonly FlowCondition[];
  readonly onChange: (conditions: readonly FlowCondition[]) => void;
  readonly context: EditorContext;
  /** `conditions` or `levels.2.conditions`. */
  readonly path: string;
  readonly emptyText: string;
}): ReactElement {
  const { t } = useTranslation();
  const { fields, readOnly } = context;
  return (
    <div className='grid gap-2'>
      {conditions.length === 0 ? (
        <p className='text-sm text-muted-foreground'>{emptyText}</p>
      ) : null}
      {conditions.map((condition, index) => (
        <ConditionRow
          // Rows have no id of their own; the index is stable while a row is edited in place.
          // eslint-disable-next-line @eslint-react/no-array-index-key
          key={index}
          condition={condition}
          context={context}
          path={`${path}.${index}`}
          onChange={(next) => onChange(replaceAt(conditions, index, next))}
          onRemove={() => onChange(removeAt(conditions, index))}
        />
      ))}
      {!readOnly &&
      conditions.length < FLOW_LIMITS.conditions &&
      fields.length ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='justify-self-start pointer-coarse:min-h-11'
          onClick={() =>
            onChange([
              ...conditions,
              { field: fields[0].name, op: opsFor(fields[0])[0], value: '' },
            ])
          }
        >
          <Plus aria-hidden />
          {t('process.admin.flow.condition.add')}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * A number typed with thousands separators ("1.000.000"); the value it reports is the number, or the raw text while it
 * does not read as one. The caret stays after the same digit when the separators move.
 */
function GroupedNumberInput({
  value,
  onValue,
  ...rest
}: {
  readonly value: number | string | undefined;
  readonly onValue: (value: number | string) => void;
} & Omit<
  ComponentProps<typeof Input>,
  'value' | 'onChange' | 'type'
>): ReactElement {
  const { i18n } = useTranslation();
  const marks = marksFor(i18n.language);
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  // The draft is kept only while it still means the stored value ("12," stays "12," until a digit follows).
  const shown =
    draft !== null && parseTyped(draft, marks) === (value ?? '')
      ? draft
      : showNumber(value, marks);
  useLayoutEffect(() => {
    if (caret.current !== null && ref.current) {
      ref.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  });
  return (
    <Input
      {...rest}
      ref={ref}
      type='text'
      inputMode='decimal'
      value={shown}
      onChange={(event) => {
        const raw = event.target.value;
        const at = event.target.selectionStart ?? raw.length;
        const significant = raw.slice(0, at).replaceAll(marks.group, '').length;
        const text = groupTyped(raw, marks);
        // Put the caret after the same count of characters that are not separators.
        let seen = 0;
        let position = 0;
        while (position < text.length && seen < significant) {
          if (text[position] !== marks.group) seen += 1;
          position += 1;
        }
        caret.current = position;
        setDraft(text);
        onValue(parseTyped(text, marks));
      }}
    />
  );
}

function ConditionRow({
  condition,
  context,
  path,
  onChange,
  onRemove,
}: {
  readonly condition: FlowCondition;
  readonly context: EditorContext;
  readonly path: string;
  readonly onChange: (condition: FlowCondition) => void;
  readonly onRemove: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const { fields, readOnly, names, problem } = context;
  const field = fields.find((item) => item.name === condition.field);
  const ops = opsFor(field);
  const needsValue = condition.op !== 'empty' && condition.op !== 'notEmpty';
  const valueError = problem(`${path}.value`);
  let valueControl: ReactNode = null;
  if (needsValue) {
    if (field?.ref === 'unit')
      valueControl = (
        <OrgUnitPicker
          id={`${id}-value`}
          label={t('process.admin.flow.condition.value')}
          value={
            typeof condition.value === 'string' && condition.value
              ? condition.value
              : null
          }
          valueLabel={
            typeof condition.value === 'string'
              ? names.units[condition.value]
              : undefined
          }
          disabled={readOnly}
          invalid={Boolean(valueError)}
          onChange={(unit, option) => {
            if (unit && option) names.learnUnit(unit, option.title);
            onChange({ ...condition, value: unit ?? '' });
          }}
        />
      );
    else if (field?.ref === 'user')
      valueControl = (
        <UserPicker
          id={`${id}-value`}
          label={t('process.admin.flow.condition.value')}
          source='approvals/userOptions'
          disabled={readOnly}
          invalid={Boolean(valueError)}
          value={
            typeof condition.value === 'string' && condition.value
              ? [
                  {
                    id: condition.value,
                    name: names.users[condition.value] ?? condition.value,
                  },
                ]
              : []
          }
          onChange={(people) => {
            names.learnUsers(people);
            onChange({ ...condition, value: people.at(-1)?.id ?? '' });
          }}
        />
      );
    else if (field?.kind === 'boolean')
      valueControl = (
        <ChoiceSelect
          id={`${id}-value`}
          value={String(condition.value ?? 'true')}
          disabled={readOnly}
          onChange={(value) => onChange({ ...condition, value })}
          options={[
            { value: 'true', label: t('approval.task.yes') },
            { value: 'false', label: t('approval.task.no') },
          ]}
          path={`${path}.value`}
        />
      );
    else if (isNumberField(field) && condition.op !== 'in')
      valueControl = (
        <GroupedNumberInput
          id={`${id}-value`}
          disabled={readOnly}
          aria-invalid={Boolean(valueError) || undefined}
          data-flow-path={`${path}.value`}
          value={
            typeof condition.value === 'number' ||
            typeof condition.value === 'string'
              ? condition.value
              : undefined
          }
          onValue={(value) => onChange({ ...condition, value })}
          className='pointer-coarse:min-h-11'
        />
      );
    else
      valueControl = (
        <Input
          id={`${id}-value`}
          type={isDateField(field) && condition.op !== 'in' ? 'date' : 'text'}
          inputMode={isNumberField(field) ? 'decimal' : undefined}
          disabled={readOnly}
          aria-invalid={Boolean(valueError) || undefined}
          data-flow-path={`${path}.value`}
          placeholder={
            condition.op === 'in'
              ? t('process.admin.flow.condition.listHint')
              : undefined
          }
          value={
            Array.isArray(condition.value)
              ? condition.value.join(', ')
              : String(condition.value ?? '')
          }
          onChange={(event) => {
            const text = event.target.value;
            onChange({
              ...condition,
              value:
                condition.op === 'in'
                  ? text.split(',').map((item) => item.trim())
                  : text,
            });
          }}
          className='pointer-coarse:min-h-11'
        />
      );
  }
  return (
    <div className='grid gap-2 rounded-md border bg-background p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto] sm:items-start'>
      <ChoiceSelect
        ariaLabel={t('process.admin.flow.condition.field')}
        value={condition.field}
        disabled={readOnly}
        path={`${path}.field`}
        invalid={Boolean(problem(`${path}.field`))}
        onChange={(name) => {
          const next = fields.find((item) => item.name === name);
          const nextOps = opsFor(next);
          onChange({
            field: name,
            op: nextOps.includes(condition.op) ? condition.op : nextOps[0],
            value: '',
          });
        }}
        options={fieldChoices(fields, t)}
        searchable={fields.length >= 12}
      />
      <ChoiceSelect
        ariaLabel={t('process.admin.flow.condition.op')}
        value={condition.op}
        disabled={readOnly}
        path={`${path}.op`}
        onChange={(op) =>
          onChange({
            ...condition,
            op: op as FlowCondition['op'],
            value:
              op === 'empty' || op === 'notEmpty'
                ? undefined
                : op === 'in'
                  ? []
                  : condition.value,
          })
        }
        options={ops.map((op) => ({
          value: op,
          label: t(`process.admin.flow.condition.ops.${op}`),
        }))}
      />
      <div className='grid min-w-0 gap-1'>
        {valueControl}
        {valueError ? (
          <p className='text-sm text-destructive'>{t(valueError)}</p>
        ) : null}
      </div>
      {readOnly ? null : (
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='justify-self-end pointer-coarse:size-11'
          aria-label={t('process.admin.flow.condition.remove')}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      )}
    </div>
  );
}

/** The fields most approvals depend on, offered first under their own heading (docs/design/lam-lai-chung-tu.md, mục 2.2). */
const COMMON_FIELDS = [
  'grandTotal',
  'total',
  'netTotal',
  'supplier',
  'customer',
  'unitId',
  'createdById',
  'ownerId',
  'currency',
] as const;

function fieldChoices(
  fields: readonly FlowField[],
  t: (key: string, options?: Record<string, unknown>) => string,
): readonly { value: string; label: string; group?: string }[] {
  const label = (item: FlowField) => t(item.title, { defaultValue: item.name });
  const common = COMMON_FIELDS.flatMap((name) =>
    fields.filter((item) => item.name === name),
  );
  if (!common.length || fields.length < 12)
    return fields.map((item) => ({ value: item.name, label: label(item) }));
  const rest = fields.filter((item) => !common.includes(item));
  return [
    ...common.map((item) => ({
      value: item.name,
      label: label(item),
      group: t('chungTu.process.step.commonFields'),
    })),
    ...rest.map((item) => ({
      value: item.name,
      label: label(item),
      group: t('chungTu.process.step.allFields'),
    })),
  ];
}

/** One source of approvers: its kind, what the kind needs, and "đồng thời giữ vai trò". */
export function SourceEditor({
  source,
  onChange,
  onRemove,
  context,
  path,
  removable,
}: {
  readonly source: FlowSource;
  readonly onChange: (source: FlowSource) => void;
  readonly onRemove: () => void;
  readonly context: EditorContext;
  readonly path: string;
  readonly removable: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const { fields, roles, names, readOnly, problem } = context;
  const people = fields.filter((field) => field.ref === 'user');
  const kinds = SOURCE_KINDS.filter(
    (kind) => kind !== 'field' || people.length,
  );
  let own: ReactNode = null;
  switch (source.kind) {
    case 'user':
      own = (
        <FieldRow
          label={t('process.admin.flow.source.people')}
          error={problem(`${path}.userIds`)}
        >
          <UserPicker
            id={`${id}-people`}
            label={t('process.admin.flow.source.people')}
            multiple
            source='approvals/userOptions'
            disabled={readOnly}
            invalid={Boolean(problem(`${path}.userIds`))}
            value={source.userIds.map((user) => ({
              id: user,
              name: names.users[user] ?? user,
            }))}
            onChange={(chosen) => {
              names.learnUsers(chosen);
              onChange({
                ...source,
                userIds: chosen
                  .slice(0, FLOW_LIMITS.users)
                  .map((person) => person.id),
              });
            }}
          />
        </FieldRow>
      );
      break;
    case 'role':
      own = (
        <FieldRow
          label={t('process.admin.flow.source.role')}
          htmlFor={`${id}-role`}
          error={problem(`${path}.role`)}
        >
          {roles.length ? (
            <ChoiceSelect
              id={`${id}-role`}
              value={source.role || null}
              placeholder={t('process.admin.flow.source.pickRole')}
              disabled={readOnly}
              invalid={Boolean(problem(`${path}.role`))}
              path={`${path}.role`}
              onChange={(role) => onChange({ ...source, role })}
              options={roles}
            />
          ) : (
            <Input
              id={`${id}-role`}
              value={source.role}
              disabled={readOnly}
              aria-invalid={Boolean(problem(`${path}.role`)) || undefined}
              data-flow-path={`${path}.role`}
              onChange={(event) =>
                onChange({ ...source, role: event.target.value.trim() })
              }
              className='pointer-coarse:min-h-11'
            />
          )}
        </FieldRow>
      );
      break;
    case 'field':
      own = (
        <FieldRow
          label={t('process.admin.flow.source.field')}
          htmlFor={`${id}-field`}
          error={problem(`${path}.field`)}
        >
          <ChoiceSelect
            id={`${id}-field`}
            value={source.field || null}
            placeholder={t('process.admin.flow.source.pickField')}
            disabled={readOnly}
            invalid={Boolean(problem(`${path}.field`))}
            path={`${path}.field`}
            onChange={(field) => onChange({ ...source, field })}
            options={people.map((field) => ({
              value: field.name,
              label: t(field.title, { defaultValue: field.name }),
            }))}
          />
        </FieldRow>
      );
      break;
    case 'head':
    case 'deputy':
      own = (
        <FieldRow
          label={t('process.admin.flow.source.level')}
          htmlFor={`${id}-level`}
          hint={t('process.admin.flow.source.levelHint')}
          error={problem(`${path}.level`)}
        >
          <OptionalNumber
            id={`${id}-level`}
            value={source.level}
            disabled={readOnly}
            path={`${path}.level`}
            invalid={Boolean(problem(`${path}.level`))}
            onChange={(level) => onChange({ ...source, level: level ?? 1 })}
          />
        </FieldRow>
      );
      break;
    case 'headChain':
      own = (
        <div className='grid gap-3 sm:grid-cols-2'>
          <FieldRow
            label={t('process.admin.flow.source.chainLevels')}
            htmlFor={`${id}-levels`}
            hint={t('process.admin.flow.source.chainLevelsHint')}
            error={problem(`${path}.levels`)}
          >
            <OptionalNumber
              id={`${id}-levels`}
              value={source.levels ?? null}
              disabled={readOnly}
              path={`${path}.levels`}
              invalid={Boolean(problem(`${path}.levels`))}
              onChange={(levels) => {
                const { levels: _old, ...rest } = source;
                onChange(levels === null ? rest : { ...rest, levels });
              }}
            />
          </FieldRow>
          <OrgUnitPicker
            id={`${id}-stop`}
            label={t('process.admin.flow.source.stopAt')}
            value={source.stopAt ?? null}
            valueLabel={source.stopAt ? names.units[source.stopAt] : undefined}
            clearable
            disabled={readOnly}
            onChange={(unit, option) => {
              if (unit && option) names.learnUnit(unit, option.title);
              const { stopAt: _old, ...rest } = source;
              onChange(unit ? { ...rest, stopAt: unit } : rest);
            }}
          />
        </div>
      );
      break;
    case 'unitHead':
    case 'unitDeputies':
      own = (
        <div className='grid gap-1.5'>
          <OrgUnitPicker
            id={`${id}-unit`}
            label={t('process.admin.flow.source.unit')}
            value={source.unitId || null}
            valueLabel={source.unitId ? names.units[source.unitId] : undefined}
            disabled={readOnly}
            invalid={Boolean(problem(`${path}.unitId`))}
            onChange={(unit, option) => {
              if (unit && option) names.learnUnit(unit, option.title);
              onChange({ ...source, unitId: unit ?? '' });
            }}
          />
          {problem(`${path}.unitId`) ? (
            <p className='text-sm text-destructive'>
              {t(problem(`${path}.unitId`)!)}
            </p>
          ) : null}
        </div>
      );
      break;
  }
  return (
    <div className='grid gap-3 rounded-md border bg-background p-3'>
      <div className='flex min-w-0 items-end gap-2'>
        <FieldRow
          label={t('process.admin.flow.source.kind')}
          htmlFor={`${id}-kind`}
          className='flex-1'
        >
          <ChoiceSelect
            id={`${id}-kind`}
            value={source.kind}
            disabled={readOnly}
            path={`${path}.kind`}
            onChange={(kind) => {
              const next = newSource(kind as SourceKind);
              onChange(
                source.alsoRole ? { ...next, alsoRole: source.alsoRole } : next,
              );
            }}
            options={kinds.map((kind) => ({
              value: kind,
              label: t(`process.admin.flow.source.kinds.${kind}`),
            }))}
          />
        </FieldRow>
        {readOnly || !removable ? null : (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='pointer-coarse:size-11'
            aria-label={t('process.admin.flow.source.remove')}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        )}
      </div>
      {own}
      {roles.length ? (
        <FieldRow
          label={t('process.admin.flow.source.alsoRole')}
          htmlFor={`${id}-also`}
          hint={t('process.admin.flow.source.alsoRoleHint')}
        >
          <ChoiceSelect
            id={`${id}-also`}
            value={source.alsoRole ?? ''}
            disabled={readOnly}
            onChange={(role) => {
              const { alsoRole: _old, ...rest } = source;
              onChange(role ? { ...rest, alsoRole: role } : rest);
            }}
            options={[
              { value: '', label: t('process.admin.flow.source.anyRole') },
              ...roles,
            ]}
          />
        </FieldRow>
      ) : null}
    </div>
  );
}
