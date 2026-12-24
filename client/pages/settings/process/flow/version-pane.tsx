import {
  diffFlows,
  mergeFlows,
  type ChangeOp,
  type FlowChange,
  type FlowGraph,
} from '@erp2/approval-graph';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon, XIcon } from 'lucide-react';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';

import type { FlowField, FlowNames } from '../flow-model.js';
import { Canvas } from './canvas.js';
import { useVersions, type LogLine, type VersionDetail } from './log-data.js';
import { changeSentence } from './log-words.js';
import { OpMark } from './op-mark.js';
import { stepNumbers } from './model.js';
import { PhoneList } from './phone.js';
import { useDescribe } from './use-describe.js';
import { fieldLabel } from '#components/approval/field-label';

const EMPTY: FlowGraph = { schema: 2, nodes: [] } as unknown as FlowGraph;
const NONE = new Set<string>();
const noop = () => undefined;

const OP_TEXT: Readonly<Record<ChangeOp, string>> = {
  add: 'text-(--status-success)',
  remove: 'text-destructive',
  change: 'text-(--status-warning)',
};
const OP_FILL: Readonly<Record<ChangeOp, string>> = {
  add: 'bg-(--status-success)',
  remove: 'bg-destructive',
  change: 'bg-(--status-warning)',
};

/**
 * The version picked in the Nhật ký tab (docs/design/luong-duyet-dag.md, 5.10; mock-v4 42-46): its diagram, read only,
 * with the toggle "Xem bản này | So với Bản N". Compared, it draws both versions as one diagram (`mergeFlows`): what was
 * added has a green frame, what was removed a dashed red one with a line through the words, what changed an amber one,
 * and a strip of sentences above it (`diffFlows`) each of which finds its place on the diagram. A version of the old
 * shape (levels) is a numbered list with no diagram and no comparison.
 */
