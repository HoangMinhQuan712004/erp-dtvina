import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftRight, Plus, Sparkles } from 'lucide-react';
import {
  useCallback,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react';

import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { AmountInput } from '#components/amount-input';
import { Button } from '#components/ui/button';
import { cn } from '#lib/utils';

import type { ValueCounts } from './design-api.js';
import {
  groupOf,
  SPLIT_GROUPS,
  laneThreshold,
  splittable,
  type Draft,
  type SplitMode,
} from './design-model.js';
import type { FlowField } from './flow-model.js';

const NONE = '__none';

/**
 * "Chia theo" (v4/05, v6/04): one line with the field the flow splits by, in groups by kind, the kind of splitter it
 * brings, "N gợi ý khác" and the button that adds a lane. Every field comes from the type itself, never a fixed one.
 */
export function SplitRow({
  fields,
  draft,
  mode,
  hints,
  canEdit,
  onSplit,
  onAdd,
  onHints,
  onSuggest,
}: {
  readonly fields: readonly FlowField[];
  readonly draft: Draft;
  readonly mode: SplitMode | null;
  /** The other fields worth splitting by (the suggestions), their number shown as a link. */
  readonly hints: number;
  readonly canEdit: boolean;
  readonly onSplit: (field: string | null) => void;
  readonly onAdd: () => void;
  readonly onHints: () => void;
  /** Splits the values that hold the most documents into lanes of their own; null when there is nothing to suggest. */
  readonly onSuggest: (() => void) | null;
}): ReactElement {
  const { t } = useTranslation();
  const options = useMemo<Choice[]>(
    () => [
      {
        value: NONE,
        label: t('quyTrinh7.split.none'),
        group: t('quyTrinh7.split.group.none'),
      },
      ...[...splittable(fields)]
        .sort(
          (a, b) =>
            SPLIT_GROUPS.indexOf(groupOf(a)!) -
            SPLIT_GROUPS.indexOf(groupOf(b)!),
        )
        .map((field) => ({
          value: field.name,
          label: t(field.title, { defaultValue: field.name }),
          group: t(`quyTrinh7.split.group.${groupOf(field)}`),
        })),
    ],
    [fields, t],
  );
  return (
    <div className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2'>
      <ArrowLeftRight
        aria-hidden
        className='size-4 shrink-0 text-muted-foreground'
      />
      <span className='text-sm font-semibold'>
        {t('quyTrinh7.split.label')}
      </span>
      <ChoiceSelect
        value={draft.field ?? NONE}
        onChange={(value) => onSplit(value === NONE ? null : value)}
        options={options}
        ariaLabel={t('quyTrinh7.split.label')}
        disabled={!canEdit}
        className='w-64 max-w-full'
      />
      {mode ? (
        <span className='rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground'>
          {t(`quyTrinh7.split.kind.${mode}`)}
        </span>
      ) : null}
      {hints > 0 ? (
        <button
          type='button'
          onClick={onHints}
          className='min-h-7 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
        >
          {t('quyTrinh7.split.hints', { count: hints })}
        </button>
      ) : null}
      {canEdit && onSuggest ? (
        <button
          type='button'
          onClick={onSuggest}
          className='inline-flex min-h-7 items-center gap-1 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
        >
          <Sparkles aria-hidden className='size-3.5' />
          {t('quyTrinh7.split.suggestLanes')}
        </button>
      ) : null}
      {canEdit && draft.field && mode && mode !== 'yesno' ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='ml-auto pointer-coarse:min-h-11'
          onClick={onAdd}
        >
          <Plus aria-hidden />
          {t(
            mode === 'scale'
              ? 'quyTrinh7.split.addStep'
              : 'quyTrinh7.split.addLane',
          )}
        </Button>
      ) : null}
    </div>
  );
}

/** A round upper end for the axis: 1, 2, 2.5, 5 or 10 times a power of ten. */
function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const unit = [1, 2, 2.5, 5, 10].find((step) => step * power >= value) ?? 10;
  return unit * power;
}

/**
 * The thresholds of a number field as one bar (v4/03): a handle for each threshold, dragged or moved with the arrow
 * keys, the amount typed above it, the range between two handles named with the people who approve it, and the spread of
 * the last 30 days faint under the bar. The axis starts at 0, so a negative value does not shift it.
 */
