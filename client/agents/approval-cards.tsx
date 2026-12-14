import { isGraph, type FlowGraph, type FlowIssue } from '@erp2/approval-graph';
import type { AIToolRendererProps } from '@nocobase/app-plugin-agents/client/chat';
import { useChatPanel } from '@nocobase/app-plugin-agents/client/chat';
import { useTranslation } from '@nocobase/i18n/client';
import { GitMerge, Wand2 } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import { Button } from '#components/ui/button';

import { useProcessTypes } from '../pages/settings/process/data.js';

import {
  discardProposal,
  forcePlaceProposal,
  placeProposal,
  placementOf,
  useFlowBridge,
  type FlowAiPage,
} from './approval-bridge.js';

/**
 * The two cards of the flow page's AI tools (docs/design/luong-duyet-dag.md, 5b.4; mock-v2 16, 17): "Đường đi" for
 * `approval_route` and "Đề xuất" for `approval_flow_propose`. A registered card owns every state of the tool call, so each
 * of the seven states of the SDK part has a line, and nothing is read from an output that is not complete. Neither card
 * saves anything: the proposal goes to the page, and "Lưu luồng" stays the page's own button.
 */

/** The output of a tool as the card reads it; a provider may hand it over as JSON text or wrapped in `{ value }`. */
function outputOf(part: { output?: unknown }): Record<string, unknown> | null {
  let value = part.output;
  if (typeof value === 'string')
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const inner =
    record.type === undefined ? (record.value ?? record.output) : record;
  return inner && typeof inner === 'object'
    ? (inner as Record<string, unknown>)
    : null;
}

const stateOf = (part: object): string =>
  String((part as { state?: string }).state ?? '');

function Frame({
  icon,
  title,
  children,
  slot,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly children?: ReactNode;
  readonly slot: string;
}): ReactElement {
  return (
    <section
      data-slot={slot}
      className='overflow-hidden rounded-lg border bg-card text-14'
    >
      <header className='flex items-center gap-2 border-b px-3 py-2 font-semibold'>
        <span aria-hidden='true' className='text-muted-foreground'>
          {icon}
        </span>
        {title}
      </header>
      {children}
    </section>
  );
}

