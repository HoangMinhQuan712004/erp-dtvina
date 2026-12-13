import { createUuid, useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, FileText, Sparkles } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

import { SegmentedButtons } from '#components/segmented-buttons';
import { refusalOf } from '#components/approval/model';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Textarea } from '#components/ui/textarea';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { typePath, useProcessTypes } from './data.js';
import {
  useFollowing,
  type ApproverPreview,
  type Impact,
  type SampleDocument,
  type Suggestions,
  type Template,
} from './design-api.js';
import {
  draftPayload,
  laneKey,
  modeOf,
  type Draft,
  type Lane,
} from './design-model.js';
import { stepLabel } from './design-step-model.js';
import { LaneTree, type LaneActions } from './design-tree.js';
import type { useApproverEnv } from './approver-model.js';
import {
  conditionsSentence,
  type FlowCondition,
  type FlowLevel,
  type FlowListItem,
} from './flow-model.js';

type Env = ReturnType<typeof useApproverEnv>;
type Tab = 'suggest' | 'copy' | 'words';

const NOOP_ACTIONS: LaneActions = {
  rename: () => undefined,
  setConditions: () => undefined,
  setLevels: () => undefined,
  moveValue: () => undefined,
  move: () => undefined,
  remove: () => undefined,
  revert: () => undefined,
  fix: () => undefined,
};

/** A template's lanes as a draft: new lanes, no saved flow behind them. */
function draftOfTemplate(template: Template): Draft {
  const cases = template.flows.filter((flow) => !flow.isDefault);
  const rest = template.flows.find((flow) => flow.isDefault);
  const lane = (flow: Template['flows'][number]): Lane => ({
    key: laneKey(),
    active: true,
    name: '',
    isDefault: flow.isDefault,
    conditions: flow.isDefault ? [] : flow.definition.conditions,
    levels: flow.definition.levels,
  });
  const lanes = [...cases.map(lane), ...(rest ? [lane(rest)] : [])];
  return { field: template.field ?? null, lanes };
}

/**
 * "Bắt đầu từ một mẫu" (v5/01 to v5/03): shown when the type has no flow. Left, what the other types of the subsystem
 * suggest, or a type to copy from, with the reason in one line; right, the flow it would make and how the last 30 days
 * would have gone through it. One button takes it; "Tự dựng từ đầu" starts with the one step everyone begins with.
 */
