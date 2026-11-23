import {
  useApiClient,
  usePageBreadcrumb,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Eye, GitBranch, History, Plus, RotateCcw } from 'lucide-react';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import type { Choice } from '#components/approval/choice-select';
import { ChoiceSelect } from '#components/approval/choice-select';
import { refusalOf } from '#components/approval/model';
import { BackButton } from '#components/back-button';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PendingButton } from '#components/pending-button';
import { RouteChildPage } from '#components/route-child-page';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { useAncestorSearch } from '../../../routing/route-context.js';
import { SettingsError } from '../shared.js';
import { useRoleCatalog } from '../user-admin/hooks.js';
import { pickType, useProcessCan, useProcessTypes } from './data.js';
import { LevelCard } from './flow-level.js';
import {
  conditionsSentence,
  groupSentence,
  insertAt,
  move,
  newLevel,
  pathOf,
  removeAt,
  replaceAt,
  toDefinition,
  draftProblems,
  type FlowDefinition,
  type FlowDraft,
  type FlowDetail,
  type FlowField,
  type FlowLevel,
  type FlowNames,
} from './flow-model.js';
import {
  ConditionsEditor,
  FieldRow,
  type EditorContext,
  type EditorNames,
} from './flow-parts.js';

interface FlowRefs {
  readonly users: Readonly<Record<string, string>>;
  readonly units: Readonly<Record<string, string>>;
}

type Draft = FlowDraft;

const EMPTY: FlowDefinition = { conditions: [], levels: [] };

/**
 * The approval flow editor (approval.md, "Giao diện: chi tiết"): its title, when it applies, then its levels stacked
 * like the progress block, each opening to the settings of "Cấu hình một cấp duyệt". Levels are added between two
 * levels and at the end, and moved with Lên and Xuống. Saving makes a new version; one saved meanwhile answers 409 and
 * the page offers to read it again. A version from the history opens read-only (`?version=`). Beside the levels (below
 * them on a phone) the flow reads as sentences.
 */
export default function FlowEditorPage(): ReactElement {
  const { flowId } = useParams();
  const [search] = useSearchParams();
  return (
    <FlowEditor key={`${flowId ?? '$new'}:${search.get('version') ?? ''}`} />
  );
}

