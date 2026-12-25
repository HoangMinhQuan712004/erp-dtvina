import {
  ApiClientError,
  usePageBreadcrumb,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  canSave,
  checkFlow,
  copyOfStep,
  insertCondition,
  insertParallel,
  insertStep,
  removeNode,
  stepCount,
  type FieldInfo,
  type FlowGraph,
  type FlowIssue,
  type Place,
  type StepNode,
  nameSteps,
} from '@erp2/approval-graph';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  Info,
  Maximize2,
  Redo2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  Outlet,
  useLocation,
  useParams,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';
import {
  PHONE_QUERY,
  TWO_PANES_QUERY,
  useMediaQuery,
} from '#components/list-detail/layout';
import { cx } from './cx.js';

import { useApproverEnv } from '../approver-model.js';
import {
  useProcessCan,
  useProcessType,
  type ProcessTypeDetail,
} from '../data.js';
import { SettingsError } from '../../shared.js';
import { AddMenu, type AddKind } from './add-menu.js';
import {
  DescribeBox,
  DescribePopover,
  placeText,
  useFlowAiDoor,
  useFlowAiPage,
} from './ai.js';
import { Canvas } from './canvas.js';
import { RejectMenu } from './reject-menu.js';
import { StartPage } from './start-page.js';
import { LogTab } from './log-tab.js';
import { StatesTab } from './states-tab.js';
import {
  useFlowApi,
  useFlowVersions,
  useRoleHolders,
  useTypeFlow,
  type TypeFlow,
} from './data.js';
import {
  changedSet,
  hasErrors,
  stepNumbers,
  useHistory,
  withBlankSteps,
} from './model.js';
import { NodePanel } from './panel.js';
import { PhoneList } from './phone.js';
import { useProposalOnPage } from './proposal.js';
import { TryPanel } from './try-panel.js';
import { EMPTY_TRY, pathOf, type TryState } from './try-model.js';
import { useDescribe } from './use-describe.js';
import { fieldLabel } from '#components/approval/field-label';

/**
 * The flow of one document type (docs/design/luong-duyet-dag.md, 5; mock-v2): the diagram, the panel of the node
 * picked, "Thử với chứng từ" and the save bar. It fills the width of the page (`WORKSPACE_PAGES` in the shell). The
 * diagram is edited as a whole in memory and saved at once as the next version, so a half-edited flow never runs.
 */
export default function ProcessFlowPage(): ReactElement {
  const { type = '' } = useParams();
  const { t } = useTranslation();
  const flow = useTypeFlow(type);
  const detail = useProcessType(type);
  const env = useApproverEnv(type);
  const titleKey = detail.data?.data.title;
  const title = titleKey ? t(titleKey, { defaultValue: type }) : type;
  const here = useResolvedPath('.').pathname;
  usePageBreadcrumb([
    {
      label: t('process.admin.title'),
      to: { pathname: here.slice(0, here.lastIndexOf('/')) },
    },
    { label: title, to: { pathname: '.' } },
  ]);
  if (flow.error && !flow.data)
    return <SettingsError error={flow.error} retry={flow.reload} />;
  if (!flow.data || !env.loaded)
    return (
      <div className='grid gap-3 p-4' aria-busy='true'>
        <Skeleton className='h-8 w-64' />
        <Skeleton className='h-[28rem] w-full' />
        <span className='sr-only'>{t('luongDuyet.loading')}</span>
      </div>
    );
  return (
    <Editor
      key={`${type}:${flow.data.data.flowId}:${flow.data.data.version}`}
      type={type}
      title={title}
      detail={detail.data?.data}
      reloadDetail={detail.reload}
      detailError={detail.error}
      loaded={flow.data.data}
      env={env}
      reload={flow.reload}
    />
  );
}

type Env = ReturnType<typeof useApproverEnv>;

