/**
 * The operations on a phone, where the diagram would only scroll sideways (`sx-moi-dt-quy-trinh`): a numbered list from
 * first to last; what is made at the same time stands together, one row for each line of work.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight } from 'lucide-react';
import { Fragment, type ReactElement, type ReactNode } from 'react';

import { topologicalOrder } from '../../../../server/manufacturing/operation-graph.js';
import { indexedSteps, type FlowStep } from './model.js';

/** Stages in order: a step every other one comes before or after stands alone; the rest between two such are one stage. */
function stagesOf(before: readonly (readonly number[])[]): number[][][] {
  const order = topologicalOrder(before) ?? before.map((_, index) => index);
  const ancestors = before.map(() => new Set<number>());
  for (const index of order)
    for (const from of before[index]) {
      ancestors[index].add(from);
      for (const older of ancestors[from]) ancestors[index].add(older);
    }
  const alone = (index: number): boolean =>
    order.every(
      (other) =>
        other === index ||
        ancestors[index].has(other) ||
        ancestors[other].has(index),
    );
  const stages: number[][][] = [];
  let group: number[] = [];
  const close = (): void => {
    if (!group.length) return;
    // Lines of work: the steps of the stage joined to each other.
    const lines: number[][] = [];
    for (const index of group) {
      const joined = lines.filter((line) =>
        line.some((other) => before[index].includes(other)),
      );
      const line = joined[0] ?? [];
      if (!joined.length) lines.push(line);
      for (const more of joined.slice(1)) {
        line.push(...more);
        lines.splice(lines.indexOf(more), 1);
      }
      line.push(index);
    }
    stages.push(lines);
    group = [];
  };
  for (const index of order) {
    if (alone(index)) {
      close();
      stages.push([[index]]);
    } else group.push(index);
  }
  close();
  return stages;
}

export function FlowPhoneList({
  steps,
  renderCard,
  label,
  stacked = false,
}: {
  readonly steps: readonly FlowStep[];
  readonly renderCard: (step: FlowStep) => ReactNode;
  readonly label: string;
  /** While editing, a card holds pickers: one to a row, or their names are cut. */
  readonly stacked?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const stages = stagesOf(indexedSteps(steps));
  return (
    <ol data-slot='flow-list' aria-label={label} className='grid gap-3'>
      {stages.map((lines, at) => {
        const together = lines.length > 1 || lines[0].length > 1;
        return (
          <li key={steps[lines[0][0]].key} className='flex items-start gap-3'>
            <span className='grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold tabular-nums'>
              {at + 1}
            </span>
            <div className='grid min-w-0 flex-1 gap-2'>
              {together && lines.length > 1 ? (
                <p className='text-sm font-semibold text-primary'>
                  {t('manufacturingShort.flow.beside')}
                </p>
              ) : null}
              {lines.map((line) => (
                <div
                  key={steps[line[0]].key}
                  className={
                    stacked
                      ? 'grid gap-1.5'
                      : 'flex flex-wrap items-stretch gap-1.5'
                  }
                >
                  {line.map((index, place) => (
                    <Fragment key={steps[index].key}>
                      {place > 0 ? (
                        <ArrowRight
                          className={
                            stacked
                              ? 'size-3.5 rotate-90 justify-self-center text-muted-foreground'
                              : 'size-3.5 shrink-0 self-center text-muted-foreground'
                          }
                          aria-hidden
                        />
                      ) : null}
                      <div
                        className={
                          together && !stacked
                            ? 'w-[calc(50%-1rem)] min-w-0'
                            : 'w-full min-w-0'
                        }
                      >
                        {renderCard(steps[index])}
                      </div>
                    </Fragment>
                  ))}
                </div>
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
