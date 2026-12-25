import { useTranslation } from '@nocobase/i18n/client';
import { fieldLabel } from '#components/approval/field-label';
import {
  addBound,
  addBranch,
  canMoveDown,
  canMoveUp,
  indexNodes,
  moveBranch,
  moveStep,
  moveStepInto,
  type Place,
  patchBranch,
  patchFork,
  patchStep,
  placeKey,
  removeBound,
  removeBranch,
  returnSteps,
  rangesToRules,
  rulesAsRanges,
  rulesToRanges,
  setBound,
  setBranchConditions,
  setEmptyBranch,
  setRangeField,
  setReject,
  setRejectEverywhere,
  GRAPH_LIMITS,
  type ConditionNode,
  type DecisionMode,
  type FlowGraph,
  type FlowIssue,
  type OverdueAction,
  type ParallelNode,
  type ResubmitMode,
  type ReturnTarget,
  type StepNode,
} from '@erp2/approval-graph';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  useId,
  useMemo,
  useState,
  type ComponentProps,
  type ReactElement,
} from 'react';

import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#components/ui/tabs';
import { cn } from '#lib/utils';

import { AmountInput } from '#components/amount-input';
import { ApproverField } from '../approver-field.js';
import {
  ConditionsEditor,
  FieldRow,
  OptionalNumber,
  type EditorContext,
} from '../flow-parts.js';
import { isDateField, isNumberField, newSource } from '../flow-model.js';
import type { RoleHolders } from './data.js';
import { issuesAt, stepNumbers } from './model.js';

/** The strip of tabs runs the full width of the panel, over the padding of its contents. */
const TABS_BAR = {
  marginInline: -16,
  width: 'calc(100% + 32px)',
  paddingInline: 16,
} as const;

export interface PanelEnv {
  readonly holders?: RoleHolders | undefined;
  readonly context: Omit<EditorContext, 'problem'>;
  readonly issueText: (issue: FlowIssue) => string;
}

export interface PanelProps {
  readonly graph: FlowGraph;
  readonly id: string;
  /** `fork:branch` when a branch's name was clicked. */
  readonly branch?: string;
  readonly issues: readonly FlowIssue[];
  /** The box of this node the server refused at the last save, said under that box. */
  readonly refused?: { readonly field: string; readonly why: string };
  readonly env: PanelEnv;
  readonly tab: string;
  readonly onTab: (tab: string) => void;
  readonly edit: (graph: FlowGraph) => void;
  readonly onClose: () => void;
  readonly onCopy: (id: string) => void;
  readonly onDelete: (id: string) => void;
  readonly readOnly: boolean;
  /** Every branch a step can be moved into, named "Điều kiện: Dưới 1 triệu" ("Chuyển vào nhánh…"). */
  readonly moveTargets?: readonly {
    readonly place: Place;
    readonly label: string;
  }[];
  /** After a move the step has a new id; the page selects it. */
  readonly onMoved?: (id: string) => void;
}

/** The panel of one node (docs/design/luong-duyet-dag.md, 5.3): what a step, a Điều kiện or a Song song is set by. */
export function NodePanel(props: PanelProps): ReactElement | null {
  const { t } = useTranslation();
  const node = props.graph.nodes.find((item) => item.id === props.id);
  if (
    !node ||
    (node.kind !== 'step' &&
      node.kind !== 'condition' &&
      node.kind !== 'parallel')
  )
    return null;
  const found = issuesAt(props.issues, node.id);
  const numbers = stepNumbers(props.graph);
  const title =
    node.kind === 'step'
      ? node.title ||
        t('luongDuyet.step.untitled', { n: numbers.get(node.id) ?? '' })
      : node.kind === 'condition'
        ? conditionTitle(node, props.env.context.fields, t)
        : t('luongDuyet.fork.parallel');
  return (
    <section
      aria-label={title}
      data-flow-panel=''
      className='grid min-h-0 content-start gap-3 pb-4'
    >
      <header className='flex items-start gap-2 px-4 pt-3'>
        <div className='grid min-w-0 flex-1 gap-0.5'>
          <span className='text-12 text-muted-foreground'>
            {t(`luongDuyet.panel.kind.${node.kind}`)}
          </span>
          <h2 className='min-w-0 text-14 font-semibold'>{title}</h2>
        </div>
        {props.readOnly ? null : <NodeMenu {...props} node={node} />}
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label={t('luongDuyet.panel.close')}
          onClick={props.onClose}
        >
          <X aria-hidden='true' />
        </Button>
      </header>
      {found.length ? (
        <ul className='grid gap-1 px-4' data-flow-issues=''>
          {found.map((issue, index) => (
            <li
              key={`${issue.code}${index}`}
              className={cn(
                'text-13',
                issue.level === 'error'
                  ? 'text-destructive'
                  : 'text-[var(--status-warning)]',
              )}
            >
              {props.env.issueText(issue)}
            </li>
          ))}
        </ul>
      ) : null}
      <div className='grid gap-3 px-4'>
        {node.kind === 'step' ? (
          <StepPanel {...props} node={node} />
        ) : node.kind === 'condition' ? (
          <ConditionPanel {...props} node={node} />
        ) : (
          <ParallelPanel {...props} node={node} />
        )}
      </div>
    </section>
  );
}