function Editor({
  type,
  title,
  detail,
  reloadDetail,
  detailError,
  loaded,
  env,
  reload,
}: {
  readonly type: string;
  readonly title: string;
  readonly detail: ProcessTypeDetail | undefined;
  readonly reloadDetail: () => void;
  readonly detailError?: unknown;
  readonly loaded: TypeFlow;
  readonly env: Env;
  readonly reload: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const canEdit = useProcessCan('approvalFlows');
  const readOnly = !canEdit;
  const api = useFlowApi(type);
  const history = useHistory(loaded.graph);
  // An unnamed step carries the name of its approver everywhere the editor draws it, as the server will store it.
  const graph = useMemo(
    () => nameSteps(history.graph, env.sentenceNames),
    [history.graph, env.sentenceNames],
  );
  const stored = useMemo(
    () => nameSteps(loaded.graph, env.sentenceNames),
    [loaded.graph, env.sentenceNames],
  );
  // What the server refused at the last save, until the diagram changes.
  const [refusal, setRefusal] = useState<{
    readonly of: FlowGraph;
    readonly node?: string;
    readonly field?: string;
    readonly why: string;
  } | null>(null);
  const { learnRefs } = env;
  useEffect(() => learnRefs(loaded.refs), [learnRefs, loaded.refs]);
  const holders = useRoleHolders(type).data?.data;
  const wide = useMediaQuery(TWO_PANES_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  const coarse = useMediaQuery('(pointer: coarse)');
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [tab, setTab] = useState('who');
  const [mode, setMode] = useState<'node' | 'try'>('node');
  const [trial, setTrial] = useState<TryState>(EMPTY_TRY);
  const [zoom, setZoom] = useState(1);
  const [adding, setAdding] = useState<{
    place: Place;
    anchor: HTMLElement;
  } | null>(null);
  const [clip, setClip] = useState<Partial<StepNode> | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [active, setActive] = useState(loaded.active);
  const scroller = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const self = useResolvedPath('.').pathname;
  const [search, setSearch] = useSearchParams();
  const view = ['states', 'log'].includes(search.get('tab') ?? '')
    ? (search.get('tab') as 'states' | 'log')
    : 'flow';
  const setView = (next: string) =>
    setSearch(
      (old) => {
        const out = new URLSearchParams(old);
        if (next === 'flow') out.delete('tab');
        else out.set('tab', next);
        return out;
      },
      { replace: true },
    );
  const [started, setStarted] = useState(false);
  const [rejectAt, setRejectAt] = useState<{
    id: string;
    anchor: HTMLElement;
  } | null>(null);
  const version = useFlowVersions(type, true).data?.data.find(
    (row) => row.version === loaded.version,
  );
  const day = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
      }),
    [i18n.language],
  );

  // What the checker finds in the diagram being edited: the package's `checkFlow`, the one the server runs on save,
  // over the fields of the type and who holds each role (`roleHolders`).
  const fieldInfo = useMemo(
    () =>
      Object.fromEntries(
        env.fields.map((field) => [
          field.name,
          { kind: field.kind, ...(field.ref ? { ref: field.ref } : {}) },
        ]),
      ) as FieldInfo,
    [env.fields],
  );
  const issues = useMemo(
    () =>
      withBlankSteps(
        graph,
        checkFlow(graph, {
          fields: fieldInfo,
          facts: {
            ...(loaded.gaps ? { gaps: loaded.gaps } : {}),
            ...(holders
              ? {
                  roleHolders: Object.fromEntries(
                    Object.entries(holders).map(([role, held]) => [
                      role,
                      { total: held.total },
                    ]),
                  ),
                }
              : {}),
          },
        }),
      ),
    [graph, fieldInfo, holders, loaded.gaps],
  );
  const { describe, issueText } = useDescribe(
    graph,
    env.fields,
    env.sentenceNames,
    holders,
  );
  const positions = useMemo(() => stepNumbers(graph), [graph]);
  const changed = useMemo(() => changedSet(stored, graph), [stored, graph]);
  const dirty = changed.size > 0 || active !== loaded.active;
  const errors = hasErrors(issues) || !canSave(issues);
  const refused = refusal?.of === history.graph ? refusal : null;
  // The refused step is marked on the diagram like any other error of the checker.
  const marked = useMemo(
    (): FlowIssue[] =>
      refused?.node
        ? [
            ...issues,
            {
              code: 'refused' as FlowIssue['code'],
              level: 'error',
              node: refused.node,
              message: refused.why,
            },
          ]
        : [...issues],
    [issues, refused],
  );

  // The AI of the page (5b): who sees which door, what the chat panel is told, and what the tool cards may do here.
  const door = useFlowAiDoor(canEdit);
  // No model service, only an agent on a runner: "Tả bằng lời" goes through the chat to that agent (`ai.tsx`).
  const viaChat = door.model
    ? {}
    : { viaChat: { agentId: door.runnerAgentId } };
  const [describing, setDescribing] = useState<{
    place: Place;
    anchor: HTMLElement;
  } | null>(null);
  const placeProposal = useCallback(
    (next: FlowGraph) => {
      history.edit(next);
      setSelected(null);
      setMode('node');
      setStarted(true);
    },
    [history.edit],
  );
  const tryWith = useCallback((values: Readonly<Record<string, unknown>>) => {
    setTrial({ record: { ...values }, rejectAt: '' });
    setMode('try');
    setSelected(null);
  }, []);
  const fieldTitle = useCallback(
    (name: string): string => {
      const field = env.fields.find((item) => item.name === name);
      return field ? fieldLabel(field, t) : name;
    },
    [env.fields, t],
  );
  useFlowAiPage({
    door,
    type,
    title,
    graph,
    revision: history.revision,
    issues,
    canEdit,
    trying: mode === 'try' ? trial.record : null,
    issueText,
    fieldTitle,
    roleTitle: (role) => env.sentenceNames.role(role),
    place: placeProposal,
    undo: history.undo,
    tryWith,
  });
  // An AI agent on a runner proposed a flow and gave this page's link (`?proposal=`): it goes on the diagram as one unsaved edit.
  const proposal = useProposalOnPage({
    type,
    graph,
    place: placeProposal,
    undo: history.undo,
  });
  const drawn = (draft: { readonly graph: FlowGraph }) => {
    history.edit(draft.graph);
    setSelected(null);
    setMode('node');
    setStarted(true);
    toaster.show({
      type: 'success',
      title: t('luongDuyet.ai.drawn'),
      duration: 4000,
    });
  };

  const stepNode = (id: string | null) =>
    graph.nodes.find((node) => node.id === id);
  const panelId = selected?.includes(':') ? selected.split(':')[0] : selected;
  const panelNode = stepNode(panelId);
  const refusedStep = graph.nodes.find(
    (node): node is StepNode =>
      node.kind === 'step' && node.id === refused?.node,
  );
  const panelOpen = mode === 'try' || Boolean(panelNode);

  const select = useCallback((id: string | null) => {
    setSelected(id);
    if (id) {
      setMode('node');
      setTab((old) =>
        id.includes(':')
          ? 'branches'
          : old === 'branches' || old === 'other'
            ? 'who'
            : old,
      );
    }
  }, []);

  const add = (kind: AddKind) => {
    if (!adding) return;
    const place = adding.place;
    let next: { graph: FlowGraph; id: string };
    if (kind === 'step') next = insertStep(graph, place);
    else if (kind === 'paste') next = insertStep(graph, place, clip ?? {});
    else if (kind === 'condition') next = insertCondition(graph, place);
    else next = insertParallel(graph, place);
    setAdding(null);
    if (!next.id) return;
    history.edit(next.graph);
    setSelected(next.id);
    setMode('node');
    setTab('who');
  };

  const remove = (id: string) => {
    const before = graph;
    const node = stepNode(id);
    history.edit(removeNode(graph, id));
    setSelected(null);
    toaster.show({
      type: 'info',
      title: t(
        node?.kind === 'step'
          ? 'luongDuyet.deleted.step'
          : 'luongDuyet.deleted.fork',
      ),
      duration: 6000,
      action: {
        label: t('luongDuyet.undo'),
        onClick: () => history.reset(before),
      },
    });
  };

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      if (changed.size > 0) await api.save(graph, loaded.version);
      if (active !== loaded.active && loaded.flowId)
        await api.setActive(
          active,
          changed.size > 0 ? loaded.version + 1 : loaded.version,
        );
      toaster.show({ type: 'success', title: t('luongDuyet.saved') });
      proposal.forget();
      reload();
    } catch (error) {
      if (error instanceof ApiClientError && error.reason === 'FLOW_CONFLICT')
        setProblem(t('luongDuyet.conflict'));
      else if (
        error instanceof ApiClientError &&
        error.reason === 'FLOW_INVALID'
      ) {
        const body = (error.payload ?? {}) as {
          error?: {
            metadata?: { node?: string; issues?: FlowIssue[] };
            fieldViolations?: { field?: string }[];
          };
        };
        const at = /^definition\.nodes\.(\d+)\.(\w+)/u.exec(
          body.error?.fieldViolations?.[0]?.field ?? '',
        );
        const node =
          body.error?.metadata?.node ??
          (at ? graph.nodes[Number(at[1])]?.id : undefined);
        const issue = body.error?.metadata?.issues?.[0];
        const field = at?.[2];
        if (node) {
          select(node);
          if (field)
            setTab(
              /After|^onOverdue|^return|^resubmit/u.test(field)
                ? 'reject'
                : 'who',
            );
        }
        setRefusal({
          of: history.graph,
          ...(node ? { node } : {}),
          ...(field ? { field } : {}),
          why: issue
            ? issueText(issue)
            : field
              ? t(`luongDuyet.serverRefused.${field}`, {
                  defaultValue: t('luongDuyet.serverRefused.other'),
                })
              : t('luongDuyet.invalid'),
        });
      } else setProblem(t('luongDuyet.failed'));
    } finally {
      setSaving(false);
    }
  };

  // Keyboard (docs/design/luong-duyet-dag.md, 9): Ctrl+Z / Ctrl+Shift+Z, Ctrl+S, Delete on the selected node, Esc.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const typing = target?.closest(
        'input, textarea, select, [contenteditable="true"]',
      );
      const inside = root.current?.contains(target) ?? false;
      if (!inside && target !== document.body) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (dirty && !errors && !saving && !readOnly) void save();
      } else if (mod && event.key.toLowerCase() === 'z' && !typing) {
        event.preventDefault();
        if (event.shiftKey) history.redo();
        else history.undo();
      } else if (
        !typing &&
        !readOnly &&
        (event.key === 'Delete' || event.key === 'Backspace') &&
        panelNode &&
        panelNode.kind !== 'start' &&
        panelNode.kind !== 'end'
      ) {
        event.preventDefault();
        if (selected && !selected.includes(':')) remove(selected);
      } else if (event.key === 'Escape' && !adding) {
        setSelected(null);
        setMode('node');
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // Fit the sheet to the width on first paint.
  useEffect(() => {
    const box = scroller.current;
    const sheet = box?.querySelector<HTMLElement>('[data-flow-sheet]');
    if (!box || !sheet) return;
    const wanted = Math.min(1, (box.clientWidth - 8) / sheet.offsetWidth);
    if (wanted > 0 && wanted < 1) setZoom(Number(wanted.toFixed(2)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on the first diagram.
  }, []);

  const moveTargets = useMemo(
    () =>
      graph.nodes.flatMap((node) =>
        node.kind === 'condition' || node.kind === 'parallel'
          ? node.branches.map((branch, index) => ({
              place: { from: node.id, branch: branch.key },
              label: `${describe.fork(node).title}: ${describe.branch(node, branch, index)}`,
            }))
          : [],
      ),
    [graph, describe],
  );
  const rejectOf =
    rejectAt?.id ??
    (selected && !selected.includes(':') ? selected : null) ??
    hover;
  const path = mode === 'try' ? pathOf(graph, trial) : undefined;
  const panelEnv = useMemo(
    () => ({
      context: {
        fields: env.fields,
        roles: env.roles,
        names: env.names,
        typeKey: type,
        readOnly,
      },
      issueText,
      holders,
    }),
    [env.fields, env.roles, env.names, type, readOnly, issueText, holders],
  );
  const body =
    mode === 'try' ? (
      <TryPanel
        type={type}
        graph={graph}
        fields={env.fields}
        state={trial}
        onChange={setTrial}
        api={api}
        trialKey={JSON.stringify(graph)}
      />
    ) : selected && panelNode ? (
      <NodePanel
        graph={graph}
        id={panelNode.id}
        {...(selected.includes(':') ? { branch: selected } : {})}
        issues={marked}
        {...(refused?.field && refused.node === panelNode.id
          ? { refused: { field: refused.field, why: refused.why } }
          : {})}
        env={panelEnv}
        tab={tab}
        onTab={setTab}
        edit={history.edit}
        onClose={() => setSelected(null)}
        onCopy={(id) => {
          const copy = copyOfStep(graph, id);
          if (copy) {
            setClip(copy);
            toaster.show({
              type: 'success',
              title: t('luongDuyet.copied'),
              duration: 2500,
            });
          }
        }}
        onDelete={remove}
        readOnly={readOnly}
        moveTargets={moveTargets}
        onMoved={(id) => setSelected(id)}
      />
    ) : null;

  const empty = stepCount(graph) === 0 && !started && !loaded.flowId;
  const errorCount = issues.filter((issue) => issue.level === 'error').length;
  const rejectNode = stepNode(rejectAt?.id ?? null);
  const note =
    !loaded.flowId || stepCount(loaded.graph) === 0
      ? t('luongDuyet.notNeeded')
      : !active
        ? t('luongDuyet.notNeeded')
        : version?.savedAt
          ? t('luongDuyet.versionFrom', {
              n: loaded.version,
              day: day.format(new Date(version.savedAt)).replace(/-/gu, '/'),
            })
          : t('luongDuyet.version', { n: loaded.version });
  const showBar =
    !readOnly &&
    view === 'flow' &&
    !empty &&
    (dirty || history.canRedo || Boolean(problem));

  return (
    <div
      ref={root}
      data-flow-page=''
      className='flex min-h-[32rem] flex-col md:h-[calc(100dvh-3rem)]'
    >
      <header className='border-b bg-background px-4 pt-3 md:px-6'>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
          <span
            aria-hidden='true'
            className='flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'
          >
            <ClipboardCheck className='size-4' />
          </span>
          <h1 className='min-w-0 text-20 font-semibold'>{title}</h1>
          <label className='flex items-center gap-2 text-14'>
            <Switch
              checked={loaded.flowId ? active : false}
              disabled={readOnly || !loaded.flowId || stepCount(graph) === 0}
              onCheckedChange={setActive}
            />
            {t('luongDuyet.needed')}
          </label>
          <span className='text-13 text-muted-foreground'>{note}</span>
          {view === 'flow' && !empty ? (
            <div className='ml-auto flex items-center gap-3'>
              <StatusMenu
                issues={issues}
                issueText={issueText}
                onPick={select}
              />
              <Button
                type='button'
                variant={mode === 'try' ? 'default' : 'outline'}
                className={
                  mode === 'try' ? undefined : 'border-border! text-foreground!'
                }
                onClick={() => setMode(mode === 'try' ? 'node' : 'try')}
              >
                <FlaskConical aria-hidden='true' />
                {t('luongDuyet.try.open')}
              </Button>
            </div>
          ) : null}
        </div>
        <Tabs value={view} onValueChange={(value) => setView(String(value))}>
          <TabsList
            variant='line'
            className='mt-2 h-10 w-full justify-start gap-6 p-0'
          >
            <TabsTrigger className='flex-none px-1' value='flow'>
              {t('luongDuyet.tab.flows')}
            </TabsTrigger>
            <TabsTrigger className='flex-none px-1' value='states'>
              {t('luongDuyet.tab.states')}
            </TabsTrigger>
            <TabsTrigger className='flex-none px-1' value='log'>
              {t('luongDuyet.tab.log')}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </header>
      {view === 'flow' ? proposal.strip : null}
      {view === 'states' ? (
        <StatesTab
          detail={detail}
          loading={!detailError}
          error={detailError}
          reload={reloadDetail}
          onFlow={() => setView('flow')}
        />
      ) : view === 'log' ? (
        <LogTab
          type={type}
          flowId={loaded.flowId}
          fields={env.fields}
          names={env.sentenceNames}
          parameterTitle={(name) => {
            const item = detail?.parameters.find((one) => one.name === name);
            return item ? t(item.title, { defaultValue: name }) : name;
          }}
          onBuild={() => setView('flow')}
        />
      ) : empty ? (
        <div className='min-h-0 flex-1 overflow-auto'>
          <StartPage
            type={type}
            title={title}
            onLearn={learnRefs}
            onStart={(next) => {
              history.edit(next);
              setStarted(true);
            }}
            describe={
              door.build ? (
                <DescribeBox
                  api={api}
                  graph={graph}
                  action={t('luongDuyet.ai.describe.draw')}
                  onDone={drawn}
                  type={type}
                  {...viaChat}
                />
              ) : null
            }
          />
        </div>
      ) : (
        <div className='flex min-h-0 flex-1'>
          <div className='relative min-w-0 flex-1 bg-background'>
            <div
              ref={scroller}
              className={
                phone ? 'overflow-visible' : 'absolute inset-0 overflow-auto'
              }
              data-scroller=''
              data-scroll-x='true'
            >
              {phone ? (
                <PhoneList
                  graph={graph}
                  issues={marked}
                  describe={describe}
                  issueText={issueText}
                  positions={positions}
                  selected={selected}
                  readOnly={readOnly}
                  onSelect={select}
                  onAdd={(place, anchor) => setAdding({ place, anchor })}
                />
              ) : (
                <Canvas
                  graph={graph}
                  issues={marked}
                  describe={describe}
                  issueText={issueText}
                  positions={positions}
                  selected={selected}
                  changed={changed}
                  {...(path ? { path } : {})}
                  rejectOf={rejectOf}
                  zoom={zoom}
                  readOnly={readOnly}
                  touch={coarse}
                  onSelect={select}
                  onHover={setHover}
                  onAdd={(place, anchor) => setAdding({ place, anchor })}
                  onMenu={(id) => select(id)}
                  onRejectMenu={(id, anchor) => setRejectAt({ id, anchor })}
                />
              )}
            </div>
            {phone ? null : (
              <div className='absolute bottom-3 left-3 flex gap-1 rounded-lg border bg-card p-1'>
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  aria-label={t('luongDuyet.zoom.out')}
                  onClick={() =>
                    setZoom((value) =>
                      Math.max(0.4, Number((value - 0.1).toFixed(2))),
                    )
                  }
                >
                  <ZoomOut aria-hidden='true' />
                </Button>
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  aria-label={t('luongDuyet.zoom.fit')}
                  onClick={() => {
                    const box = scroller.current;
                    const sheet =
                      box?.querySelector<HTMLElement>('[data-flow-sheet]');
                    if (box && sheet)
                      setZoom(
                        Math.min(
                          1,
                          Number(
                            ((box.clientWidth - 8) / sheet.offsetWidth).toFixed(
                              2,
                            ),
                          ),
                        ),
                      );
                  }}
                >
                  <Maximize2 aria-hidden='true' />
                </Button>
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  aria-label={t('luongDuyet.zoom.in')}
                  onClick={() =>
                    setZoom((value) =>
                      Math.min(1.6, Number((value + 0.1).toFixed(2))),
                    )
                  }
                >
                  <ZoomIn aria-hidden='true' />
                </Button>
              </div>
            )}
            {!wide && !phone && panelOpen ? (
              <aside
                data-flow-overlay=''
                className='absolute inset-y-0 right-0 z-10 w-[22.5rem] max-w-full overflow-auto border-l bg-background shadow-md'
              >
                {body}
              </aside>
            ) : null}
          </div>
          {wide && panelOpen ? (
            <aside className='w-[22.5rem] shrink-0 overflow-auto border-l bg-background'>
              {body}
            </aside>
          ) : null}
        </div>
      )}
      {view === 'flow' && phone ? (
        <Sheet
          open={panelOpen}
          onOpenChange={(open) => {
            if (!open) {
              setSelected(null);
              setMode('node');
            }
          }}
        >
          <SheetContent
            side='bottom'
            className='max-h-[85dvh] overflow-auto p-0'
          >
            <SheetTitle className='sr-only'>
              {t('luongDuyet.panel.title')}
            </SheetTitle>
            {body}
          </SheetContent>
        </Sheet>
      ) : null}
      {showBar ? (
        <footer
          data-flow-savebar=''
          className='flex flex-wrap items-center gap-2 border-t bg-background px-4 py-2 md:px-6'
        >
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('luongDuyet.undo')}
            disabled={!history.canUndo}
            onClick={history.undo}
          >
            <Undo2 aria-hidden='true' />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('luongDuyet.redo')}
            disabled={!history.canRedo}
            onClick={history.redo}
          >
            <Redo2 aria-hidden='true' />
          </Button>
          <span className='min-w-0 flex-1 text-14' aria-live='polite'>
            {problem ? (
              problem
            ) : refused ? (
              <span className='text-destructive'>
                {refusedStep
                  ? t('luongDuyet.serverRefused.at', {
                      step:
                        refusedStep.title ||
                        t('luongDuyet.step.untitled', {
                          n: positions.get(refusedStep.id) ?? '',
                        }),
                      why: refused.why,
                    })
                  : refused.why}
              </span>
            ) : !dirty ? (
              <span className='text-muted-foreground'>
                {t('luongDuyet.bar.clean', { n: stepCount(graph) })}
              </span>
            ) : (
              <>
                <strong className='font-semibold'>
                  {t('luongDuyet.bar.changes', {
                    n: Math.max(changed.size, 1),
                  })}
                </strong>{' '}
                {errors ? (
                  <span className='text-destructive'>
                    {t('luongDuyet.bar.errors', { n: errorCount })}{' '}
                    {issueText(
                      issues.find((issue) => issue.level === 'error') ??
                        issues[0],
                    )}
                  </span>
                ) : (
                  <span className='text-muted-foreground'>
                    {t('luongDuyet.bar.note')}
                  </span>
                )}
              </>
            )}
          </span>
          {problem ? (
            <Button type='button' variant='outline' onClick={reload}>
              {t('luongDuyet.reload')}
            </Button>
          ) : null}
          <Button
            type='button'
            variant='outline'
            disabled={!dirty || saving}
            onClick={() => {
              history.reset(loaded.graph);
              setActive(loaded.active);
              setProblem(null);
            }}
          >
            {t('luongDuyet.discard')}
          </Button>
          <Button
            type='button'
            disabled={!dirty || errors || saving}
            onClick={() => void save()}
          >
            {t('luongDuyet.save')}
          </Button>
        </footer>
      ) : null}
      {detail ? (
        <Outlet
          context={{
            detail,
            flows: [],
            reload: reloadDetail,
            closeTo: { pathname: self, search: location.search },
          }}
        />
      ) : null}
      {adding ? (
        <AddMenu
          anchor={adding.anchor}
          canPaste={Boolean(clip)}
          onPick={add}
          {...(door.build
            ? {
                onDescribe: () => {
                  setDescribing(adding);
                  setAdding(null);
                },
              }
            : {})}
          onClose={() => setAdding(null)}
        />
      ) : null}
      {describing && door.build ? (
        <DescribePopover
          anchor={describing.anchor}
          api={api}
          graph={graph}
          at={placeText(graph, describing.place, describe, t)}
          onDone={(draft) => {
            setDescribing(null);
            drawn(draft);
          }}
          onClose={() => setDescribing(null)}
          type={type}
          {...viaChat}
        />
      ) : null}
      {rejectAt && rejectNode?.kind === 'step' ? (
        <RejectMenu
          anchor={rejectAt.anchor}
          graph={graph}
          node={rejectNode}
          name={
            describe.step(rejectNode, positions.get(rejectNode.id) ?? 0).title
          }
          edit={history.edit}
          onClose={() => setRejectAt(null)}
        />
      ) : null}
    </div>
  );
}

