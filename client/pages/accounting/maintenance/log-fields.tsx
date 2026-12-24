import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { DocField, DocGrid, type DocError } from '#components/document-form';
import { ReadRow } from '#components/record-frame/groups';
import { RecordLink } from '#components/record-link';
import { dayText } from '#lib/day-text';

import { ChoiceField } from '../../catalogs/inputs.js';
import { PersonCell } from '../assets/people.js';
import { useRecordTexts } from '../deferred/use-record-texts.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame, type FrameField } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { AfterApprovalField } from './after-approval.js';
import { LOG_KEY, MAINTENANCE_KEY, MAINTENANCE_TASKS } from './model.js';

interface TaskOption {
  readonly value: string;
  readonly label: string;
}

/** The tasks of the maintenance the log is for (asset_maintenance_log.js `set_query("task")`: the maintenance's own tasks). */
function useTasks(maintenance: string): readonly TaskOption[] | undefined {
  const api = useApiClient();
  const [loaded, setLoaded] = useState<{
    readonly of: string;
    readonly tasks: readonly TaskOption[];
  }>();
  useEffect(() => {
    if (!maintenance) return undefined;
    let live = true;
    void api
      .request<{ data: { lines?: Record<string, Record<string, unknown>[]> } }>(
        {
          path: `documents/${MAINTENANCE_KEY}/records/${encodeURIComponent(maintenance)}`,
        },
      )
      .then(({ data }) => {
        if (!live) return;
        const rows = data.lines?.[MAINTENANCE_TASKS] ?? [];
        setLoaded({
          of: maintenance,
          tasks: rows
            .filter((row) => textOf(row.taskKey))
            .map((row) => ({
              value: textOf(row.taskKey),
              label: textOf(row.maintenanceTask),
            })),
        });
      })
      .catch(() => live && setLoaded({ of: maintenance, tasks: [] }));
    return () => {
      live = false;
    };
  }, [api, maintenance]);
  return loaded?.of === maintenance ? loaded.tasks : undefined;
}

/**
 * Nhật ký bảo trì (Asset Maintenance Log, asset_maintenance_log.js): the maintenance and its task are picked, and the server fetches
 * the card, the item, the task's name, type, periodicity, assignee and due date. What a person fills is the state, the completion date
 * and the actions performed; once approved only the actions performed change (`allow_on_submit`).
 */