function NodeMenu(
  props: PanelProps & {
    readonly node: StepNode | ConditionNode | ParallelNode;
  },
): ReactElement {
  const { t } = useTranslation();
  const { graph, node } = props;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('luongDuyet.menu.more')}
          />
        }
      >
        <MoreHorizontal aria-hidden='true' />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        {node.kind === 'step' ? (
          <>
            <DropdownMenuItem onClick={() => props.onCopy(node.id)}>
              <Copy aria-hidden='true' />
              {t('luongDuyet.menu.copy')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canMoveUp(graph, node.id)}
              onClick={() => props.edit(moveStep(graph, node.id, 'up'))}
            >
              <ArrowUp aria-hidden='true' />
              {t('luongDuyet.menu.up')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canMoveDown(graph, node.id)}
              onClick={() => props.edit(moveStep(graph, node.id, 'down'))}
            >
              <ArrowDown aria-hidden='true' />
              {t('luongDuyet.menu.down')}
            </DropdownMenuItem>
            {props.moveTargets?.length ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  {t('luongDuyet.menu.moveInto')}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className='max-h-72 overflow-auto'>
                  {props.moveTargets.map((target) => (
                    <DropdownMenuItem
                      key={placeKey(target.place)}
                      onClick={() => {
                        const moved = moveStepInto(
                          graph,
                          node.id,
                          target.place,
                        );
                        if (!moved.id) return;
                        props.edit(moved.graph);
                        props.onMoved?.(moved.id);
                      }}
                    >
                      {target.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : null}
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem
          variant='destructive'
          onClick={() => props.onDelete(node.id)}
        >
          <Trash2 aria-hidden='true' />
          {t('luongDuyet.menu.delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What a step's pickers report as wrong: an empty role, field or list of people. */
function problemOf(step: StepNode, t: (key: string) => string) {
  return (path: string): string | undefined => {
    const match = /^who\.(\d+)\.(\w+)$/u.exec(path);
    if (!match) return undefined;
    const source = step.who[Number(match[1])];
    if (!source) return undefined;
    const key = match[2];
    if (key === 'role' && source.kind === 'role' && !source.role)
      return t('luongDuyet.need.role');
    if (key === 'field' && source.kind === 'field' && !source.field)
      return t('luongDuyet.need.field');
    if (key === 'userIds' && source.kind === 'user' && !source.userIds.length)
      return t('luongDuyet.need.people');
    return undefined;
  };
}

const saidAt = (
  props: PanelProps,
  field: string,
): { readonly error?: string } =>
  props.refused?.field === field ? { error: props.refused.why } : {};

function StepPanel(
  props: PanelProps & { readonly node: StepNode },
): ReactElement {
  const { t } = useTranslation();
  const { graph, node, edit, readOnly } = props;
  const base = useId();
  const patch = (next: Partial<StepNode>) =>
    edit(patchStep(graph, node.id, next));
  const context = useMemo(
    () => ({ ...props.env.context, readOnly, problem: problemOf(node, t) }),
    [props.env.context, readOnly, node, t],
  );
  const modes: Choice[] = (['one', 'all', 'sequential', 'quorum'] as const).map(
    (mode) => ({ value: mode, label: t(`luongDuyet.decide.${mode}`) }),
  );
  return (
    <Tabs
      value={props.tab}
      onValueChange={(value) => props.onTab(String(value))}
    >
      <TabsList
        variant='line'
        style={TABS_BAR}
        className='justify-start gap-4 rounded-none border-b'
      >
        <TabsTrigger className='flex-none px-0' value='who'>
          {t('luongDuyet.tab.who')}
        </TabsTrigger>
        <TabsTrigger className='flex-none px-0' value='reject'>
          {t('luongDuyet.tab.reject')}
        </TabsTrigger>
      </TabsList>
      <TabsContent value='who' className='mt-3 grid gap-3'>
        <p className='text-12 font-medium text-muted-foreground'>
          {t('luongDuyet.who.label')}
        </p>
        {node.who.map((source, index) => (
          <div key={index} className='flex items-start gap-1'>
            <div className='min-w-0 flex-1'>
              <ApproverField
                source={source}
                path={`who.${index}`}
                context={context}
                onChange={(next) =>
                  patch({
                    who: node.who.map((item, at) =>
                      at === index ? next : item,
                    ),
                  })
                }
              />
            </div>
            {readOnly || node.who.length < 2 ? null : (
              <Button
                type='button'
                variant='ghost'
                size='icon'
                aria-label={t('luongDuyet.who.remove')}
                onClick={() =>
                  patch({ who: node.who.filter((_, at) => at !== index) })
                }
              >
                <X aria-hidden='true' />
              </Button>
            )}
          </div>
        ))}
        {readOnly || node.who.length >= GRAPH_LIMITS.sources ? null : (
          <Button
            type='button'
            variant='ghost'
            className='-ml-2 justify-self-start text-primary hover:text-primary'
            onClick={() => patch({ who: [...node.who, newSource('role')] })}
          >
            <Plus aria-hidden='true' />
            {t('luongDuyet.who.add')}
          </Button>
        )}
        <TodayLine node={node} holders={props.env.holders} />
        <hr className='border-border' />
        <FieldRow label={t('luongDuyet.decide.label')}>
          <ChoiceSelect
            value={node.decide}
            options={modes}
            ariaLabel={t('luongDuyet.decide.label')}
            onChange={(decide) => patch({ decide: decide as DecisionMode })}
          />
        </FieldRow>
        {node.decide === 'quorum' ? (
          <FieldRow label={t('luongDuyet.decide.quorum')} htmlFor={`${base}-q`}>
            <OptionalNumber
              id={`${base}-q`}
              value={node.quorum}
              disabled={readOnly}
              onChange={(quorum) => patch({ quorum: quorum ?? undefined })}
            />
          </FieldRow>
        ) : null}
        <FieldRow label={t('luongDuyet.empty.label')}>
          <SegmentedButtons
            value={node.whenEmpty}
            ariaLabel={t('luongDuyet.empty.label')}
            disabled={readOnly}
            options={[
              { value: 'skip', label: t('luongDuyet.empty.skip') },
              { value: 'error', label: t('luongDuyet.empty.error') },
            ]}
            onChange={(whenEmpty) => patch({ whenEmpty })}
          />
        </FieldRow>
        <FieldRow
          label={t('luongDuyet.step.title')}
          htmlFor={`${base}-title`}
          {...saidAt(props, 'title')}
        >
          <Input
            id={`${base}-title`}
            value={node.autoTitle ? '' : node.title}
            disabled={readOnly}
            maxLength={200}
            placeholder={t('luongDuyet.step.titleHint')}
            onChange={(event) =>
              patch({ title: event.target.value, autoTitle: undefined })
            }
          />
        </FieldRow>
      </TabsContent>
      <TabsContent value='reject' className='mt-3 grid gap-3'>
        <RejectEditor {...props} />
        <FieldRow
          label={t('luongDuyet.due.remind')}
          htmlFor={`${base}-r`}
          {...saidAt(props, 'remindAfterHours')}
        >
          <OptionalNumber
            id={`${base}-r`}
            value={node.remindAfterHours}
            disabled={readOnly}
            placeholder={t('luongDuyet.due.hours')}
            onChange={(remindAfterHours) => patch({ remindAfterHours })}
          />
        </FieldRow>
        <FieldRow
          label={t('luongDuyet.due.due')}
          htmlFor={`${base}-d`}
          {...saidAt(props, 'dueAfterHours')}
        >
          <OptionalNumber
            id={`${base}-d`}
            value={node.dueAfterHours}
            disabled={readOnly}
            placeholder={t('luongDuyet.due.hours')}
            onChange={(dueAfterHours) => patch({ dueAfterHours })}
          />
        </FieldRow>
        <FieldRow label={t('luongDuyet.due.overdue')}>
          <ChoiceSelect
            value={node.onOverdue}
            ariaLabel={t('luongDuyet.due.overdue')}
            options={(['none', 'escalate', 'approve', 'reject'] as const).map(
              (value) => ({ value, label: t(`luongDuyet.due.on.${value}`) }),
            )}
            onChange={(onOverdue) =>
              patch({ onOverdue: onOverdue as OverdueAction })
            }
          />
        </FieldRow>
        <label className='flex items-center justify-between gap-3 text-14'>
          {t('luongDuyet.allow.add')}
          <Switch
            checked={node.allowAdd}
            disabled={readOnly}
            onCheckedChange={(allowAdd) => patch({ allowAdd })}
          />
        </label>
        <label className='flex items-center justify-between gap-3 text-14'>
          {t('luongDuyet.allow.transfer')}
          <Switch
            checked={node.allowTransfer}
            disabled={readOnly}
            onCheckedChange={(allowTransfer) => patch({ allowTransfer })}
          />
        </label>
      </TabsContent>
    </Tabs>
  );
}

/** Where a rejection goes and what a resubmitted document does (docs/design/luong-duyet-dag.md, 5.4; mock 26 and 27). */
export function RejectEditor(
  props: Pick<PanelProps, 'graph' | 'edit' | 'readOnly'> & {
    readonly node: StepNode;
    readonly steps?: ReadonlyMap<string, string>;
  },
): ReactElement {
  const { t } = useTranslation();
  const { graph, node, edit, readOnly } = props;
  const above = useMemo(() => returnSteps(graph, node.id), [graph, node.id]);
  const numbers = useMemo(() => stepNumbers(graph), [graph]);
  const byId = useMemo(() => indexNodes(graph), [graph]);
  const nameOf = (id: string): string => {
    const found = byId.get(id);
    return found?.kind === 'step' && found.title
      ? found.title
      : t('luongDuyet.step.untitled', { n: numbers.get(id) ?? '' });
  };
  const set = (returnTo: ReturnTarget, returnStep?: string) =>
    edit(
      setReject(graph, node.id, {
        returnTo,
        ...(returnStep ? { returnStep } : {}),
        resubmit: node.resubmit,
      }),
    );
  const targets: Choice[] = [
    { value: 'submitter', label: t('luongDuyet.reject.submitter') },
    { value: 'previous', label: t('luongDuyet.reject.previous') },
    ...(above.length
      ? [{ value: 'step', label: t('luongDuyet.reject.step') }]
      : []),
    { value: 'choose', label: t('luongDuyet.reject.choose') },
    { value: 'end', label: t('luongDuyet.reject.end') },
  ];
  return (
    <div className='grid gap-3' data-flow-reject=''>
      <FieldRow label={t('luongDuyet.reject.label')}>
        <ChoiceSelect
          value={node.returnTo}
          options={targets}
          ariaLabel={t('luongDuyet.reject.label')}
          onChange={(next) =>
            set(
              next as ReturnTarget,
              next === 'step' ? (node.returnStep ?? above.at(-1)) : undefined,
            )
          }
        />
      </FieldRow>
      {node.returnTo === 'step' ? (
        <FieldRow label={t('luongDuyet.reject.which')}>
          <ChoiceSelect
            value={node.returnStep ?? null}
            options={above.map((id) => ({ value: id, label: nameOf(id) }))}
            ariaLabel={t('luongDuyet.reject.which')}
            onChange={(id) => set('step', id)}
          />
        </FieldRow>
      ) : null}
      <FieldRow label={t('luongDuyet.resubmit.label')}>
        <SegmentedButtons
          value={node.resubmit}
          ariaLabel={t('luongDuyet.resubmit.label')}
          disabled={readOnly}
          options={[
            { value: 'restart', label: t('luongDuyet.resubmit.restart') },
            { value: 'resume', label: t('luongDuyet.resubmit.resume') },
          ]}
          onChange={(resubmit: ResubmitMode) =>
            edit(
              setReject(graph, node.id, {
                returnTo: node.returnTo,
                ...(node.returnStep ? { returnStep: node.returnStep } : {}),
                resubmit,
              }),
            )
          }
        />
      </FieldRow>
      {readOnly ? null : (
        <Button
          type='button'
          variant='outline'
          className='justify-self-start'
          onClick={() =>
            edit(
              setRejectEverywhere(graph, {
                returnTo: node.returnTo === 'step' ? 'previous' : node.returnTo,
                resubmit: node.resubmit,
              }),
            )
          }
        >
          {t('luongDuyet.reject.everywhere')}
        </Button>
      )}
    </div>
  );
}

/** A Điều kiện is called what its box on the diagram says. */
function conditionTitle(
  node: ConditionNode,
  fields: readonly Parameters<typeof fieldLabel>[0][],
  t: Parameters<typeof fieldLabel>[1],
): string {
  if (node.rule.kind !== 'ranges' || !node.rule.field)
    return t('luongDuyet.fork.condition');
  const name = node.rule.field;
  const field = fields.find((item) => item.name === name);
  return t('luongDuyet.fork.by', {
    field: field ? fieldLabel(field, t) : name,
  });
}

/** One bound of a range: grouped by thousands while typed, kept as the number it was. */
function BoundInput({
  bound,
  onBound,
  ...rest
}: {
  readonly bound: unknown;
  readonly onBound: (value: number) => void;
} & Omit<
  ComponentProps<typeof AmountInput>,
  'value' | 'onValue'
>): ReactElement {
  const [value, setValue] = useState(
    typeof bound === 'number' ? bound : typeof bound === 'string' ? bound : '',
  );
  if (typeof bound !== 'number')
    return (
      <Input
        {...rest}
        inputMode='decimal'
        defaultValue={typeof bound === 'string' ? bound : ''}
        onBlur={(event) => {
          const raw = event.target.value.trim();
          const next = Number(raw.replace(/[^\d.-]/gu, ''));
          if (raw && Number.isFinite(next)) onBound(next);
        }}
      />
    );
  return (
    <AmountInput
      {...rest}
      value={value}
      onValue={setValue}
      onBlur={() => {
        if (typeof value === 'number' && value !== bound) onBound(value);
      }}
    />
  );
}

function ConditionPanel(
  props: PanelProps & { readonly node: ConditionNode },
): ReactElement {
  const { t, i18n } = useTranslation();
  const { graph, node, edit, readOnly, env } = props;
  const base = useId();
  const fields = env.context.fields;
  // What a range can be cut on: every number and date kind, as the check of the diagram allows.
  const numeric = fields.filter(
    (field) => isNumberField(field) || isDateField(field),
  );
  const context = useMemo(
    () => ({ ...env.context, readOnly, problem: () => undefined }),
    [env.context, readOnly],
  );
  const ranges = node.rule.kind === 'ranges' ? node.rule : undefined;
  const number = new Intl.NumberFormat(i18n?.language ?? 'vi-VN');
  const said = (value: unknown): string =>
    typeof value === 'number'
      ? number.format(value)
      : typeof value === 'string'
        ? value
        : '';
  const asRanges = rulesAsRanges(node);
  const focused = props.branch?.split(':')[1];
  return (
    <Tabs
      value={props.tab === 'other' ? 'other' : 'branches'}
      onValueChange={(v) => props.onTab(String(v))}
    >
      <TabsList
        variant='line'
        style={TABS_BAR}
        className='justify-start gap-4 rounded-none border-b'
      >
        <TabsTrigger className='flex-none px-0' value='branches'>
          {t('luongDuyet.tab.branches')}
        </TabsTrigger>
        <TabsTrigger className='flex-none px-0' value='other'>
          {t('luongDuyet.tab.other')}
        </TabsTrigger>
      </TabsList>
      <TabsContent value='branches' className='mt-3 grid gap-3'>
        {ranges ? (
          <>
            <FieldRow label={t('luongDuyet.range.field')}>
              <ChoiceSelect
                value={ranges.field || null}
                ariaLabel={t('luongDuyet.range.field')}
                options={numeric.map((field) => ({
                  value: field.name,
                  label: fieldLabel(field, t),
                }))}
                onChange={(field) => edit(setRangeField(graph, node.id, field))}
              />
            </FieldRow>
            <ul className='grid gap-2'>
              {node.branches.map((branch, index) => (
                <li
                  key={branch.key}
                  className={cn(
                    'grid gap-1 rounded-lg border p-2',
                    focused === branch.key && 'border-primary',
                  )}
                >
                  <div className='flex items-center gap-2 text-14'>
                    <span className='min-w-0 flex-1'>
                      {index === 0
                        ? t('luongDuyet.range.below', {
                            value: said(ranges.bounds[0]),
                          })
                        : index === node.branches.length - 1
                          ? t('luongDuyet.range.from', {
                              value: said(ranges.bounds[index - 1]),
                            })
                          : t('luongDuyet.range.between', {
                              low: said(ranges.bounds[index - 1]),
                              high: said(ranges.bounds[index]),
                            })}
                    </span>
                    <Switch
                      checked={branch.active}
                      disabled={readOnly}
                      aria-label={t('luongDuyet.branch.active')}
                      onCheckedChange={(active) =>
                        edit(
                          patchBranch(graph, node.id, branch.key, { active }),
                        )
                      }
                    />
                  </div>
                  {index < ranges.bounds.length ? (
                    <div className='flex items-center gap-2'>
                      <BoundInput
                        aria-label={t('luongDuyet.range.bound')}
                        key={`${branch.key}:${String(ranges.bounds[index])}`}
                        disabled={readOnly}
                        bound={ranges.bounds[index]}
                        onBound={(value) =>
                          edit(setBound(graph, node.id, index, value))
                        }
                      />
                      {readOnly || ranges.bounds.length <= 1 ? null : (
                        <Button
                          type='button'
                          variant='ghost'
                          size='icon'
                          aria-label={t('luongDuyet.range.removeBound')}
                          onClick={() =>
                            edit(removeBound(graph, node.id, index))
                          }
                        >
                          <Trash2 aria-hidden='true' />
                        </Button>
                      )}
                    </div>
                  ) : null}
                  <BranchEnd {...props} branchKey={branch.key} />
                </li>
              ))}
            </ul>
            {readOnly || ranges.bounds.length >= GRAPH_LIMITS.bounds ? null : (
              <Button
                type='button'
                variant='outline'
                className='justify-self-start'
                onClick={() =>
                  edit(
                    addBound(
                      graph,
                      node.id,
                      Number(ranges.bounds.at(-1) ?? 0) * 2 || 1,
                    ),
                  )
                }
              >
                <Plus aria-hidden='true' />
                {t('luongDuyet.range.addBound')}
              </Button>
            )}
          </>
        ) : (
          <>
            <ul className='grid gap-2'>
              {node.branches.map((branch, index) => {
                const last = index === node.branches.length - 1;
                return (
                  <li
                    key={branch.key}
                    className={cn(
                      'grid gap-2 rounded-lg border p-2',
                      focused === branch.key && 'border-primary',
                    )}
                  >
                    <div className='flex items-center gap-2'>
                      <Input
                        aria-label={t('luongDuyet.branch.name')}
                        value={branch.label ?? ''}
                        disabled={readOnly}
                        placeholder={
                          last
                            ? t('luongDuyet.branch.otherwise')
                            : t('luongDuyet.branch.nameHint')
                        }
                        maxLength={80}
                        onChange={(event) =>
                          edit(
                            patchBranch(graph, node.id, branch.key, {
                              label: event.target.value,
                            }),
                          )
                        }
                      />
                      <Switch
                        checked={branch.active}
                        disabled={readOnly}
                        aria-label={t('luongDuyet.branch.active')}
                        onCheckedChange={(active) =>
                          edit(
                            patchBranch(graph, node.id, branch.key, { active }),
                          )
                        }
                      />
                    </div>
                    {last ? (
                      <p className='text-13 text-muted-foreground'>
                        {t('luongDuyet.branch.otherwiseHint')}
                      </p>
                    ) : (
                      <ConditionsEditor
                        conditions={branch.when ?? []}
                        context={context}
                        path={`branches.${index}.when`}
                        emptyText={t('luongDuyet.branch.noCondition')}
                        onChange={(when) =>
                          edit(
                            setBranchConditions(
                              graph,
                              node.id,
                              branch.key,
                              when,
                            ),
                          )
                        }
                      />
                    )}
                    <BranchEnd {...props} branchKey={branch.key} />
                    {readOnly ? null : (
                      <div className='flex flex-wrap gap-2'>
                        {last ? null : (
                          <>
                            <Button
                              type='button'
                              variant='ghost'
                              size='sm'
                              disabled={index === 0}
                              onClick={() =>
                                edit(
                                  moveBranch(graph, node.id, branch.key, 'up'),
                                )
                              }
                            >
                              <ArrowUp aria-hidden='true' />
                              {t('luongDuyet.menu.left')}
                            </Button>
                            <Button
                              type='button'
                              variant='ghost'
                              size='sm'
                              disabled={index >= node.branches.length - 2}
                              onClick={() =>
                                edit(
                                  moveBranch(
                                    graph,
                                    node.id,
                                    branch.key,
                                    'down',
                                  ),
                                )
                              }
                            >
                              <ArrowDown aria-hidden='true' />
                              {t('luongDuyet.menu.right')}
                            </Button>
                            {node.branches.length > 2 ? (
                              <Button
                                type='button'
                                variant='ghost'
                                size='sm'
                                onClick={() =>
                                  edit(removeBranch(graph, node.id, branch.key))
                                }
                              >
                                <Trash2 aria-hidden='true' />
                                {t('luongDuyet.branch.remove')}
                              </Button>
                            ) : null}
                          </>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {readOnly ||
            node.branches.length >= GRAPH_LIMITS.conditionBranches ? null : (
              <Button
                type='button'
                variant='outline'
                className='justify-self-start'
                onClick={() => edit(addBranch(graph, node.id))}
              >
                <Plus aria-hidden='true' />
                {t('luongDuyet.branch.add')}
              </Button>
            )}
          </>
        )}
      </TabsContent>
      <TabsContent value='other' className='mt-3 grid gap-3'>
        {ranges ? (
          <>
            <FieldRow label={t('luongDuyet.range.empty')} htmlFor={`${base}-e`}>
              <ChoiceSelect
                value={ranges.empty}
                ariaLabel={t('luongDuyet.range.empty')}
                options={node.branches.map((branch, index) => ({
                  value: branch.key,
                  label:
                    branch.label ||
                    t('luongDuyet.branch.number', { n: index + 1 }),
                }))}
                onChange={(key) => edit(setEmptyBranch(graph, node.id, key))}
              />
            </FieldRow>
            {readOnly ? null : (
              <Button
                type='button'
                variant='outline'
                className='justify-self-start'
                onClick={() => edit(rangesToRules(graph, node.id))}
              >
                {t('luongDuyet.range.toRules')}
              </Button>
            )}
          </>
        ) : readOnly || !asRanges ? null : (
          <Button
            type='button'
            variant='outline'
            className='justify-self-start'
            onClick={() => edit(rulesToRanges(graph, node.id))}
          >
            {t('luongDuyet.range.toRanges')}
          </Button>
        )}
      </TabsContent>
    </Tabs>
  );
}

/** "Đi hết nhánh thì": go on, approve now, or refuse Gửi duyệt (a Điều kiện branch). */
function BranchEnd(
  props: PanelProps & {
    readonly node: ConditionNode;
    readonly branchKey: string;
  },
): ReactElement {
  const { t } = useTranslation();
  const branch = props.node.branches.find(
    (item) => item.key === props.branchKey,
  )!;
  return (
    <div className='grid gap-1'>
      <ChoiceSelect
        value={branch.end ?? 'continue'}
        ariaLabel={t('luongDuyet.branch.end')}
        options={(['continue', 'approve', 'refuse'] as const).map((value) => ({
          value,
          label: t(`luongDuyet.branch.ends.${value}`),
        }))}
        onChange={(end) =>
          props.edit(
            patchBranch(props.graph, props.node.id, branch.key, {
              end: end as 'continue' | 'approve' | 'refuse',
            }),
          )
        }
      />
      {branch.end === 'refuse' ? (
        <Input
          aria-label={t('luongDuyet.branch.refuseMessage')}
          placeholder={t('luongDuyet.branch.refuseMessage')}
          defaultValue={branch.refuseMessage ?? ''}
          disabled={props.readOnly}
          maxLength={300}
          onBlur={(event) =>
            props.edit(
              patchBranch(props.graph, props.node.id, branch.key, {
                refuseMessage: event.target.value,
              }),
            )
          }
        />
      ) : null}
    </div>
  );
}

function ParallelPanel(
  props: PanelProps & { readonly node: ParallelNode },
): ReactElement {
  const { t } = useTranslation();
  const { graph, node, edit, readOnly } = props;
  return (
    <div className='grid gap-3'>
      <p className='text-13 text-muted-foreground'>
        {t('luongDuyet.parallel.hint')}
      </p>
      <ul className='grid gap-2'>
        {node.branches.map((branch, index) => (
          <li
            key={branch.key}
            className='flex items-center gap-2 rounded-lg border p-2'
          >
            <Input
              aria-label={t('luongDuyet.branch.name')}
              value={branch.label ?? ''}
              disabled={readOnly}
              maxLength={80}
              placeholder={t('luongDuyet.branch.number', { n: index + 1 })}
              onChange={(event) =>
                edit(
                  patchBranch(graph, node.id, branch.key, {
                    label: event.target.value,
                  }),
                )
              }
            />
            {readOnly || node.branches.length <= 2 ? null : (
              <Button
                type='button'
                variant='ghost'
                size='icon'
                aria-label={t('luongDuyet.branch.remove')}
                onClick={() => edit(removeBranch(graph, node.id, branch.key))}
              >
                <Trash2 aria-hidden='true' />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {readOnly ||
      node.branches.length >= GRAPH_LIMITS.parallelBranches ? null : (
        <Button
          type='button'
          variant='outline'
          className='justify-self-start'
          onClick={() => edit(addBranch(graph, node.id))}
        >
          <Plus aria-hidden='true' />
          {t('luongDuyet.branch.add')}
        </Button>
      )}
      <FieldRow label={t('luongDuyet.parallel.allEmpty')}>
        <SegmentedButtons
          value={node.whenAllEmpty}
          ariaLabel={t('luongDuyet.parallel.allEmpty')}
          disabled={readOnly}
          options={[
            { value: 'skip', label: t('luongDuyet.empty.skip') },
            { value: 'error', label: t('luongDuyet.empty.error') },
          ]}
          onChange={(whenAllEmpty) =>
            edit(patchFork(graph, node.id, { whenAllEmpty }))
          }
        />
      </FieldRow>
    </div>
  );
}

/** "Hôm nay: Phạm Quốc Bảo": who holds the role the step names right now (`roleHolders`, at most three names). */
function TodayLine({
  node,
  holders,
}: {
  readonly node: StepNode;
  readonly holders: RoleHolders | undefined;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const lines: string[] = [];
  const standIns: string[] = [];
  for (const source of node.who) {
    const key =
      source.kind === 'role'
        ? source.role
        : source.kind === 'user'
          ? source.userIds.map((id) => `user:${id}`)
          : undefined;
    for (const one of key === undefined ? [] : [key].flat()) {
      if (!one) continue;
      const held = holders?.[one];
      if (!held?.people.length) continue;
      if (source.kind === 'role') {
        const more = held.total - held.people.length;
        lines.push(
          held.people.map((person) => person.name).join(', ') +
            (more > 0 ? ` ${t('luongDuyet.today.more', { n: more })}` : ''),
        );
      }
      // "Đang uỷ quyền cho Ngô Thị Mai đến 14/12": from the delegations in force, for the people shown.
      for (const person of held.people)
        if (person.delegate)
          standIns.push(
            t('luongDuyet.today.delegate', {
              to: person.delegate.name,
              until: new Date(person.delegate.until).toLocaleDateString(
                i18n.language,
                { day: '2-digit', month: '2-digit' },
              ),
            }),
          );
    }
  }
  if (!lines.length && !standIns.length) return null;
  return (
    <p className='text-13 text-muted-foreground' data-flow-today=''>
      {lines.length ? (
        <>
          {t('luongDuyet.today.label')}{' '}
          <strong className='font-semibold text-foreground'>
            {lines.join('; ')}
            {standIns.length ? '.' : ''}
          </strong>{' '}
        </>
      ) : null}
      {standIns.join(' ')}
    </p>
  );
}
