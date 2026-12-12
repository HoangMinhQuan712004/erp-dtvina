import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Pencil, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from 'react-router';

import { refusalOf } from '#components/approval/model';
import { ChoiceSelect } from '#components/approval/choice-select';
import { DrawerActions } from '#components/overlay';
import { RouteDrawer } from '#components/route-drawer';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { ApproverField } from './approver-field.js';
import {
  approverShort,
  approverWho,
  useApproverEnv,
  whenSummary,
} from './approver-model.js';
import type { DefinitionOutlet } from './definition.js';
import { GroupEditor } from './flow-level.js';
import { LevelExtras } from './level-extras.js';
import {
  ConditionsEditor,
  FieldRow,
  OptionalNumber,
  type EditorContext,
} from './flow-parts.js';
import {
  draftProblems,
  FLOW_LIMITS,
  insertAt,
  isNumberField,
  MODES,
  newGroup,
  newLevel,
  opsFor,
  replaceAt,
  sourceSentence,
  toDefinition,
  type FlowDetail,
  type FlowGroup,
  type FlowLevel,
  type FlowListItem,
  type FlowSource,
} from './flow-model.js';

const sentenceCase = (text: string): string =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * The drawer of one approval step, to add (`steps/new?flow=&at=`) or to edit (`steps/:flowId/:index`)
 * (docs/design/lam-lai-5-module.md, "Ngăn bước duyệt"): two fields, "Người duyệt" as a select of ready sentences and
 * "Duyệt khi" as Luôn / Khi…; the name of the step is written by the machine from the approver and edited by clicking it
 * in the head. Several approvers appear only when the approver is a role. Rare options sit behind a switch, not a fold.
 * A step added to a type with no flow makes its default flow first.
 */
export default function ProcessStepDrawer(): ReactElement {
  const { t } = useTranslation();
  const outlet = useOutletContext<DefinitionOutlet>();
  const { flowId: editFlowId, index: editIndex } = useParams();
  const [search] = useSearchParams();
  const editing = editFlowId !== undefined;
  const flowParam = editing ? editFlowId : (search.get('flow') ?? 'default');
  const defaultFlow = outlet.flows.find((flow) => flow.isDefault);
  const flowId = flowParam === 'default' ? defaultFlow?.id : flowParam;
  const detail = useListData<{
    data: FlowDetail & {
      refs: {
        users: Record<string, string>;
        units: Record<string, string>;
      };
    };
  }>(`approvals/flows/${encodeURIComponent(flowId ?? '-')}`, {
    active: Boolean(flowId),
  });
  const env = useApproverEnv(outlet.detail.type);
  const ready = (flowId ? Boolean(detail.data) : true) && env.loaded;
  if (!ready)
    return (
      <RouteDrawer
        title={t('quyTrinh5.step.newTitle')}
        closeTo={outlet.closeTo}
      >
        <div className='grid gap-3' aria-busy='true'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-2/3' />
        </div>
      </RouteDrawer>
    );
  const flow = detail.data?.data;
  return (
    <StepForm
      key={flowId ?? 'default'}
      flow={flow}
      env={env}
      refs={flow?.refs}
      editIndex={editing ? Number(editIndex) : null}
      insertAtIndex={
        search.get('at') === null ? null : Number(search.get('at'))
      }
      outlet={outlet}
    />
  );
}