function Note({
  children,
  tone = 'muted',
  slot,
}: {
  readonly children: ReactNode;
  readonly tone?: 'muted' | 'error';
  readonly slot: string;
}): ReactElement {
  return (
    <div
      data-slot={slot}
      className={`rounded-lg border px-3 py-2 text-14 ${tone === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
    >
      {children}
    </div>
  );
}

/* ----------------------------------------------------------------------- Đường đi (approval_route) */

interface RouteStep {
  readonly index: number;
  readonly title: string;
  readonly after: readonly number[];
  readonly status: 'waiting' | 'skipped' | 'error';
  readonly members: readonly {
    readonly name: string | null;
    readonly delegate?: { readonly name: string | null };
  }[];
}

interface RouteAnswer {
  readonly type: string;
  readonly document: string | null;
  readonly values: Readonly<Record<string, unknown>>;
  readonly steps: readonly RouteStep[];
  readonly refused: { readonly message: string } | null;
}

function routeOf(output: Record<string, unknown> | null): RouteAnswer | null {
  if (
    !output ||
    typeof output.type !== 'string' ||
    !Array.isArray(output.steps)
  )
    return null;
  return {
    type: output.type,
    document: typeof output.document === 'string' ? output.document : null,
    values:
      output.values && typeof output.values === 'object'
        ? (output.values as Record<string, unknown>)
        : {},
    steps: (output.steps as RouteStep[]).filter(
      (step) => step && typeof step.title === 'string',
    ),
    refused:
      output.refused && typeof output.refused === 'object'
        ? (output.refused as { message: string })
        : null,
  };
}

/** Steps that wait on the same earlier steps run at once ("Cùng lúc"): they share one number. */
function rowsOf(steps: readonly RouteStep[]): RouteStep[][] {
  const rows: RouteStep[][] = [];
  for (const step of steps) {
    const last = rows.at(-1);
    if (
      last &&
      step.after.length > 0 &&
      last[0].after.join() === step.after.join()
    )
      last.push(step);
    else rows.push([step]);
  }
  return rows;
}

export function RouteCard(props: AIToolRendererProps): ReactElement {
  const { t, i18n } = useTranslation();
  const { part } = props;
  const state = stateOf(part);
  const bridge = useFlowBridge();
  const answer = state === 'output-available' ? routeOf(outputOf(part)) : null;
  if (state === 'output-error' || state === 'output-denied')
    return (
      <Note tone='error' slot='approval-route-card'>
        {t('luongDuyet.ai.route.failed')}
      </Note>
    );
  if (!answer)
    return (
      <Note slot='approval-route-card'>
        {state === 'output-available'
          ? t('luongDuyet.ai.route.failed')
          : t('luongDuyet.ai.route.reading')}
      </Note>
    );
  const page = bridge.page?.type === answer.type ? bridge.page : null;
  const number = new Intl.NumberFormat(i18n.language);
  const what =
    answer.document ??
    Object.entries(answer.values)
      .map(
        ([name, value]) =>
          `${page?.fieldTitle(name) ?? name} ${typeof value === 'number' ? number.format(value) : String(value)}`,
      )
      .join(', ');
  const values = answer.values;
  const showing =
    page?.trying !== null &&
    page?.trying !== undefined &&
    JSON.stringify(page.trying) === JSON.stringify(values);
  return (
    <Frame
      slot='approval-route-card'
      icon={<GitMerge className='size-4' />}
      title={t('luongDuyet.ai.route.title', { what })}
    >
      <ol className='grid gap-1.5 px-3 py-2'>
        {rowsOf(answer.steps).map((row, at) => (
          <li key={row[0].index} className='flex gap-3'>
            <span className='w-4 shrink-0 font-semibold text-muted-foreground'>
              {at + 1}
            </span>
            <span className='min-w-0'>
              {row.length > 1 ? `${t('luongDuyet.ai.route.together')} ` : ''}
              {row
                .map((step) => {
                  const people = step.members
                    .map((member) =>
                      member.delegate
                        ? t('luongDuyet.ai.route.delegated', {
                            name: member.delegate.name ?? '',
                            from: member.name ?? '',
                          })
                        : (member.name ?? ''),
                    )
                    .join(', ');
                  return step.status === 'waiting'
                    ? row.length > 1
                      ? people
                      : `${step.title}: ${people}`
                    : `${step.title}: ${t(`luongDuyet.ai.route.${step.status}`)}`;
                })
                .join(t('luongDuyet.ai.route.and'))}
            </span>
          </li>
        ))}
        {answer.refused ? (
          <li className='text-destructive'>{answer.refused.message}</li>
        ) : null}
      </ol>
      {page && Object.keys(values).length > 0 ? (
        <footer className='border-t px-3 py-2'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={showing}
            onClick={() => page.tryWith(values)}
          >
            {showing
              ? t('luongDuyet.ai.route.showing')
              : t('luongDuyet.ai.route.show')}
          </Button>
        </footer>
      ) : null}
    </Frame>
  );
}

/* --------------------------------------------------------------------- Đề xuất (approval_flow_propose) */

export interface Proposal {
  readonly type: string;
  readonly graph: FlowGraph;
  readonly issues: readonly FlowIssue[];
  readonly changes: readonly string[];
}

function proposalOf(output: Record<string, unknown> | null): Proposal | null {
  if (
    !output ||
    typeof output.type !== 'string' ||
    !isGraph(output.graph) ||
    !Array.isArray(output.changes)
  )
    return null;
  return {
    type: output.type,
    graph: output.graph,
    issues: Array.isArray(output.issues)
      ? (output.issues as FlowIssue[]).filter(
          (issue) => issue && typeof issue.level === 'string',
        )
      : [],
    changes: output.changes.filter(
      (line): line is string => typeof line === 'string',
    ),
  };
}

/** The page the message was asked on, from the browser snapshot saved with the message (never from what the model says). */
function askedOn(
  context: AIToolRendererProps['context'],
  type: string,
): { readonly visit: string; readonly revision: number } | null {
  const items = context.sourceContext?.ui?.items ?? [];
  const item = items.find(
    (entry) => entry.kind === 'approval-flow-draft' && entry.id === type,
  ) as { visit?: unknown; revision?: unknown } | undefined;
  return item &&
    typeof item.visit === 'string' &&
    typeof item.revision === 'number'
    ? { visit: item.visit, revision: item.revision }
    : null;
}

/**
 * What a proposal looks like and does in the panel, shared by the card of the application's own agent (`ProposeCard`) and the
 * card of an agent on a runner (`bash-card.tsx`, which loads the stored proposal by its id): the changes, the verdict, the
 * automatic placement on the open diagram, "Bỏ đề xuất". `live` is decided by the caller (first drawn before the call was
 * finished, and not a shared reader view): history places nothing.
 */
export function ProposalCard({
  token,
  proposal,
  live,
  context,
}: {
  readonly token: string;
  readonly proposal: Proposal;
  readonly live: boolean;
  readonly context: AIToolRendererProps['context'];
}): ReactElement {
  const { t } = useTranslation();
  const { page } = useFlowBridge();
  const chat = useChatPanel();
  const asked = askedOn(context, proposal.type);
  const here: FlowAiPage | null =
    page && page.type === proposal.type && page.canEdit ? page : null;
  const sameVisit = Boolean(here && asked && asked.visit === here.visit);
  // Seen being made, and by the person who asked (not a shared reader): only then may it go on the diagram without a click.
  const fresh = Boolean(
    sameVisit && here && asked && asked.revision === here.revision,
  );
  const placement = placementOf(token);
  // The name of the flow, for the note that says which page to open (a title is a translation key, as on the definitions list).
  const types = useProcessTypes();
  const titleKey = types.data?.data.find(
    (row) => row.type === proposal.type,
  )?.title;
  const flowTitle = titleKey
    ? t(titleKey, { defaultValue: proposal.type })
    : proposal.type;

  // A live proposal asked of this very page, with no hand edit since the question, goes on the diagram by itself, once.
  const { graph, type } = proposal;
  useEffect(() => {
    if (live && fresh && !placementOf(token)) placeProposal(token, type, graph);
  }, [graph, type, live, fresh, token]);

  const errors = proposal.issues.filter((issue) => issue.level === 'error');
  const firstError = errors[0];
  const verdict = errors.length
    ? t('luongDuyet.ai.propose.errors', {
        n: errors.length,
        first: firstError
          ? (here?.issueText(firstError) ?? firstError.message)
          : '',
      })
    : t('luongDuyet.ai.propose.ok');
  const placed = placement && !placement.discarded;
  const canDiscard = Boolean(placed && here && here.graph === placement.after);
  const title = placement?.discarded
    ? t('luongDuyet.ai.propose.discarded')
    : placed
      ? t('luongDuyet.ai.propose.placed')
      : t('luongDuyet.ai.propose.title');
  return (
    <Frame
      slot='approval-propose-card'
      icon={<Wand2 className='size-4' />}
      title={title}
    >
      <div className='grid gap-1.5 px-3 py-2'>
        {proposal.changes.map((line, at) => (
          <p key={at}>{line}</p>
        ))}
        <p
          className={
            errors.length ? 'text-destructive' : 'text-(--status-success)'
          }
        >
          {verdict}
        </p>
        {!placed && !here ? (
          <p className='text-muted-foreground'>
            {t('luongDuyet.ai.propose.elsewhere', { title: flowTitle })}
          </p>
        ) : null}
      </div>
      {placed || here ? (
        <footer className='flex flex-wrap gap-2 border-t px-3 py-2'>
          {placed ? (
            <>
              {canDiscard ? (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() => discardProposal(token)}
                >
                  {t('luongDuyet.ai.propose.discard')}
                </Button>
              ) : null}
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='md:hidden'
                onClick={() => chat.closeChat()}
              >
                {t('luongDuyet.ai.propose.view')}
              </Button>
            </>
          ) : (
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() =>
                forcePlaceProposal(token, proposal.type, proposal.graph)
              }
            >
              {fresh
                ? t('luongDuyet.ai.propose.place')
                : t('luongDuyet.ai.propose.replace')}
            </Button>
          )}
        </footer>
      ) : null}
    </Frame>
  );
}

export function ProposeCard(props: AIToolRendererProps): ReactElement {
  const { t } = useTranslation();
  const { part, message, context } = props;
  const state = stateOf(part);
  /** The state this card was first drawn in: a call that was already finished then is history, and history places nothing. */
  const [first] = useState(state);
  const proposal =
    state === 'output-available' ? proposalOf(outputOf(part)) : null;
  const token = `${message.id}:${(part as { toolCallId?: string }).toolCallId ?? ''}`;

  if (state === 'output-error')
    return (
      <Note tone='error' slot='approval-propose-card'>
        {t('luongDuyet.ai.propose.failed')}
      </Note>
    );
  if (state === 'output-denied')
    return (
      <Note slot='approval-propose-card'>
        {t('luongDuyet.ai.propose.denied')}
      </Note>
    );
  if (!proposal)
    return (
      <Note slot='approval-propose-card'>
        {state === 'output-available'
          ? t('luongDuyet.ai.propose.failed')
          : t('luongDuyet.ai.propose.drafting')}
      </Note>
    );
  return (
    <ProposalCard
      token={token}
      proposal={proposal}
      live={first !== 'output-available' && !context.readOnly}
      context={context}
    />
  );
}
