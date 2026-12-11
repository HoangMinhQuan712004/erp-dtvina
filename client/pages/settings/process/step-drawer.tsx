import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useNavigate, useOutletContext } from 'react-router';

import { refusalOf } from '#components/approval/model';
import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { useRoleCatalog } from '../user-admin/hooks.js';
import { UserPicker } from '../organization/user-picker.js';
import type { DefinitionOutlet } from './definition.js';
import { GroupEditor, LevelAdvanced } from './flow-level.js';
import {
  ConditionsEditor,
  FieldRow,
  OptionalNumber,
  SourceEditor,
  type EditorContext,
} from './flow-parts.js';
import {
  conditionsSentence,
  draftProblems,
  FLOW_LIMITS,
  sourceSentence,
  insertAt,
  isNumberField,
  opsFor,
  MODES,
  newGroup,
  newLevel,
  newSource,
  replaceAt,
  toDefinition,
  type FlowField,
  type FlowGroup,
  type FlowLevel,
  type FlowListItem,
  type FlowNames,
  type FlowSource,
} from './flow-model.js';

const sentenceCase = (text: string): string =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);

type Who = 'user' | 'head' | 'role' | 'other';

const WHO: readonly Who[] = ['user', 'head', 'role', 'other'];

/**
 * "Thêm bước duyệt" (docs/design/lam-lai-chung-tu.md, mục 2.2): three questions (who approves, when, what the step is
 * called), then every other setting of a step under titled groups, all showing. It adds one level to the type's
 * default flow (made first when the type has none); the flow editor stays for editing flows as a whole. A step with a
 * condition is entered only when it holds, as a level's conditions are.
 */