export function ThresholdBar({
  draft,
  counts,
  canEdit,
  formatter,
  chain,
  onThreshold,
  onTitle,
}: {
  readonly draft: Draft;
  readonly counts: ValueCounts | undefined;
  readonly canEdit: boolean;
  /** An amount in words: "100 triệu". */
  readonly formatter: (value: number) => string;
  /** Who approves in a lane: "Trưởng đơn vị › Kế toán trưởng". */
  readonly chain: (laneKey: string) => string;
  readonly onThreshold: (laneKey: string, value: number) => void;
  readonly onTitle: (laneKey: string) => string;
}): ReactElement | null {
  const { t } = useTranslation();
  const track = useRef<HTMLDivElement>(null);
  const field = draft.field;
  const cases = useMemo(
    () =>
      draft.lanes
        .filter((lane) => !lane.isDefault)
        .map((lane) => ({
          lane,
          value: Number(laneThreshold(lane, field ?? '') ?? Number.NaN),
        }))
        .filter((item) => Number.isFinite(item.value))
        .sort((a, b) => a.value - b.value),
    [draft.lanes, field],
  );
  const rest = draft.lanes.find((lane) => lane.isDefault);
  const top = Math.max(
    counts?.max ?? 0,
    ...cases.map((item) => item.value * 1.4),
  );
  const domain = niceCeil(top);
  const step = Math.max(1, 10 ** (Math.floor(Math.log10(domain)) - 2));
  const at = (value: number): number =>
    Math.min(100, Math.max(0, (value / domain) * 100));
  const valueAt = useCallback(
    (clientX: number): number => {
      const box = track.current?.getBoundingClientRect();
      if (!box || box.width === 0) return 0;
      const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
      return Math.max(step, Math.round((ratio * domain) / step) * step);
    },
    [domain, step],
  );
  const drag = (key: string) => (event: PointerEvent<HTMLButtonElement>) => {
    if (!canEdit) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const move = (next: globalThis.PointerEvent): void =>
      onThreshold(key, valueAt(next.clientX));
    const stop = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  };
  const keys =
    (key: string, value: number) =>
    (event: KeyboardEvent<HTMLButtonElement>) => {
      const by = event.shiftKey ? step * 10 : step;
      if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
        event.preventDefault();
        onThreshold(key, value + by);
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
        event.preventDefault();
        onThreshold(key, Math.max(step, value - by));
      }
    };
  if (!field || cases.length === 0) return null;
  const buckets = counts?.buckets ?? [];
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const ranges = [
    {
      key: rest?.key ?? '',
      value: null as number | null,
      head: t('quyTrinh7.split.range.below', {
        value: formatter(cases[0].value),
      }),
    },
    ...cases.map((item) => ({
      key: item.lane.key,
      value: item.value,
      head: t('quyTrinh7.split.range.from', { value: formatter(item.value) }),
    })),
  ];
  const name = (laneKey: string): string => (laneKey ? onTitle(laneKey) : '');
  return (
    <div className='grid min-w-0 gap-2'>
      <div className='relative hidden h-9 md:block'>
        {cases.map((item) => (
          <span
            key={item.lane.key}
            className='absolute top-0 w-36 -translate-x-1/2'
            style={{ left: `${Math.min(92, Math.max(8, at(item.value)))}%` }}
          >
            <AmountInput
              value={item.value}
              onValue={(next) => {
                const number = Number(next);
                if (Number.isFinite(number) && number > 0)
                  onThreshold(item.lane.key, number);
              }}
              aria-label={name(item.lane.key)}
              disabled={!canEdit}
              className='h-8 text-right'
            />
          </span>
        ))}
      </div>
      <div ref={track} className='relative h-2.5 rounded-full bg-muted'>
        {cases.map((item, index) => {
          const next = cases[index + 1];
          return (
            <span
              key={item.lane.key}
              aria-hidden
              className='absolute inset-y-0 bg-primary'
              style={{
                left: `${at(item.value)}%`,
                width: `${(next ? at(next.value) : 100) - at(item.value)}%`,
                opacity: 0.35 + 0.65 * ((index + 1) / cases.length),
              }}
            />
          );
        })}
        {cases.map((item) => (
          <button
            key={item.lane.key}
            type='button'
            role='slider'
            aria-label={name(item.lane.key)}
            aria-valuemin={step}
            aria-valuemax={domain}
            aria-valuenow={item.value}
            aria-valuetext={formatter(item.value)}
            disabled={!canEdit}
            onPointerDown={drag(item.lane.key)}
            onKeyDown={keys(item.lane.key, item.value)}
            className='absolute top-1/2 h-6 w-3 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none rounded-sm border-2 border-background bg-primary shadow focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:h-9 pointer-coarse:w-5'
            style={{ left: `${at(item.value)}%` }}
          />
        ))}
      </div>
      {buckets.length ? (
        <div aria-hidden className='relative h-8 opacity-40'>
          {buckets.map((bucket, index) => {
            const from = Math.max(0, bucket.from);
            const to = Math.min(domain, bucket.to);
            return to > from ? (
              <span
                key={index}
                className='absolute bottom-0 rounded-t-sm bg-primary/60'
                style={{
                  left: `${at(from)}%`,
                  width: `${Math.max(0.5, at(to) - at(from) - 0.2)}%`,
                  height: `${Math.max(6, (bucket.count / peak) * 100)}%`,
                }}
              />
            ) : null;
          })}
        </div>
      ) : null}
      <div className='flex justify-between text-xs text-muted-foreground tabular-nums'>
        <span>0</span>
        <span>
          {t('quyTrinh7.split.range.axis', {
            value: formatter(domain),
            count: counts?.total ?? 0,
          })}
        </span>
      </div>
      <ul
        className='grid min-w-0 gap-2 md:gap-4 md:[grid-template-columns:repeat(var(--ranges),minmax(0,1fr))]'
        style={{ '--ranges': ranges.length } as CSSProperties}
        data-testid='threshold-ranges'
      >
        {ranges.map((range) => (
          <li key={range.key} className='grid min-w-0 gap-0.5 text-sm'>
            <b className='font-semibold break-words'>{range.head}</b>
            {range.value !== null && canEdit ? (
              <span className='w-44 md:hidden'>
                <AmountInput
                  value={range.value}
                  onValue={(next) => {
                    const number = Number(next);
                    if (Number.isFinite(number) && number > 0)
                      onThreshold(range.key, number);
                  }}
                  aria-label={name(range.key)}
                  className='h-9 text-right pointer-coarse:min-h-11'
                />
              </span>
            ) : null}
            <span className='text-muted-foreground break-words'>
              {chain(range.key) || t('quyTrinh7.lane.noSteps')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The spread of a number or date field over the last 30 days with a mark where each lane begins (v6/04): the person
 * sees how many documents each threshold takes before moving it.
 */
export function Distribution({
  counts,
  draft,
  formatter,
}: {
  readonly counts: ValueCounts | undefined;
  readonly draft: Draft;
  readonly formatter: (value: number) => string;
}): ReactElement | null {
  const { t } = useTranslation();
  const buckets = counts?.buckets;
  if (!counts || !buckets?.length || !draft.field) return null;
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const marks = draft.lanes
    .filter((lane) => !lane.isDefault)
    .map((lane) => Number(laneThreshold(lane, draft.field!)))
    .filter((value) => Number.isFinite(value));
  const min = buckets[0].from;
  const max = buckets[buckets.length - 1].to;
  return (
    <figure
      className='grid min-w-0 gap-1'
      aria-label={t('quyTrinh7.split.distribution', { count: counts.total })}
    >
      <div className='relative flex h-14 min-w-0 items-end gap-px'>
        {buckets.map((bucket, index) => (
          <span
            key={index}
            className={cn(
              'min-w-0 flex-1 rounded-t-sm bg-primary/30',
              marks.some((mark) => mark <= bucket.from) && 'bg-primary/60',
            )}
            style={{ height: `${Math.max(4, (bucket.count / peak) * 100)}%` }}
          />
        ))}
        {marks.map((mark) =>
          max > min ? (
            <span
              key={mark}
              aria-hidden
              className='absolute top-0 bottom-0 w-px bg-primary'
              style={{
                left: `${Math.min(100, Math.max(0, ((mark - min) / (max - min)) * 100))}%`,
              }}
            />
          ) : null,
        )}
      </div>
      <figcaption className='flex justify-between text-xs text-muted-foreground tabular-nums'>
        <span>{formatter(min)}</span>
        <span>{formatter(max)}</span>
      </figcaption>
    </figure>
  );
}
