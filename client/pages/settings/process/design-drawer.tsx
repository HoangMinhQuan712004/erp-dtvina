import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronRight,
  History,
  MoreHorizontal,
  Network,
  SlidersHorizontal,
  Workflow,
} from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
  useResolvedPath,
} from 'react-router';

import { refusalOf } from '#components/approval/model';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { IconTile } from '#components/icon-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Label } from '#components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { ConfirmAction, SettingsError } from '../shared.js';
import {
  PROCESS_TONE,
  useProcessCan,
  typePath,
  useProcessType,
  type ProcessTypeDetail,
} from './data.js';
import type { DefinitionOutlet } from './design-outlet.js';
import {
  useFollowing,
  useStepStats,
  useSuggestions,
  useValueCounts,
  type ApproverPreview,
  type Impact,
  type SampleDocument,
} from './design-api.js';
import { computeIssues } from './design-issues.js';
import {
  draftDirty,
  draftFromFlows,
  draftPayload,
  firstStep,
  laneChanged,
  laneThreshold,
  mergeChoiceLanes,
  modeOf,
  moveChoice,
  newCase,
  orderLanes,
  removeLane,
  replaceLane,
  splitBy,
  stepChanged,
  type Draft,
  type IssueFix,
  type Lane,
} from './design-model.js';
import { useSaveDraft } from './design-save.js';
import { Distribution, SplitRow, ThresholdBar } from './design-split.js';
import { stepLabel } from './design-step-model.js';
import { Templates } from './design-templates.js';
import { LaneTree, type LaneActions } from './design-tree.js';
import { TryPanel } from './design-try.js';
import { EMPTY_TRIAL, type Trial } from './design-try-model.js';
import { useApproverEnv } from './approver-model.js';
import { typeLook } from './design-icons.js';
import {
  conditionsSentence,
  isDateField,
  toDefinition,
  type FlowListItem,
} from './flow-model.js';
import { useFlowPatch } from './flow-patch.js';

/**
 * The flow of one document type, in a drawer over the list (storage/ui-workflow/vong-3/quy-trinh-danh-so, v6): who
 * approves by case, as a tree of lanes the person edits where they read it, tried on a sample document or on the last 30
 * days, and saved once with its effect on what runs today. The server keeps the lanes as separate flows; this screen
 * keeps them as one draft (`design-model.ts`) and `design-save.ts` writes the difference.
 */
export default function ProcessDesignDrawer(): ReactElement {
  const { t } = useTranslation();
  const { type = '' } = useParams();
  const location = useLocation();
  const self = useResolvedPath('.').pathname;
  const closeTo = {
    pathname: self.replace(/\/[^/]+\/?$/u, '') || '/',
    search: location.search,
  };
  const detail = useProcessType(type);
  const flowsData = useListData<{ data: readonly FlowListItem[] }>(
    `approvals/flows?type=${encodeURIComponent(type)}`,
    { keepPreviousData: true },
  );
  const env = useApproverEnv(type);
  const data = detail.data?.data;
  const flows = flowsData.data?.data;
  const reload = () => {
    detail.reload();
    flowsData.reload();
  };
  if (detail.error && !data)
    return (
      <Frame closeTo={closeTo} title={t('process.admin.definition.title')}>
        <SettingsError error={detail.error} retry={detail.reload} />
      </Frame>
    );
  if (!data || !flows || !env.loaded)
    return (
      <Frame closeTo={closeTo} title={t('process.admin.definition.title')}>
        <div className='grid gap-3' aria-busy='true'>
          <Skeleton className='h-14 w-full' />
          <Skeleton className='h-24 w-full' />
          <Skeleton className='h-64 w-full' />
        </div>
      </Frame>
    );
  const version = flows
    .map((flow) => `${flow.id}.${flow.version}.${flow.active}`)
    .join(',');
  return (
    <Editor
      key={`${data.type}:${version}`}
      detail={data}
      flows={flows}
      env={env}
      reload={reload}
      closeTo={closeTo}
      self={self}
    />
  );
}