export function VersionPane({
  type,
  flowId,
  version,
  compare,
  line,
  previous,
  others,
  fields,
  names,
  phone,
  floating,
  onCompare,
  onClose,
}: {
  readonly type: string;
  readonly flowId: string | undefined;
  readonly version: number;
  readonly compare: number | null;
  readonly line: LogLine | undefined;
  /** The version before this one: what "So với" compares with when none was asked for. */
  readonly previous: number | null;
  /** The other versions of the flow the log shows, newest first: the choices of "Bản N so với [Bản M]". */
  readonly others: readonly number[];
  readonly fields: readonly FlowField[];
  readonly names: FlowNames;
  readonly phone: boolean;
  /** Narrower than two panes: the pane floats over the timeline. */
  readonly floating: boolean;
  readonly onCompare: (version: number | null) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const against = compare ?? previous;
  const wanted = useMemo(
    () => (compare ? [version, compare] : [version]),
    [version, compare],
  );
  const loaded = useVersions(flowId, wanted);
  const shown = loaded.byVersion.get(version);
  const other = compare ? loaded.byVersion.get(compare) : undefined;
  const comparing = Boolean(compare);
  const [selected, setSelected] = useState<string | null>(null);
  const diagram = useRef<HTMLDivElement>(null);

  // Names the version carries are kept over those the page learned.
  const merged = useMemo<FlowNames>(
    () => ({
      ...names,
      user: (id) =>
        shown?.refs.users[id] ?? other?.refs.users[id] ?? names.user(id),
      unit: (id) =>
        shown?.refs.units[id] ?? other?.refs.units[id] ?? names.unit(id),
    }),
    [names, shown, other],
  );

  const older =
    comparing && other && shown
      ? other.version < shown.version
        ? other
        : shown
      : undefined;
  const newer =
    comparing && other && shown
      ? other.version < shown.version
        ? shown
        : other
      : undefined;
  const result = useMemo(() => {
    if (!older?.graph || !newer?.graph) return null;
    return {
      merge: mergeFlows(older.graph, newer.graph),
      changes: diffFlows(older.graph, newer.graph),
    };
  }, [older, newer]);
  const marks = useMemo(() => {
    const out = new Map<string, ChangeOp>();
    if (!result) return out;
    for (const id of result.merge.added) out.set(id, 'add');
    for (const id of result.merge.removed) out.set(id, 'remove');
    for (const id of Object.keys(result.merge.changed)) out.set(id, 'change');
    for (const [id, op] of Object.entries(result.merge.branches))
      out.set(id, op);
    return out;
  }, [result]);

  const graph: FlowGraph = result?.merge.graph ?? shown?.graph ?? EMPTY;
  const { describe, issueText } = useDescribe(graph, fields, merged);
  const positions = useMemo(() => stepNumbers(graph), [graph]);

  const find = (change: FlowChange) => {
    const id =
      change.what === 'branch' && change.branch
        ? `${change.node}:${change.branch}`
        : change.node;
    setSelected(id);
    diagram.current
      ?.querySelector(`[data-node-id="${CSS.escape(id)}"]`)
      ?.scrollIntoView?.({
        block: 'center',
        inline: 'center',
        behavior: 'smooth',
      });
  };

  const fieldTitle = (name: string): string => {
    const field = fields.find((item) => item.name === name);
    return field ? fieldLabel(field, t) : name;
  };
  const choices = others.filter((item) => item !== version);
  const stamp = (value: string | null): string =>
    value
      ? new Date(value).toLocaleString(i18n.language, {
          dateStyle: 'short',
          timeStyle: 'short',
        })
      : '';
  const who = shown
    ? shown.savedById?.startsWith('migration:') || !shown.savedByName
      ? t('luongDuyet.log.system')
      : shown.savedByName
    : '';

  const header = (
    <header className='grid gap-2 border-b px-4 py-3'>
      <div className='flex items-center gap-2'>
        {phone ? (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('luongDuyet.log.pane.back')}
            onClick={onClose}
          >
            <ArrowLeftIcon aria-hidden />
          </Button>
        ) : null}
        <h2 className='flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-16 font-semibold'>
          {comparing && against && choices.length ? (
            <>
              {t('luongDuyet.log.pane.compareTitle', { n: version })}
              <Select
                items={choices.map((item) => ({
                  value: String(item),
                  label: t('luongDuyet.log.version', { n: item }),
                }))}
                value={String(against)}
                onValueChange={(next) => {
                  if (next !== null) onCompare(Number(next));
                }}
              >
                <SelectTrigger
                  size='sm'
                  className='w-auto min-w-28 font-medium'
                  aria-label={t('luongDuyet.log.pane.compareWith')}
                  data-compare-pick=''
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {choices.map((item) => (
                      <SelectItem key={item} value={String(item)}>
                        {t('luongDuyet.log.version', { n: item })}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </>
          ) : (
            t('luongDuyet.log.pane.title', { n: version })
          )}
        </h2>
        {phone ? null : (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('luongDuyet.log.pane.close')}
            onClick={onClose}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </div>
      {shown ? (
        <p className='text-13 text-muted-foreground'>
          {t('luongDuyet.log.pane.meta', { who, at: stamp(shown.savedAt) })}
          {'. '}
          {shown.usedTo
            ? t('luongDuyet.log.pane.usedRange', {
                from: stamp(shown.usedFrom),
                to: stamp(shown.usedTo),
              })
            : t('luongDuyet.log.pane.usedNow')}
        </p>
      ) : null}
      {against && line?.schema !== 1 ? (
        <div
          role='group'
          aria-label={t('luongDuyet.log.pane.title', { n: version })}
          className='inline-flex w-fit rounded-md border p-0.5'
        >
          <button
            type='button'
            aria-pressed={!comparing}
            className={cn(
              'rounded px-3 py-1 text-14 pointer-coarse:min-h-11',
              !comparing && 'bg-accent font-medium',
            )}
            onClick={() => onCompare(null)}
          >
            {t('luongDuyet.log.pane.view')}
          </button>
          <button
            type='button'
            aria-pressed={comparing}
            className={cn(
              'rounded px-3 py-1 text-14 pointer-coarse:min-h-11',
              comparing && 'bg-accent font-medium',
            )}
            onClick={() => onCompare(against)}
          >
            {t('luongDuyet.log.pane.compare', { n: against })}
          </button>
        </div>
      ) : null}
    </header>
  );

  let body: ReactElement;
  if (loaded.error)
    body = (
      <div className='grid justify-items-start gap-3 p-4'>
        <p role='alert' className='text-14 text-destructive'>
          {t('luongDuyet.log.pane.loadError')}
        </p>
        <Button type='button' variant='outline' onClick={loaded.retry}>
          {t('luongDuyet.log.retry')}
        </Button>
      </div>
    );
  else if (!flowId || loaded.loading || !shown || (comparing && !other))
    body = (
      <div className='grid gap-3 p-4' aria-busy='true'>
        <Skeleton className='h-8 w-64' />
        <Skeleton className='h-72 w-full' />
      </div>
    );
  else if (!shown.graph || (comparing && !other?.graph))
    body = (
      <div className='grid gap-3 p-4'>
        {comparing ? (
          <p className='text-14 text-muted-foreground'>
            {t('luongDuyet.log.pane.noCompare')}
          </p>
        ) : null}
        <LevelList version={shown} />
      </div>
    );
  else
    body = (
      <>
        {result ? (
          <div className='grid gap-2 border-b px-4 py-3' data-log-summary=''>
            <p
              className='flex flex-wrap gap-x-4 gap-y-1 text-13'
              aria-label={t('luongDuyet.log.pane.summary', {
                n: older?.version,
              })}
            >
              {(['add', 'remove', 'change'] as const)
                .filter((op) => result.changes.some((c) => c.op === op))
                .map((op) => (
                  <span
                    key={op}
                    className={cn('flex items-center gap-1.5', OP_TEXT[op])}
                  >
                    <span
                      aria-hidden='true'
                      className={cn('size-2.5 rounded-sm', OP_FILL[op])}
                    />
                    {t(`luongDuyet.log.pane.legend.${op}`, {
                      count: result.changes.filter((c) => c.op === op).length,
                    })}
                  </span>
                ))}
            </p>
            {result.changes.length ? (
              <ul className='grid gap-1'>
                {result.changes.map((change) => (
                  <li
                    key={`${change.op}:${change.what}:${change.node}:${change.branch ?? ''}:${change.field ?? ''}`}
                  >
                    <button
                      type='button'
                      className='flex w-full items-start gap-2 rounded-md px-1 py-0.5 text-left text-14 hover:bg-hover pointer-coarse:min-h-11'
                      onClick={() => find(change)}
                    >
                      <OpMark op={change.op} />
                      <span className='min-w-0 break-words'>
                        {changeSentence(t, change, i18n.language, {
                          fieldTitle,
                        })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className='text-14 text-muted-foreground'>
                {t('luongDuyet.log.pane.noChanges')}
              </p>
            )}
          </div>
        ) : null}
        <div
          ref={diagram}
          data-log-diagram=''
          data-log-phone={phone ? '' : undefined}
          className='min-h-0 flex-1 overflow-auto bg-(--table-head)'
        >
          {phone ? (
            <>
              <style>{phoneMarks(marks)}</style>
              <PhoneList
                graph={graph}
                issues={[]}
                describe={describe}
                issueText={issueText}
                positions={positions}
                selected={selected}
                readOnly
                run={{ path: null, dimBranches: NONE }}
                onSelect={noop}
                onAdd={noop}
              />
            </>
          ) : (
            <Canvas
              graph={graph}
              issues={[]}
              describe={describe}
              issueText={issueText}
              positions={positions}
              selected={selected}
              changed={NONE}
              rejectOf={null}
              zoom={1}
              readOnly
              {...(comparing ? { marks } : {})}
              onSelect={setSelected}
              onHover={noop}
              onAdd={noop}
              onMenu={noop}
              onRejectMenu={noop}
            />
          )}
        </div>
      </>
    );

  return (
    <section
      data-version-pane=''
      aria-label={t('luongDuyet.log.pane.title', { n: version })}
      data-type={type}
      className={cn(
        'flex min-h-0 flex-col bg-background',
        phone
          ? 'fixed inset-x-0 top-12 bottom-0 z-40'
          : floating
            ? 'absolute inset-y-0 right-0 z-20 w-[min(36rem,92%)] border-l shadow-lg'
            : 'h-full',
      )}
    >
      {header}
      {body}
    </section>
  );
}

/** A version of the old shape: its levels as a numbered list (docs/design/luong-duyet-dag.md, 5.10, "Bản cũ"). */
function LevelList({
  version,
}: {
  readonly version: VersionDetail;
}): ReactElement {
  const { t } = useTranslation();
  const levels = version.definition.levels ?? [];
  return (
    <section
      aria-label={t('luongDuyet.log.pane.levels')}
      className='grid gap-2'
    >
      <h3 className='text-14 font-semibold'>
        {t('luongDuyet.log.pane.levels')}
      </h3>
      <ol className='grid divide-y rounded-lg border bg-card'>
        {levels
          .map((level, index) => ({ level, n: index + 1 }))
          .map(({ level, n }) => (
            <li key={n} className='px-3 py-2 text-14'>
              <span className='font-medium'>
                {t('luongDuyet.log.pane.level', { n })}
              </span>
              {level.title ? `: ${level.title}` : ''}
            </li>
          ))}
      </ol>
    </section>
  );
}

/** The phone's rows cannot take a mark prop (the list is another stream's file), so the colours come by node id. */
function phoneMarks(marks: ReadonlyMap<string, ChangeOp>): string {
  const rule = (op: ChangeOp): string =>
    op === 'add'
      ? 'border-width:2px;border-color:var(--status-success)'
      : op === 'remove'
        ? 'border-width:2px;border-style:dashed;border-color:var(--destructive);text-decoration:line-through'
        : 'border-width:2px;border-color:var(--status-warning)';
  return [...marks]
    .filter(([id]) => !id.includes(':'))
    .map(
      ([id, op]) =>
        `[data-log-phone] [data-node-id="${id.replace(/["\\]/gu, '')}"]{${rule(op)}}`,
    )
    .join('\n');
}