export function LogFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    refs,
    recordId,
    record,
    people,
  } = props;
  const editing = Boolean(onChange);
  const saved = Boolean(recordId);
  const cells = useScreenCells({
    typeKey: LOG_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const maintenance = values.assetMaintenance ?? '';
  const asset = values.asset ?? '';
  const tasks = useTasks(editing && !saved ? maintenance : '');
  const wanted = useMemo(
    () => (asset ? [{ type: 'asset', id: asset }] : []),
    [asset],
  );
  const texts = useRecordTexts(wanted);
  const approved = textOf(record?.status) === 'approved';

  // A task of another maintenance is no task of this one: picking another maintenance clears it.
  const known = tasks?.some((task) => task.value === values.task);
  useEffect(() => {
    if (editing && !saved && tasks && values.task && !known)
      cells.set('task', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- clears once the new maintenance's tasks are known.
  }, [tasks, known]);

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
    }),
  );

  // What the server fetches from the maintenance and the task is read as text in every state, so a draft does not show it as boxes to fill.
  const fetchedText = (name: string): string => {
    const field = cells.field(name);
    const value = values[name] ?? '';
    const option =
      field?.type === 'choice'
        ? field.options?.find((item) => item.value === value)
        : undefined;
    return option
      ? t(option.title)
      : field?.type === 'date' && value
        ? dayText(value)
        : value;
  };
  const fetched = (name: string): FrameField => ({
    name,
    text: fetchedText(name),
    node: (
      <ReadRow name={name} label={cells.label(name)}>
        {fetchedText(name)}
      </ReadRow>
    ),
  });
  const assetFact: FrameField = {
    name: 'asset',
    text: asset
      ? texts.get(`asset:${asset}`) || t('accounting.asset.title')
      : '',
    node: (
      <ReadRow name='asset' label={cells.label('asset')} long>
        {asset ? (
          <RecordLink to={`/fixed-assets/assets/${encodeURIComponent(asset)}`}>
            <span className='inline-flex min-w-0 items-center gap-1.5 break-words'>
              <Factory
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
              {texts.get(`asset:${asset}`) || t('accounting.asset.title')}
            </span>
          </RecordLink>
        ) : null}
      </ReadRow>
    ),
  };
  const assigneeFact: FrameField = {
    name: 'assignee',
    text: values.assignee,
    node: (
      <DocField name='assignee' label={cells.label('assignee')} view>
        {values.assignee ? (
          <PersonCell
            id={`${idPrefix}-assignee`}
            label={cells.label('assignee')}
            value={values.assignee}
            {...(people ? { names: people } : {})}
            source={`documents/${LOG_KEY}/options/assignee`}
          />
        ) : null}
      </DocField>
    ),
  };

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.assetMaintenanceLogScreen.save')}
      bar={bar}
      // Rule 37: the maintenance, its task and the state (a select) are the required three, in one row.
      band={[
        { name: 'assetMaintenance', options: { readOnly: saved, span: 2 } },
        {
          name: 'task',
          label: cells.label('task'),
          text: values.taskName,
          node: (
            <DocField
              name='task'
              label={cells.label('task')}
              required={editing && !saved}
              view={!editing || saved}
              htmlFor={`${idPrefix}-task`}
              error={problems.task}
            >
              {editing && !saved ? (
                <ChoiceField
                  search
                  id={`${idPrefix}-task`}
                  label={cells.label('task')}
                  value={values.task ?? ''}
                  options={tasks ?? []}
                  invalid={Boolean(problems.task)}
                  disabled={!maintenance}
                  clearable
                  onChange={(next) => cells.set('task', next)}
                />
              ) : (
                <p className='flex min-h-8 items-center text-sm leading-5 break-words'>
                  {values.taskName}
                </p>
              )}
            </DocField>
          ),
        },
        {
          name: 'maintenanceStatus',
          options: { required: true, readOnly: !editing },
        },
      ]}
      groups={
        saved
          ? [
              {
                key: 'maintenance',
                title: t('doc.screenGroups.maintenance'),
                fields: [
                  assetFact,
                  fetched('itemName'),
                  fetched('maintenanceType'),
                  fetched('periodicity'),
                  assigneeFact,
                  fetched('dueDate'),
                ],
              },
              {
                key: 'other',
                title: t('doc.screenGroups.other'),
                fields: [
                  { name: 'completionDate', options: { readOnly: !editing } },
                  {
                    name: 'hasCertificate',
                    switch: true,
                    options: { readOnly: true },
                  },
                ],
              },
            ]
          : [
              {
                key: 'other',
                title: t('doc.screenGroups.other'),
                fields: [
                  { name: 'completionDate', options: { readOnly: !editing } },
                ],
              },
            ]
      }
      lines={
        <div className='grid min-w-0 gap-4'>
          {saved && values.description ? (
            <section className='grid gap-1'>
              <h3 className='text-sm font-semibold'>
                {cells.label('description')}
              </h3>
              <p className='text-sm break-words whitespace-pre-wrap'>
                {values.description}
              </p>
            </section>
          ) : null}
          {approved && recordId ? (
            <AfterApprovalField
              type={LOG_KEY}
              recordId={recordId}
              name='actionsPerformed'
              kind='text'
              label={cells.label('actionsPerformed')}
              stored={textOf(record?.actionsPerformed)}
              {...(props.onReload ? { onReload: props.onReload } : {})}
            />
          ) : (
            <DocGrid>
              {cells.head('actionsPerformed', {
                span: 4,
                rows: 1,
                readOnly: !editing,
              })}
            </DocGrid>
          )}
        </div>
      }
    />
  );
}
