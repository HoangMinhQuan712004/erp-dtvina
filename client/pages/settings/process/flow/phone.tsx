import {
  indexNodes,
  placeKey,
  type FlowGraph,
  type FlowIssue,
  type Place,
} from '@erp2/approval-graph';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Plus,
  Send,
  Split,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { cx } from './cx.js';

import type { Describe } from './canvas.js';
import { emptyBranch, issuesAt } from './model.js';

/**
 * The flow on a phone (docs/design/luong-duyet-dag.md, 5.2, "Điện thoại"): a vertical list in the order the steps run.
 * A Điều kiện or Song song opens a group, each branch a section with its name; every gap has a "+" that is always
 * visible and 44px high by touch. A card opens the same panel as on a wide screen, as a sheet from the bottom.
 */
export function PhoneList({
  graph,
  issues,
  describe,
  issueText,
  positions,
  selected,
  readOnly,
  run,
  onSelect,
  onAdd,
}: {
  readonly graph: FlowGraph;
  readonly issues: readonly FlowIssue[];
  readonly describe: Describe;
  readonly issueText: (issue: FlowIssue) => string;
  readonly positions: ReadonlyMap<string, number>;
  readonly selected: string | null;
  readonly readOnly: boolean;
  /**
   * The list of one run (Lượt chạy, mock-v2 22, 23): nothing opens a panel, so every row is plain text, a card says what
   * happened at the step in its tone (green done, amber waiting, red stuck), what the document did not pass dims, and the
   * foot names only the way the run goes. The same list as the flow page, never a second one.
   */
  readonly run?: {
    readonly path: ReadonlySet<string> | null;
    readonly dimBranches: ReadonlySet<string>;
  };
  readonly onSelect: (id: string | null) => void;
  readonly onAdd: (place: Place, anchor: HTMLElement) => void;
}): ReactElement {
  const byId = indexNodes(graph);
  const off = (id: string): boolean =>
    Boolean(run?.path) && !run?.path?.has(id);
  const Row = run ? 'div' : 'button';
  const plus = (place: Place): ReactElement | null =>
    readOnly ? null : (
      <div key={`+${placeKey(place)}`} className='flex justify-center'>
        <Button
          type='button'
          size='icon-xs'
          variant='outline'
          aria-label={describe.words.add}
          data-plus=''
          onClick={(event) => onAdd(place, event.currentTarget)}
        >
          <Plus aria-hidden='true' />
        </Button>
      </div>
    );
  const sequence = (
    from: string,
    stop: string | undefined,
    before: Place,
  ): ReactElement[] => {
    const out: ReactElement[] = [plus(before)!].filter(Boolean);
    let current = from;
    for (let guard = 0; guard < 500 && current !== stop; guard += 1) {
      const node = byId.get(current);
      if (!node || node.kind === 'end') break;
      if (node.kind === 'start') {
        current = node.next;
        continue;
      }
      if (node.kind === 'step') {
        const words = describe.step(node, positions.get(node.id) ?? 0);
        const found = issuesAt(issues, node.id)[0];
        const error = found?.level === 'error' ? found : undefined;
        out.push(
          <Row
            key={node.id}
            {...(run
              ? {}
              : {
                  type: 'button' as const,
                  'aria-pressed': selected === node.id,
                  onClick: () => onSelect(node.id),
                })}
            data-node-id={node.id}
            className={cx(
              'grid w-full gap-0.5 rounded-lg border bg-card px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected === node.id && 'border-primary ring-2 ring-primary',
              (error || words.tone === 'stuck') && 'border-destructive',
              words.tone === 'waiting' && 'border-(--status-warning)',
              off(node.id) && 'opacity-60',
            )}
          >
            <span className='flex items-center gap-2 text-14 font-semibold'>
              <UserCheck
                aria-hidden='true'
                className='size-4 shrink-0 text-primary'
              />
              <span className='min-w-0 flex-1'>{words.title}</span>
            </span>
            <span
              className={cx(
                'flex items-start gap-1 text-12',
                error || words.tone === 'stuck'
                  ? 'font-medium text-destructive'
                  : words.tone === 'waiting'
                    ? 'font-medium text-(--status-warning)'
                    : words.tone === 'done'
                      ? 'font-medium text-(--status-success)'
                      : 'text-muted-foreground',
              )}
            >
              {error ? (
                <AlertCircle
                  aria-hidden='true'
                  className='mt-0.5 size-3.5 shrink-0'
                />
              ) : null}
              {error ? issueText(error) : words.who}
            </span>
            {words.reject ? (
              <span className='text-12 text-destructive'>{words.reject}</span>
            ) : null}
          </Row>,
        );
        out.push(plus({ from: node.id })!);
        current = node.next;
        continue;
      }
      if (node.kind === 'condition' || node.kind === 'parallel') {
        const head = describe.fork(node);
        const Icon = node.kind === 'condition' ? GitBranch : Split;
        const found = issuesAt(issues, node.id)[0];
        out.push(
          <div key={node.id} className='grid gap-2'>
            <Row
              {...(run
                ? {}
                : {
                    type: 'button' as const,
                    'aria-pressed': selected === node.id,
                    onClick: () => onSelect(node.id),
                  })}
              data-node-id={node.id}
              className={cx(
                'grid w-full gap-0.5 rounded-lg border bg-card px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected === node.id && 'border-primary ring-2 ring-primary',
                found?.level === 'error' && 'border-destructive',
                off(node.id) && 'opacity-60',
              )}
            >
              <span className='flex items-center gap-2 text-14 font-semibold'>
                <Icon
                  aria-hidden='true'
                  className='size-4 shrink-0 text-primary'
                />
                {head.title}
              </span>
              <span className='text-12 text-muted-foreground'>{head.sub}</span>
            </Row>
            {node.branches.map((branch, index) => (
              <div
                key={branch.key}
                className={cx(
                  'grid gap-2 pl-4',
                  run?.dimBranches.has(`${node.id}:${branch.key}`) &&
                    'opacity-60',
                )}
              >
                {run ? (
                  <span
                    data-node-id={`${node.id}:${branch.key}`}
                    className='justify-self-start text-12 leading-6 text-muted-foreground'
                  >
                    {describe.branch(node, branch, index)}
                  </span>
                ) : (
                  <button
                    type='button'
                    data-node-id={`${node.id}:${branch.key}`}
                    onClick={() => onSelect(`${node.id}:${branch.key}`)}
                    className='justify-self-start rounded-md bg-muted px-2 text-12 leading-6 text-muted-foreground pointer-coarse:min-h-11'
                  >
                    {describe.branch(node, branch, index)}
                  </button>
                )}
                <div className='grid gap-2 border-s border-border ps-3'>
                  {node.kind === 'condition' &&
                  !run?.dimBranches.has(`${node.id}:${branch.key}`) &&
                  emptyBranch(graph, node, branch) ? (
                    <span
                      data-empty-branch=''
                      className='justify-self-center rounded-md border border-dashed px-2.5 py-1 text-12 text-muted-foreground'
                    >
                      {describe.words[emptyBranch(graph, node, branch)!]}
                    </span>
                  ) : null}
                  {sequence(branch.next, node.join, {
                    from: node.id,
                    branch: branch.key,
                  })}
                </div>
              </div>
            ))}
          </div>,
        );
        const join = byId.get(node.join);
        out.push(plus({ from: node.join })!);
        current = join?.kind === 'join' ? join.next : '';
        continue;
      }
      break;
    }
    return out.filter(Boolean);
  };
  return (
    <div className={cx('grid gap-2', run ? 'p-3' : 'p-4')} data-flow-phone=''>
      <span className='flex items-center justify-center gap-1.5 text-12 text-muted-foreground'>
        <Send aria-hidden='true' className='size-3.5' />
        {describe.words.start}
      </span>
      {sequence('start', undefined, { from: 'start' })}
      <div className='flex flex-wrap items-start justify-center gap-x-6 gap-y-2 pt-2 text-12 text-muted-foreground'>
        <span className='flex items-center gap-1.5'>
          <CheckCircle2 aria-hidden='true' className='size-3.5' />
          {describe.words.approved}
          <ArrowRight aria-hidden='true' className='size-3.5' />
          {describe.words.posted}
        </span>
        {run ? null : (
          <span className='grid'>
            <span className='flex items-center gap-1.5'>
              <XCircle
                aria-hidden='true'
                className='size-3.5 text-destructive'
              />
              {describe.words.refused}
            </span>
            <span className='pl-5'>{describe.words.cancelled}</span>
          </span>
        )}
      </div>
    </div>
  );
}