export default function ProcessStepDrawer(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const outlet = useOutletContext<DefinitionOutlet>();
  const { detail } = outlet;
  const submission = useSubmission();
  const roleCatalog = useRoleCatalog();
  const roles: readonly Choice[] = useMemo(
    () =>
      roleCatalog.options.map((option) => ({
        value: option.value,
        label: roleCatalog.title(option.value),
      })),
    [roleCatalog],
  );
  const flows = useListData<{ data: readonly FlowListItem[] }>(
    `approvals/flows?type=${encodeURIComponent(detail.type)}`,
  );
  const fieldList = useListData<{ data: readonly FlowField[] }>(
    `approvals/types/${encodeURIComponent(detail.type)}/fields`,
  );
  const waiting = useListData<{ data: { total: number } }>(
    `process/types/${encodeURIComponent(detail.type)}/runs?pendingApproval=true&limit=1`,
  );
  const fields = fieldList.data?.data ?? [];
  const base = flows.data?.data.find((flow) => flow.isDefault);
  const existing = base?.definition.levels ?? [];

  const typeTitle = t(detail.title, {
    defaultValue: detail.type,
  }).toLocaleLowerCase(i18n.language);
  const [users, setUsers] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<Record<string, string>>({});
  const [who, setWho] = useState<Who>('head');
  const [level, setLevel] = useState<FlowLevel>(() => ({
    ...newLevel(0, ''),
    title: '',
  }));
  const [titled, setTitled] = useState('');
  const [headLevel, setHeadLevel] = useState(1);
  const [other, setOther] = useState<FlowSource>(() => newSource('field'));
  const [when, setWhen] = useState<'always' | 'when'>('always');
  const [after, setAfter] = useState<number | null>(null);
  const doneRef = useRef(false);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const names = useMemo(
    () => ({
      users,
      units,
      learnUsers: (
        people: readonly { readonly id: string; readonly name: string }[],
      ) =>
        setUsers((old) => ({
          ...old,
          ...Object.fromEntries(
            people.map((person) => [person.id, person.name]),
          ),
        })),
      learnUnit: (id: string, title: string) =>
        setUnits((old) => (old[id] === title ? old : { ...old, [id]: title })),
    }),
    [users, units],
  );
  const sentenceNames: FlowNames = useMemo(
    () => ({
      user: (id) => users[id],
      unit: (id) => units[id],
      role: (key) => roleCatalog.title(key),
    }),
    [users, units, roleCatalog],
  );

  // "Chỉ khi…" always shows one condition to fill: a money amount is what most approvals depend on, so that field is offered
  // first. When the fields arrive after the choice was made (a slow load), the row is added then.
  const seeded = useRef(false);
  useEffect(() => {
    if (when !== 'when') {
      seeded.current = false;
      return;
    }
    // Once per choice: a person who removes the row is not given it back.
    const list = fieldList.data?.data ?? [];
    if (seeded.current || level.conditions.length || !list.length) return;
    seeded.current = true;
    const first =
      list.find((item) => item.name === 'grandTotal') ??
      list.find(isNumberField) ??
      list[0];
    setLevel((old) => ({
      ...old,
      conditions: [
        {
          field: first.name,
          op: opsFor(first).includes('gt') ? 'gt' : 'eq',
          value: '',
        },
      ],
    }));
  }, [when, fieldList.data, level.conditions.length]);

  const insertIndex = after === null ? existing.length : after + 1;
  // The first group's people come from the three questions; further groups are the owner's, edited as groups.
  const firstSource: FlowSource =
    who === 'user'
      ? level.groups[0]?.sources[0]?.kind === 'user'
        ? level.groups[0].sources[0]
        : newSource('user')
      : who === 'head'
        ? { kind: 'head', level: headLevel }
        : who === 'role'
          ? level.groups[0]?.sources[0]?.kind === 'role'
            ? level.groups[0].sources[0]
            : newSource('role')
          : other;
  const groups: readonly FlowGroup[] = level.groups.map((group, index) =>
    index === 0 ? { ...group, sources: [firstSource] } : group,
  );
  const prepared: FlowLevel = {
    ...level,
    title:
      titled.trim() ||
      t('chungTu.process.step.defaultTitle', { index: insertIndex + 1 }),
    conditions: when === 'when' ? level.conditions : [],
    groups,
  };
  const problems = draftProblems(
    {
      title: 'x',
      definition: { conditions: [], levels: [prepared] },
    },
    true,
  );
  const problem = (path: string): string | undefined => {
    if (!tried) return undefined;
    if (path.endsWith('.*')) {
      const prefix = path.slice(0, -1);
      return Object.keys(problems).find((key) => key.startsWith(prefix));
    }
    return problems[path];
  };
  // The shared editors read problems by path `levels.0…`; the pickers here use the same paths.
  const context: EditorContext = {
    fields,
    roles,
    names,
    readOnly: false,
    problem,
  };
  const needsValue = when === 'when' && prepared.conditions.length === 0;
  const blocking = Object.keys(problems).length > 0 || needsValue;
  const reason = needsValue
    ? t('chungTu.process.step.needCondition')
    : blocking
      ? t('chungTu.process.step.fixMarked')
      : undefined;

  const sentence = (() => {
    const person = (prepared.groups[0] ?? newGroup()).sources
      .map((source) => sourceSentence(source, fields, t, sentenceNames))
      .join(' / ');
    if (when === 'when' && prepared.conditions.length) {
      const missing = Object.keys(problems).some((key) =>
        key.includes('.conditions.'),
      );
      return {
        text: sentenceCase(
          t('chungTu.process.step.sentenceWhen', {
            type: typeTitle,
            when: conditionsSentence(
              prepared.conditions,
              fields,
              t,
              sentenceNames,
              i18n.language,
              '',
            ),
            who: person,
          }),
        ),
        missing,
      };
    }
    return {
      text: sentenceCase(
        t('chungTu.process.step.sentenceAlways', {
          type: typeTitle,
          who: person,
        }),
      ),
      missing: false,
    };
  })();

  async function save(): Promise<void> {
    setTried(true);
    setFailure(null);
    if (blocking) return;
    try {
      let flowId = base?.id;
      let current = base;
      if (!flowId) {
        const created = await api.request<{ data: { id: string } }>({
          path: `approvals/types/${encodeURIComponent(detail.type)}/defaultFlow`,
          method: 'POST',
        });
        flowId = created.data.id;
        const refreshed = await api.request<{ data: FlowListItem }>({
          path: `approvals/flows/${encodeURIComponent(flowId)}`,
        });
        current = refreshed.data;
      }
      if (!current || !flowId) return;
      const level = prepared;
      const definition = toDefinition({
        conditions: current.definition.conditions,
        levels: insertAt(current.definition.levels, insertIndex, level),
      });
      const done = await submission.run(
        {
          path: `approvals/flows/${encodeURIComponent(flowId)}`,
          json: {
            title: current.title,
            definition,
            expectedVersion: current.version,
          },
        },
        (key, signal, input) =>
          api
            .request({
              path: input.path,
              method: 'PATCH',
              json: input.json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
      );
      if (!done) return;
      toaster.show({
        type: 'success',
        title: t('chungTu.process.step.saved'),
      });
      doneRef.current = true;
      outlet.reload();
      void navigate({ pathname: outlet.closeTo.pathname, search: '' });
    } catch (error) {
      setFailure(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
    }
  }

  const cardClass = (active: boolean) =>
    cn(
      'flex min-h-11 cursor-pointer items-center rounded-md border p-3 text-left text-sm transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring',
      active && 'border-ring bg-accent font-semibold',
    );
  const loading = !flows.data || !fieldList.data;
  const extraGroups = level.groups.slice(1);
  const first = groups[0] ?? newGroup();

  return (
    <RouteDrawer
      title={t('chungTu.process.step.title', { type: typeTitle })}
      description={t('chungTu.process.step.description')}
      dirty={() => !doneRef.current}
      footer={
        <div className='flex min-w-0 flex-col gap-2'>
          {failure ? (
            <p role='alert' className='text-sm text-destructive'>
              {failure}
            </p>
          ) : null}
          {reason && tried ? (
            <p className='text-sm text-muted-foreground'>{reason}</p>
          ) : null}
          <Button
            type='button'
            className='pointer-coarse:min-h-11'
            disabled={loading || submission.submitting}
            onClick={() => void save()}
          >
            {t('chungTu.process.step.save')}
          </Button>
        </div>
      }
    >
      <div className='grid gap-6' aria-busy={loading}>
        {(waiting.data?.data.total ?? 0) > 0 ? (
          <p className='rounded-md bg-muted p-3 text-sm'>
            {t('chungTu.process.step.waitingNote', {
              count: waiting.data?.data.total ?? 0,
              type: typeTitle,
            })}
          </p>
        ) : null}

        <fieldset className='grid gap-3'>
          <legend className='mb-1 text-sm font-semibold'>
            {t('chungTu.process.step.q1')}
          </legend>
          <div className='grid gap-2 sm:grid-cols-2'>
            {WHO.map((item) => (
              <button
                key={item}
                type='button'
                aria-pressed={who === item}
                className={cardClass(who === item)}
                onClick={() => setWho(item)}
              >
                {t(`chungTu.process.step.who.${item}`)}
              </button>
            ))}
          </div>
          {who === 'user' ? (
            <FieldRow label={t('process.admin.flow.source.people')}>
              <UserPicker
                label={t('process.admin.flow.source.people')}
                multiple
                source='approvals/userOptions'
                invalid={Boolean(
                  problem('levels.0.groups.0.sources.0.userIds'),
                )}
                value={(firstSource.kind === 'user'
                  ? firstSource.userIds
                  : []
                ).map((id) => ({ id, name: users[id] ?? id }))}
                onChange={(chosen) => {
                  names.learnUsers(chosen);
                  setLevel({
                    ...level,
                    groups: replaceAt(level.groups, 0, {
                      ...first,
                      sources: [
                        {
                          kind: 'user',
                          userIds: chosen
                            .slice(0, FLOW_LIMITS.users)
                            .map((person) => person.id),
                        },
                      ],
                    }),
                  });
                }}
              />
            </FieldRow>
          ) : null}
          {who === 'head' ? (
            <FieldRow
              label={t('chungTu.process.step.headLevel')}
              hint={t('chungTu.process.step.headLevelHint')}
            >
              <OptionalNumber
                id='step-head-level'
                value={headLevel}
                path='levels.0.groups.0.sources.0.level'
                onChange={(value) => setHeadLevel(Math.max(1, value ?? 1))}
              />
            </FieldRow>
          ) : null}
          {who === 'role' ? (
            <FieldRow label={t('process.admin.flow.source.role')}>
              <ChoiceSelect
                value={firstSource.kind === 'role' ? firstSource.role : ''}
                options={roles}
                ariaLabel={t('process.admin.flow.source.role')}
                invalid={Boolean(problem('levels.0.groups.0.sources.0.role'))}
                path='levels.0.groups.0.sources.0.role'
                onChange={(role) =>
                  setLevel({
                    ...level,
                    groups: replaceAt(level.groups, 0, {
                      ...first,
                      sources: [{ kind: 'role', role }],
                    }),
                  })
                }
              />
            </FieldRow>
          ) : null}
          {who === 'other' ? (
            <SourceEditor
              source={other}
              onChange={setOther}
              onRemove={() => setWho('head')}
              context={context}
              path='levels.0.groups.0.sources.0'
              removable={false}
            />
          ) : null}
        </fieldset>

        <fieldset className='grid gap-3'>
          <legend className='mb-1 text-sm font-semibold'>
            {t('chungTu.process.step.q2')}
          </legend>
          <div className='grid gap-2 sm:grid-cols-2'>
            <button
              type='button'
              aria-pressed={when === 'always'}
              className={cardClass(when === 'always')}
              onClick={() => setWhen('always')}
            >
              {t('chungTu.process.step.always', { type: typeTitle })}
            </button>
            <button
              type='button'
              aria-pressed={when === 'when'}
              className={cardClass(when === 'when')}
              onClick={() => setWhen('when')}
            >
              {t('chungTu.process.step.onlyWhen')}
            </button>
          </div>
          {when === 'when' ? (
            <ConditionsEditor
              conditions={level.conditions}
              onChange={(conditions) => setLevel({ ...level, conditions })}
              context={context}
              path='levels.0.conditions'
              emptyText={t('process.admin.flow.level.always')}
            />
          ) : null}
        </fieldset>

        <fieldset className='grid gap-3'>
          <legend className='mb-1 text-sm font-semibold'>
            {t('chungTu.process.step.q3')}
          </legend>
          <Input
            value={titled}
            maxLength={200}
            placeholder={t('chungTu.process.step.defaultTitle', {
              index: insertIndex + 1,
            })}
            aria-label={t('chungTu.process.step.q3')}
            onChange={(event) => setTitled(event.target.value)}
            className='pointer-coarse:min-h-11'
          />
          {existing.length ? (
            <FieldRow label={t('chungTu.process.step.after')}>
              <ChoiceSelect
                value={String(after ?? existing.length - 1)}
                ariaLabel={t('chungTu.process.step.after')}
                onChange={(value) => setAfter(Number(value))}
                options={[
                  ...existing.map((item, index) => ({
                    value: String(index),
                    label: t('chungTu.process.stepN', {
                      index: index + 1,
                      title: item.title,
                    }),
                  })),
                ]}
              />
            </FieldRow>
          ) : null}
        </fieldset>

        <p
          className={cn(
            'rounded-md border bg-card p-3 text-sm',
            sentence.missing && 'border-destructive',
          )}
          aria-live='polite'
        >
          {sentence.missing ? (
            <span className='text-destructive'>
              {t('chungTu.process.step.noValue')}
            </span>
          ) : (
            sentence.text
          )}
        </p>

        <section className='grid gap-3'>
          <h3 className='text-sm font-semibold'>
            {t('chungTu.process.step.multi')}
          </h3>
          <p className='text-sm text-muted-foreground'>
            {t('chungTu.process.step.multiHint')}
          </p>
          <div className='grid gap-3 sm:grid-cols-2'>
            <FieldRow label={t('process.admin.flow.group.mode')}>
              <ChoiceSelect
                value={first.mode}
                ariaLabel={t('process.admin.flow.group.mode')}
                onChange={(mode) =>
                  setLevel({
                    ...level,
                    groups: replaceAt(level.groups, 0, {
                      ...first,
                      mode: mode as FlowGroup['mode'],
                      ...(mode === 'quorum'
                        ? { quorum: first.quorum ?? 2 }
                        : {}),
                    }),
                  })
                }
                options={MODES.map((mode) => ({
                  value: mode,
                  label: t(`process.admin.flow.mode.${mode}`),
                }))}
              />
            </FieldRow>
            <FieldRow label={t('process.admin.flow.group.whenEmpty')}>
              <ChoiceSelect
                value={first.whenEmpty}
                ariaLabel={t('process.admin.flow.group.whenEmpty')}
                onChange={(value) =>
                  setLevel({
                    ...level,
                    groups: replaceAt(level.groups, 0, {
                      ...first,
                      whenEmpty: value as FlowGroup['whenEmpty'],
                    }),
                  })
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
          {extraGroups.map((group, index) => (
            <GroupEditor
              // Groups have no id of their own and this drawer keeps no state per group: the index is safe.
              // eslint-disable-next-line @eslint-react/no-array-index-key
              key={index}
              group={group}
              index={index + 1}
              path={`levels.0.groups.${index + 1}`}
              removable
              context={context}
              onChange={(next) =>
                setLevel({
                  ...level,
                  groups: replaceAt(level.groups, index + 1, next),
                })
              }
              onRemove={() =>
                setLevel({
                  ...level,
                  groups: level.groups.filter((_, i) => i !== index + 1),
                })
              }
            />
          ))}
          {level.groups.length < FLOW_LIMITS.groups ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='justify-self-start pointer-coarse:min-h-11'
              onClick={() =>
                setLevel({ ...level, groups: [...level.groups, newGroup()] })
              }
            >
              <Plus aria-hidden />
              {t('process.admin.flow.group.add')}
            </Button>
          ) : null}
        </section>

        <LevelAdvanced
          level={prepared}
          path='levels.0'
          context={context}
          onChange={(next) =>
            setLevel({
              ...level,
              returnTo: next.returnTo,
              resubmit: next.resubmit,
              allowAdd: next.allowAdd,
              allowTransfer: next.allowTransfer,
              remindAfterHours: next.remindAfterHours,
              dueAfterHours: next.dueAfterHours,
              onOverdue: next.onOverdue,
              whenEmpty: next.whenEmpty,
            })
          }
        />
      </div>
    </RouteDrawer>
  );
}
