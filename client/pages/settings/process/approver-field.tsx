import { useTranslation } from '@nocobase/i18n/client';
import { fieldLabel } from '#components/approval/field-label';
import { useState, type ReactElement } from 'react';

import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { IconTile } from '#components/icon-tile';

import { UserPicker } from '../organization/user-picker.js';
import {
  APPROVER_PICKS,
  APPROVER_VISUAL,
  pickOf,
  sourceFor,
  type ApproverPick,
} from './approver-model.js';
import { FLOW_LIMITS, type FlowSource } from './flow-model.js';
import { FieldRow, SourceEditor, type EditorContext } from './flow-parts.js';

/** The "Người duyệt" select and, under it, whatever its choice needs. */
export function ApproverField({
  source,
  onChange,
  context,
  path,
}: {
  readonly source: FlowSource;
  readonly onChange: (source: FlowSource) => void;
  readonly context: EditorContext;
  /** The path of the source in the draft, such as `levels.0.groups.0.sources.0`. */
  readonly path: string;
}): ReactElement {
  const { t } = useTranslation();
  const { fields, roles, names, problem } = context;
  // The error under a select waits until its list is closed.
  const [listOpen, setListOpen] = useState(false);
  const pick = pickOf(source);
  const people = fields.filter((field) => field.ref === 'user');
  const options: readonly Choice[] = APPROVER_PICKS.filter(
    (item) => item !== 'field' || people.length > 0,
  ).map((item) => ({
    value: item,
    label: t(`quyTrinh5.approver.${item}`),
    icon: (
      <IconTile
        icon={APPROVER_VISUAL[item].icon}
        tone={APPROVER_VISUAL[item].tone}
        size={24}
      />
    ),
  }));
  const roleProblem = listOpen ? undefined : problem(`${path}.role`);
  const fieldProblem = listOpen ? undefined : problem(`${path}.field`);
  return (
    <div className='grid gap-2'>
      <div
        className={
          pick === 'role' || pick === 'field'
            ? 'grid gap-2 sm:grid-cols-2'
            : 'grid gap-2'
        }
      >
        <ChoiceSelect
          value={pick}
          options={options}
          ariaLabel={t('quyTrinh5.approver.label')}
          onChange={(next) => onChange(sourceFor(next as ApproverPick, source))}
        />
        {source.kind === 'role' && pick === 'role' ? (
          <ChoiceSelect
            value={source.role || null}
            searchable
            options={roles}
            placeholder={t('process.admin.flow.source.pickRole')}
            ariaLabel={t('process.admin.flow.source.role')}
            invalid={Boolean(problem(`${path}.role`))}
            onOpenChange={setListOpen}
            path={`${path}.role`}
            onChange={(role) => onChange({ ...source, role })}
          />
        ) : null}
        {source.kind === 'field' && pick === 'field' ? (
          <ChoiceSelect
            value={source.field || null}
            options={people.map((field) => ({
              value: field.name,
              label: fieldLabel(field, t),
            }))}
            placeholder={t('process.admin.flow.source.pickField')}
            ariaLabel={t('process.admin.flow.source.field')}
            invalid={Boolean(problem(`${path}.field`))}
            onOpenChange={setListOpen}
            path={`${path}.field`}
            onChange={(field) => onChange({ ...source, field })}
          />
        ) : null}
      </div>
      {roleProblem || fieldProblem ? (
        <p className='text-13 text-destructive'>
          {roleProblem ?? fieldProblem}
        </p>
      ) : null}
      {source.kind === 'user' && pick === 'user' ? (
        <FieldRow
          label={t('process.admin.flow.source.people')}
          error={problem(`${path}.userIds`)}
        >
          <UserPicker
            label={t('process.admin.flow.source.people')}
            multiple
            source='approvals/userOptions'
            invalid={Boolean(problem(`${path}.userIds`))}
            value={source.userIds.map((id) => ({
              id,
              name: names.users[id] ?? id,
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
      ) : null}
      {pick === 'other' ? (
        <SourceEditor
          source={source}
          onChange={onChange}
          onRemove={() => onChange({ kind: 'head', level: 1 })}
          context={context}
          path={path}
          removable={false}
        />
      ) : null}
    </div>
  );
}
