/**
 * The road of one document as a diagram (mockups dv-q2, dv-q7, dv-r1): who made it, each step, each "Điều kiện" with
 * what it looked at and the branch taken, the branches not taken faded under it on a dashed line, steps that run at once one over the
 * other, and what follows. Across on a wide box, downwards on a narrow one. A flow without a diagram reads as a line.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowDown, ArrowRight, GitBranch } from 'lucide-react';
import { Fragment, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import {
  passedBranchText,
  useBranchNames,
  type Node,
  type RouteGraph,
  type TakenRoute,
} from './road-branches.js';
import { fieldLabel } from './field-label.js';
import { formatValue } from './model.js';
import { formatMoney, isMoneyField } from './money.js';
import { STEP_CARD, STEP_WORD, type StepState } from './step-state.js';

export interface RoadCard {
  readonly key: string;
  /** The diagram's node this card stands for. */
  readonly node?: string | null;
  readonly label: ReactNode;
  readonly word?: ReactNode;
  readonly lead?: ReactNode;
  readonly name: ReactNode;
  readonly note?: ReactNode;
  readonly state: StepState;
}

interface Passed {
  readonly key: string;
  readonly why: string;
  readonly what: string;
}

interface Fork {
  readonly node: Node;
  readonly taken: string;
}

type Column =
  | { readonly kind: 'card'; readonly cards: readonly RoadCard[] }
  | {
      readonly kind: 'fork';
      readonly fork: Fork;
      readonly passed: readonly Passed[];
    };

/** A column with what stands on the line into it. */
type Drawn = Column & { via?: string };