function StatusMenu({
  issues,
  issueText,
  onPick,
}: {
  readonly issues: readonly FlowIssue[];
  readonly issueText: (issue: FlowIssue) => string;
  readonly onPick: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const errors = issues.filter((issue) => issue.level === 'error').length;
  const warnings = issues.length - errors;
  const Icon = errors ? AlertCircle : warnings ? Info : CheckCircle2;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-flow-status=''
        className={cx(
          'flex h-8 items-center gap-1.5 rounded-md px-1.5 text-13 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11',
          errors ? 'font-medium text-destructive' : 'text-muted-foreground',
        )}
      >
        <Icon aria-hidden='true' className='size-4' />
        {errors
          ? t('luongDuyet.status.errors', { n: errors })
          : warnings
            ? t('luongDuyet.status.notes', { n: warnings })
            : t('luongDuyet.status.ok')}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='max-w-[min(26rem,90vw)]'>
        {issues.length === 0 ? (
          <DropdownMenuItem disabled>
            {t('luongDuyet.status.none')}
          </DropdownMenuItem>
        ) : (
          issues.map((issue, index) => (
            <DropdownMenuItem
              key={`${issue.code}${issue.node}${index}`}
              onClick={() =>
                issue.node &&
                onPick(
                  issue.branch ? `${issue.node}:${issue.branch}` : issue.node,
                )
              }
              className={cx(
                'whitespace-normal',
                issue.level === 'error' && 'text-destructive',
              )}
            >
              {issueText(issue)}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
