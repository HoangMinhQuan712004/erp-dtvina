import type { ReactElement } from 'react';

import { dayText } from '#lib/day-text';

import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import type { WorkOfLine } from '../order/model.js';
import { PaperLink } from './refs.js';
import { usePlanWords } from './words.js';

/** Under a line of a sales order: each work order that makes it, the step it stands at and when it is planned to end. */
export function WorksOfLine({
  works,
}: {
  readonly works: readonly WorkOfLine[];
}): ReactElement | null {
  const { words, figure, moment } = usePlanWords();
  if (!works.length) return null;
  return (
    <>
      {works.map(({ id, number, end, plannedEnd, step }, index) => (
        <span
          key={id ?? index}
          data-slot='dtv-work-of-line'
          className='mt-1 block text-13'
        >
          <PaperLink
            to={id ? `${WORK_ORDER_PATH}/${encodeURIComponent(id)}` : undefined}
          >
            {number ?? words('lines.someWork')}
          </PaperLink>{' '}
          {[
            step
              ? words(`works.${step.state === 'doing' ? 'at' : step.state}`, {
                  step: [
                    words(`road.steps.${step.key}`),
                    ...(step.key === 'make' && step.operation
                      ? [
                          words('road.figures.make', {
                            operation: step.operation,
                            done: figure(step.done ?? 0),
                            total: figure(step.total ?? 0),
                          }),
                        ]
                      : []),
                  ].join(', '),
                })
              : words('works.over'),
            plannedEnd
              ? words('works.planned', { moment: moment(plannedEnd) })
              : end
                ? words('works.due', { date: dayText(end) })
                : words('works.noDay'),
          ].join(', ')}
        </span>
      ))}
    </>
  );
}