export function Templates({
  type,
  env,
  suggestions,
  saving,
  failure,
  onUse,
  onScratch,
  canEdit,
  endLabel,
  footerHost,
}: {
  readonly type: string;
  readonly env: Env;
  readonly suggestions: Suggestions | undefined;
  readonly saving: boolean;
  readonly failure: string | null;
  readonly onUse: (draft: Draft) => void;
  readonly onScratch: () => void;
  readonly canEdit: boolean;
  readonly endLabel: string;
  /** Where the drawer's footer is: the buttons are drawn there, below the scrolling body. */
  readonly footerHost: HTMLElement | null;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<Tab>('suggest');
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const api = useApiClient();
  const [words, setWords] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [wordsError, setWordsError] = useState<string | null>(null);
  const [written, setWritten] = useState<Template['flows'] | null>(null);
  // "Tả bằng lời" needs a chat model: one enabled service that lists a model is enough.
  const models = useListData<{
    data: readonly { models: readonly unknown[] }[];
  }>('agents/models');
  const aiReady = (models.data?.data ?? []).some(
    (service) => service.models.length > 0,
  );
  const types = useProcessTypes();
  const others = (types.data?.data ?? []).filter(
    (item) => item.type !== type && (item.stepCount ?? 0) > 0,
  );
  const source = useListData<{ data: readonly FlowListItem[] }>(
    from
      ? `approvals/flows?type=${encodeURIComponent(from)}`
      : 'approvals/flows',
    { active: Boolean(from) },
  );
  const templates = suggestions?.templates ?? [];
  const copy = useMemo(() => {
    const flows = (source.data?.data ?? []).filter((flow) => flow.active);
    const known = new Set(env.fields.map((field) => field.name));
    const kept: FlowListItem[] = [];
    const missing = new Set<string>();
    let dropped = 0;
    for (const flow of flows) {
      const unknown = flow.definition.conditions.filter(
        (condition) => !known.has(condition.field),
      );
      if (unknown.length && !flow.isDefault) {
        dropped += 1;
        unknown.forEach((condition) => missing.add(condition.field));
      } else kept.push(flow);
    }
    const cases = kept.filter((flow) => !flow.isDefault);
    const rest = kept.find((flow) => flow.isDefault);
    const lane = (flow: FlowListItem): Lane => ({
      key: laneKey(),
      active: true,
      name: '',
      isDefault: flow.isDefault,
      conditions: flow.isDefault ? [] : flow.definition.conditions,
      levels: flow.definition.levels,
    });
    const used = [
      ...new Set(
        cases.flatMap((flow) => flow.definition.conditions.map((c) => c.field)),
      ),
    ];
    return {
      draft: {
        field: used.length === 1 ? used[0] : null,
        lanes: [...cases.map(lane), ...(rest ? [lane(rest)] : [])],
      } satisfies Draft,
      dropped,
      missing: [...missing],
    };
  }, [source.data, env.fields]);

  const picked = templates.find(
    (item) => item.id === (pickedId ?? templates[0]?.id),
  );
  const draft = useMemo<Draft | null>(() => {
    if (tab === 'words')
      return written
        ? draftOfTemplate({ flows: written, field: undefined } as Template)
        : null;
    if (tab === 'suggest') return picked ? draftOfTemplate(picked) : null;
    return from && source.data ? copy.draft : null;
  }, [tab, picked, from, source.data, copy.draft, written]);
  const mode = draft ? modeOf(draft, env.fields, false) : null;
  async function write(): Promise<void> {
    setDrafting(true);
    setWordsError(null);
    try {
      const response = await api.request<{
        data: { flows: Template['flows'] };
      }>({
        path: `process/types/${encodeURIComponent(type)}/draft`,
        method: 'POST',
        json: {
          text: words.trim(),
          roles: env.roles.map((role) => ({
            key: role.value,
            title: role.label,
          })),
        },
        headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
      });
      // The server names a head step "head1"; the screen writes it in words, as a step added by hand.
      setWritten(
        response.data.flows.map((flow) => ({
          ...flow,
          definition: {
            ...flow.definition,
            levels: flow.definition.levels.map((level) =>
              /^head\d+$/u.test(level.title)
                ? { ...level, title: t('quyTrinh5.approver.head1') }
                : level,
            ),
          },
        })),
      );
    } catch (error) {
      setWritten(null);
      setWordsError(t(refusalOf(error).key ?? 'quyTrinh7.tpl.wordsFailed'));
    } finally {
      setDrafting(false);
    }
  }
  const [sampleId, setSampleId] = useState<string | null>(null);
  const samples = useListData<{ data: readonly SampleDocument[] }>(
    `${typePath(type)}/sampleDocuments?limit=10`,
    { keepPreviousData: true },
  );
  const sampleList = samples.data?.data ?? [];
  const sample =
    sampleList.find((item) => item.id === sampleId) ?? sampleList[0];
  const preview = useFollowing<ApproverPreview>(
    `process/types/${encodeURIComponent(type)}/resolve`,
    draft && draft.lanes.length && sample
      ? { flows: draftPayload(draft, () => 'x'), documentId: sample.id }
      : null,
    150,
  );
  const impact = useFollowing<Impact>(
    `process/types/${encodeURIComponent(type)}/impact`,
    draft ? { flows: draftPayload(draft, () => 'x') } : null,
    150,
  );
  const sentence = (lane: Lane): string =>
    lane.isDefault
      ? t('quyTrinh7.lane.rest')
      : conditionsSentence(
          lane.conditions,
          env.fields,
          t,
          env.sentenceNames,
          i18n.language,
          t('quyTrinh7.lane.always'),
        );
  const total = impact.data?.total ?? 0;
  const counts = new Map(
    (impact.data?.lanes ?? []).map((lane) => [lane.key, lane.count]),
  );
  /** "Có", "Không", "Loại phiếu: Thu tiền", "Mọi chứng từ": the branch a lane of a template takes. */
  const branch = (
    flow: {
      isDefault: boolean;
      definition: { conditions: readonly FlowCondition[] };
    },
    several: boolean,
  ): string => {
    if (flow.isDefault)
      return t(several ? 'quyTrinh7.lane.remaining' : 'quyTrinh7.tpl.everyDoc');
    const [condition] = flow.definition.conditions;
    if (flow.definition.conditions.length === 1 && condition?.op === 'eq') {
      if (condition.value === 'true') return t('quyTrinh7.try.yes');
      if (condition.value === 'false') return t('quyTrinh7.try.no');
    }
    return conditionsSentence(
      flow.definition.conditions,
      env.fields,
      t,
      env.sentenceNames,
      i18n.language,
      t('quyTrinh7.lane.always'),
    );
  };
  const chainOf = (levels: readonly FlowLevel[]): string =>
    levels.map((level) => stepLabel(level, env, t)).join(' › ');
  const chainRows = (
    flows: readonly {
      isDefault: boolean;
      definition: {
        conditions: readonly FlowCondition[];
        levels: readonly FlowLevel[];
      };
    }[],
  ): ReactElement => (
    <span className='mt-0.5 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs'>
      {flows.map((flow, index) => (
        <span key={index} className='contents'>
          <span className='text-muted-foreground'>
            {branch(flow, flows.length > 1)}
          </span>
          <span className='min-w-0 font-medium break-words'>
            {chainOf(flow.definition.levels) || t('quyTrinh7.lane.noSteps')}
          </span>
        </span>
      ))}
    </span>
  );
  const radio = (
    id: string,
    selected: boolean,
    onPick: () => void,
    children: ReactElement,
  ): ReactElement => (
    <li key={id}>
      <button
        type='button'
        role='radio'
        aria-checked={selected}
        onClick={onPick}
        className={cn(
          'flex min-h-11 w-full min-w-0 items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring',
          selected && 'border-primary bg-primary/5',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'mt-1 size-4 shrink-0 rounded-full border',
            selected && 'border-4 border-primary',
          )}
        />
        <span className='grid min-w-0 flex-1 gap-0.5'>{children}</span>
      </button>
    </li>
  );
  const reasonLines = (template: Template): ReactElement[] =>
    template.reasons
      // "1 of 1 types does the same" says nothing: a peer count counts from two.
      .filter(
        (reason) =>
          !(
            (reason.code === 'peersChain' || reason.code === 'peersSplit') &&
            Number(reason.types) < 2
          ),
      )
      .map((reason) => (
        <span
          key={reason.code}
          className='flex items-start gap-1.5 text-xs text-muted-foreground'
        >
          <Check
            aria-hidden
            className='mt-0.5 size-3.5 shrink-0 text-(--status-success)'
          />
          <span className='min-w-0'>
            {t(`quyTrinh7.tpl.reason.${reason.code}`, {
              ...reason,
              field:
                typeof reason.field === 'string'
                  ? t(
                      env.fields.find((f) => f.name === reason.field)?.title ??
                        reason.field,
                      { defaultValue: reason.field },
                    )
                  : '',
              values: Array.isArray(reason.values)
                ? reason.values.join(', ')
                : '',
            })}
          </span>
        </span>
      ));
  // Two templates of one kind differ by who approves, so a chain template is named by its chain.
  const templateTitle = (template: Template): string =>
    template.kind === 'chain'
      ? chainOf(
          (template.flows.find((flow) => flow.isDefault) ?? template.flows[0])
            ?.definition.levels ?? [],
        ) || t(`quyTrinh7.tpl.kind.${template.kind}`, { field: '' })
      : t(`quyTrinh7.tpl.kind.${template.kind}`, {
          field: template.field
            ? t(
                env.fields.find((f) => f.name === template.field)?.title ??
                  template.field,
                { defaultValue: template.field },
              )
            : '',
        });
  const tabs: readonly { value: Tab; label: string; disabled?: boolean }[] = [
    { value: 'suggest', label: t('quyTrinh7.tpl.suggest') },
    { value: 'copy', label: t('quyTrinh7.tpl.copy') },
    { value: 'words', label: t('quyTrinh7.tpl.words'), disabled: !aiReady },
  ];
  const results = draft?.lanes ?? [];
  const resultLabel = (lane: Lane): string => {
    const flow = {
      isDefault: lane.isDefault,
      definition: { conditions: lane.conditions },
    };
    return `${branch(flow, results.length > 1)}: ${chainOf(lane.levels) || t('quyTrinh7.lane.noSteps')}`;
  };
  return (
    <section
      className='grid min-w-0 gap-3'
      aria-label={t('quyTrinh7.tpl.title')}
    >
      <div className='grid min-w-0 gap-1.5'>
        <SegmentedButtons
          value={tab}
          ariaLabel={t('quyTrinh7.tpl.title')}
          options={tabs.map((item) => ({
            value: item.value,
            label: item.label,
            disabled: item.disabled,
          }))}
          onChange={setTab}
        />
        {aiReady ? null : (
          <p className='text-xs text-muted-foreground'>
            {t('quyTrinh7.tpl.wordsOff')}{' '}
            <Link
              to='/settings/ai'
              className='font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring'
            >
              {t('quyTrinh7.tpl.wordsOffLink')}
            </Link>
          </p>
        )}
      </div>
      <div className='grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]'>
        <ul role='radiogroup' className='grid min-w-0 gap-2'>
          {tab === 'words' ? (
            <li className='grid gap-2'>
              <Textarea
                value={words}
                onChange={(event) => setWords(event.target.value)}
                maxLength={1000}
                rows={5}
                placeholder={t('quyTrinh7.tpl.wordsExample')}
                aria-label={t('quyTrinh7.tpl.words')}
              />
              {wordsError ? (
                <p className='text-sm text-destructive'>{wordsError}</p>
              ) : null}
              <Button
                type='button'
                variant='outline'
                disabled={words.trim().length < 3 || drafting}
                onClick={() => void write()}
                className='justify-self-start'
              >
                {t(drafting ? 'quyTrinh7.tpl.writing' : 'quyTrinh7.tpl.write')}
              </Button>
            </li>
          ) : null}
          {tab === 'words'
            ? null
            : tab === 'suggest'
              ? templates.map((template, index) => (
                  <Fragment key={template.id}>
                    {index === 1 ? (
                      <li
                        role='presentation'
                        className='mt-1 text-xs text-muted-foreground'
                      >
                        {t('quyTrinh7.tpl.others')}
                      </li>
                    ) : null}
                    {radio(
                      template.id,
                      template.id === picked?.id,
                      () => setPickedId(template.id),
                      <>
                        <span className='flex min-w-0 items-start justify-between gap-2'>
                          <span className='text-sm font-semibold'>
                            {templateTitle(template)}
                          </span>
                          {index === 0 ? (
                            <span className='inline-flex shrink-0 items-center gap-1 rounded-md bg-(--status-success-background) px-2 py-0.5 text-xs font-semibold text-(--status-success)'>
                              <Sparkles aria-hidden className='size-3' />
                              {t('quyTrinh7.tpl.badge')}
                            </span>
                          ) : null}
                        </span>
                        {chainRows(template.flows)}
                        {reasonLines(template)}
                      </>,
                    )}
                  </Fragment>
                ))
              : others.map((item) =>
                  radio(
                    item.type,
                    item.type === from,
                    () => setFrom(item.type),
                    <>
                      <span className='text-sm font-semibold'>
                        {t(item.title, { defaultValue: item.type })}
                      </span>
                      <span className='truncate text-xs text-muted-foreground'>
                        {item.approvers?.join(' › ')}
                      </span>
                      {item.type === from && source.data ? (
                        <span className='text-xs font-medium'>
                          {copy.dropped
                            ? t('quyTrinh7.tpl.copyDrop', {
                                count: copy.dropped,
                                field: copy.missing[0] ?? '',
                              })
                            : t('quyTrinh7.tpl.copyAll')}
                        </span>
                      ) : null}
                    </>,
                  ),
                )}
          {tab === 'suggest' && templates.length === 0 ? (
            <li className='text-sm text-muted-foreground'>
              {t('quyTrinh7.tpl.none')}
            </li>
          ) : null}
        </ul>
        <div className='grid min-w-0 gap-3 rounded-lg border bg-card'>
          {draft && draft.lanes.length ? (
            <>
              <div className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 text-sm'>
                <FileText
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
                <span className='min-w-0 flex-1 basis-48'>
                  {sample ? (
                    <>
                      {t('quyTrinh7.tpl.sample')}{' '}
                      <b className='font-semibold'>
                        {[sample.number ?? sample.id, sample.createdByName]
                          .filter(Boolean)
                          .join(', ')}
                      </b>
                    </>
                  ) : (
                    t('quyTrinh7.try.noDocs')
                  )}
                </span>
                {sampleList.length > 1 ? (
                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button
                          type='button'
                          variant='outline'
                          size='sm'
                          className='pointer-coarse:min-h-11'
                        />
                      }
                    >
                      {t('quyTrinh7.tpl.changeSample')}
                    </PopoverTrigger>
                    <PopoverContent align='end' className='w-72 gap-1 p-1'>
                      <ul className='grid'>
                        {sampleList.map((item) => (
                          <li key={item.id}>
                            <button
                              type='button'
                              onClick={() => setSampleId(item.id)}
                              className='flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
                            >
                              <span className='font-medium'>
                                {item.number ?? item.id}
                              </span>
                              <span className='truncate text-xs text-muted-foreground'>
                                {item.createdByName}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </PopoverContent>
                  </Popover>
                ) : null}
              </div>
              <div className='min-w-0 px-3'>
                <LaneTree
                  draft={draft}
                  mode={mode}
                  field={env.fields.find((f) => f.name === draft.field)}
                  env={env}
                  typeKey={type}
                  endLabel={endLabel}
                  label={(lane) =>
                    lane.isDefault
                      ? t(
                          draft.lanes.length > 1
                            ? 'quyTrinh7.lane.remaining'
                            : 'quyTrinh7.lane.all',
                        )
                      : t('quyTrinh7.lane.n', {
                          n:
                            draft.lanes
                              .filter((item) => !item.isDefault)
                              .indexOf(lane) + 1,
                        })
                  }
                  sentence={sentence}
                  counts={counts}
                  total={total}
                  preview={preview.data}
                  stats={undefined}
                  view='one'
                  issues={[]}
                  changed={() => false}
                  stepChanged={() => false}
                  valueCounts={undefined}
                  selected={null}
                  onSelect={() => undefined}
                  actions={NOOP_ACTIONS}
                  canEdit={false}
                  openStep={null}
                  onOpenStep={() => undefined}
                  percent={(count) =>
                    total ? `${Math.round((count / total) * 100)}%` : ''
                  }
                />
              </div>
              {total ? (
                <div className='grid min-w-0 gap-2 border-t px-3 py-3'>
                  <h4 className='text-sm font-semibold'>
                    {t('quyTrinh7.tpl.result', { count: total })}
                  </h4>
                  {results.map((lane) => {
                    const count = counts.get(lane.key) ?? 0;
                    const share = total ? (count / total) * 100 : 0;
                    return (
                      <div
                        key={lane.key}
                        className='grid min-w-0 items-center gap-x-3 gap-y-1 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_9rem]'
                      >
                        <span className='min-w-0 break-words'>
                          {resultLabel(lane)}
                        </span>
                        <span
                          aria-hidden
                          className='h-2.5 overflow-hidden rounded-full bg-muted'
                        >
                          <span
                            className='block h-full rounded-full bg-primary'
                            style={{ width: `${share}%` }}
                          />
                        </span>
                        <span className='tabular-nums md:text-right'>
                          {t('quyTrinh7.tpl.resultCount', {
                            count,
                            percent: Math.round(share),
                          })}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : (
            <p className='px-3 py-3 text-sm text-muted-foreground'>
              {t('quyTrinh7.tpl.pick')}
            </p>
          )}
          {failure ? (
            <p className='px-3 pb-3 text-sm text-destructive'>{failure}</p>
          ) : null}
        </div>
      </div>
      {footerHost
        ? createPortal(
            <div className='flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2'>
              <button
                type='button'
                onClick={onScratch}
                className='min-h-8 text-sm font-medium text-primary underline hover:no-underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
              >
                {t('quyTrinh7.tpl.scratch')}
              </button>
              <span className='ml-auto min-w-0 text-sm text-muted-foreground max-md:hidden'>
                {t('quyTrinh7.tpl.afterUse')}
              </span>
              <Button
                type='button'
                disabled={!canEdit || !draft || !draft.lanes.length || saving}
                onClick={() => draft && onUse(draft)}
                className='max-md:ml-auto'
              >
                {t('quyTrinh7.tpl.use')}
              </Button>
            </div>,
            footerHost,
          )
        : null}
    </section>
  );
}
