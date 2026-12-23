import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { STEP_CARD, STEP_WORD, type StepState } from './step-state.js';

export interface TimelineStep {
  readonly key: string;
  readonly state: StepState;
  /** The avatar or tile on the left; none for a step that is only a question. */
  readonly lead?: ReactNode;
  readonly over?: ReactNode;
  readonly name?: ReactNode;
  readonly under?: ReactNode;
  /** At the top right: "Duyệt 20/12, 14:02", "Trả lại 08:40", "Đang chờ bạn". */
  readonly word?: ReactNode;
  readonly children?: ReactNode;
}

/** The road of a document, one card below another, joined by a line that is green behind a passed step. */
export function StepTimeline({
  steps,
}: {
  readonly steps: readonly TimelineStep[];
}): ReactElement {
  return (
    <ol className='flex flex-col'>
      {steps.map((step, index) => (
        <li key={step.key} className='flex flex-col'>
          {index > 0 ? (
            <span
              aria-hidden
              className={cn(
                'ml-7 h-3 w-0.5',
                steps[index - 1].state === 'later'
                  ? 'bg-border'
                  : 'bg-tone-green',
              )}
            />
          ) : null}
          <div
            data-state={step.state}
            className={cn(
              'rounded-xl border px-3.5 py-2',
              STEP_CARD[step.state],
            )}
          >
            <div className='flex items-center gap-3'>
              {step.lead}
              <div className='min-w-0 flex-1 text-[0.8125rem] leading-[1.125rem]'>
                <div className='flex items-start justify-between gap-2'>
                  <span
                    className={
                      step.name
                        ? 'text-muted-foreground'
                        : 'text-sm font-semibold'
                    }
                  >
                    {step.over}
                  </span>
                  {step.word ? (
                    <span
                      className={cn(
                        'shrink-0 font-semibold tabular-nums',
                        STEP_WORD[step.state],
                      )}
                    >
                      {step.word}
                    </span>
                  ) : null}
                </div>
                {step.name ? (
                  <div className='text-sm font-semibold'>{step.name}</div>
                ) : null}
                {step.under ? (
                  <div className='text-muted-foreground'>{step.under}</div>
                ) : null}
              </div>
            </div>
            {step.children}
          </div>
        </li>
      ))}
    </ol>
  );
}
