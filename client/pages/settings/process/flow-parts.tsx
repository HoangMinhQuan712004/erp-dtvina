import { useTranslation } from '@nocobase/i18n/client';
import { fieldLabel } from '#components/approval/field-label';
import { Trash2 } from 'lucide-react';
import { useId, type ReactElement, type ReactNode } from 'react';

import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { cn } from '#lib/utils';

import { UserPicker } from '../organization/user-picker.js';
import {
  FLOW_LIMITS,
  newSource,
  SOURCE_KINDS,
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
  /** Names of catalog records picked in a condition (a supplier), by record id. */
  readonly catalogs?: Readonly<Record<string, string>>;
  readonly learnCatalogs?: (
    records: readonly { readonly id: string; readonly name: string }[],
  ) => void;
}

export interface EditorContext {
  readonly fields: readonly FlowField[];
  readonly roles: readonly Choice[];
  readonly names: EditorNames;
  /** The document type the flow is for: the catalogs a condition may choose from are read through it. */
  readonly typeKey?: string;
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

export { ConditionsEditor } from './condition-rows.js';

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
              searchable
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
              label: fieldLabel(field, t),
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
