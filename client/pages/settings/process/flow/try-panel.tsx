import { useTranslation } from '@nocobase/i18n/client';
import {
  indexNodes,
  type FlowGraph,
  type StepNode,
} from '@erp2/approval-graph';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';

import type { FlowField } from '../flow-model.js';
import { FieldRow } from '../flow-parts.js';
import { readFields, type TryState } from './try-model.js';
import {
  useSampleDocs,
  type SampleDoc,
  type Trial,
  type useFlowApi,
} from './data.js';
import { fieldLabel } from '#components/approval/field-label';

/**
 * "Thử với chứng từ" (docs/design/luong-duyet-dag.md, 5.5, 5.4b): a sample document, or the values typed for the
 * fields a Điều kiện reads, and the path it takes, drawn on the diagram at once (the browser runs the same `routeOf` as
 * the server) and who approves each step on it (the server's `resolve`, 300 ms after the last change). "Giả sử bước X
 * từ chối" shows where a rejection there goes and which steps start again.
 */

export function TryPanel({
  type,
  graph,
  fields,
  state,
  onChange,
  api,
  trialKey,
}: {
  readonly type: string;
  readonly graph: FlowGraph;
  readonly fields: readonly FlowField[];
  readonly state: TryState;
  readonly onChange: (state: TryState) => void;
  readonly api: ReturnType<typeof useFlowApi>;
  /** Changes whenever the diagram changes, to ask again. */
  readonly trialKey: string;
}): ReactElement {
  const { t } = useTranslation();
  const samples = useSampleDocs(type, true).data?.data ?? [];
  const names = readFields(graph);
  // The answer carries the question it answered: while they differ, the figures shown are the last ones (dimmed).
  const record = JSON.stringify(state.record);
  const asked = `${trialKey}|${record}|${state.documentId ?? ''}|${state.rejectAt}`;
  const [answer, setAnswer] = useState<{
    readonly asked: string;
    readonly result: Trial | null;
  }>({ asked: '', result: null });
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      api
        .trial({
          definition: graph,
          values: { ...state.record },
          ...(state.documentId ? { documentId: state.documentId } : {}),
          ...(state.rejectAt ? { rejectAt: state.rejectAt } : {}),
        })
        .then((reply) => {
          if (current) setAnswer({ asked, result: reply.data });
        })
        .catch(() => {
          if (current) setAnswer({ asked, result: null });
        });
    }, 300);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `asked` stands for the diagram, the values and the assumption.
  }, [asked]);
  const result = answer.result;
  const failed = answer.asked === asked && answer.result === null;
  const pending = answer.asked !== asked;
  const byId = useMemo(() => indexNodes(graph), [graph]);
  const stepChoices: Choice[] = [
    { value: '', label: t('luongDuyet.try.none') },
    ...graph.nodes
      .filter((node): node is StepNode => node.kind === 'step')
      .map((node) => ({
        value: node.id,
        label: node.title || t('luongDuyet.step.untitled', { n: '' }).trim(),
      })),
  ];
  const sampleChoices: Choice[] = [
    { value: '', label: t('luongDuyet.try.typed') },
    ...samples.map((doc: SampleDoc) => ({
      value: doc.id,
      label: doc.number ?? doc.id,
    })),
  ];
  const fieldTitle = (name: string): string => {
    const field = fields.find((item) => item.name === name);
    return field ? fieldLabel(field, t) : name;
  };
  return (
    <section
      aria-label={t('luongDuyet.try.title')}
      data-flow-try=''
      className='grid min-h-0 content-start gap-3 p-4'
    >
      <h2 className='text-14 font-semibold'>{t('luongDuyet.try.title')}</h2>
      <FieldRow label={t('luongDuyet.try.sample')}>
        <ChoiceSelect
          searchable
          value={state.documentId ?? ''}
          options={sampleChoices}
          ariaLabel={t('luongDuyet.try.sample')}
          onChange={(id) => {
            const doc = samples.find((item) => item.id === id);
            onChange({
              ...state,
              ...(id ? { documentId: id } : { documentId: undefined }),
              record: { ...doc?.values },
            });
          }}
        />
      </FieldRow>
      {state.documentId
        ? null
        : names.map((name) => (
            <FieldRow key={name} label={fieldTitle(name)}>
              <Input
                inputMode='decimal'
                value={
                  typeof state.record[name] === 'number' ||
                  typeof state.record[name] === 'string'
                    ? String(state.record[name])
                    : ''
                }
                onChange={(event) => {
                  const raw = event.target.value;
                  const next = { ...state.record };
                  if (raw === '') delete next[name];
                  else
                    next[name] = Number.isNaN(Number(raw)) ? raw : Number(raw);
                  onChange({ ...state, record: next });
                }}
              />
            </FieldRow>
          ))}
      <FieldRow label={t('luongDuyet.try.assume')}>
        <ChoiceSelect
          value={state.rejectAt}
          options={stepChoices}
          ariaLabel={t('luongDuyet.try.assume')}
          onChange={(rejectAt) => onChange({ ...state, rejectAt })}
        />
      </FieldRow>
      <div aria-live='polite' className='grid gap-2'>
        {failed ? (
          <p className='text-13 text-destructive'>
            {t('luongDuyet.try.failed')}
          </p>
        ) : !result ? (
          <Skeleton className='h-16 w-full' />
        ) : (
          <TrialResult result={result} pending={pending} byId={byId} />
        )}
      </div>
    </section>
  );
}

function TrialResult({
  result,
  pending,
  byId,
}: {
  readonly result: Trial;
  readonly pending: boolean;
  readonly byId: ReadonlyMap<string, { readonly kind: string }>;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className={pending ? 'grid gap-2 opacity-60' : 'grid gap-2'}>
      {result.refused ? (
        <p className='text-14 text-destructive'>
          {result.refused.message || t('luongDuyet.try.refused')}
        </p>
      ) : result.steps.length === 0 ? (
        <p className='text-14 text-muted-foreground'>
          {t('luongDuyet.try.direct')}
        </p>
      ) : (
        <ol className='grid gap-2'>
          {result.steps.map((step) => (
            <li key={step.index} className='grid gap-0.5 rounded-lg border p-2'>
              <span className='text-14 font-semibold'>{step.title}</span>
              <span className='text-13 text-muted-foreground'>
                {step.status === 'skipped'
                  ? t('luongDuyet.try.skipped')
                  : step.status === 'error'
                    ? t('luongDuyet.try.nobody')
                    : step.members
                        .map((member) =>
                          member.delegate
                            ? t('luongDuyet.try.delegate', {
                                name: member.name ?? member.id,
                                to: member.delegate.name ?? member.delegate.id,
                              })
                            : (member.name ?? member.id),
                        )
                        .join(', ') || t('luongDuyet.try.nobody')}
              </span>
            </li>
          ))}
        </ol>
      )}
      {result.rejected ? (
        <p className='text-13 text-destructive' data-flow-rejected=''>
          {t(
            `luongDuyet.try.goes.${result.rejected.target === 'submitter' || result.rejected.target === 'end' || result.rejected.target === 'choose' ? result.rejected.target : 'step'}`,
            {
              step:
                result.steps.find(
                  (step) => step.node === result.rejected!.target,
                )?.title ??
                (byId.has(result.rejected.target)
                  ? result.rejected.target
                  : ''),
            },
          )}{' '}
          {t(`luongDuyet.resubmit.${result.rejected.resubmit}`)}
        </p>
      ) : null}
    </div>
  );
}
