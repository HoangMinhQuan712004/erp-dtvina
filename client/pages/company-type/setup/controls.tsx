import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import { TONE_CLASSES, type Tone } from '#components/tone';

/** One question: its label, a line under it, and the answers. */
export function Question({
  id,
  label,
  hint,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section data-slot='question' aria-labelledby={`${id}-label`} className='grid gap-2'>
      <div className='grid gap-0.5'>
        <h2 id={`${id}-label`} className='text-sm font-semibold'>
          {label}
        </h2>
        {hint ? <p className='text-xs text-muted-foreground'>{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

export interface Option {
  readonly value: string;
  readonly title: string;
  readonly sub?: string;
  readonly disabled?: boolean;
}

/** Answers laid out as cards with the choice marked: every answer open, one chosen. */
export function OptionCards({
  id,
  label,
  value,
  options,
  columns = 1,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly Option[];
  readonly columns?: 1 | 2;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <RadioGroup
      id={id}
      aria-label={label}
      className={cn('grid gap-2', columns === 2 && 'sm:grid-cols-2')}
      value={value}
      onValueChange={(next) => onChange(String(next))}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            'flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-13 transition-colors hover:bg-hover has-data-checked:border-primary has-data-checked:bg-primary/5',
            option.disabled &&
              'cursor-not-allowed opacity-60 hover:bg-card',
          )}
        >
          <RadioGroupItem
            value={option.value}
            disabled={option.disabled}
            className='mt-0.5'
          />
          <span className='grid min-w-0'>
            <b className='font-semibold'>{option.title}</b>
            {option.sub ? (
              <span className='text-muted-foreground'>{option.sub}</span>
            ) : null}
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}

/** The only answer the law leaves: shown as chosen, with nothing to pick. */
export function OnlyOption({
  title,
  sub,
}: {
  readonly title: string;
  readonly sub: string;
}): ReactElement {
  return (
    <div className='flex min-h-14 items-start gap-3 rounded-lg border border-primary bg-primary/5 px-3 py-2.5 text-13'>
      <span aria-hidden className='mt-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground'>
        <span className='size-1.5 rounded-full bg-primary-foreground' />
      </span>
      <span className='grid min-w-0'>
        <b className='font-semibold'>{title}</b>
        <span className='text-muted-foreground'>{sub}</span>
      </span>
    </div>
  );
}

/** Two or three short answers in one joined row. */
export function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: string | null;
  readonly options: readonly Option[];
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <div
      role='radiogroup'
      aria-label={label}
      className='flex w-full overflow-hidden rounded-lg border border-border sm:w-fit'
    >
      {options.map((option, index) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type='button'
            role='radio'
            aria-checked={on}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-11 flex-1 px-4 text-13 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-none',
              index > 0 && 'border-l border-border',
              on
                ? 'bg-primary/5 font-medium text-primary'
                : 'bg-card hover:bg-hover',
            )}
          >
            {option.title}
          </button>
        );
      })}
    </div>
  );
}

/** A module's tile: its icon on the surface of its identity tone. */
export function ModuleTile({
  icon: Icon,
  tone,
  size = 'md',
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly size?: 'sm' | 'md';
}): ReactElement {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center',
        size === 'sm' ? 'size-6 rounded-md [&_svg]:size-3.5' : 'size-8 rounded-lg [&_svg]:size-4',
        TONE_CLASSES[tone].soft,
      )}
    >
      <Icon />
    </span>
  );
}