function StepForm({
  flow,
  env,
  refs,
  editIndex,
  insertAtIndex,
  outlet,
}: {
  readonly flow: FlowDetail | undefined;
  readonly env: ReturnType<typeof useApproverEnv>;
  readonly refs:
    | { users: Record<string, string>; units: Record<string, string> }
    | undefined;
  readonly editIndex: number | null;
  readonly insertAtIndex: number | null;
  readonly outlet: DefinitionOutlet;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const { detail } = outlet;
  const existing = flow?.definition.levels ?? [];
  const original =
    editIndex !== null && editIndex >= 0 ? existing[editIndex] : undefined;
  const isDefault = flow ? flow.isDefault : true;
  const position =
    editIndex !== null
      ? editIndex
      : Math.min(
          Math.max(insertAtIndex ?? existing.length, 0),
          existing.length,
        );

  // Names the flow already carries, so a person picked earlier reads as a name, not as an id.
  const learnRefs = env.learnRefs;
  useEffect(() => {
    if (refs) learnRefs(refs);
  }, [refs, learnRefs]);

  const [level, setLevel] = useState<FlowLevel>(() => {
    const start = original ?? newLevel(position, '');
    return start.groups.length ? start : { ...start, groups: [newGroup()] };
  });
  // The step's name is the machine's, written from its approver, unless the person typed one under "Tuỳ chọn thêm".
  const isAutoTitle = (text: string | undefined): boolean => {
    if (!text) return true;
    const source = original?.groups[0]?.sources[0];
    const known = new Set<string>([
      t('chungTu.process.step.defaultTitle', { index: position + 1 }),
    ]);
    if (source) {
      known.add(
        sentenceCase(approverWho(source, env.fields, t, env.sentenceNames)),
      );
      known.add(
        sentenceCase(sourceSentence(source, env.fields, t, env.sentenceNames)),
      );
      known.add(approverShort(source, env.fields, t, env.sentenceNames));
    }
    for (const pickKey of ['head1', 'up1', 'up2', 'deputy'])
      known.add(t(`quyTrinh5.approver.${pickKey}`));
    return known.has(text);
  };
  const [customTitle, setCustomTitle] = useState<string | null>(() =>
    original && !isAutoTitle(original.title) ? original.title : null,
  );
  const [followApprover, setFollowApprover] = useState(true);
  const [when, setWhen] = useState<'always' | 'when'>(
    original?.conditions.length ? 'when' : 'always',
  );
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const doneRef = useRef(false);
  const initial = useRef(JSON.stringify([level, when]));

  const first = level.groups[0] ?? newGroup();
  const firstSource: FlowSource = first.sources[0] ?? {
    kind: 'head',
    level: 1,
  };
  const setFirstSource = (source: FlowSource) => {
    setFollowApprover(true);
    setLevel({
      ...level,
      groups: replaceAt(level.groups, 0, {
        ...first,
        sources: [source, ...first.sources.slice(1)],
      }),
    });
  };
  const setFirst = (next: FlowGroup) =>
    setLevel({ ...level, groups: replaceAt(level.groups, 0, next) });

  // "Khi…" shows one condition to fill at once: a money amount is what most approvals depend on, so that field comes first.
  const seeded = useRef(false);
  useEffect(() => {
    if (when !== 'when') {
      seeded.current = false;
      return;
    }
    if (seeded.current || level.conditions.length || !env.fields.length) return;
    seeded.current = true;
    const field =
      env.fields.find((item) => item.name === 'grandTotal') ??
      env.fields.find(isNumberField) ??
      env.fields[0];
    setLevel((old) => ({
      ...old,
      conditions: [
        {
          field: field.name,
          op: opsFor(field).includes('gt') ? 'gt' : 'eq',
          value: '',
        },
      ],
    }));
  }, [when, env.fields, level.conditions.length]);

  const auto = approverShort(firstSource, env.fields, t, env.sentenceNames);
  const autoOk = firstSource.kind !== 'user' || firstSource.userIds.length > 0;
  const fallback = t('chungTu.process.step.defaultTitle', {
    index: position + 1,
  });
  void followApprover;
  const title = (customTitle !== null ? customTitle : autoOk ? auto : fallback)
    .trim()
    .slice(0, 200);
  const prepared: FlowLevel = {
    ...level,
    title: title || fallback,
    conditions: when === 'when' ? level.conditions : [],
  };
  const problems = draftProblems(
    { title: 'x', definition: { conditions: [], levels: [prepared] } },
    true,
  );
  const needsValue = when === 'when' && prepared.conditions.length === 0;
  const blocking = Object.keys(problems).length > 0 || needsValue;
  // An error shows once Save was tried, never the moment an option is picked.
  const problem = (path: string): string | undefined => {
    if (!tried) return undefined;
    if (path.endsWith('.*')) {
      const prefix = path.slice(0, -1);
      return Object.keys(problems).find((key) => key.startsWith(prefix));
    }
    return problems[path];
  };
  const context: EditorContext = {
    fields: env.fields,
    roles: env.roles,
    names: env.names,
    typeKey: detail.type,
    readOnly: false,
    problem,
  };

  const typeTitle = t(detail.title, {
    defaultValue: detail.type,
  }).toLocaleLowerCase(i18n.language);
  const summary = (() => {
    const who = prepared.groups[0]
      ? prepared.groups[0].sources
          .map((source) =>
            approverWho(source, env.fields, t, env.sentenceNames),
          )
          .join(' / ')
      : '';
    if (!isDefault && flow) {
      return whenSummary({
        type: typeTitle,
        conditions: flow.definition.conditions,
        fields: env.fields,
        t,
        names: env.sentenceNames,
        locale: i18n.language,
        who,
      });
    }
    // A condition with no value yet reads "trên 0": no summary until it is filled.
    if (
      when === 'when' &&
      Object.keys(problems).some((key) => key.includes('.conditions.'))
    )
      return undefined;
    if (when === 'when' && prepared.conditions.length)
      return whenSummary({
        type: typeTitle,
        conditions: prepared.conditions,
        fields: env.fields,
        t,
        names: env.sentenceNames,
        locale: i18n.language,
        who,
      });
    return sentenceCase(
      t('chungTu.process.step.sentenceAlways', { type: typeTitle, who }),
    );
  })();

  async function save(): Promise<void> {
    setTried(true);
    setFailure(null);
    if (blocking) return;
    try {
      let flowId = flow?.id;
      let current:
        | {
            version: number;
            title: string;
            definition: FlowDetail['definition'];
          }
        | undefined = flow;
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
      const levels =
        editIndex !== null
          ? replaceAt(current.definition.levels, editIndex, prepared)
          : insertAt(current.definition.levels, position, prepared);
      const definition = toDefinition({
        conditions: current.definition.conditions,
        levels,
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
        title: t(
          editIndex !== null
            ? 'quyTrinh5.step.updated'
            : 'chungTu.process.step.saved',
        ),
      });
      doneRef.current = true;
      outlet.reload();
      void navigate({ pathname: outlet.closeTo.pathname, search: '' });
    } catch (error) {
      setFailure(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
    }
  }

  const extraGroups = level.groups.slice(1);
  const showMany =
    firstSource.kind === 'role' ||
    first.mode !== 'one' ||
    extraGroups.length > 0;
  const dirty = () =>
    !doneRef.current && JSON.stringify([level, when]) !== initial.current;

  return (
    <RouteDrawer
      title={
        <StepName
          value={title || fallback}
          automatic={customTitle === null}
          label={t('quyTrinh5.step.name')}
          onChange={(next) =>
            setCustomTitle(next === null || next === auto ? null : next)
          }
        />
      }
      closeTo={outlet.closeTo}
      dirty={dirty}
      footer={
        <DrawerActions
          primary={t(
            editIndex !== null ? 'quyTrinh5.save' : 'quyTrinh5.step.add',
          )}
          busy={submission.submitting}
          onPrimary={() => void save()}
          error={failure}
          summary={summary}
        />
      }
    >
      <div className='grid gap-5'>
        <ApproverField
          source={firstSource}
          onChange={setFirstSource}
          context={context}
          path='levels.0.groups.0.sources.0'
        />
        {level.groups.length < FLOW_LIMITS.groups ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='-mt-3 justify-self-start pointer-coarse:min-h-11'
            onClick={() =>
              setLevel({ ...level, groups: [...level.groups, newGroup()] })
            }
          >
            <Plus aria-hidden />
            {t('quyTrinh5.step.addGroup')}
          </Button>
        ) : null}

        {isDefault ? (
          <div className='grid gap-3'>
            <FieldRow label={t('quyTrinh5.step.when')}>
              <SegmentedButtons
                value={when}
                ariaLabel={t('quyTrinh5.step.when')}
                onChange={setWhen}
                options={[
                  { value: 'always', label: t('quyTrinh5.step.always') },
                  { value: 'when', label: t('quyTrinh5.step.whenCondition') },
                ]}
              />
            </FieldRow>
            {when === 'when' ? (
              <ConditionsEditor
                conditions={level.conditions}
                onChange={(conditions) => setLevel({ ...level, conditions })}
                context={context}
                path='levels.0.conditions'
                emptyText={t('process.admin.flow.level.always')}
                autoFocus
              />
            ) : null}
            {tried && needsValue ? (
              <p className='text-sm text-destructive'>
                {t('chungTu.process.step.needCondition')}
              </p>
            ) : null}
          </div>
        ) : null}

        {showMany ? (
          <div className='grid gap-3'>
            <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
              <span className='text-sm'>{t('quyTrinh5.step.needs')}</span>
              {first.mode === 'one' || first.mode === 'all' ? (
                <SegmentedButtons
                  value={first.mode}
                  ariaLabel={t('process.admin.flow.group.mode')}
                  onChange={(mode) => setFirst({ ...first, mode })}
                  options={[
                    { value: 'one', label: t('quyTrinh5.step.onePerson') },
                    { value: 'all', label: t('quyTrinh5.step.everyone') },
                  ]}
                />
              ) : (
                <ChoiceSelect
                  className='w-56'
                  value={first.mode}
                  ariaLabel={t('process.admin.flow.group.mode')}
                  onChange={(mode) =>
                    setFirst({
                      ...first,
                      mode: mode as FlowGroup['mode'],
                      ...(mode === 'quorum'
                        ? { quorum: first.quorum ?? 2 }
                        : {}),
                    })
                  }
                  options={MODES.map((mode) => ({
                    value: mode,
                    label: t(`process.admin.flow.mode.${mode}`),
                  }))}
                />
              )}
              <span className='text-sm'>{t('quyTrinh5.step.agree')}</span>
              {first.mode === 'quorum' ? (
                <div className='w-24'>
                  <OptionalNumber
                    id='step-quorum'
                    value={first.quorum ?? null}
                    path='levels.0.groups.0.quorum'
                    invalid={Boolean(problem('levels.0.groups.0.quorum'))}
                    onChange={(value) =>
                      setFirst({ ...first, quorum: value ?? undefined })
                    }
                  />
                </div>
              ) : null}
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
          </div>
        ) : null}

        <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
          <span className='text-sm'>{t('quyTrinh5.step.ifNobody')}</span>
          <SegmentedButtons
            value={first.whenEmpty}
            ariaLabel={t('process.admin.flow.group.whenEmpty')}
            onChange={(whenEmpty) =>
              // The group's setting and the step's say the same to a person, so one row writes both.
              setLevel({
                ...level,
                whenEmpty,
                groups: replaceAt(level.groups, 0, { ...first, whenEmpty }),
              })
            }
            options={[
              { value: 'skip', label: t('quyTrinh5.step.skip') },
              { value: 'error', label: t('quyTrinh5.step.fail') },
            ]}
          />
        </div>

        <LevelExtras
          level={level}
          onChange={setLevel}
          context={context}
          path='levels.0'
        />
      </div>
    </RouteDrawer>
  );
}

/**
 * The step's name at the head of the drawer: the machine's, written from the approver, with a small pencil; a click turns
 * it into a box (Enter or leaving keeps it, Escape drops the change, an empty box goes back to the machine's name).
 */
function StepName({
  value,
  automatic,
  label,
  onChange,
}: {
  readonly value: string;
  /** The name is the machine's, so the pencil is faint; a name the person typed shows it plainly. */
  readonly automatic: boolean;
  readonly label: string;
  readonly onChange: (name: string | null) => void;
}): ReactElement {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const commit = (): void => {
    setEditing(false);
    const next = text.trim().slice(0, 200);
    onChange(next || null);
  };
  if (editing)
    return (
      <Input
        autoFocus
        value={text}
        maxLength={200}
        aria-label={label}
        className='h-8 min-w-0 text-base font-semibold pointer-coarse:min-h-11'
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setEditing(false);
          }
        }}
      />
    );
  return (
    <button
      type='button'
      title={label}
      aria-label={`${label}: ${value}`}
      className='-ml-1 flex max-w-full min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring'
      onClick={() => {
        setText(value);
        setEditing(true);
      }}
    >
      <span className='min-w-0 truncate'>{value}</span>
      <Pencil
        aria-hidden
        className={cn(
          'size-3.5 shrink-0',
          automatic ? 'text-muted-foreground' : 'text-foreground',
        )}
      />
    </button>
  );
}