function Frame({
  closeTo,
  title,
  children,
  footer,
  dirty,
}: {
  readonly closeTo: { pathname: string; search: string };
  readonly title: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly dirty?: boolean;
}): ReactElement {
  return (
    <RouteDrawer
      title={title}
      closeTo={closeTo}
      className={DRAWER_WIDTH.processDefinition}
      resizeKey='process.design'
      bare
      footer={footer}
      dirty={dirty}
    >
      <div className='grid min-w-0 gap-4 p-4 sm:p-5'>{children}</div>
    </RouteDrawer>
  );
}

type Env = ReturnType<typeof useApproverEnv>;

function Editor({
  detail,
  flows,
  env,
  reload,
  closeTo,
  self,
}: {
  readonly detail: ProcessTypeDetail;
  readonly flows: readonly FlowListItem[];
  readonly env: Env;
  readonly reload: () => void;
  readonly closeTo: { pathname: string; search: string };
  readonly self: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const api = useApiClient();
  const patch = useFlowPatch();
  const save = useSaveDraft(detail.type);
  const canFlows = useProcessCan('approvalFlows');
  const canParameters = useProcessCan('parameters');
  const type = detail.type;
  const title = t(detail.title, { defaultValue: detail.type });
  const needsApproval = flows.some(
    (flow) => flow.active && flow.levelCount > 0,
  );
  const initial = useMemo(
    () => draftFromFlows(flows, env.fields),
    [flows, env.fields],
  );
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const [custom, setCustom] = useState(initial.custom);
  const [edits, setEdits] = useState<Partial<Trial>>({});
  const [editedField, setEditedField] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [openStep, setOpenStep] = useState<{
    laneKey: string;
    index: number;
  } | null>(null);
  const [undo, setUndo] = useState<{ text: string; draft: Draft } | null>(null);
  const [allHints, setAllHints] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const [offError, setOffError] = useState<string | null>(null);
  const [footerHost, setFooterHost] = useState<HTMLElement | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(
    !needsApproval && flows.length === 0,
  );

  const saved = useMemo(
    () => new Map(flows.map((flow) => [flow.id, flow])),
    [flows],
  );
  // Changing only the field the lanes split by is a change too, even while the lanes are the saved ones.
  const dirty = draftDirty(draft, flows) || draft.field !== initial.draft.field;
  const mode = modeOf(draft, env.fields, custom);
  const field = env.fields.find((item) => item.name === draft.field);
  const names = env.sentenceNames;
  const sentence = useCallback(
    (lane: Lane): string =>
      lane.isDefault
        ? t('quyTrinh7.lane.rest')
        : conditionsSentence(
            lane.conditions,
            env.fields,
            t,
            names,
            i18n.language,
            t('quyTrinh7.lane.always'),
          ),
    [env.fields, i18n.language, names, t],
  );
  const label = useCallback(
    (lane: Lane): string => {
      // A threshold lane shows its limit in the box beside its name, so a title that only repeats it is no name.
      const repeats =
        mode === 'scale' &&
        field !== undefined &&
        lane.name.includes(t(field.title, { defaultValue: field.name }));
      // The name the server gives the default flow when it is made is no name the person chose.
      const machine =
        lane.isDefault &&
        /^(Luồng mặc định|Default flow|默认流程)$/u.test(lane.name.trim());
      if (lane.name.trim() && !repeats && !machine) return lane.name.trim();
      // A yes/no lane is "Có" or "Không".
      if (mode === 'yesno' && !lane.isDefault) {
        const [only] = lane.conditions;
        if (only?.op === 'eq' && only.value === 'true')
          return t('quyTrinh7.try.yes');
        if (only?.op === 'eq' && only.value === 'false')
          return t('quyTrinh7.try.no');
      }
      // A threshold lane reads as its limit: "Tổng thanh toán từ 500 triệu".
      const limit =
        mode === 'scale' && field && !isDateField(field) && !lane.isDefault
          ? Number(laneThreshold(lane, field.name))
          : Number.NaN;
      if (Number.isFinite(limit) && (!lane.name.trim() || repeats))
        return `${t('quyTrinh7.lane.from', {
          field: t(field!.title, { defaultValue: field!.name }),
        })} ${limit.toLocaleString(i18n.language, { notation: 'compact', compactDisplay: 'long' })}`;
      if (lane.isDefault)
        return t(
          draft.lanes.length > 1
            ? 'quyTrinh7.lane.remaining'
            : 'quyTrinh7.lane.all',
        );
      return t('quyTrinh7.lane.n', {
        n: draft.lanes.filter((item) => !item.isDefault).indexOf(lane) + 1,
      });
    },
    [draft.lanes, field, i18n.language, mode, t],
  );
  const titleOf = (lane: Lane): string =>
    lane.name.trim() ||
    (lane.isDefault ? t('quyTrinh7.lane.rest') : sentence(lane));
  const stepName = (level: Lane['levels'][number]): string =>
    stepLabel(level, env, t);

  // "Thử luồng" starts from the newest document: its submitter and what it holds in the field the flow splits by, so the
  // steps name real people from the first look. The person changes either one, or picks another document.
  const newest = useListData<{ data: readonly SampleDocument[] }>(
    `${typePath(type)}/sampleDocuments?limit=1`,
    { keepPreviousData: true },
  );
  const sample = newest.data?.data[0];
  const held = draft.field ? sample?.values?.[draft.field] : undefined;
  const trial: Trial = {
    ...EMPTY_TRIAL,
    submitter:
      sample?.createdById && sample.createdByName
        ? { id: sample.createdById, name: sample.createdByName }
        : null,
    value:
      held === undefined ? '' : typeof held === 'boolean' ? String(held) : held,
    ...edits,
    // A value typed for another field says nothing about this one.
    ...(edits.value !== undefined && editedField !== draft.field
      ? {
          value:
            held === undefined
              ? ''
              : typeof held === 'boolean'
                ? String(held)
                : held,
        }
      : {}),
  };

  const counts = useValueCounts(
    type,
    draft.field && mode !== 'generic' ? draft.field : null,
  );
  const stats = useStepStats(type);
  const suggestions = useSuggestions(type, true);
  const payload = useMemo(
    () => draftPayload(draft, titleOf),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, t],
  );
  const impact = useFollowing<Impact>(
    `process/types/${encodeURIComponent(type)}/impact`,
    needsApproval || draft.lanes.some((lane) => lane.levels.length)
      ? { flows: payload }
      : null,
  );
  const body: Record<string, unknown> | null =
    trial.view === 'one' && draft.lanes.some((lane) => lane.levels.length)
      ? {
          flows: payload,
          ...(trial.documentId ? { documentId: trial.documentId } : {}),
          ...(trial.submitter ? { submitterId: trial.submitter.id } : {}),
          ...(trial.documentId
            ? {}
            : {
                values:
                  draft.field && trial.value !== ''
                    ? { [draft.field]: trial.value }
                    : {},
              }),
        }
      : null;
  const preview = useFollowing<ApproverPreview>(
    `process/types/${encodeURIComponent(type)}/resolve`,
    body,
  );
  const allIssues = useMemo(
    () =>
      computeIssues({
        draft,
        mode,
        preview: trial.view === 'one' ? preview.data : undefined,
        stats: stats.data?.data,
        label,
        stepName,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, mode, preview.data, stats.data, trial.view, label],
  );
  const issues = allHints ? allIssues : allIssues.slice(0, 3);

  const lanesCount = new Map(
    (impact.data?.lanes ?? []).map((lane) => [lane.key, lane.count]),
  );
  const total = impact.data?.total ?? 0;
  const percent = (count: number): string =>
    total ? `${Math.round((count / total) * 100)}%` : '';

  const edit = (next: Draft, text?: string): void => {
    if (text) setUndo({ text, draft });
    else setUndo(null);
    setDraft(next);
  };
  const setLevels = (laneKey: string, levels: Lane['levels']): void =>
    edit(
      replaceLane(draft, laneKey, {
        levels: levels.map((level, index) => ({
          ...level,
          key: level.key || `L${index}`,
        })),
      }),
    );

  const actions: LaneActions = {
    rename: (key, name) => edit(replaceLane(draft, key, { name })),
    setConditions: (key, conditions) => {
      const lane = draft.lanes.find((item) => item.key === key);
      // A name the machine wrote follows the condition; a name the person typed stays.
      const auto = lane && (!lane.name.trim() || lane.name === sentence(lane));
      const next = replaceLane(draft, key, {
        conditions,
        ...(auto ? { name: '' } : {}),
      });
      edit(orderLanes(next, mode));
    },
    setLevels,
    moveValue: (value, to) => {
      if (draft.field) edit(moveChoice(draft, draft.field, value, to));
      setSelected(null);
    },
    move: (key, by) => {
      const cases = draft.lanes.filter((lane) => !lane.isDefault);
      const index = cases.findIndex((lane) => lane.key === key);
      const target = index + by;
      if (index < 0 || target < 0 || target >= cases.length) return;
      const next = [...cases];
      [next[index], next[target]] = [next[target], next[index]];
      edit({
        ...draft,
        lanes: [...next, ...draft.lanes.filter((lane) => lane.isDefault)],
      });
    },
    remove: (key) => edit(removeLane(draft, key), t('quyTrinh7.undoRemoved')),
    revert: (key) => {
      const lane = draft.lanes.find((item) => item.key === key);
      const was = lane?.id ? saved.get(lane.id) : undefined;
      if (!lane || !was) return;
      edit(
        orderLanes(
          replaceLane(draft, key, {
            name: was.title,
            conditions: was.definition.conditions,
            levels: was.definition.levels,
          }),
          mode,
        ),
      );
    },
    fix: (fix: IssueFix) => applyFix(fix),
  };

  function applyFix(fix: IssueFix): void {
    switch (fix.code) {
      case 'removeLane':
        edit(removeLane(draft, fix.laneKey), t('quyTrinh7.undoRemoved'));
        break;
      case 'mergeLanes':
        if (draft.field && fix.other)
          edit(
            mergeChoiceLanes(draft, draft.field, fix.laneKey, fix.other),
            t('quyTrinh7.undoMerged'),
          );
        break;
      case 'mergeSteps': {
        const lane = draft.lanes.find((item) => item.key === fix.laneKey);
        if (!lane || fix.index === undefined) break;
        edit(
          replaceLane(draft, lane.key, {
            levels: lane.levels.filter((_, index) => index !== fix.index! + 1),
          }),
          t('quyTrinh7.undoMerged'),
        );
        break;
      }
      case 'setDeadline': {
        const lane = draft.lanes.find((item) => item.key === fix.laneKey);
        if (!lane || fix.index === undefined || !fix.days) break;
        edit(
          replaceLane(draft, lane.key, {
            levels: lane.levels.map((level, index) =>
              index === fix.index
                ? { ...level, dueAfterHours: fix.days! * 24 }
                : level,
            ),
          }),
          t('quyTrinh7.undoDeadline'),
        );
        break;
      }
      case 'addApprover':
      case 'openStep':
        if (fix.index !== undefined)
          setOpenStep({ laneKey: fix.laneKey, index: fix.index });
        break;
      default:
        break;
    }
  }

  function addLane(): void {
    if (!draft.field || !mode) return;
    const max = counts.data?.data.max;
    const dates = field?.kind === 'date' || field?.kind === 'datetime';
    const half = max ? Math.round(max / 2) : 0;
    const unit = 10 ** Math.max(0, String(half).length - 1);
    const threshold = dates
      ? new Date().toISOString().slice(0, 10)
      : half > 0
        ? Math.max(1, Math.round(half / unit) * unit)
        : 1_000_000;
    const lane = newCase(draft, mode, draft.field, { threshold });
    edit(orderLanes({ ...draft, lanes: [lane, ...draft.lanes] }, mode));
    if (mode === 'generic') setCustom(true);
  }

  /** Choice field, one lane for everything: the values that hold the most documents each get a lane of their own. */
  const topValues = (counts.data?.data.values ?? [])
    .filter((item) => item.count > 0 && item.value)
    .slice(0, 3);
  const suggestLanes =
    mode === 'choice' &&
    draft.field &&
    draft.lanes.every((lane) => lane.isDefault) &&
    topValues.length >= 2
      ? () => {
          let next = draft;
          for (const item of topValues)
            next = {
              ...next,
              lanes: [
                newCase(next, 'choice', draft.field!, { values: [item.value] }),
                ...next.lanes,
              ],
            };
          edit(orderLanes(next, mode), t('quyTrinh7.undoSplit'));
        }
      : null;

  function split(name: string | null): void {
    const next = env.fields.find((item) => item.name === name) ?? null;
    setCustom(false);
    edit(splitBy(draft, next), t('quyTrinh7.undoSplit'));
  }

  async function saveFlow(): Promise<void> {
    setSaving(true);
    setFailure(null);
    try {
      await save(draft, flows, titleOf);
      toaster.show({ type: 'success', title: t('quyTrinh7.saved') });
      reload();
    } catch (error) {
      setFailure(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
      reload();
    } finally {
      setSaving(false);
    }
  }

  async function turnOff(): Promise<void> {
    setBusy(true);
    setOffError(null);
    try {
      // Without approval every document is confirmed at once: the default flow loses its steps and the cases are paused.
      for (const flow of flows) {
        if (flow.isDefault && flow.levelCount > 0)
          await patch(flow, {
            title: flow.title,
            definition: toDefinition({ ...flow.definition, levels: [] }),
          });
        else if (!flow.isDefault && flow.active)
          await patch(flow, { active: false });
      }
      toaster.show({ type: 'success', title: t('quyTrinh5.off.done') });
      setTurningOff(false);
      reload();
    } catch (error) {
      setOffError(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
      reload();
    } finally {
      setBusy(false);
    }
  }

  /** Approval on: the first step is the head of the submitter's unit; the drawer shows the flow to change it. */
  async function turnOn(): Promise<void> {
    setBusy(true);
    try {
      let flow: FlowListItem | undefined = flows.find((item) => item.isDefault);
      if (!flow) {
        const created = await api.request<{ data: { id: string } }>({
          path: `approvals/types/${encodeURIComponent(type)}/defaultFlow`,
          method: 'POST',
        });
        flow = (
          await api.request<{ data: FlowListItem }>({
            path: `approvals/flows/${encodeURIComponent(created.data.id)}`,
          })
        ).data;
      }
      if (flow.definition.levels.length === 0) {
        const level = firstStep(t('quyTrinh5.approver.head1'));
        await patch(flow, {
          title: flow.title,
          definition: toDefinition({
            conditions: flow.definition.conditions,
            levels: [level],
          }),
        });
      }
      setTemplatesOpen(false);
      reload();
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(refusalOf(error).key ?? 'quyTrinh6.turnOnFailed'),
      });
      reload();
    } finally {
      setBusy(false);
    }
  }

  /** A template or a copy was chosen: its lanes become the draft and are saved at once. */
  async function adoptLanes(next: Draft): Promise<void> {
    setSaving(true);
    setFailure(null);
    try {
      await save(
        next,
        flows,
        (lane) =>
          lane.name.trim() ||
          (lane.isDefault ? t('quyTrinh7.lane.rest') : sentenceOf(lane, next)),
      );
      toaster.show({ type: 'success', title: t('quyTrinh7.saved') });
      setTemplatesOpen(false);
      reload();
    } catch (error) {
      setFailure(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
      reload();
    } finally {
      setSaving(false);
    }
  }
  const sentenceOf = (lane: Lane, _draft: Draft): string => sentence(lane);

  const endLabel = t(
    detail.subsystem === 'accounting'
      ? 'quyTrinh5.chain.endPosted'
      : 'quyTrinh5.chain.endApproved',
  );
  const changes = impact.data?.changes ?? null;
  const footer =
    needsApproval && canFlows ? (
      <Footer
        dirty={dirty}
        waiting={detail.stats?.waitingCount ?? 0}
        changes={changes}
        examples={impact.data?.examples ?? []}
        pending={impact.pending}
        saving={saving}
        failure={failure}
        blocking={allIssues.some((issue) => /^(empty|shadow):/u.test(issue.id))}
        onCancel={() => {
          setDraft(initial.draft);
          setCustom(initial.custom);
          setUndo(null);
        }}
        onSave={() => void saveFlow()}
        undo={undo}
        onUndo={() => {
          if (undo) setDraft(undo.draft);
          setUndo(null);
        }}
      />
    ) : !needsApproval && templatesOpen && canFlows ? (
      <div ref={setFooterHost} />
    ) : undefined;

  const outlet: DefinitionOutlet = {
    detail,
    flows,
    reload,
    closeTo: { pathname: self, search: '' },
  };

  return (
    <Frame closeTo={closeTo} title={title} dirty={dirty} footer={footer}>
      <Head
        title={title}
        subsystem={t(`docs.subsystems.${detail.subsystem}`, {
          defaultValue: detail.subsystem,
        })}
        subsystemKey={detail.subsystem}
        type={type}
        needsApproval={needsApproval}
        canFlows={canFlows}
        canParameters={canParameters && detail.parameters.length > 0}
        busy={busy}
        onOn={() => void turnOn()}
        onOff={() => {
          setOffError(null);
          setTurningOff(true);
        }}
      />
      {needsApproval ? (
        <>
          <Tiles detail={detail} />
          <TryPanel
            type={type}
            trial={trial}
            onTrial={(change) => {
              setEdits((old) => ({ ...old, ...change }));
              if ('value' in change) setEditedField(draft.field);
            }}
            field={field}
            mode={mode}
            learn={env.names.learnUsers}
          />
          <section
            className='grid min-w-0 gap-3 rounded-lg border bg-card p-3'
            aria-label={t('quyTrinh7.split.label')}
          >
            <SplitRow
              fields={env.fields}
              draft={draft}
              mode={mode}
              hints={allHints ? 0 : Math.max(0, allIssues.length - 3)}
              canEdit={canFlows}
              onSplit={split}
              onAdd={addLane}
              onHints={() => setAllHints(true)}
              onSuggest={suggestLanes}
            />
            {mode === 'scale' && field && !isDateField(field) ? (
              <ThresholdBar
                draft={draft}
                counts={counts.data?.data}
                canEdit={canFlows}
                formatter={(value) =>
                  value.toLocaleString(i18n.language, {
                    notation: 'compact',
                    compactDisplay: 'long',
                  })
                }
                chain={(key) =>
                  (draft.lanes.find((lane) => lane.key === key)?.levels ?? [])
                    .map(stepName)
                    .join(' › ')
                }
                onTitle={(key) => {
                  const lane = draft.lanes.find((item) => item.key === key);
                  return lane ? label(lane) : '';
                }}
                onThreshold={(key, value) =>
                  actions.setConditions(key, [
                    { field: draft.field!, op: 'gte', value },
                  ])
                }
              />
            ) : mode === 'scale' ? (
              <Distribution
                counts={counts.data?.data}
                draft={draft}
                formatter={(value) =>
                  new Date(value).toLocaleDateString(i18n.language)
                }
              />
            ) : mode === 'choice' && canFlows ? (
              <p className='text-sm text-muted-foreground'>
                {t('quyTrinh7.split.touchHint')}
              </p>
            ) : null}
          </section>
          <LaneTree
            draft={draft}
            mode={mode}
            field={field}
            env={env}
            typeKey={type}
            endLabel={endLabel}
            label={label}
            sentence={sentence}
            counts={lanesCount}
            total={total}
            preview={trial.view === 'one' ? preview.data : undefined}
            stats={stats.data?.data}
            view={trial.view}
            issues={issues}
            changed={(lane) => laneChanged(lane, saved)}
            stepChanged={(lane, index) => stepChanged(lane, index, saved)}
            valueCounts={counts.data?.data}
            selected={selected}
            onSelect={setSelected}
            actions={actions}
            canEdit={canFlows}
            openStep={openStep}
            onOpenStep={setOpenStep}
            percent={percent}
          />
        </>
      ) : templatesOpen && canFlows ? (
        <Templates
          type={type}
          env={env}
          suggestions={suggestions.data?.data}
          saving={saving}
          failure={failure}
          onUse={(next) => void adoptLanes(next)}
          onScratch={() => void turnOn()}
          canEdit={canFlows}
          endLabel={endLabel}
          footerHost={footerHost}
        />
      ) : (
        <p className='flex min-h-11 items-center gap-2 rounded-lg border bg-card px-4 text-sm'>
          <IconTile icon={Workflow} tone={PROCESS_TONE} size={24} />
          {t(
            detail.subsystem === 'accounting'
              ? 'quyTrinh6.offPosted'
              : 'quyTrinh6.offApproved',
          )}
        </p>
      )}
      <Outlet context={outlet} />
      <ConfirmAction
        open={turningOff}
        title={t('quyTrinh5.off.title', { type: title })}
        description={t('quyTrinh5.off.hint')}
        confirmLabel={t('quyTrinh5.off.action')}
        destructive
        busy={busy}
        error={offError}
        onCancel={() => setTurningOff(false)}
        onConfirm={() => void turnOff()}
      />
    </Frame>
  );
}

/** Tile, name, the "Cần duyệt" switch and the three ways out: the diagram, the parameters, the history of runs. */
function Head({
  title,
  subsystem,
  subsystemKey,
  type,
  needsApproval,
  canFlows,
  canParameters,
  busy,
  onOn,
  onOff,
}: {
  readonly title: string;
  readonly subsystem: string;
  readonly subsystemKey: string;
  readonly type: string;
  readonly needsApproval: boolean;
  readonly canFlows: boolean;
  readonly canParameters: boolean;
  readonly busy: boolean;
  readonly onOn: () => void;
  readonly onOff: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const controls = useDrawerHeadControls();
  const look = typeLook(subsystemKey);
  const runs = `../../runs?type=${encodeURIComponent(type)}`;
  return (
    <header className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 md:flex-nowrap'>
      {controls?.start}
      <IconTile icon={look.icon} tone={look.tone} size={40} />
      <div className='grid min-w-0 flex-1 basis-0 gap-0.5'>
        <h2 className='text-lg leading-tight font-semibold break-words'>
          {title}
        </h2>
        <span className='text-sm text-muted-foreground'>{subsystem}</span>
      </div>
      {canFlows ? (
        <div className='flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap max-md:order-last max-md:basis-full max-md:pl-13 pointer-coarse:min-h-11'>
          <Switch
            id='process-needs-approval'
            checked={needsApproval}
            disabled={busy}
            onCheckedChange={(checked) => (checked ? onOn() : onOff())}
          />
          <Label htmlFor='process-needs-approval'>
            {t('quyTrinh5.needsApproval')}
          </Label>
        </div>
      ) : null}
      <div className='flex shrink-0 items-center gap-2 max-xl:hidden'>
        {needsApproval ? (
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link to='diagram' />}
          >
            <Network aria-hidden />
            {t('quyTrinh7.diagram')}
          </Button>
        ) : null}
        {canParameters ? (
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link to='parameters' />}
          >
            <SlidersHorizontal aria-hidden />
            {t('quyTrinh5.parameters')}
          </Button>
        ) : null}
        <Button
          variant='outline'
          nativeButton={false}
          render={<Link to={runs} relative='path' />}
        >
          <History aria-hidden />
          {t('quyTrinh7.runs')}
        </Button>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant='outline'
              size='icon'
              className='shrink-0 xl:hidden pointer-coarse:size-11'
              aria-label={t('quyTrinh7.more')}
            />
          }
        >
          <MoreHorizontal aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-auto min-w-48'>
          {needsApproval ? (
            <DropdownMenuItem onClick={() => void navigate('diagram')}>
              <Network aria-hidden />
              {t('quyTrinh7.diagram')}
            </DropdownMenuItem>
          ) : null}
          {canParameters ? (
            <DropdownMenuItem onClick={() => void navigate('parameters')}>
              <SlidersHorizontal aria-hidden />
              {t('quyTrinh5.parameters')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onClick={() => void navigate(runs, { relative: 'path' })}
          >
            <History aria-hidden />
            {t('quyTrinh7.runs')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {controls?.end}
    </header>
  );
}

/** Three figures of the type over the last 30 days. */
function Tiles({
  detail,
}: {
  readonly detail: ProcessTypeDetail;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const stats = detail.stats;
  if (!stats) return null;
  const days =
    stats.averageApprovalSeconds30d === null
      ? null
      : Math.round((stats.averageApprovalSeconds30d / 86_400) * 10) / 10 ||
        null;
  const runs = `../../runs?type=${encodeURIComponent(detail.type)}`;
  const tile = (value: string, text: string): ReactElement => (
    <Link
      to={runs}
      relative='path'
      className='inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm whitespace-nowrap hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
    >
      <b className='text-16 font-semibold tabular-nums'>{value}</b>
      <span className='min-w-0 text-muted-foreground'>{text}</span>
      <ChevronRight
        aria-hidden
        className='size-4 shrink-0 text-muted-foreground'
      />
    </Link>
  );
  return (
    <div className='-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 md:flex-wrap md:overflow-visible'>
      {tile(
        stats.waitingCount.toLocaleString(i18n.language),
        t('quyTrinh7.tiles.waiting'),
      )}
      {tile(
        days === null ? '—' : t('quyTrinh7.tiles.days', { count: days }),
        t('quyTrinh7.tiles.average'),
      )}
      {tile(
        stats.returnedCount30d.toLocaleString(i18n.language),
        t('quyTrinh7.tiles.returned'),
      )}
    </div>
  );
}

/** What saving does: the figures of the change on the last 30 days, the documents it touches, and the two buttons. */
function Footer({
  dirty,
  waiting,
  changes,
  examples,
  pending,
  saving,
  failure,
  blocking,
  undo,
  onUndo,
  onCancel,
  onSave,
}: {
  readonly dirty: boolean;
  readonly waiting: number;
  readonly changes: Impact['changes'];
  readonly examples: Impact['examples'];
  readonly pending: boolean;
  readonly saving: boolean;
  readonly failure: string | null;
  readonly blocking: boolean;
  readonly undo: { text: string } | null;
  readonly onUndo: () => void;
  readonly onCancel: () => void;
  readonly onSave: () => void;
}): ReactElement {
  const { t } = useTranslation();
  let text: string;
  if (!dirty) text = t('quyTrinh7.footer.clean', { count: waiting });
  else if (!changes) text = t('quyTrinh7.footer.dirty');
  else if (changes.affected === 0) text = t('quyTrinh7.footer.noImpact');
  else
    text = [
      t('quyTrinh7.footer.impactHead'),
      changes.stepsAdded
        ? t('quyTrinh7.footer.added', { count: changes.stepsAdded })
        : null,
      changes.stepsRemoved
        ? t('quyTrinh7.footer.removed', { count: changes.stepsRemoved })
        : t('quyTrinh7.footer.noneRemoved'),
      changes.approverChanged
        ? t('quyTrinh7.footer.approver', { count: changes.approverChanged })
        : null,
    ]
      .filter(Boolean)
      .join(' ');
  return (
    <div className='flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2'>
      <p
        className={cn(
          'min-w-0 flex-1 basis-60 text-sm text-muted-foreground',
          pending && 'opacity-60',
        )}
        aria-live='polite'
      >
        {failure ?? text}{' '}
        {dirty && changes && changes.affected > 0 && examples.length ? (
          <Popover>
            <PopoverTrigger
              render={
                <button
                  type='button'
                  className='font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
                />
              }
            >
              {t('quyTrinh7.footer.see')}
            </PopoverTrigger>
            <PopoverContent
              align='start'
              className='max-h-80 w-[min(32rem,calc(100vw-2rem))] overflow-y-auto'
            >
              <ul className='grid gap-2'>
                {examples.map((item) => (
                  <li key={item.id} className='grid gap-0.5 text-sm'>
                    <b className='font-semibold'>{item.number ?? item.id}</b>
                    <span className='text-muted-foreground'>
                      {item.from.steps.join(' > ') ||
                        t('quyTrinh7.footer.noSteps')}
                      {' → '}
                      {item.to.steps.join(' > ') ||
                        t('quyTrinh7.footer.noSteps')}
                    </span>
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        ) : null}
        {undo ? (
          <>
            {' '}
            {undo.text}{' '}
            <button
              type='button'
              onClick={onUndo}
              className='font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
            >
              {t('quyTrinh7.undo')}
            </button>
          </>
        ) : null}
      </p>
      <div className='ml-auto flex shrink-0 items-center gap-2'>
        <Button
          type='button'
          variant='outline'
          disabled={!dirty || saving}
          onClick={onCancel}
        >
          {t('quyTrinh7.footer.cancel')}
        </Button>
        <Button
          type='button'
          disabled={!dirty || saving || blocking}
          onClick={onSave}
        >
          {t('quyTrinh7.footer.save')}
        </Button>
      </div>
    </div>
  );
}