function FlowEditor(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const { flowId } = useParams();
  const [search] = useSearchParams();
  const outlet = useOutletContext<{ reload?: () => void } | undefined>();
  const owner = useResolvedPath('..').pathname;
  const self = useResolvedPath('.').pathname;
  const ownerSearch = useAncestorSearch(owner, ['type']);
  const creating = !flowId;
  const versionParam = search.get('version');
  const viewing = versionParam ? Number(versionParam) : null;
  const canEdit = useProcessCan('approvalFlows');
  const types = useProcessTypes();
  const flow = useListData<{ data: FlowDetail & { refs: FlowRefs } }>(
    `approvals/flows/${encodeURIComponent(flowId ?? '-')}`,
    { active: !creating },
  );
  const version = useListData<{
    data: { title: string; definition: FlowDefinition; refs: FlowRefs };
  }>(
    `approvals/flows/${encodeURIComponent(flowId ?? '-')}/versions/${viewing ?? 0}`,
    { active: !creating && viewing !== null },
  );
  const typeKey =
    flow.data?.data.type ??
    pickType(types.data?.data, search.get('type'))?.type ??
    null;
  const fieldList = useListData<{ data: readonly FlowField[] }>(
    `approvals/types/${encodeURIComponent(typeKey ?? '-')}/fields`,
    { active: Boolean(typeKey) },
  );
  const roleCatalog = useRoleCatalog();
  const roles: readonly Choice[] = useMemo(
    () =>
      roleCatalog.options.map((option) => ({
        value: option.value,
        label: roleCatalog.title(option.value),
      })),
    [roleCatalog],
  );
  const detail = flow.data?.data;
  const isDefault = detail?.isDefault ?? false;
  const readOnly = !canEdit || viewing !== null;

  const [draft, setDraft] = useState<Draft | null>(
    creating ? { title: '', definition: EMPTY } : null,
  );
  const [saved, setSaved] = useState<string>(() =>
    JSON.stringify({ title: '', definition: EMPTY }),
  );
  const [users, setUsers] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<ReadonlySet<number>>(
    () => new Set(creating ? [] : [0]),
  );
  const [tried, setTried] = useState(false);
  // Saving is one operation per click: a retry of the same draft reuses its key, so a lost answer neither creates a
  // second flow nor answers a false "changed meanwhile" (approval.md, "Submission keys").
  const submission = useSubmission();
  const busy = submission.submitting;
  const [serverPath, setServerPath] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    key: string;
    conflict: boolean;
  } | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // The draft starts from what was read: the version asked for, or the current definition (state adjusted while
  // rendering, once, when the data arrives; a conflict's "read it again" clears the draft to start over).
  const source = viewing !== null ? version.data?.data : detail;
  if (source && !draft) {
    const start = {
      title: source.title,
      definition: source.definition ?? EMPTY,
    };
    setDraft(start);
    setSaved(JSON.stringify(start));
    const refs = (source as { refs?: FlowRefs }).refs;
    if (refs) {
      setUsers((old) => ({ ...refs.users, ...old }));
      setUnits((old) => ({ ...refs.units, ...old }));
    }
  }

  const names: EditorNames = useMemo(
    () => ({
      users,
      units,
      learnUsers: (people) =>
        setUsers((old) => {
          const fresh = people.filter(
            (person) => old[person.id] !== person.name,
          );
          return fresh.length
            ? {
                ...old,
                ...Object.fromEntries(
                  fresh.map((person) => [person.id, person.name]),
                ),
              }
            : old;
        }),
      learnUnit: (id, title) =>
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
  const problems = useMemo(
    () => (draft ? draftProblems(draft, isDefault) : {}),
    [draft, isDefault],
  );
  const problem = useCallback(
    (path: string): string | undefined => {
      if (path.endsWith('.*')) {
        const prefix = path.slice(0, -1);
        return tried
          ? Object.keys(problems).find((key) => key.startsWith(prefix))
          : undefined;
      }
      if (serverPath === path) return 'process.admin.flow.problems.server';
      return tried ? problems[path] : undefined;
    },
    [problems, tried, serverPath],
  );
  const fields = fieldList.data?.data ?? [];
  const context: EditorContext = { fields, roles, names, readOnly, problem };
  const dirty = draft !== null && JSON.stringify(draft) !== saved;
  const typeTitle = types.data?.data.find(
    (item) => item.type === typeKey,
  )?.title;
  const listLevel = {
    label: t('process.admin.tabs.flows'),
    to: { pathname: owner, search: ownerSearch },
  };
  const pageTitle = creating
    ? t('process.admin.flow.newTitle')
    : (detail?.title ?? t('process.admin.flow.title'));
  usePageBreadcrumb([
    listLevel,
    { label: pageTitle, to: { pathname: self, search: '' } },
  ]);

  function update(next: Partial<Draft>): void {
    setServerPath(null);
    setDraft((old) => (old ? { ...old, ...next } : old));
  }
  function setLevels(levels: readonly FlowLevel[]): void {
    if (!draft) return;
    update({ definition: { ...draft.definition, levels } });
  }
  function addLevel(at: number): void {
    if (!draft || draft.definition.levels.length >= 20) return;
    setLevels(
      insertAt(
        draft.definition.levels,
        at,
        newLevel(
          at,
          t('process.admin.flow.level.defaultTitle', { index: at + 1 }),
        ),
      ),
    );
    // Indexes after the new level move down by one; the new one opens.
    setOpen(
      (old) =>
        new Set([
          ...[...old].map((index) => (index >= at ? index + 1 : index)),
          at,
        ]),
    );
  }
  function focusPath(path: string): void {
    const level = pathOf(path)?.level;
    if (level !== null && level !== undefined)
      setOpen((old) => new Set([...old, level]));
    requestAnimationFrame(() => {
      const target =
        editorRef.current?.querySelector<HTMLElement>(
          `[data-flow-path="${CSS.escape(path)}"]`,
        ) ??
        (level !== null && level !== undefined
          ? editorRef.current?.querySelector<HTMLElement>(
              `[data-flow-level="${level}"]`,
            )
          : null);
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target?.focus?.();
    });
  }

  async function save(): Promise<void> {
    if (!draft || !typeKey) return;
    setTried(true);
    const first = Object.keys(problems)[0];
    if (first) {
      focusPath(first);
      return;
    }
    setFailure(null);
    setServerPath(null);
    const definition = toDefinition(draft.definition);
    try {
      if (creating) {
        const response = await submission.run(
          { type: typeKey, title: draft.title.trim(), definition },
          (key, signal, json) =>
            api.request<{ data: { id: string } }>({
              path: 'approvals/flows',
              method: 'POST',
              json,
              headers: { 'Idempotency-Key': key },
              signal,
            }),
        );
        if (!response) return;
        setSaved(JSON.stringify(draft));
        toaster.show({
          type: 'success',
          title: t('process.admin.flow.created'),
        });
        outlet?.reload?.();
        void navigate(
          {
            pathname: `${owner}/${encodeURIComponent(response.data.id)}`,
            search: `?type=${encodeURIComponent(typeKey)}`,
          },
          { replace: true },
        );
        return;
      }
      const updated = await submission.run(
        {
          path: `approvals/flows/${encodeURIComponent(flowId)}`,
          json: {
            title: draft.title.trim(),
            definition,
            expectedVersion: detail!.version,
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
      if (!updated) return;
      setSaved(JSON.stringify(draft));
      toaster.show({ type: 'success', title: t('process.admin.flow.saved') });
      flow.reload();
      outlet?.reload?.();
    } catch (error) {
      settleSubmission(submission, error);
      const refusal = refusalOf(error);
      const conflict = refusal.reason === 'FLOW_CONFLICT';
      setFailure({
        key: isPendingSubmission(error)
          ? PENDING_SUBMISSION_MESSAGE
          : (refusal.key ?? 'process.admin.flow.failed'),
        conflict,
      });
      const at = pathOf(refusal.field);
      if (refusal.reason === 'FLOW_INVALID' && at) {
        setServerPath(at.path);
        focusPath(at.path);
      }
    }
  }

  const loadError =
    (!creating && flow.error && !detail) ||
    (viewing !== null && version.error && !version.data);
  const loading = !draft || (!creating && !detail) || types.loading;

  return (
    <RouteChildPage>
      <PageContainer className='pb-28'>
        <BackButton to={listLevel.to}>
          {t('process.admin.tabs.flows')}
        </BackButton>
        <PageHeader
          icon={GitBranch}
          tone='violet'
          title={pageTitle}
          description={
            typeKey
              ? t(
                  creating
                    ? 'process.admin.flow.forType'
                    : 'process.admin.flow.subtitle',
                  {
                    type: typeTitle
                      ? t(typeTitle, { defaultValue: typeKey })
                      : typeKey,
                    version: detail?.version ?? 1,
                  },
                )
              : undefined
          }
          actions={
            detail ? (
              <div className='flex flex-wrap items-center gap-2'>
                {detail.isDefault ? (
                  <StatusBadge tone='info'>
                    {t('process.admin.flows.default')}
                  </StatusBadge>
                ) : null}
                <StatusBadge tone={detail.active ? 'success' : 'neutral'}>
                  {t(
                    detail.active
                      ? 'process.admin.flows.active'
                      : 'process.admin.flows.inactive',
                  )}
                </StatusBadge>
                {dirty && !readOnly ? (
                  <StatusBadge tone='warning'>
                    {t('process.admin.flow.unsaved')}
                  </StatusBadge>
                ) : null}
              </div>
            ) : undefined
          }
        />
        {loadError ? (
          <SettingsError
            error={flow.error ?? version.error}
            retry={viewing !== null ? version.reload : flow.reload}
          />
        ) : loading ? (
          <div className='grid gap-3' aria-busy='true'>
            <Skeleton className='h-28 w-full' />
            <Skeleton className='h-40 w-full' />
          </div>
        ) : (
          <div
            className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,22rem)] lg:items-start'
            ref={editorRef}
          >
            <div className='grid min-w-0 gap-4'>
              {viewing !== null ? (
                <Alert>
                  <Eye aria-hidden />
                  <AlertDescription className='flex flex-wrap items-center gap-3'>
                    <span className='min-w-0 flex-1'>
                      {t('process.admin.flow.viewingVersion', {
                        version: viewing,
                      })}
                    </span>
                    <Button
                      variant='outline'
                      size='sm'
                      className='pointer-coarse:min-h-11'
                      onClick={() =>
                        void navigate({
                          pathname: self,
                          search: `?type=${encodeURIComponent(typeKey ?? '')}`,
                        })
                      }
                    >
                      {t('process.admin.flow.backToCurrent')}
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : !canEdit ? (
                <Alert>
                  <Eye aria-hidden />
                  <AlertDescription>
                    {t('process.admin.flow.readOnly')}
                  </AlertDescription>
                </Alert>
              ) : null}
              {failure ? (
                <Alert variant='destructive' role='alert'>
                  <AlertDescription className='flex flex-wrap items-center gap-3'>
                    <span className='min-w-0 flex-1'>
                      {t(failure.key)}
                      {serverPath
                        ? ` ${t('process.admin.flow.problemAt', { place: placeOf(serverPath, t) })}`
                        : ''}
                    </span>
                    {failure.conflict ? (
                      <Button
                        variant='outline'
                        size='sm'
                        className='pointer-coarse:min-h-11'
                        onClick={() => {
                          setFailure(null);
                          setDraft(null);
                          flow.reload();
                        }}
                      >
                        <RotateCcw aria-hidden />
                        {t('process.admin.flow.reload')}
                      </Button>
                    ) : null}
                  </AlertDescription>
                </Alert>
              ) : null}

              <section className='grid gap-4 rounded-lg border bg-card p-4'>
                <FieldRow
                  label={t('process.admin.flow.name')}
                  htmlFor='flow-title'
                  error={problem('title')}
                >
                  <Input
                    id='flow-title'
                    value={draft.title}
                    disabled={readOnly}
                    maxLength={200}
                    aria-invalid={Boolean(problem('title')) || undefined}
                    data-flow-path='title'
                    onChange={(event) => update({ title: event.target.value })}
                    className='pointer-coarse:min-h-11'
                  />
                </FieldRow>
                <fieldset className='grid gap-2'>
                  <legend className='mb-1 text-sm font-semibold'>
                    {t('process.admin.flow.appliesWhen')}
                  </legend>
                  {isDefault ? (
                    <p className='text-sm text-muted-foreground'>
                      {t('process.admin.flows.defaultWhen')}
                    </p>
                  ) : (
                    <ConditionsEditor
                      conditions={draft.definition.conditions}
                      onChange={(conditions) =>
                        update({
                          definition: { ...draft.definition, conditions },
                        })
                      }
                      context={context}
                      path='conditions'
                      emptyText={t('process.admin.flow.condition.always')}
                    />
                  )}
                </fieldset>
              </section>

              <section aria-labelledby='flow-levels' className='grid gap-2'>
                <h2 id='flow-levels' className='text-sm font-semibold'>
                  {t('process.admin.flow.levels')}
                </h2>
                {draft.definition.levels.length === 0 ? (
                  <p className='rounded-lg border border-dashed p-4 text-sm text-muted-foreground'>
                    {t('process.admin.flow.noLevels')}
                  </p>
                ) : null}
                {draft.definition.levels.map((level, index) => (
                  <div key={level.key} className='grid gap-2'>
                    {index > 0 && !readOnly ? (
                      <AddBetween onAdd={() => addLevel(index)} index={index} />
                    ) : null}
                    <LevelCard
                      level={level}
                      index={index}
                      count={draft.definition.levels.length}
                      open={open.has(index)}
                      onToggle={() =>
                        setOpen((old) => {
                          const next = new Set(old);
                          if (next.has(index)) next.delete(index);
                          else next.add(index);
                          return next;
                        })
                      }
                      onChange={(next) =>
                        setLevels(
                          replaceAt(draft.definition.levels, index, next),
                        )
                      }
                      onMove={(by) => {
                        setLevels(move(draft.definition.levels, index, by));
                        setOpen(
                          (old) =>
                            new Set(
                              [...old].map((item) =>
                                item === index
                                  ? index + by
                                  : item === index + by
                                    ? index
                                    : item,
                              ),
                            ),
                        );
                      }}
                      onRemove={() => {
                        setLevels(removeAt(draft.definition.levels, index));
                        setOpen(
                          (old) =>
                            new Set(
                              [...old]
                                .filter((item) => item !== index)
                                .map((item) =>
                                  item > index ? item - 1 : item,
                                ),
                            ),
                        );
                      }}
                      context={context}
                      summary={level.groups
                        .map((group) =>
                          groupSentence(group, fields, t, sentenceNames),
                        )
                        .join(' ')}
                    />
                  </div>
                ))}
                {!readOnly && draft.definition.levels.length < 20 ? (
                  <Button
                    type='button'
                    variant='outline'
                    className='justify-self-start pointer-coarse:min-h-11'
                    onClick={() => addLevel(draft.definition.levels.length)}
                  >
                    <Plus aria-hidden />
                    {t('process.admin.flow.level.add')}
                  </Button>
                ) : null}
              </section>
            </div>

            <aside className='grid min-w-0 gap-4 lg:sticky lg:top-4'>
              <Preview
                draft={draft}
                fields={fields}
                names={sentenceNames}
                isDefault={isDefault}
                locale={i18n.language}
              />
              {detail && detail.versions.length ? (
                <section className='grid gap-2 rounded-lg border bg-card p-4'>
                  <h2 className='flex items-center gap-2 text-sm font-semibold'>
                    <IconTile icon={History} tone='slate' size={24} />
                    {t('process.admin.flow.versions')}
                  </h2>
                  <ChoiceSelect
                    ariaLabel={t('process.admin.flow.openVersion')}
                    value={String(viewing ?? detail.version)}
                    onChange={(value) => {
                      const number = Number(value);
                      void navigate({
                        pathname: self,
                        search: `?type=${encodeURIComponent(detail.type)}${number === detail.version ? '' : `&version=${number}`}`,
                      });
                    }}
                    options={detail.versions.map((item) => ({
                      value: String(item.version),
                      label: t(
                        item.version === detail.version
                          ? 'process.admin.flow.versionCurrent'
                          : 'process.admin.flow.versionN',
                        {
                          version: item.version,
                          when: new Date(item.savedAt).toLocaleString(
                            i18n.language,
                            { dateStyle: 'medium', timeStyle: 'short' },
                          ),
                        },
                      ),
                    }))}
                  />
                  {detail.used ? (
                    <p className='text-sm text-muted-foreground'>
                      {t('process.admin.flow.usedHint')}
                    </p>
                  ) : null}
                </section>
              ) : null}
            </aside>
          </div>
        )}
      </PageContainer>
      {!readOnly && draft && !loading ? (
        <div className='sticky bottom-0 z-10 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-6 md:px-8'>
          <div className='flex flex-wrap items-center justify-end gap-2'>
            <span className='me-auto text-sm text-muted-foreground max-sm:hidden'>
              {dirty
                ? t('process.admin.flow.unsavedHint')
                : t('process.admin.flow.savedHint')}
            </span>
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              disabled={busy}
              onClick={() => void navigate(listLevel.to)}
            >
              {t('approval.decide.cancel')}
            </Button>
            <PendingButton
              className='pointer-coarse:min-h-11'
              busy={busy}
              onClick={() => void save()}
            >
              {t(
                creating
                  ? 'process.admin.flow.create'
                  : 'process.admin.flow.save',
              )}
            </PendingButton>
          </div>
        </div>
      ) : null}
    </RouteChildPage>
  );
}

function AddBetween({
  onAdd,
  index,
}: {
  readonly onAdd: () => void;
  readonly index: number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex items-center gap-2'>
      <span aria-hidden className='h-px flex-1 bg-border' />
      <Button
        type='button'
        variant='ghost'
        size='sm'
        className='text-muted-foreground pointer-coarse:min-h-11'
        onClick={onAdd}
        aria-label={t('process.admin.flow.level.addBefore', {
          index: index + 1,
        })}
      >
        <Plus aria-hidden />
        {t('process.admin.flow.level.addHere')}
      </Button>
      <span aria-hidden className='h-px flex-1 bg-border' />
    </div>
  );
}

/** Where a server path points, in words: "Cấp 2, nhóm 1". */
function placeOf(
  path: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const level = /levels\.(\d+)/u.exec(path);
  const group = /groups\.(\d+)/u.exec(path);
  if (!level) return t('process.admin.flow.place.flow');
  return group
    ? t('process.admin.flow.place.group', {
        level: Number(level[1]) + 1,
        group: Number(group[1]) + 1,
      })
    : t('process.admin.flow.place.level', { level: Number(level[1]) + 1 });
}

/** The flow in words, level by level: what a submitter's document will go through. */
function Preview({
  draft,
  fields,
  names,
  isDefault,
  locale,
}: {
  readonly draft: Draft;
  readonly fields: readonly FlowField[];
  readonly names: FlowNames;
  readonly isDefault: boolean;
  readonly locale: string;
}): ReactElement {
  const { t } = useTranslation();
  const levels = draft.definition.levels;
  return (
    <section
      className='grid gap-3 rounded-lg border bg-card p-4'
      aria-labelledby='flow-preview'
    >
      <h2
        id='flow-preview'
        className='flex items-center gap-2 text-sm font-semibold'
      >
        <IconTile icon={Eye} tone='lime' size={24} />
        {t('process.admin.flow.preview')}
      </h2>
      <p className='text-sm text-muted-foreground'>
        {isDefault
          ? t('process.admin.flows.defaultWhen')
          : t('process.admin.flow.previewWhen', {
              when: conditionsSentence(
                draft.definition.conditions,
                fields,
                t,
                names,
                locale,
                t('process.admin.flow.condition.alwaysLower'),
              ),
            })}
      </p>
      {levels.length === 0 ? (
        <p className='text-sm'>{t('process.admin.flow.previewNoLevels')}</p>
      ) : (
        <ol className='grid gap-3'>
          {levels.map((level, index) => (
            <li
              key={level.key}
              className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1'
            >
              <span
                aria-hidden
                className='row-span-2 grid size-6 place-items-center rounded-sm bg-tone-lime-surface text-xs font-semibold text-tone-lime-foreground tabular-nums'
              >
                {index + 1}
              </span>
              <span className='text-sm font-medium break-words'>
                {level.title ||
                  t('process.admin.flow.level.untitled', { index: index + 1 })}
              </span>
              <span className='grid gap-1 text-sm text-muted-foreground'>
                {level.conditions.length ? (
                  <span>
                    {t('process.admin.flow.previewLevelWhen', {
                      when: conditionsSentence(
                        level.conditions,
                        fields,
                        t,
                        names,
                        locale,
                        '',
                      ),
                    })}
                  </span>
                ) : null}
                {level.groups.map((group, groupIndex) => (
                  // Groups have no id of their own; the preview is read-only text.
                  // eslint-disable-next-line @eslint-react/no-array-index-key
                  <span key={groupIndex} className='break-words'>
                    {groupSentence(group, fields, t, names)}
                  </span>
                ))}
                {level.dueAfterHours ? (
                  <span>
                    {t('process.admin.flow.previewDue', {
                      hours: level.dueAfterHours,
                      action: t(
                        `process.admin.flow.level.overdue.${level.onOverdue}`,
                      ),
                    })}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
