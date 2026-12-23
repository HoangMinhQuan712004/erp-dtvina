import type { ReactElement } from 'react';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';

import type { StepState } from './step-state.js';

export interface ChainStep {
  readonly status: StepState;
  readonly who: { readonly id: string; readonly name: string | null } | null;
}

/** The road of a document as round avatars joined by lines: green passed, amber waiting, faded still to come. */
export function PersonChain({
  steps,
}: {
  readonly steps: readonly ChainStep[];
}): ReactElement {
  return (
    <span className='flex shrink-0 items-center'>
      {steps.map((step, index) => (
        <span
          key={`${step.who?.id ?? 'none'}:${index}`}
          className='flex items-center'
        >
          {index > 0 ? <span className='h-0.5 w-4 bg-border' /> : null}
          <span
            title={step.who?.name ?? undefined}
            className={cn(
              'flex rounded-full border-2 p-px',
              step.status === 'done' && 'border-tone-green',
              step.status === 'current' && 'border-tone-amber',
              step.status === 'rejected' && 'border-tone-rose',
              step.status === 'later' && 'border-border opacity-50',
            )}
          >
            <PersonAvatar
              id={step.who?.id ?? 'unknown'}
              name={step.who?.name}
              size={24}
              decorative
            />
          </span>
        </span>
      ))}
    </span>
  );
}