export function RoadDiagram({
  type,
  graph,
  route,
  start,
  steps,
  end,
}: {
  readonly type: string;
  readonly graph: RouteGraph | null | undefined;
  readonly route: TakenRoute | null | undefined;
  readonly start: RoadCard;
  readonly steps: readonly RoadCard[];
  readonly end: RoadCard | null;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { fieldOf, branchName } = useBranchNames(type, graph);
  const nodes = new Map((graph?.nodes ?? []).map((node) => [node.id, node]));
  /** The step titles from a node up to a join, every branch of what forks inside. */
  const titles = (from: string | undefined, stop: string | undefined) => {
    const found: string[] = [];
    let current = from;
    for (
      let guard = 0;
      guard < 100 && current && current !== stop;
      guard += 1
    ) {
      const node = nodes.get(current);
      if (!node || node.kind === 'end') break;
      if (node.kind === 'step') found.push(node.title ?? '');
      if (node.join) {
        for (const branch of node.branches ?? [])
          found.push(...titles(branch.next, node.join));
        current = nodes.get(node.join)?.next;
      } else current = node.next;
    }
    return found;
  };

  const columns: Drawn[] = [{ kind: 'card', cards: [start] }];
  let via: string | undefined;
  const push = (column: Column) => {
    columns.push({ ...column, via });
    via = undefined;
  };
  const byNode = new Map(steps.map((card) => [card.node, card]));
  const walk = (from: string | undefined, stop: string | undefined) => {
    let current = from;
    for (
      let guard = 0;
      guard < 100 && current && current !== stop;
      guard += 1
    ) {
      const node = nodes.get(current);
      if (!node || node.kind === 'end') return;
      if (node.kind === 'step') {
        const card = byNode.get(node.id);
        if (card) push({ kind: 'card', cards: [card] });
        current = node.next;
      } else if (node.kind === 'condition') {
        const taken = node.branches?.find(
          (branch) => branch.key === route?.choices[node.id],
        );
        if (taken) {
          const walked = titles(taken.next, node.join);
          push({
            kind: 'fork',
            fork: { node, taken: branchName(node, taken) },
            passed: (node.branches ?? [])
              .filter((branch) => branch !== taken && branch.active)
              .map((branch) => {
                const said = passedBranchText(
                  titles(branch.next, node.join),
                  walked,
                );
                return {
                  key: `${node.id}:${branch.key}`,
                  why: branchName(node, branch),
                  what: t(`docRoad.${said.key}`, { steps: said.steps }),
                };
              }),
          });
          via = branchName(node, taken);
          walk(taken.next, node.join);
        }
        current = node.join ? nodes.get(node.join)?.next : undefined;
      } else if (node.kind === 'parallel') {
        const cards = (node.branches ?? []).flatMap((branch) => {
          const inside: RoadCard[] = [];
          let at: string | undefined = branch.next;
          for (let n = 0; n < 50 && at && at !== node.join; n += 1) {
            const step = nodes.get(at);
            const card = step ? byNode.get(step.id) : undefined;
            if (card) inside.push(card);
            at = step?.join ? nodes.get(step.join)?.next : step?.next;
          }
          return inside;
        });
        if (cards.length) push({ kind: 'card', cards });
        current = node.join ? nodes.get(node.join)?.next : undefined;
      } else current = node.next;
    }
  };
  // A diagram whose steps carry their node is walked; anything else is its steps in order.
  if (graph && steps.some((card) => card.node && nodes.has(card.node)))
    walk(nodes.get('start')?.next, undefined);
  else for (const card of steps) push({ kind: 'card', cards: [card] });
  if (end) push({ kind: 'card', cards: [end] });
  else if (via) push({ kind: 'card', cards: [] });

  const value = (node: Node): string => {
    const field = fieldOf(node);
    const held = node.rule?.field
      ? route?.values?.[node.rule.field]
      : undefined;
    if (held === undefined || held === null || held === '') return '';
    return field && isMoneyField(field) && Number.isFinite(Number(held))
      ? formatMoney(Number(held), i18n.language)
      : formatValue(held, field?.type ?? '', i18n.language, t);
  };

  return (
    <div data-slot='road-diagram' className='@container min-w-0'>
      <ol className='flex min-w-0 flex-col items-stretch @2xl:flex-row @2xl:items-start @2xl:overflow-x-auto'>
        {columns.map((column, at) => (
          <Fragment
            key={column.kind === 'fork' ? column.fork.node.id : `c${at}`}
          >
            {at > 0 ? (
              <li
                aria-hidden={column.via ? undefined : true}
                className={cn(
                  'flex shrink-0 items-center justify-center gap-1 text-muted-foreground @2xl:h-24 @2xl:flex-col @2xl:px-0.5',
                  column.via ? '@2xl:px-1.5' : '@2xl:min-w-6',
                )}
              >
                {column.via ? (
                  <span className='text-center text-xs font-semibold whitespace-nowrap text-foreground'>
                    {column.via}
                  </span>
                ) : null}
                <ArrowDown className='size-4 @2xl:hidden' />
                <ArrowRight className='hidden size-4 @2xl:block' />
              </li>
            ) : null}
            <li className='flex min-w-0 flex-col gap-2 @2xl:min-w-32 @2xl:flex-1'>
              {column.kind === 'fork' ? (
                <div
                  data-slot='road-fork'
                  className='grid min-h-24 content-center gap-1 rounded-xl border border-tone-violet-border bg-tone-violet-surface/40 p-3'
                >
                  <span className='flex items-center gap-2 text-[0.8125rem] font-semibold text-tone-violet-foreground'>
                    <GitBranch className='size-4 shrink-0' />
                    {fieldOf(column.fork.node)
                      ? t('luongDuyet.fork.by', {
                          field: fieldLabel(fieldOf(column.fork.node)!, t),
                        })
                      : t('luongDuyet.fork.condition')}
                  </span>
                  <b className='text-sm tabular-nums'>
                    {value(column.fork.node) || column.fork.taken}
                  </b>
                </div>
              ) : (
                column.cards.map((card) => <Box key={card.key} card={card} />)
              )}
              {column.kind === 'fork'
                ? column.passed.map((branch) => (
                    <div key={branch.key} data-slot='road-passed'>
                      <span className='-mt-2 flex items-center gap-2 pl-6 text-xs font-semibold text-muted-foreground'>
                        <span className='h-7 border-l-2 border-dashed' />
                        {branch.why}
                      </span>
                      <div className='rounded-xl border border-dashed bg-muted/40 px-3 py-2 text-[0.8125rem] text-muted-foreground'>
                        {branch.what}
                      </div>
                    </div>
                  ))
                : null}
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}

function Box({ card }: { readonly card: RoadCard }): ReactElement {
  return (
    <div
      data-slot='road-card'
      data-state={card.state}
      className={cn(
        'grid min-h-24 content-start gap-1 rounded-xl border p-3',
        STEP_CARD[card.state],
      )}
    >
      <span className='flex flex-wrap items-baseline justify-between gap-x-2 text-[0.8125rem]'>
        <span className='text-muted-foreground'>{card.label}</span>
        {card.word ? (
          <span className={cn('font-semibold', STEP_WORD[card.state])}>
            {card.word}
          </span>
        ) : null}
      </span>
      <span className='flex min-w-0 items-center gap-2 text-sm font-semibold'>
        {card.lead}
        <span className='min-w-0 break-words'>{card.name}</span>
      </span>
      {card.note ? (
        <span className='text-[0.8125rem] leading-4 text-muted-foreground'>
          {card.note}
        </span>
      ) : null}
    </div>
  );
}
